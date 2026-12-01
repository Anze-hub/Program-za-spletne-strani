import 'server-only';
import { z } from 'zod';
import { asUser } from '../db';
import { getBusiness, latestCheck } from '../businesses';
import { getSettings, type Settings } from '../settings';
import { getAiClient } from './provider';
import { industryLabel } from '../slovenia';
import { WEBSITE_STATUS_LABEL, type DraftKind, DRAFT_KIND_LABEL } from '../constants';
import { audit } from '../audit';

/**
 * AI sales assistant. Produces drafts only: nothing is ever sent automatically.
 * Every draft is stored with draft_status = 'draft' and must be reviewed by a human.
 */
const SYSTEM = `You are a sales assistant for a small web design studio in Slovenia.
You prepare DRAFTS that a human will review before anything is sent.
Rules:
- Use only the facts provided. Never invent facts about the business (no made-up services, prices they charge, history, awards).
- Be honest about what was observed (e.g. "we could not find a website" rather than "you have no website").
- Respect Slovenian/EU marketing rules (ZEKom-2, GDPR): messages must be personal, relevant, identify the sender with [[Your name]] / [[Your company]] placeholders, and offer an easy opt-out.
- Do not use pressure tactics or false urgency.`;

const draftSchema = z.object({ title: z.string().max(200), body: z.string().max(8000) });

export interface PriceEstimate {
  currency: string;
  oneTime: number;
  monthly: number;
  lines: Array<{ label: string; amount: number }>;
  scope: string;
}

/** Rule-based pricing estimate from the configured price list (transparent and reproducible). */
export function estimatePrice(settings: Settings, opts: { pages: number; booking: boolean; multilingual: boolean; ecommerce: boolean }): PriceEstimate {
  const p = settings.pricing;
  const lines = [{ label: 'Base website (design, setup, hosting setup)', amount: p.basePrice }];
  const extraPages = Math.max(0, opts.pages - 1);
  if (extraPages) lines.push({ label: `${extraPages} additional page(s)`, amount: extraPages * p.perPage });
  if (opts.booking) lines.push({ label: 'Online booking / reservation form', amount: p.bookingFeature });
  if (opts.multilingual) lines.push({ label: 'Second language', amount: p.multilingual });
  if (opts.ecommerce) lines.push({ label: 'Online shop', amount: p.ecommerce });
  const scope = [`${opts.pages} page(s)`, opts.booking && 'booking', opts.multilingual && 'multilingual', opts.ecommerce && 'e-commerce'].filter(Boolean).join(', ');
  return { currency: p.currency, oneTime: lines.reduce((s, l) => s + l.amount, 0), monthly: p.monthlyMaintenance, lines, scope };
}

export function suggestScope(industry: string | null, recommendedType: string | null) {
  const t = `${industry ?? ''} ${recommendedType ?? ''}`.toLowerCase();
  return {
    pages: /multi|portfolio|catalog/.test(t) ? 5 : 3,
    booking: /book|reserv|rezerv|dentist|hair|beauty|hotel|restaurant/.test(t),
    multilingual: /hotel|tourism|turiz/.test(t),
    ecommerce: /shop|e-?commerce|trgovin/.test(t) && /online shop|e-?commerce/.test(t),
  };
}

export async function generateSalesDraft(userId: string, businessId: string, kind: DraftKind, opts: { language?: 'sl' | 'en'; instructions?: string } = {}) {
  const ctx = await asUser(userId, async (tx) => {
    const b = await getBusiness(tx, userId, businessId);
    if (!b) throw new Error('Business not found');
    const check = await latestCheck(tx, userId, businessId);
    const analysis = await tx.one<any>('select * from public.ai_analyses where user_id = $1 and business_id = $2 order by created_at desc limit 1', [userId, businessId]);
    const site = await tx.one<any>("select id, style, content from public.generated_websites where user_id = $1 and business_id = $2 order by (status = 'saved') desc, created_at desc limit 1", [userId, businessId]);
    const lead = await tx.one<any>('select score, score_breakdown from public.leads where business_id = $1', [businessId]);
    const settings = await getSettings(tx, userId);
    const client = kind === 'pricing' ? null : await getAiClient(tx, userId);
    return { b, check, analysis, site, lead, settings, client };
  });

  const { b, check, analysis, site, lead, settings, client } = ctx;
  const scope = suggestScope(b.industry ? industryLabel(b.industry) : null, analysis?.recommended_website_type ?? null);
  const price = estimatePrice(settings, scope);

  let title: string;
  let body: string;
  let metadata: Record<string, unknown> = {};

  if (kind === 'pricing') {
    title = `Pricing estimate for ${b.name}`;
    body = [
      `Suggested scope: ${price.scope}${analysis?.recommended_website_type ? ` (AI recommendation: ${analysis.recommended_website_type})` : ''}.`,
      '',
      ...price.lines.map((l) => `• ${l.label}: ${l.amount.toLocaleString('sl-SI')} ${price.currency}`),
      '',
      `One-time total: ${price.oneTime.toLocaleString('sl-SI')} ${price.currency}`,
      `Optional maintenance: ${price.monthly} ${price.currency}/month`,
      '',
      'Calculated from your price list in Settings → Pricing. Adjust before quoting.',
    ].join('\n');
    metadata = { estimate: price, generator: 'rules' };
  } else {
    const facts = {
      business: { name: b.name, industry: b.industry ? industryLabel(b.industry) : null, municipality: b.municipality, activity: b.activity_description },
      website: { status: WEBSITE_STATUS_LABEL[b.website_status], url: b.website_url, findings: (check?.outdated_signals ?? []).map((s: any) => s.label), contact_visible: check?.contact?.visible ?? null, mobile_issues: check?.mobile?.poorMobile ?? null },
      lead_score: lead?.score ?? null,
      score_reasons: (lead?.score_breakdown ?? []).filter((f: any) => f.points > 0).map((f: any) => f.label),
      ai_analysis: analysis ? { benefit: analysis.website_benefit, recommended_type: analysis.recommended_website_type, features: analysis.recommended_features, improvements: analysis.suggested_improvements } : null,
      preview: site ? { style: site.style, headline: site.content?.heroTitle, sections: ['Home', 'About', 'Services', 'Contact'] } : null,
      price_estimate: { one_time: price.oneTime, monthly: price.monthly, currency: price.currency, scope: price.scope },
    };
    const tasks: Record<Exclude<DraftKind, 'pricing'>, string> = {
      proposal: 'Write a short, personalized business proposal (max ~350 words) for redesigning/creating their website. Include: what we observed, what we propose, what is included, the price estimate, next steps. Use [[Your name]], [[Your company]], [[Your phone]] placeholders for the sender.',
      message: 'Write a short first-contact message (max ~120 words) suitable for email. Personal, relevant, no pressure. Mention one concrete observation, offer to show the free preview, include a one-line opt-out ("If you are not interested, just reply and I will not contact you again."). Use [[Your name]] and [[Your company]].',
      improvements: 'Write a clear list of concrete website improvement suggestions for this business, ordered by impact, each with one sentence of reasoning based on the findings.',
      preview_description: 'Write a short description (max ~100 words) of the generated website preview that could accompany the preview link.',
    };
    const lang = opts.language === 'en' ? 'English' : 'Slovenian';
    const prompt = `Facts:\n${JSON.stringify(facts, null, 2)}\n\nTask: ${tasks[kind as Exclude<DraftKind, 'pricing'>]}\nLanguage: ${lang}.${opts.instructions ? `\nAdditional instructions from the user: ${opts.instructions.slice(0, 500)}` : ''}\nReturn JSON: {"title": string, "body": string}`;
    const { data } = await client!.json(SYSTEM, prompt, { maxTokens: 1800, temperature: 0.6 });
    const d = draftSchema.parse(data);
    title = d.title;
    body = d.body;
    metadata = { provider: client!.provider, model: client!.model, generator: 'ai', language: opts.language ?? 'sl' };
  }

  return asUser(userId, async (tx) => {
    const row = await tx.one<{ id: string }>(
      `insert into public.sales_notes (user_id, business_id, kind, title, body, metadata, draft_status) values ($1,$2,$3,$4,$5,$6::jsonb,'draft') returning id`,
      [userId, businessId, kind, title || DRAFT_KIND_LABEL[kind], body, JSON.stringify(metadata)],
    );
    await audit(tx, userId, 'assistant.draft', { type: 'sales_note', id: row!.id }, { kind });
    return { id: row!.id };
  });
}
