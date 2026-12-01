import { asUser } from '@/lib/db';
import { route } from '@/lib/http';
import { kickQueue, listJobs } from '@/lib/jobs/queue';

export const GET = route(async ({ user }) => {
  const jobs = await asUser(user.id, (tx) => listJobs(tx, user.id, 25));
  // make sure queued work is being processed by this server instance
  if (jobs.some((j) => j.status === 'queued' && new Date(j.scheduled_for) <= new Date())) kickQueue();
  return { jobs };
}, { limit: 240 });
