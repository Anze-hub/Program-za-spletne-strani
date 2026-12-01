import { asUser } from '@/lib/db';
import { route, parseBody } from '@/lib/http';
import { listBusinesses } from '@/lib/businesses';
import { businessCreateSchema, filtersFromSearch } from '@/lib/validation';
import { ensureDataSource, importBusinesses } from '@/lib/sources/importer';
import { audit } from '@/lib/audit';
import { HttpError } from '@/lib/http';

export const GET = route(async ({ req, user }) => {
  const f = filtersFromSearch(new URL(req.url).searchParams);
  return asUser(user.id, (tx) => listBusinesses(tx, user.id, f));
});

/** Manually add a business (source: manual entry by the user). Goes through the same normalization and duplicate detection. */
export const POST = route(async ({ req, user }) => {
  const body = await parseBody(req, businessCreateSchema);
  return asUser(user.id, async (tx) => {
    const sourceId = await ensureDataSource(tx, user.id, 'manual', 'Manual entry', null);
    const stats = await importBusinesses(
      tx,
      user.id,
      [{ ...body, website: body.website_url, social: body.social_url, activity: body.activity_description }],
      { type: 'manual', sourceId, label: 'Manual entry', license: null, retrievedAt: new Date(), websiteSourceLabel: 'Entered manually' },
    );
    if (stats.merged) throw new HttpError(409, 'This business already exists (matched by registration number, name + municipality, or website domain).');
    if (!stats.inserted) throw new HttpError(400, stats.errors[0] ?? 'Business could not be saved.');
    await audit(tx, user.id, 'business.create', { type: 'business', id: stats.insertedIds[0] });
    return { id: stats.insertedIds[0] };
  });
}, { limit: 60 });
