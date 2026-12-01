export async function register() {
  // In-process scheduler for long-running servers (next start / Docker / VM).
  // On serverless hosts use /api/cron/tick with a cron trigger instead.
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    if (process.env.ENABLE_INTERNAL_SCHEDULER !== 'false' && process.env.NEXT_PHASE !== 'phase-production-build') {
      const { startInternalScheduler } = await import('./lib/jobs/timer');
      startInternalScheduler();
    }
  }
}
