import 'server-only';
import { asUser } from '../db';
import { registerHandler, enqueueJob, type JobContext } from './queue';
import { getSettings, getCredential } from '../settings';
import { checkBusinessWebsite, type BusinessForCheck } from '../scanner/detect';
import { recordCheck, buildWhere, type BusinessFilters } from '../businesses';
import { braveSearch, googleCse, type SearchProvider } from '../sources/search';
import { analyzeBusiness } from '../ai/analysis';
import { isAiConfigured } from '../ai/provider';
import { osmProvider } from '../sources/providers';
import { ensureDataSource, importBusinesses } from '../sources/importer';
import { REGIONS } from '../slovenia';
import { errorMessage } from '../log';
import { audit } from '../audit';

async function mapLimit<T>(items: T[], limit: number, fn: (item: T) => Promise<boolean>) {
  let i = 0;
  let stop = false;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (!stop && i < items.length) {
      const item = items[i++];
      const cont = await fn(item);
      if (!cont) stop = true;
    }
  });
  await Promise.all(workers);
}

/** Resolve the businesses a check job should cover. */
async function resolveBusinessIds(userId: string, params: Record<string, any>, limit: number): Promise<string[]> {
  return asUser(userId, async (tx) => {
    if (Array.isArray(params.businessIds) && params.businessIds.length) {
      const rows = await tx.query<{ id: string }>('select id from public.businesses where user_id = $1 and id = any($2::uuid[])', [userId, params.businessIds]);
      return rows.map((r) => r.id);
    }
    const f: BusinessFilters = params.filters ?? {};
    const { where, params: p } = buildWhere(userId, f);
    const staleDays = Number(params.staleDays ?? 0);
    const extra = params.onlyUnchecked
      ? ' and b.website_last_checked_at is null'
      : staleDays > 0
        ? ` and (b.website_last_checked_at is null or b.website_last_checked_at < now() - interval '${Math.floor(staleDays)} days')`
        : '';
    const rows = await tx.query<{ id: string }>(
      `select b.id from public.businesses b left join public.leads l on l.business_id = b.id where ${where}${extra}
       order by b.website_last_checked_at nulls first, b.created_at limit ${limit}`,
      p,
    );
    return rows.map((r) => r.id);
  });
}

async function searchProviderFor(userId: string): Promise<SearchProvider | null> {
  return asUser(userId, async (tx) => {
    const s = await getSettings(tx, userId);
    if (s.scanning.searchProvider === 'brave_search') {
      const k = await getCredential(tx, userId, 'brave_search');
      return k ? braveSearch(k) : null;
    }
    if (s.scanning.searchProvider === 'google_cse') {
      const k = await getCredential(tx, userId, 'google_cse');
      const cx = s.scanning.googleCseCx || process.env.GOOGLE_CSE_CX || '';
      return k && cx ? googleCse(k, cx) : null;
    }
    return null;
  });
}

async function notifyIfPromising(userId: string, businessId: string, threshold: number) {
  await asUser(userId, async (tx) => {
    const row = await tx.one<{ score: number | null; name: string }>(
      'select l.score, b.name from public.leads l join public.businesses b on b.id = l.business_id where l.business_id = $1',
      [businessId],
    );
    if (!row || row.score == null || row.score < threshold) return;
    const recent = await tx.one(
      `select id from public.notifications where user_id = $1 and business_id = $2 and created_at > now() - interval '7 days'`,
      [userId, businessId],
    );
    if (recent) return;
    await tx.query(`insert into public.notifications (user_id, business_id, title, body) values ($1, $2, $3, $4)`, [
      userId,
      businessId,
      `Promising lead: ${row.name}`,
      `Lead score ${row.score}/100. Review the analysis and consider generating a website preview.`,
    ]);
  });
}

// ---------------------------------------------------------------------------
// website_check: verify and analyze websites
// ---------------------------------------------------------------------------
registerHandler('website_check', async (ctx: JobContext) => {
  const uid = ctx.job.user_id;
  const settings = await asUser(uid, (tx) => getSettings(tx, uid));
  const ids = await resolveBusinessIds(uid, ctx.job.params, Math.min(Number(ctx.job.params.limit ?? settings.scanning.maxBusinessesPerScan), 2000));
  await ctx.setTotal(ids.length);
  if (!ids.length) return { message: 'No businesses matched this scan.' };
  const search = await searchProviderFor(uid);
  const statusCounts: Record<string, number> = {};
  const errors: string[] = [];
  const analyzed: string[] = [];

  await mapLimit(ids, 3, async (id) => {
    try {
      const b = await asUser(uid, (tx) =>
        tx.one<BusinessForCheck>('select id, name, municipality, city, website_url, website_source, social_url from public.businesses where user_id = $1 and id = $2', [uid, id]),
      );
      if (!b) return ctx.tick({ failed: 1 });
      const r = await checkBusinessWebsite(b, {
        respectRobotsTxt: settings.scanning.respectRobotsTxt,
        useBrowserAnalysis: settings.scanning.useBrowserAnalysis,
        timeoutMs: settings.scanning.requestTimeoutMs,
        guessDomains: settings.scanning.guessDomains,
        search,
      });
      await asUser(uid, (tx) => recordCheck(tx, uid, id, r));
      statusCounts[r.status] = (statusCounts[r.status] ?? 0) + 1;
      analyzed.push(id);
      await notifyIfPromising(uid, id, settings.discovery.notifyMinScore);
      return ctx.tick({ ok: 1 }, { statusCounts });
    } catch (e) {
      if (errors.length < 25) errors.push(errorMessage(e));
      return ctx.tick({ failed: 1 }, { errors });
    }
  });

  let aiJob: string | null = null;
  if ((ctx.job.params.analyzeAfter || settings.ai.autoAnalyzeAfterCheck) && analyzed.length) {
    const ai = await asUser(uid, (tx) => isAiConfigured(tx, uid));
    if (ai.configured) {
      const { job } = await asUser(uid, (tx) => enqueueJob(tx, uid, 'ai_analysis', { businessIds: analyzed }, `ai:${ctx.job.id}`));
      aiJob = job.id;
    }
  }
  return { statusCounts, errors, followUpAiJob: aiJob };
});

// ---------------------------------------------------------------------------
// ai_analysis: AI business analysis for a set of businesses
// ---------------------------------------------------------------------------
registerHandler('ai_analysis', async (ctx) => {
  const uid = ctx.job.user_id;
  const ai = await asUser(uid, (tx) => isAiConfigured(tx, uid));
  if (!ai.configured) throw new Error('AI provider is not configured. Add an API key in Settings.');
  const settings = await asUser(uid, (tx) => getSettings(tx, uid));
  let ids: string[] = ctx.job.params.businessIds ?? [];
  if (!ids.length) {
    ids = await asUser(uid, async (tx) => {
      const { where, params } = buildWhere(uid, ctx.job.params.filters ?? {});
      const rows = await tx.query<{ id: string }>(
        `select b.id from public.businesses b left join public.leads l on l.business_id = b.id where ${where} ${ctx.job.params.onlyUnanalyzed ? 'and l.last_analyzed_at is null' : ''}
         order by l.score desc nulls last limit ${Math.min(Number(ctx.job.params.limit ?? 50), 500)}`,
        params,
      );
      return rows.map((r) => r.id);
    });
  }
  await ctx.setTotal(ids.length);
  const errors: string[] = [];
  let consecutiveFailures = 0;
  await mapLimit(ids, 2, async (id) => {
    try {
      await analyzeBusiness(uid, id);
      consecutiveFailures = 0;
      await notifyIfPromising(uid, id, settings.discovery.notifyMinScore);
      return ctx.tick({ ok: 1 });
    } catch (e) {
      consecutiveFailures++;
      if (errors.length < 25) errors.push(errorMessage(e));
      const cont = await ctx.tick({ failed: 1 }, { errors });
      if (consecutiveFailures >= 5) throw new Error(`Stopped after 5 consecutive AI failures. Last error: ${errorMessage(e)}`);
      return cont;
    }
  });
  return { errors };
});

// ---------------------------------------------------------------------------
// discovery: fetch businesses from an automatic data source (OpenStreetMap)
// ---------------------------------------------------------------------------
registerHandler('discovery', async (ctx) => {
  const uid = ctx.job.user_id;
  const p = ctx.job.params as { source: string; region?: string; municipality?: string; industries?: string[]; checkAfter?: boolean };
  if (p.source !== 'osm_overpass') throw new Error(`Data source "${p.source}" does not support automatic discovery.`);
  const municipalities = p.municipality ? [p.municipality] : REGIONS.find((r) => r.name === p.region)?.municipalities ?? [];
  if (!municipalities.length) throw new Error('Select a region or municipality to discover.');
  await ctx.setTotal(municipalities.length);
  const config = await asUser(uid, async (tx) => (await tx.one<{ config: any }>("select config from public.data_sources where user_id = $1 and type = 'osm_overpass'", [uid]))?.config ?? {});
  const totals = { received: 0, inserted: 0, merged: 0, invalid: 0 };
  const newIds: string[] = [];
  const errors: string[] = [];
  for (const m of municipalities) {
    try {
      const records = await osmProvider.discover!({ municipality: m, industries: p.industries ?? [] }, config);
      const stats = await asUser(uid, async (tx) => {
        const sourceId = await ensureDataSource(tx, uid, 'osm_overpass', osmProvider.name, osmProvider.license);
        return importBusinesses(tx, uid, records, {
          type: 'osm_overpass',
          sourceId,
          label: osmProvider.name,
          license: osmProvider.license,
          retrievedAt: new Date(),
          websiteSourceLabel: 'OpenStreetMap website tag',
        });
      });
      totals.received += stats.received;
      totals.inserted += stats.inserted;
      totals.merged += stats.merged;
      totals.invalid += stats.invalid;
      newIds.push(...stats.insertedIds);
      if (!(await ctx.tick({ ok: 1 }, { totals, municipality: m }))) break;
    } catch (e) {
      errors.push(`${m}: ${errorMessage(e)}`);
      await ctx.tick({ failed: 1 }, { errors });
      if (errors.length >= 3 && totals.received === 0) throw new Error(errors.join(' | '));
    }
    if (municipalities.length > 1) await new Promise((r) => setTimeout(r, 1500)); // be polite to the public Overpass API
  }
  let checkJob: string | null = null;
  const settings = await asUser(uid, (tx) => getSettings(tx, uid));
  if ((p.checkAfter ?? settings.discovery.autoQueueWebsiteChecks) && newIds.length) {
    const { job } = await asUser(uid, (tx) => enqueueJob(tx, uid, 'website_check', { businessIds: newIds.slice(0, 2000) }, `check-after:${ctx.job.id}`));
    checkJob = job.id;
  }
  await asUser(uid, (tx) => audit(tx, uid, 'discovery.run', { type: 'discovery_job', id: ctx.job.id }, totals));
  return { totals, errors, followUpCheckJob: checkJob };
});

// ---------------------------------------------------------------------------
// scheduled_scan: periodic re-checks (+ optional discovery)
// ---------------------------------------------------------------------------
registerHandler('scheduled_scan', async (ctx) => {
  const uid = ctx.job.user_id;
  const settings = await asUser(uid, (tx) => getSettings(tx, uid));
  await ctx.setTotal(2);
  const created: string[] = [];
  const { job: check } = await asUser(uid, (tx) =>
    enqueueJob(tx, uid, 'website_check', { staleDays: settings.scanning.recheckAfterDays, limit: settings.scanning.maxBusinessesPerScan, scheduled: true }, 'scheduled-recheck'),
  );
  created.push(check.id);
  await ctx.tick({ ok: 1 });
  if (settings.discovery.defaultMunicipality || settings.discovery.defaultRegion) {
    const { job } = await asUser(uid, (tx) =>
      enqueueJob(
        tx,
        uid,
        'discovery',
        { source: 'osm_overpass', municipality: settings.discovery.defaultMunicipality || undefined, region: settings.discovery.defaultRegion || undefined, industries: settings.discovery.defaultIndustries },
        'scheduled-discovery',
      ),
    );
    created.push(job.id);
  }
  await ctx.tick({ ok: 1 });
  return { createdJobs: created };
});

export const HANDLERS_READY = true;
