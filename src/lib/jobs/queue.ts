import 'server-only';
import { asService, asUser, type Tx } from '../db';
import type { JobType } from '../constants';
import { errorMessage, logError, logInfo } from '../log';

export interface JobRow {
  id: string;
  user_id: string;
  type: JobType;
  status: 'queued' | 'running' | 'completed' | 'failed' | 'cancelled';
  params: Record<string, any>;
  progress: number;
  total: number;
  processed: number;
  succeeded: number;
  failed: number;
  result: Record<string, any>;
  error: string | null;
  attempts: number;
  max_attempts: number;
  dedupe_key: string | null;
  scheduled_for: Date;
  started_at: Date | null;
  finished_at: Date | null;
  created_at: Date;
}

export class DuplicateJobError extends Error {
  constructor(public existing: JobRow) {
    super('An identical job is already queued or running.');
  }
}

/**
 * Enqueue a job. If a job with the same dedupe key is already queued or running for this user,
 * no new job is created (duplicate-job prevention backed by a partial unique index).
 */
export async function enqueueJob(
  tx: Tx,
  userId: string,
  type: JobType,
  params: Record<string, unknown>,
  dedupeKey: string | null,
  opts: { maxAttempts?: number; scheduledFor?: Date } = {},
): Promise<{ job: JobRow; created: boolean }> {
  const inserted = await tx.one<JobRow>(
    `insert into public.discovery_jobs (user_id, type, params, dedupe_key, max_attempts, scheduled_for)
     values ($1, $2, $3::jsonb, $4, $5, $6)
     on conflict (user_id, dedupe_key) where dedupe_key is not null and status in ('queued','running') do nothing
     returning *`,
    [userId, type, JSON.stringify(params), dedupeKey, opts.maxAttempts ?? 3, (opts.scheduledFor ?? new Date()).toISOString()],
  );
  if (inserted) return { job: inserted, created: true };
  const existing = await tx.one<JobRow>(
    `select * from public.discovery_jobs where user_id = $1 and dedupe_key = $2 and status in ('queued','running') limit 1`,
    [userId, dedupeKey],
  );
  return { job: existing!, created: false };
}

export interface JobContext {
  job: JobRow;
  setTotal(total: number): Promise<void>;
  /** Report progress; returns false if the job was cancelled and the handler should stop. */
  tick(delta: { ok?: number; failed?: number }, resultPatch?: Record<string, unknown>): Promise<boolean>;
  patchResult(patch: Record<string, unknown>): Promise<void>;
}

export type JobHandler = (ctx: JobContext) => Promise<Record<string, unknown> | void>;

const handlers = new Map<JobType, JobHandler>();
export function registerHandler(type: JobType, h: JobHandler) {
  handlers.set(type, h);
}

async function claimNext(): Promise<JobRow | null> {
  return asService(async (tx) => {
    // recover jobs whose worker died (no heartbeat for 15 minutes)
    await tx.query(
      `update public.discovery_jobs set status = 'queued', locked_at = null, error = coalesce(error, 'Worker stopped unexpectedly; requeued')
       where status = 'running' and locked_at < now() - interval '15 minutes' and attempts < max_attempts`,
    );
    await tx.query(
      `update public.discovery_jobs set status = 'failed', finished_at = now(), error = coalesce(error, 'Worker stopped unexpectedly')
       where status = 'running' and locked_at < now() - interval '15 minutes' and attempts >= max_attempts`,
    );
    return tx.one<JobRow>(
      `update public.discovery_jobs set status = 'running', locked_at = now(), started_at = coalesce(started_at, now()), attempts = attempts + 1, error = null
       where id = (select id from public.discovery_jobs where status = 'queued' and scheduled_for <= now() order by scheduled_for, created_at limit 1 for update skip locked)
       returning *`,
    );
  });
}

async function runJob(job: JobRow) {
  const handler = handlers.get(job.type);
  const uid = job.user_id;
  let processed = job.processed;
  let ok = job.succeeded;
  let failed = job.failed;
  let total = job.total;
  let result: Record<string, unknown> = job.result ?? {};
  const ctx: JobContext = {
    job,
    async setTotal(t) {
      total = t;
      await asUser(uid, (tx) => tx.query('update public.discovery_jobs set total = $2, locked_at = now() where id = $1', [job.id, t]));
    },
    async tick(delta, patch) {
      processed += (delta.ok ?? 0) + (delta.failed ?? 0);
      ok += delta.ok ?? 0;
      failed += delta.failed ?? 0;
      if (patch) result = { ...result, ...patch };
      const progress = total > 0 ? Math.min(99, Math.floor((processed / total) * 100)) : 0;
      const row = await asUser(uid, (tx) =>
        tx.one<{ status: string }>(
          `update public.discovery_jobs set processed = $2, succeeded = $3, failed = $4, progress = $5, result = $6::jsonb, locked_at = now() where id = $1 returning status`,
          [job.id, processed, ok, failed, progress, JSON.stringify(result)],
        ),
      );
      return row?.status === 'running';
    },
    async patchResult(patch) {
      result = { ...result, ...patch };
      await asUser(uid, (tx) => tx.query('update public.discovery_jobs set result = $2::jsonb, locked_at = now() where id = $1', [job.id, JSON.stringify(result)]));
    },
  };
  try {
    if (!handler) throw new Error(`No handler for job type ${job.type}`);
    const out = await handler(ctx);
    if (out) result = { ...result, ...out };
    await asUser(uid, (tx) =>
      tx.query(
        `update public.discovery_jobs set status = case when status = 'cancelled' then 'cancelled' else 'completed' end,
           progress = 100, finished_at = now(), locked_at = null, result = $2::jsonb where id = $1`,
        [job.id, JSON.stringify(result)],
      ),
    );
    logInfo('jobs', `job ${job.type} completed`, { jobId: job.id, processed, ok, failed });
  } catch (e) {
    const msg = errorMessage(e).slice(0, 1000);
    logError('jobs', e, { jobId: job.id, type: job.type });
    const retry = job.attempts < job.max_attempts && !isPermanent(e);
    const backoffS = Math.min(3600, 30 * 2 ** (job.attempts - 1));
    await asUser(uid, (tx) =>
      tx.query(
        retry
          ? `update public.discovery_jobs set status = 'queued', error = $2, locked_at = null, scheduled_for = now() + ($3 || ' seconds')::interval where id = $1`
          : `update public.discovery_jobs set status = 'failed', error = $2, locked_at = null, finished_at = now() where id = $1 and $3::text is not null`,
        [job.id, retry ? `Attempt ${job.attempts} failed: ${msg}. Retrying in ${backoffS}s.` : msg, String(backoffS)],
      ),
    );
  }
}

function isPermanent(e: unknown) {
  const m = errorMessage(e);
  return /not configured|No API key|not found|Invalid|requires an agreement|Not connected/i.test(m);
}

type G = typeof globalThis & { __wlWorker?: Promise<void> | null };
const g = globalThis as G;

/** Process queued jobs until the queue is empty or the time budget is used. Only one loop runs per process. */
export async function processQueue(budgetMs = 10 * 60_000): Promise<void> {
  if (g.__wlWorker) return g.__wlWorker;
  g.__wlWorker = (async () => {
    const until = Date.now() + budgetMs;
    try {
      while (Date.now() < until) {
        const job = await claimNext();
        if (!job) break;
        await runJob(job);
      }
    } catch (e) {
      logError('jobs.loop', e);
    } finally {
      g.__wlWorker = null;
    }
  })();
  return g.__wlWorker;
}

/** Fire-and-forget: start working on the queue in the background of this server process. */
export function kickQueue() {
  void import('./handlers').then(() => processQueue()).catch((e) => logError('jobs.kick', e));
}

export async function retryJob(tx: Tx, userId: string, id: string) {
  const row = await tx.one<JobRow>(
    `update public.discovery_jobs set status = 'queued', attempts = 0, error = null, scheduled_for = now(), finished_at = null, locked_at = null
     where user_id = $1 and id = $2 and status in ('failed','cancelled') returning *`,
    [userId, id],
  );
  return row;
}

export async function cancelJob(tx: Tx, userId: string, id: string) {
  return tx.one<JobRow>(
    `update public.discovery_jobs set status = 'cancelled', finished_at = now(), locked_at = null where user_id = $1 and id = $2 and status in ('queued','running') returning *`,
    [userId, id],
  );
}

export async function listJobs(tx: Tx, userId: string, limit = 20) {
  return tx.query<JobRow>('select * from public.discovery_jobs where user_id = $1 order by created_at desc limit $2', [userId, limit]);
}
