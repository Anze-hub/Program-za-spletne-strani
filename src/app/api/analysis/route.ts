import { z } from 'zod';
import { asUser } from '@/lib/db';
import { HttpError, parseBody, route } from '@/lib/http';
import { enqueueJob, kickQueue } from '@/lib/jobs/queue';
import { isAiConfigured } from '@/lib/ai/provider';
import { WEBSITE_STATUSES } from '@/lib/constants';
import { audit } from '@/lib/audit';

const schema = z.object({
  minScore: z.number().int().min(0).max(100).optional(),
  status: z.enum(WEBSITE_STATUSES).optional(),
  municipality: z.string().trim().max(120).optional(),
  industry: z.string().trim().max(50).optional(),
  onlyUnanalyzed: z.boolean().default(true),
  limit: z.number().int().min(1).max(500).default(25),
});

/** Queue AI analysis for a batch of leads (background job with progress and retries). */
export const POST = route(async ({ req, user }) => {
  const body = await parseBody(req, schema);
  const out = await asUser(user.id, async (tx) => {
    const ai = await isAiConfigured(tx, user.id);
    if (!ai.configured) throw new HttpError(412, 'No AI provider key is configured. Add one in Settings → AI provider.');
    const filters = { minScore: body.minScore, status: body.status, municipality: body.municipality, industry: body.industry };
    const { job, created } = await enqueueJob(tx, user.id, 'ai_analysis', { filters, onlyUnanalyzed: body.onlyUnanalyzed, limit: body.limit }, `ai-batch:${JSON.stringify(filters)}`);
    await audit(tx, user.id, 'ai.batch', { type: 'discovery_job', id: job.id }, filters);
    return { jobId: job.id, created };
  });
  kickQueue();
  return out;
}, { limit: 10 });
