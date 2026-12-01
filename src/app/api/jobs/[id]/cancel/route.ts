import { asUser } from '@/lib/db';
import { HttpError, route } from '@/lib/http';
import { uuid } from '@/lib/validation';
import { cancelJob } from '@/lib/jobs/queue';
import { audit } from '@/lib/audit';

export const POST = route<{ id: string }>(async ({ user, params }) => {
  const id = uuid.parse(params.id);
  return asUser(user.id, async (tx) => {
    const job = await cancelJob(tx, user.id, id);
    if (!job) throw new HttpError(409, 'Only queued or running jobs can be cancelled.');
    await audit(tx, user.id, 'job.cancel', { type: 'discovery_job', id });
    return { job };
  });
}, { limit: 30 });
