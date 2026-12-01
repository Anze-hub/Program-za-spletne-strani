import { z } from 'zod';
import { asUser } from '@/lib/db';
import { HttpError, parseBody, route } from '@/lib/http';
import { styleSchema, uuid } from '@/lib/validation';
import { siteContentSchema } from '@/lib/generator/content';
import { updateGeneratedWebsite } from '@/lib/generator/generate';
import { audit } from '@/lib/audit';

const schema = z.object({
  content: siteContentSchema.optional(),
  style: styleSchema.optional(),
  status: z.enum(['draft', 'saved']).optional(),
});

export const GET = route<{ id: string }>(async ({ user, params }) => {
  const id = uuid.parse(params.id);
  const site = await asUser(user.id, (tx) => tx.one('select * from public.generated_websites where user_id = $1 and id = $2', [user.id, id]));
  if (!site) throw new HttpError(404, 'Generated website not found');
  return { site };
});

export const PATCH = route<{ id: string }>(async ({ req, user, params }) => {
  const id = uuid.parse(params.id);
  const body = await parseBody(req, schema);
  try {
    return await updateGeneratedWebsite(user.id, id, body);
  } catch (e) {
    if (e instanceof Error && /not found/.test(e.message)) throw new HttpError(404, e.message);
    throw e;
  }
});

export const DELETE = route<{ id: string }>(async ({ user, params }) => {
  const id = uuid.parse(params.id);
  return asUser(user.id, async (tx) => {
    const r = await tx.one('delete from public.generated_websites where user_id = $1 and id = $2 returning id', [user.id, id]);
    if (!r) throw new HttpError(404, 'Generated website not found');
    await audit(tx, user.id, 'website.delete', { type: 'generated_website', id });
    return { ok: true };
  });
});
