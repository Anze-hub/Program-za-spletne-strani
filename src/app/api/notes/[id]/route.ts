import { z } from 'zod';
import { asUser } from '@/lib/db';
import { HttpError, parseBody, route } from '@/lib/http';
import { uuid } from '@/lib/validation';
import { audit } from '@/lib/audit';

const schema = z.object({
  title: z.string().trim().max(200).optional(),
  body: z.string().trim().min(1).max(8000).optional(),
  draft_status: z.enum(['draft', 'approved', 'archived']).optional(),
});

export const PATCH = route<{ id: string }>(async ({ req, user, params }) => {
  const id = uuid.parse(params.id);
  const body = await parseBody(req, schema);
  return asUser(user.id, async (tx) => {
    const row = await tx.one<{ kind: string }>('select kind from public.sales_notes where user_id = $1 and id = $2', [user.id, id]);
    if (!row) throw new HttpError(404, 'Note not found');
    if (row.kind === 'stage_change') throw new HttpError(400, 'Sales history entries cannot be edited.');
    if (body.draft_status && row.kind === 'note') throw new HttpError(400, 'Only drafts have an approval status.');
    await tx.query(
      `update public.sales_notes set title = coalesce($3, title), body = coalesce($4, body), draft_status = coalesce($5, draft_status) where user_id = $1 and id = $2`,
      [user.id, id, body.title ?? null, body.body ?? null, body.draft_status ?? null],
    );
    await audit(tx, user.id, body.draft_status === 'approved' ? 'draft.approve' : 'note.update', { type: 'sales_note', id });
    return { ok: true };
  });
});

export const DELETE = route<{ id: string }>(async ({ user, params }) => {
  const id = uuid.parse(params.id);
  return asUser(user.id, async (tx) => {
    const r = await tx.one("delete from public.sales_notes where user_id = $1 and id = $2 and kind <> 'stage_change' returning id", [user.id, id]);
    if (!r) throw new HttpError(404, 'Note not found');
    await audit(tx, user.id, 'note.delete', { type: 'sales_note', id });
    return { ok: true };
  });
});
