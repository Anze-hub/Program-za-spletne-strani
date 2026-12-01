import 'server-only';
import { asService, asUser } from '../db';
import { parseSettings } from '../settings';
import { enqueueJob, processQueue } from './queue';
import './handlers';
import { logError } from '../log';

/**
 * One scheduler tick: enqueue scheduled scans for users whose interval has elapsed,
 * then work the queue. Called by the in-process timer (instrumentation.ts) and by the
 * /api/cron/tick endpoint (for Vercel Cron or any external scheduler).
 */
export async function schedulerTick(budgetMs = 4 * 60_000) {
  const users = await asService((tx) =>
    tx.query<{ id: string; settings: unknown }>(`select id, settings from public.users where (settings->'discovery'->>'scheduleEnabled')::boolean = true`),
  );
  let enqueued = 0;
  for (const u of users) {
    try {
      const s = parseSettings(u.settings);
      const last = s.discovery.lastScheduledRunAt ? Date.parse(s.discovery.lastScheduledRunAt) : 0;
      if (Date.now() - last < s.discovery.scheduleIntervalHours * 3600_000) continue;
      await asUser(u.id, async (tx) => {
        const { created } = await enqueueJob(tx, u.id, 'scheduled_scan', {}, 'scheduled-scan');
        if (created) enqueued++;
        await tx.query(
          `update public.users set settings = jsonb_set(settings, '{discovery,lastScheduledRunAt}', to_jsonb($2::text), true) where id = $1`,
          [u.id, new Date().toISOString()],
        );
      });
    } catch (e) {
      logError('scheduler', e, { userId: u.id });
    }
  }
  await processQueue(budgetMs);
  return { usersWithSchedule: users.length, enqueued };
}
