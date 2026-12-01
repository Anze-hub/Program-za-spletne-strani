import { z } from 'zod';
import { asUser } from '@/lib/db';
import { parseBody, route } from '@/lib/http';
import { STAGES } from '@/lib/constants';
import { setStage } from '@/lib/businesses';
import { enqueueJob, kickQueue } from '@/lib/jobs/queue';
import { isAiConfigured } from '@/lib/ai/provider';
import { HttpError } from '@/lib/http';
import { audit } from '@/lib/audit';

const schema = z.object({
  ids: z.array(z.string().uuid()).min(1).max(500),
  action: z.enum(['delete', 'favorite', 'unfavorite', 'check', 'analyze', 'stage', 'tag']),
  stage: z.enum(STAGES).optional(),
  tag: z.string().trim().min(1).max(40).optional(),
});

export const POST = route(async ({ req, user }) => {
  const { ids, action, stage, tag } = await parseBody(req, schema);
  const out = await asUser(user.id, async (tx) => {
    const owned = (await tx.query<{ id: string }>('select id from public.businesses where user_id = $1 and id = any($2::uuid[])', [user.id, ids])).map((r) => r.id);
    if (!owned.length) throw new HttpError(404, 'No matching businesses');
    switch (action) {
      case 'delete':
        await tx.query('delete from public.businesses where user_id = $1 and id = any($2::uuid[])', [user.id, owned]);
        break;
      case 'favorite':
      case 'unfavorite':
        await tx.query('update public.leads set is_favorite = $3 where user_id = $1 and business_id = any($2::uuid[])', [user.id, owned, action === 'favorite']);
        break;
      case 'tag':
        if (!tag) throw new HttpError(400, 'Tag is required');
        await tx.query(
          `update public.leads set tags = array_append(tags, $3) where user_id = $1 and business_id = any($2::uuid[]) and not ($3 = any(tags))`,
          [user.id, owned, tag.toLowerCase()],
        );
        break;
      case 'stage':
        if (!stage) throw new HttpError(400, 'Stage is required');
        for (const id of owned) await setStage(tx, user.id, id, stage);
        break;
      case 'check': {
        const { job } = await enqueueJob(tx, user.id, 'website_check', { businessIds: owned }, `bulk-check:${owned.slice().sort().join(',').slice(0, 300)}`);
        return { jobId: job.id, count: owned.length };
      }
      case 'analyze': {
        const ai = await isAiConfigured(tx, user.id);
        if (!ai.configured) throw new HttpError(412, 'No AI provider key is configured. Add one in Settings → AI provider.');
        const { job } = await enqueueJob(tx, user.id, 'ai_analysis', { businessIds: owned }, `bulk-ai:${owned.slice().sort().join(',').slice(0, 300)}`);
        return { jobId: job.id, count: owned.length };
      }
    }
    await audit(tx, user.id, `bulk.${action}`, undefined, { count: owned.length, stage, tag });
    return { count: owned.length };
  });
  if ('jobId' in out) kickQueue();
  return out;
}, { limit: 30 });
