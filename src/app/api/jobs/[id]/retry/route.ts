import { asUser } from '@/lib/db';
import { HttpError, route } from '@/lib/http';
import { uuid } from '@/lib/validation';
import { kickQueue, retryJob } from '@/lib/jobs/queue';
import { audit } from '@/lib/audit';

export const POST = route<{ id: string }>(async ({ user, params }) => {
  const id = uuid.parse(params.id);
  const job = await asUser(user.id, async (tx) => {
    const t = await tx.one<{ type: string }>('select type from public.discovery_jobs where user_id = $1 and id = $2', [user.id, id]);
    if (!t) throw new HttpError(404, 'Job not found');
    if (t.type === 'csv_import') throw new HttpError(400, 'CSV imports cannot be retried. Upload the file again.');
    try {
      const j = await retryJob(tx, user.id, id);
      if (!j) throw new HttpError(409, 'Only failed or cancelled jobs can be retried.');
      await audit(tx, user.id, 'job.retry', { type: 'discovery_job', id });
      return j;
    } catch (e: any) {
      if (/duplicate key|unique/i.test(String(e?.message))) throw new HttpError(409, 'An identical job is already queued or running.');
      throw e;
    }
  });
  kickQueue();
  return { job };
}, { limit: 30 });
