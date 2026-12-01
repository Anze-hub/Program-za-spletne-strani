import { logError } from '../log';

type G = typeof globalThis & { __wlTimer?: NodeJS.Timeout };

export function startInternalScheduler() {
  const g = globalThis as G;
  if (g.__wlTimer) return;
  const intervalMs = Number(process.env.SCHEDULER_INTERVAL_MS || 60_000);
  const run = async () => {
    try {
      const { schedulerTick } = await import('./scheduler');
      await schedulerTick(intervalMs * 4);
    } catch (e) {
      logError('scheduler.timer', e);
    }
  };
  g.__wlTimer = setInterval(run, intervalMs);
  g.__wlTimer.unref?.();
  setTimeout(run, 5000).unref?.();
}
