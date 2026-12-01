import { z } from 'zod';
import { asUser } from '@/lib/db';
import { HttpError, parseBody, route } from '@/lib/http';
import { enqueueJob, kickQueue } from '@/lib/jobs/queue';
import { buildWhere } from '@/lib/businesses';
import { getSettings } from '@/lib/settings';
import { REGIONS, INDUSTRY_BY_KEY } from '@/lib/slovenia';
import { WEBSITE_STATUSES } from '@/lib/constants';
import { audit } from '@/lib/audit';

const schema = z.object({
  source: z.enum(['records', 'osm_overpass']),
  region: z.string().trim().max(120).optional(),
  municipality: z.string().trim().max(120).optional(),
  industry: z.string().trim().max(50).optional(),
  status: z.enum(WEBSITE_STATUSES).optional(),
  q: z.string().trim().max(200).optional(),
  minScore: z.number().int().min(0).max(100).optional(),
  mode: z.enum(['unchecked', 'stale', 'all']).default('unchecked'),
  analyzeAfter: z.boolean().optional(),
});

/**
 * START SCANNING.
 *  - source "osm_overpass": discover businesses from OpenStreetMap open data, then verify their websites.
 *  - source "records": verify/analyze websites of businesses already in the database that match the filters.
 * Never simulates results: if nothing matches or no source is usable, the API says so.
 */
export const POST = route(async ({ req, user }) => {
  const body = await parseBody(req, schema);
  const out = await asUser(user.id, async (tx) => {
    const settings = await getSettings(tx, user.id);
    if (body.region && !REGIONS.some((r) => r.name === body.region)) throw new HttpError(400, 'Unknown region');
    if (body.industry && !INDUSTRY_BY_KEY[body.industry]) throw new HttpError(400, 'Unknown industry');

    if (body.source === 'osm_overpass') {
      if (!body.municipality && !body.region) throw new HttpError(400, 'Choose a region or municipality to discover businesses from OpenStreetMap.');
      const ds = await tx.one<{ enabled: boolean }>("select enabled from public.data_sources where user_id = $1 and type = 'osm_overpass'", [user.id]);
      if (ds && !ds.enabled) throw new HttpError(412, 'The OpenStreetMap data source is disabled in Settings → Data sources.');
      const params = { source: 'osm_overpass', region: body.region, municipality: body.municipality, industries: body.industry ? [body.industry] : [] };
      const { job, created } = await enqueueJob(tx, user.id, 'discovery', params, `discovery:${body.municipality || body.region}:${body.industry || '*'}`);
      await audit(tx, user.id, 'scan.start', { type: 'discovery_job', id: job.id }, params);
      return { jobId: job.id, created, type: 'discovery' };
    }

    const filters = { region: body.region, municipality: body.municipality, industry: body.industry, status: body.status, q: body.q, minScore: body.minScore };
    const { where, params } = buildWhere(user.id, filters);
    const extra = body.mode === 'unchecked' ? ' and b.website_last_checked_at is null' : body.mode === 'stale' ? ` and (b.website_last_checked_at is null or b.website_last_checked_at < now() - interval '${settings.scanning.recheckAfterDays} days')` : '';
    const count = await tx.one<{ n: number }>(`select count(*)::int as n from public.businesses b left join public.leads l on l.business_id = b.id where ${where}${extra}`, params);
    if (!count?.n) {
      const total = await tx.one<{ n: number }>('select count(*)::int as n from public.businesses where user_id = $1', [user.id]);
      throw new HttpError(
        404,
        total?.n
          ? 'No businesses match these filters that still need checking. Change the filters or choose "Re-check all".'
          : 'There are no businesses yet. Import an authorized CSV or run a discovery from OpenStreetMap first.',
      );
    }
    const jobParams = {
      filters,
      onlyUnchecked: body.mode === 'unchecked',
      staleDays: body.mode === 'stale' ? settings.scanning.recheckAfterDays : 0,
      limit: settings.scanning.maxBusinessesPerScan,
      analyzeAfter: body.analyzeAfter ?? false,
    };
    const { job, created } = await enqueueJob(tx, user.id, 'website_check', jobParams, `scan:${JSON.stringify(filters)}:${body.mode}`);
    await audit(tx, user.id, 'scan.start', { type: 'discovery_job', id: job.id }, { ...filters, mode: body.mode });
    return { jobId: job.id, created, type: 'website_check', matching: count.n, limit: settings.scanning.maxBusinessesPerScan };
  });
  kickQueue();
  return out;
}, { limit: 10 });
