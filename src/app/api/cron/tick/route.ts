import { timingSafeEqual } from 'node:crypto';
import { env } from '@/lib/env';
import { json } from '@/lib/http';
import { schedulerTick } from '@/lib/jobs/scheduler';
import { logError } from '@/lib/log';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

function authorized(req: Request) {
  if (!env.cronSecret) return false;
  const header = req.headers.get('authorization') ?? '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  const a = Buffer.from(token);
  const b = Buffer.from(env.cronSecret);
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * Scheduler endpoint for serverless deployments (e.g. Vercel Cron: GET with
 * "Authorization: Bearer $CRON_SECRET"). Enqueues due scheduled scans and processes the job queue.
 */
async function handler(req: Request) {
  if (!authorized(req)) return json({ error: env.cronSecret ? 'Unauthorized' : 'CRON_SECRET is not configured' }, 401);
  try {
    const r = await schedulerTick(4 * 60_000);
    return json({ ok: true, ...r });
  } catch (e) {
    logError('cron', e);
    return json({ ok: false, error: 'Scheduler tick failed' }, 500);
  }
}

export const GET = handler;
export const POST = handler;
