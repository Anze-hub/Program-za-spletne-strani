import { z } from 'zod';
import { HttpError, parseBody, route } from '@/lib/http';
import { styleSchema } from '@/lib/validation';
import { generateWebsite } from '@/lib/generator/generate';
import { AiNotConfiguredError } from '@/lib/ai/provider';

export const maxDuration = 120;

const schema = z.object({
  businessId: z.string().uuid(),
  style: styleSchema.optional(),
  mode: z.enum(['auto', 'ai', 'template']).default('auto'),
  language: z.enum(['sl', 'en']).default('sl'),
});

/** GENERATE WEBSITE PREVIEW / Regenerate design: always creates a new stored version. */
export const POST = route(async ({ req, user }) => {
  const body = await parseBody(req, schema);
  try {
    return await generateWebsite(user.id, body.businessId, body);
  } catch (e) {
    if (e instanceof AiNotConfiguredError) throw new HttpError(412, e.message);
    if (e instanceof Error && /requested but no AI provider/.test(e.message)) throw new HttpError(412, e.message);
    if (e instanceof Error && /API error|not valid JSON/.test(e.message)) throw new HttpError(502, e.message);
    if (e instanceof Error && /not found/.test(e.message)) throw new HttpError(404, e.message);
    throw e;
  }
}, { limit: 15 });
