import { z } from 'zod';
import { asUser } from '@/lib/db';
import { HttpError, route } from '@/lib/http';
import { parseBusinessCsv } from '@/lib/sources/csv';
import { ensureDataSource, importBusinesses } from '@/lib/sources/importer';
import { enqueueJob, kickQueue } from '@/lib/jobs/queue';
import { getSettings } from '@/lib/settings';
import { audit } from '@/lib/audit';

export const maxDuration = 300;

const MAX_BYTES = 5 * 1024 * 1024;

const metaSchema = z.object({
  sourceName: z.string().trim().min(2).max(120),
  license: z.string().trim().max(200).optional(),
  retrievedAt: z.string().trim().optional(),
  confirmAuthorized: z.literal('true', { errorMap: () => ({ message: 'Confirm that you are authorized to use this data' }) }),
  queueChecks: z.enum(['true', 'false']).optional(),
});

/**
 * CSV import: the first working ingestion path (e.g. authorized AJPES exports).
 * Steps: parse → normalize → de-duplicate → save → queue website verification.
 * The import itself is recorded as a completed csv_import job for traceability.
 */
export const POST = route(async ({ req, user }) => {
  const form = await req.formData().catch(() => {
    throw new HttpError(400, 'Expected a multipart form upload');
  });
  const file = form.get('file');
  if (!(file instanceof File)) throw new HttpError(400, 'Choose a CSV file to upload');
  if (file.size > MAX_BYTES) throw new HttpError(413, 'The file is larger than 5 MB. Split it into smaller files.');
  if (!/\.(csv|txt|tsv)$/i.test(file.name)) throw new HttpError(400, 'Only .csv, .tsv or .txt files are supported');
  const meta = metaSchema.parse(Object.fromEntries(Array.from(form.entries()).filter(([, v]) => typeof v === 'string')));
  const retrievedAt = meta.retrievedAt && !Number.isNaN(Date.parse(meta.retrievedAt)) ? new Date(meta.retrievedAt) : new Date();

  const text = await file.text();
  const parsed = parseBusinessCsv(text);
  if (!parsed.mapping.name) throw new HttpError(400, parsed.errors.join(' '), { headers: parsed.unmappedHeaders });

  const result = await asUser(user.id, async (tx) => {
    const sourceId = await ensureDataSource(tx, user.id, 'csv_import', 'CSV import', meta.license ?? null);
    const stats = await importBusinesses(tx, user.id, parsed.records, {
      type: 'csv_import',
      sourceId,
      label: meta.sourceName,
      license: meta.license ? `${meta.sourceName} — ${meta.license}` : meta.sourceName,
      retrievedAt,
      websiteSourceLabel: `${meta.sourceName} (CSV)`,
    });
    const job = await tx.one<{ id: string }>(
      `insert into public.discovery_jobs (user_id, type, status, params, progress, total, processed, succeeded, failed, result, attempts, started_at, finished_at)
       values ($1, 'csv_import', 'completed', $2::jsonb, 100, $3, $3, $4, $5, $6::jsonb, 1, now(), now()) returning id`,
      [
        user.id,
        JSON.stringify({ fileName: file.name.slice(0, 200), sourceName: meta.sourceName, license: meta.license ?? null, retrievedAt: retrievedAt.toISOString() }),
        parsed.records.length,
        stats.inserted + stats.merged,
        stats.invalid,
        JSON.stringify({ ...stats, insertedIds: undefined, mapping: parsed.mapping, parseErrors: parsed.errors }),
      ],
    );
    let checkJobId: string | null = null;
    const settings = await getSettings(tx, user.id);
    const queue = meta.queueChecks ? meta.queueChecks === 'true' : settings.discovery.autoQueueWebsiteChecks;
    if (queue && stats.insertedIds.length) {
      const { job: cj } = await enqueueJob(tx, user.id, 'website_check', { businessIds: stats.insertedIds.slice(0, 2000) }, `check-after:${job!.id}`);
      checkJobId = cj.id;
    }
    await audit(tx, user.id, 'import.csv', { type: 'discovery_job', id: job!.id }, { file: file.name, inserted: stats.inserted, merged: stats.merged });
    return { jobId: job!.id, checkJobId, stats: { ...stats, insertedIds: undefined }, mapping: parsed.mapping, unmappedHeaders: parsed.unmappedHeaders, parseErrors: parsed.errors };
  });
  if (result.checkJobId) kickQueue();
  return result;
}, { limit: 10 });
