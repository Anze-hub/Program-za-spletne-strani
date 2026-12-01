import { z } from 'zod';
import { asUser } from '@/lib/db';
import { parseBody, route } from '@/lib/http';

const schema = z.object({ action: z.literal('mark_all_read') });

export const POST = route(async ({ req, user }) => {
  await parseBody(req, schema);
  await asUser(user.id, (tx) => tx.query('update public.notifications set read_at = now() where user_id = $1 and read_at is null', [user.id]));
  return { ok: true };
});
