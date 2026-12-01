import { asUser } from '@/lib/db';
import { HttpError, parseBody, route } from '@/lib/http';
import { leadPatchSchema, uuid } from '@/lib/validation';
import { ensureLead, recomputeScore, setStage } from '@/lib/businesses';
import { audit } from '@/lib/audit';

/** Update sales state: stage, deal value, favorite, tags, or a manual website status decision. */
export const PATCH = route<{ id: string }>(async ({ req, user, params }) => {
  const id = uuid.parse(params.id);
  const body = await parseBody(req, leadPatchSchema);
  return asUser(user.id, async (tx) => {
    const b = await tx.one('select id from public.businesses where user_id = $1 and id = $2', [user.id, id]);
    if (!b) throw new HttpError(404, 'Business not found');
    await ensureLead(tx, user.id, id);
    if (body.stage) await setStage(tx, user.id, id, body.stage);
    if (body.deal_value !== undefined) await tx.query('update public.leads set deal_value = $3 where user_id = $1 and business_id = $2', [user.id, id, body.deal_value]);
    if (body.is_favorite !== undefined) await tx.query('update public.leads set is_favorite = $3 where user_id = $1 and business_id = $2', [user.id, id, body.is_favorite]);
    if (body.tags) {
      const tags = Array.from(new Set(body.tags.map((t) => t.toLowerCase())));
      await tx.query('update public.leads set tags = $3::text[] where user_id = $1 and business_id = $2', [user.id, id, tags]);
    }
    if (body.website_status) {
      // a human decision after manual review
      await tx.query(
        `update public.businesses set website_status = $3, website_confidence = 1, website_source = coalesce(website_source, 'Manual review'), website_last_checked_at = now() where user_id = $1 and id = $2`,
        [user.id, id, body.website_status],
      );
      await tx.query(
        `insert into public.website_checks (user_id, business_id, url, detection_source, status, confidence, analysis)
         select $1, $2, website_url, 'Manual review', $3, 1, $4::jsonb from public.businesses where id = $2`,
        [user.id, id, body.website_status, JSON.stringify({ summary: 'Status set manually after human review.' })],
      );
      await recomputeScore(tx, user.id, id);
    }
    await audit(tx, user.id, 'lead.update', { type: 'business', id }, body as Record<string, unknown>);
    return { ok: true };
  });
}, { limit: 120 });
