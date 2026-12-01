import { asUser } from '@/lib/db';
import { HttpError, route } from '@/lib/http';
import { uuid } from '@/lib/validation';
import { enqueueJob, kickQueue } from '@/lib/jobs/queue';

/** Manually re-check one website. Runs as a background job; the client polls the job. */
export const POST = route<{ id: string }>(async ({ user, params }) => {
  const id = uuid.parse(params.id);
  const { job, created } = await asUser(user.id, async (tx) => {
    const b = await tx.one('select id from public.businesses where user_id = $1 and id = $2', [user.id, id]);
    if (!b) throw new HttpError(404, 'Business not found');
    return enqueueJob(tx, user.id, 'website_check', { businessIds: [id], manual: true }, `check:${id}`, { maxAttempts: 1 });
  });
  kickQueue();
  return { jobId: job.id, created };
}, { limit: 20 });
