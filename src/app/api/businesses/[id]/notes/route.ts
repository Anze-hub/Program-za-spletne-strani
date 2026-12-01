import { z } from 'zod';
import { asUser } from '@/lib/db';
import { HttpError, parseBody, route } from '@/lib/http';
import { uuid } from '@/lib/validation';
import { audit } from '@/lib/audit';

const schema = z.object({ body: z.string().trim().min(1).max(5000), title: z.string().trim().max(200).optional() });

export const POST = route<{ id: string }>(async ({ req, user, params }) => {
  const id = uuid.parse(params.id);
  const { body, title } = await parseBody(req, schema);
  return asUser(user.id, async (tx) => {
    const b = await tx.one('select id from public.businesses where user_id = $1 and id = $2', [user.id, id]);
    if (!b) throw new HttpError(404, 'Business not found');
    const row = await tx.one<{ id: string }>(
      `insert into public.sales_notes (user_id, business_id, kind, title, body) values ($1, $2, 'note', $3, $4) returning id`,
      [user.id, id, title ?? null, body],
    );
    await audit(tx, user.id, 'note.create', { type: 'sales_note', id: row!.id });
    return { id: row!.id };
  });
}, { limit: 60 });
