import 'server-only';
import { z } from 'zod';
import { asUser } from '../db';
import { advanceStage, getBusiness, latestCheck, recomputeScore } from '../businesses';
import { industryLabel, INDUSTRIES } from '../slovenia';
import { WEBSITE_STATUS_LABEL } from '../constants';
import { getAiClient } from './provider';
import { audit } from '../audit';

const listOfStrings = z.array(z.string().max(500)).max(15).catch([]);

const analysisSchema = z.object({
  industry: z.string().max(60).nullable().catch(null),
  services: z
    .array(z.object({ name: z.string().max(200), basis: z.enum(['verified', 'inferred']).catch('inferred') }))
    .max(15)
    .catch([]),
  website_benefit: z.string().max(1500).catch(''),
  recommended_website_type: z.string().max(300).catch(''),
  recommended_features: listOfStrings,
  problems_solved: listOfStrings,
  suggested_improvements: listOfStrings,
  verified_facts: listOfStrings,
  assumptions: listOfStrings,
  confidence: z.number().min(0).max(1).catch(0.5),
  score_adjustment: z.number().min(-10).max(10).catch(0),
  score_adjustment_reason: z.string().max(500).catch(''),
});

export type AiAnalysisResult = z.infer<typeof analysisSchema>;

const SYSTEM = `You are a careful business analyst for a web design agency in Slovenia.
You assess whether a local business would benefit from a new or improved website.
Rules:
- Use ONLY the facts provided. Never invent addresses, phone numbers, opening hours, prices, qualifications, awards, years in business or services.
- Anything you infer (e.g. likely services from the industry) must be marked as inferred and listed under "assumptions".
- "verified_facts" may only restate facts present in the input.
- Be concise and practical. Write in English.`;

export function buildAnalysisPrompt(b: any, check: any, score: { score: number; factors: any[] } | null) {
  const facts = {
    name: b.name,
    legal_form: b.legal_form,
    registration_number: b.registration_number,
    industry_classification: b.industry ? industryLabel(b.industry) : null,
    industry_code_skd: b.industry_code,
    registered_activity: b.activity_description,
    address: b.address,
    postal_code: b.postal_code,
    city: b.city,
    municipality: b.municipality,
    region: b.region,
    phone_on_record: Boolean(b.phone),
    email_on_record: Boolean(b.email),
    social_profile: b.social_url,
    data_source: b.source_type,
    website: {
      status: WEBSITE_STATUS_LABEL[b.website_status as keyof typeof WEBSITE_STATUS_LABEL],
      url: b.website_url,
      detection_confidence: b.website_confidence,
      last_check: check
        ? {
            http_status: check.http_status,
            https: check.https,
            outdated_score: check.outdated_score,
            signals: (check.outdated_signals ?? []).map((s: any) => `${s.label}: ${s.evidence}`),
            mobile: check.mobile,
            contact_visible: check.contact?.visible ?? null,
            page_title: check.analysis?.title ?? null,
            meta_description: check.analysis?.metaDescription ?? null,
            text_sample: check.analysis?.textSample ?? null,
            summary: check.analysis?.summary ?? null,
          }
        : 'not checked yet',
    },
    rule_based_lead_score: score,
  };
  const industries = INDUSTRIES.map((i) => i.key).join(', ');
  return `Business facts (verified, from the data source and our website check):
${JSON.stringify(facts, null, 2)}

Return JSON with exactly these keys:
{
  "industry": one of [${industries}] or null if unclear,
  "services": [{"name": string, "basis": "verified" | "inferred"}]  // "verified" only if stated in the facts (e.g. registered activity or website text)
  "website_benefit": string  // whether and why a (new) website would benefit this business
  "recommended_website_type": string  // e.g. "One-page site with booking", "Multi-page portfolio site"
  "recommended_features": string[]
  "problems_solved": string[]  // problems a new website would solve for this business
  "suggested_improvements": string[]  // concrete improvements vs. the current online presence
  "verified_facts": string[]  // facts you relied on, restated from the input
  "assumptions": string[]  // everything you inferred
  "confidence": number 0..1  // your confidence in this assessment given the available data
  "score_adjustment": integer -10..10  // optional adjustment to the rule-based score, 0 if none
  "score_adjustment_reason": string
}`;
}

/** Runs the AI analysis for one business. Network calls happen outside of DB transactions. */
export async function analyzeBusiness(userId: string, businessId: string) {
  const { b, check, client, score } = await asUser(userId, async (tx) => {
    const b = await getBusiness(tx, userId, businessId);
    if (!b) throw new Error('Business not found');
    const check = await latestCheck(tx, userId, businessId);
    const client = await getAiClient(tx, userId);
    const lead = await tx.one<{ score: number | null; score_breakdown: any[] }>('select score, score_breakdown from public.leads where business_id = $1', [businessId]);
    return { b, check, client, score: lead?.score != null ? { score: lead.score, factors: lead.score_breakdown } : null };
  });

  const { data, raw } = await client.json(SYSTEM, buildAnalysisPrompt(b, check, score), { maxTokens: 2500, temperature: 0.3 });
  const result = analysisSchema.parse(data);
  const industry = result.industry && INDUSTRIES.some((i) => i.key === result.industry) ? result.industry : null;

  return asUser(userId, async (tx) => {
    const row = await tx.one<{ id: string }>(
      `insert into public.ai_analyses (user_id, business_id, provider, model, industry, services, website_benefit, recommended_website_type,
         recommended_features, problems_solved, suggested_improvements, verified_facts, assumptions, confidence, score_adjustment,
         score_adjustment_reason, raw_response)
       values ($1,$2,$3,$4,$5,$6::jsonb,$7,$8,$9::jsonb,$10::jsonb,$11::jsonb,$12::jsonb,$13::jsonb,$14,$15,$16,$17::jsonb) returning id`,
      [
        userId, businessId, client.provider, client.model, industry, JSON.stringify(result.services), result.website_benefit,
        result.recommended_website_type, JSON.stringify(result.recommended_features), JSON.stringify(result.problems_solved),
        JSON.stringify(result.suggested_improvements), JSON.stringify(result.verified_facts), JSON.stringify(result.assumptions),
        result.confidence, Math.round(result.score_adjustment), result.score_adjustment_reason, JSON.stringify({ text: raw.slice(0, 20000) }),
      ],
    );
    // Only fill the industry if the record had none; never overwrite verified classification.
    if (!b.industry && industry) await tx.query('update public.businesses set industry = $3 where user_id = $1 and id = $2', [userId, businessId, industry]);
    const scored = await recomputeScore(tx, userId, businessId);
    await tx.query('update public.ai_analyses set lead_score = $2, score_breakdown = $3::jsonb where id = $1', [row!.id, scored?.score ?? null, JSON.stringify(scored?.factors ?? [])]);
    await tx.query('update public.leads set last_analyzed_at = now() where user_id = $1 and business_id = $2', [userId, businessId]);
    await advanceStage(tx, userId, businessId, 'analyzed');
    await audit(tx, userId, 'ai.analyze', { type: 'business', id: businessId }, { provider: client.provider, model: client.model });
    return { id: row!.id, score: scored?.score ?? null };
  });
}
