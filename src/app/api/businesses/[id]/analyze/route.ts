import { HttpError, route } from '@/lib/http';
import { uuid } from '@/lib/validation';
import { analyzeBusiness } from '@/lib/ai/analysis';
import { AiNotConfiguredError } from '@/lib/ai/provider';

export const maxDuration = 120;

/** ANALYZE WITH AI: runs synchronously so the user sees the result immediately. */
export const POST = route<{ id: string }>(async ({ user, params }) => {
  const id = uuid.parse(params.id);
  try {
    return await analyzeBusiness(user.id, id);
  } catch (e) {
    if (e instanceof AiNotConfiguredError) throw new HttpError(412, e.message);
    if (e instanceof Error && /API error|not valid JSON/.test(e.message)) throw new HttpError(502, e.message);
    throw e;
  }
}, { limit: 10 });
