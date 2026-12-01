import 'server-only';
import { z } from 'zod';
import { asUser } from '../db';
import { advanceStage, getBusiness } from '../businesses';
import { getSettings } from '../settings';
import { getAiClient, isAiConfigured } from '../ai/provider';
import { industryLabel } from '../slovenia';
import type { SiteStyle } from '../constants';
import { audit } from '../audit';
import { ph, siteContentSchema, templateContent, verifiedContact, type SiteContent } from './content';
import { renderSite } from './render';

const aiContentSchema = z.object({
  tagline: z.string().max(300),
  heroTitle: z.string().max(200),
  heroSubtitle: z.string().max(500),
  aboutTitle: z.string().max(120).catch('About us'),
  about: z.string().max(3000),
  servicesTitle: z.string().max(120).catch('Services'),
  services: z.array(z.object({ title: z.string().max(150), description: z.string().max(600) })).max(8),
  contactTitle: z.string().max(120).catch('Contact'),
  contactIntro: z.string().max(600),
  ctaLabel: z.string().max(60).catch('Contact us'),
});

const SYSTEM = `You write website copy for small Slovenian businesses.
Strict rules:
- Use only the verified facts given. Do NOT invent addresses, phone numbers, emails, opening hours, prices, years of experience, certifications, qualifications, awards, team members, testimonials or specific services.
- Where specific information is missing, insert a placeholder in double square brackets, e.g. [[Years of experience]], [[Service 1]], [[Short description of the team]].
- Services: use verified services as-is. If none are verified, return 3 generic placeholders like {"title":"[[Service 1]]","description":"[[Description of service 1]]"}.
- Keep copy warm, professional and concise. Write in the requested language.`;

function slovenianOrEnglish(lang: string) {
  return lang === 'en' ? 'English' : 'Slovenian';
}

export async function generateWebsite(
  userId: string,
  businessId: string,
  opts: { style?: SiteStyle; mode?: 'auto' | 'ai' | 'template'; variant?: number; language?: 'sl' | 'en' },
) {
  const ctx = await asUser(userId, async (tx) => {
    const b = await getBusiness(tx, userId, businessId);
    if (!b) throw new Error('Business not found');
    const settings = await getSettings(tx, userId);
    const ai = await isAiConfigured(tx, userId);
    const analysis = await tx.one<{ services: Array<{ name: string; basis: string }>; recommended_website_type: string | null }>(
      'select services, recommended_website_type from public.ai_analyses where user_id = $1 and business_id = $2 order by created_at desc limit 1',
      [userId, businessId],
    );
    const prev = await tx.one<{ n: number }>('select count(*)::int as n from public.generated_websites where user_id = $1 and business_id = $2', [userId, businessId]);
    const client = (opts.mode === 'ai' || (opts.mode !== 'template' && settings.generator.useAi)) && ai.configured ? await getAiClient(tx, userId) : null;
    return { b, settings, analysis, client, aiConfigured: ai.configured, count: prev?.n ?? 0 };
  });

  if (opts.mode === 'ai' && !ctx.client) throw new Error('AI generation was requested but no AI provider key is configured. Add one in Settings or use template mode.');

  const style: SiteStyle = opts.style ?? ctx.settings.generator.defaultStyle;
  const variant = opts.variant ?? ctx.count;
  const b = ctx.b;
  // Only services explicitly marked "verified" by the analysis (grounded in the record or website text) are used.
  const verifiedServices = (ctx.analysis?.services ?? []).filter((s) => s.basis === 'verified').map((s) => s.name);

  let content: SiteContent = templateContent(b, verifiedServices);
  let generator: 'ai' | 'template' = 'template';

  if (ctx.client) {
    const facts = {
      name: b.name,
      industry: b.industry ? industryLabel(b.industry) : null,
      registered_activity: b.activity_description,
      municipality: b.municipality,
      city: b.city,
      verified_services: verifiedServices,
      recommended_website_type: ctx.analysis?.recommended_website_type ?? null,
      style,
    };
    const prompt = `Verified facts:\n${JSON.stringify(facts, null, 2)}\n\nWrite website copy in ${slovenianOrEnglish(opts.language ?? 'sl')} for a "${style}" style site (variation #${variant + 1}, make it different from earlier variations).
Return JSON: {"tagline","heroTitle","heroSubtitle","aboutTitle","about","servicesTitle","services":[{"title","description"}],"contactTitle","contactIntro","ctaLabel"}`;
    const { data } = await ctx.client.json(SYSTEM, prompt, { maxTokens: 2000, temperature: 0.8 });
    const ai = aiContentSchema.parse(data);
    content = {
      businessName: b.name,
      ...ai,
      services: ai.services.length ? ai.services : content.services,
      // contact details never come from the model
      contact: verifiedContact(b),
      footerNote: `© ${new Date().getFullYear()} ${b.name}`,
    };
    generator = 'ai';
  }

  const parsed = siteContentSchema.parse(content);
  const html = renderSite(parsed, style, variant);

  return asUser(userId, async (tx) => {
    const row = await tx.one<{ id: string }>(
      `insert into public.generated_websites (user_id, business_id, style, variant, title, content, html, generator, provider, model)
       values ($1,$2,$3,$4,$5,$6::jsonb,$7,$8,$9,$10) returning id`,
      [userId, businessId, style, variant, `${b.name} — ${style}`, JSON.stringify(parsed), html, generator, ctx.client?.provider ?? null, ctx.client?.model ?? null],
    );
    await advanceStage(tx, userId, businessId, 'preview_created');
    await audit(tx, userId, 'website.generate', { type: 'generated_website', id: row!.id }, { style, generator });
    return { id: row!.id, generator, aiConfigured: ctx.aiConfigured };
  });
}

export async function updateGeneratedWebsite(userId: string, id: string, patch: { content?: SiteContent; style?: SiteStyle; status?: 'draft' | 'saved' }) {
  return asUser(userId, async (tx) => {
    const row = await tx.one<{ content: SiteContent; style: SiteStyle; variant: number; business_id: string }>(
      'select content, style, variant, business_id from public.generated_websites where user_id = $1 and id = $2',
      [userId, id],
    );
    if (!row) throw new Error('Generated website not found');
    const b = await getBusiness(tx, userId, row.business_id);
    const content = siteContentSchema.parse(patch.content ?? row.content);
    // Contact fields stay bound to the verified record unless the user explicitly edits them.
    const style = patch.style ?? row.style;
    const html = renderSite(content, style, row.variant);
    await tx.query(
      `update public.generated_websites set content = $3::jsonb, style = $4, html = $5, status = coalesce($6, status), title = $7 where user_id = $1 and id = $2`,
      [userId, id, JSON.stringify(content), style, html, patch.status ?? null, `${b?.name ?? content.businessName} — ${style}`],
    );
    await audit(tx, userId, patch.status === 'saved' ? 'website.save' : 'website.edit', { type: 'generated_website', id });
    return { ok: true };
  });
}

export { ph };
