import { asUser } from '@/lib/db';
import { HttpError, route } from '@/lib/http';
import { uuid } from '@/lib/validation';
import { kickQueue, type JobRow } from '@/lib/jobs/queue';

export const GET = route<{ id: string }>(async ({ user, params }) => {
  const id = uuid.parse(params.id);
  const job = await asUser(user.id, (tx) => tx.one<JobRow>('select * from public.discovery_jobs where user_id = $1 and id = $2', [user.id, id]));
  if (!job) throw new HttpError(404, 'Job not found');
  if (job.status === 'queued') kickQueue();
  return { job };
}, { limit: 300 });
