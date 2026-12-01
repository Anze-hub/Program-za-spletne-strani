import { asUser } from '@/lib/db';
import { HttpError, parseBody, route } from '@/lib/http';
import { getBusiness, recomputeScore } from '@/lib/businesses';
import { businessEditSchema, uuid } from '@/lib/validation';
import { normalizeName, normalizeWebsite, dedupeKey, isSocialDomain } from '@/lib/normalize';
import { regionForMunicipality } from '@/lib/slovenia';
import { audit } from '@/lib/audit';

type P = { id: string };

export const GET = route<P>(async ({ user, params }) => {
  const id = uuid.parse(params.id);
  const b = await asUser(user.id, (tx) => getBusiness(tx, user.id, id));
  if (!b) throw new HttpError(404, 'Business not found');
  return { business: b };
});

export const PATCH = route<P>(async ({ req, user, params }) => {
  const id = uuid.parse(params.id);
  const body = await parseBody(req, businessEditSchema);
  return asUser(user.id, async (tx) => {
    const existing = await getBusiness(tx, user.id, id);
    if (!existing) throw new HttpError(404, 'Business not found');
    let website = normalizeWebsite(body.website_url);
    let social = body.social_url;
    if (website && isSocialDomain(website.domain)) {
      social = social ?? website.url;
      website = null;
    }
    if (body.website_url && !website && !social) throw new HttpError(400, 'Website URL is not a valid http(s) address.');
    const websiteChanged = (website?.url ?? null) !== (existing.website_url ?? null);
    const key = dedupeKey({ registration_number: body.registration_number, name: body.name, municipality: body.municipality, city: body.city });
    const clash = await tx.one('select id from public.businesses where user_id = $1 and dedupe_key = $2 and id <> $3', [user.id, key, id]);
    if (clash) throw new HttpError(409, 'Another business with the same registration number or name and municipality already exists.');
    await tx.query(
      `update public.businesses set name=$3, normalized_name=$4, registration_number=$5, tax_number=$6, industry=$7, industry_code=$8,
         activity_description=$9, address=$10, postal_code=$11, city=$12, municipality=$13, region=$14, phone=$15, email=$16,
         website_url=$17, website_domain=$18, social_url=$19, dedupe_key=$20,
         website_source = case when $21 then 'Entered manually' else website_source end,
         website_status = case when $21 then 'NEEDS_MANUAL_REVIEW' else website_status end
       where user_id=$1 and id=$2`,
      [
        user.id, id, body.name, normalizeName(body.name), body.registration_number, body.tax_number, body.industry, body.industry_code,
        body.activity_description, body.address, body.postal_code, body.city, body.municipality,
        body.region ?? regionForMunicipality(body.municipality), body.phone, body.email, website?.url ?? null, website?.domain ?? null,
        social, key, websiteChanged,
      ],
    );
    await recomputeScore(tx, user.id, id);
    await audit(tx, user.id, 'business.update', { type: 'business', id }, { websiteChanged });
    return { ok: true, websiteChanged };
  });
}, { limit: 60 });

export const DELETE = route<P>(async ({ user, params }) => {
  const id = uuid.parse(params.id);
  return asUser(user.id, async (tx) => {
    const r = await tx.one<{ name: string }>('delete from public.businesses where user_id = $1 and id = $2 returning name', [user.id, id]);
    if (!r) throw new HttpError(404, 'Business not found');
    await audit(tx, user.id, 'business.delete', { type: 'business', id }, { name: r.name });
    return { ok: true };
  });
}, { limit: 60 });
