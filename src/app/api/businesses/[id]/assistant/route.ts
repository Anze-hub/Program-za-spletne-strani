import { z } from 'zod';
import { HttpError, parseBody, route } from '@/lib/http';
import { draftKindSchema, uuid } from '@/lib/validation';
import { generateSalesDraft } from '@/lib/ai/sales';
import { AiNotConfiguredError } from '@/lib/ai/provider';

export const maxDuration = 120;

const schema = z.object({
  kind: draftKindSchema,
  language: z.enum(['sl', 'en']).optional(),
  instructions: z.string().trim().max(500).optional(),
});

/** AI sales assistant: creates a DRAFT for human review. Nothing is ever sent. */
export const POST = route<{ id: string }>(async ({ req, user, params }) => {
  const id = uuid.parse(params.id);
  const body = await parseBody(req, schema);
  try {
    return await generateSalesDraft(user.id, id, body.kind, body);
  } catch (e) {
    if (e instanceof AiNotConfiguredError) throw new HttpError(412, e.message);
    if (e instanceof Error && /API error|not valid JSON/.test(e.message)) throw new HttpError(502, e.message);
    throw e;
  }
}, { limit: 15 });
