import 'server-only';
import type { Tx } from './db';
import type { WebsiteStatus, Stage } from './constants';
import { computeLeadScore, type ScoreFactor } from './scoring';
import type { CheckResult } from './scanner/detect';

export interface BusinessRow {
  id: string;
  user_id: string;
  name: string;
  normalized_name: string;
  registration_number: string | null;
  tax_number: string | null;
  legal_form: string | null;
  industry: string | null;
  industry_code: string | null;
  activity_description: string | null;
  address: string | null;
  postal_code: string | null;
  city: string | null;
  municipality: string | null;
  region: string | null;
  latitude: number | null;
  longitude: number | null;
  phone: string | null;
  email: string | null;
  website_url: string | null;
  website_domain: string | null;
  website_status: WebsiteStatus;
  website_source: string | null;
  website_confidence: number | null;
  website_last_checked_at: Date | null;
  social_url: string | null;
  source_type: string;
  source_ref: string | null;
  source_retrieved_at: Date;
  source_license: string | null;
  created_at: Date;
  updated_at: Date;
}

export interface LeadRow {
  id: string;
  business_id: string;
  stage: Stage;
  score: number | null;
  score_breakdown: ScoreFactor[];
  score_updated_at: Date | null;
  deal_value: number | null;
  is_favorite: boolean;
  tags: string[];
  last_analyzed_at: Date | null;
  stage_changed_at: Date;
}

export type BusinessWithLead = BusinessRow & {
  lead_id: string | null;
  stage: Stage | null;
  score: number | null;
  deal_value: number | null;
  is_favorite: boolean | null;
  tags: string[] | null;
  last_analyzed_at: Date | null;
};

export const BUSINESS_SELECT = `
  b.*, b.website_confidence::float8 as website_confidence,
  l.id as lead_id, l.stage, l.score, l.deal_value::float8 as deal_value, l.is_favorite, l.tags, l.last_analyzed_at`;

export interface BusinessFilters {
  q?: string;
  region?: string;
  municipality?: string;
  industry?: string;
  status?: string;
  minScore?: number;
  maxScore?: number;
  stage?: string;
  favorite?: boolean;
  tag?: string;
  sort?: string;
  dir?: 'asc' | 'desc';
  page?: number;
  pageSize?: number;
}

const SORTS: Record<string, string> = {
  name: 'b.name',
  score: 'l.score',
  created: 'b.created_at',
  checked: 'b.website_last_checked_at',
  analyzed: 'l.last_analyzed_at',
  municipality: 'b.municipality',
  industry: 'b.industry',
  status: 'b.website_status',
  stage: 'l.stage',
};

export function buildWhere(userId: string, f: BusinessFilters): { where: string; params: unknown[] } {
  const params: unknown[] = [userId];
  const conds = ['b.user_id = $1'];
  const p = (v: unknown) => {
    params.push(v);
    return `$${params.length}`;
  };
  if (f.q) conds.push(`(b.name ilike ${p(`%${f.q}%`)} or b.normalized_name ilike ${p(`%${f.q.toLowerCase()}%`)} or b.website_domain ilike ${p(`%${f.q}%`)} or b.registration_number = ${p(f.q)})`);
  if (f.region) conds.push(`b.region = ${p(f.region)}`);
  if (f.municipality) conds.push(`b.municipality ilike ${p(f.municipality)}`);
  if (f.industry) conds.push(`b.industry = ${p(f.industry)}`);
  if (f.status) conds.push(`b.website_status = ${p(f.status)}`);
  if (f.minScore != null) conds.push(`l.score >= ${p(f.minScore)}`);
  if (f.maxScore != null) conds.push(`l.score <= ${p(f.maxScore)}`);
  if (f.stage) conds.push(`l.stage = ${p(f.stage)}`);
  if (f.favorite) conds.push('l.is_favorite = true');
  if (f.tag) conds.push(`${p(f.tag)} = any(l.tags)`);
  return { where: conds.join(' and '), params };
}

export async function listBusinesses(tx: Tx, userId: string, f: BusinessFilters) {
  const { where, params } = buildWhere(userId, f);
  const sortCol = SORTS[f.sort ?? 'created'] ?? SORTS.created;
  const dir = f.dir === 'asc' ? 'asc' : 'desc';
  const pageSize = Math.min(Math.max(f.pageSize ?? 25, 1), 200);
  const page = Math.max(f.page ?? 1, 1);
  const rows = await tx.query<BusinessWithLead>(
    `select ${BUSINESS_SELECT} from public.businesses b left join public.leads l on l.business_id = b.id
     where ${where} order by ${sortCol} ${dir} nulls last, b.id limit ${pageSize} offset ${(page - 1) * pageSize}`,
    params,
  );
  const total = await tx.one<{ n: number }>(
    `select count(*)::int as n from public.businesses b left join public.leads l on l.business_id = b.id where ${where}`,
    params,
  );
  return { rows, total: total?.n ?? 0, page, pageSize };
}

export async function getBusiness(tx: Tx, userId: string, id: string) {
  return tx.one<BusinessWithLead>(
    `select ${BUSINESS_SELECT} from public.businesses b left join public.leads l on l.business_id = b.id where b.user_id = $1 and b.id = $2`,
    [userId, id],
  );
}

export async function ensureLead(tx: Tx, userId: string, businessId: string) {
  await tx.query(
    `insert into public.leads (user_id, business_id) values ($1, $2) on conflict (business_id) do nothing`,
    [userId, businessId],
  );
}

export async function latestCheck(tx: Tx, userId: string, businessId: string) {
  return tx.one<any>(
    `select *, confidence::float8 as confidence from public.website_checks where user_id = $1 and business_id = $2 order by checked_at desc limit 1`,
    [userId, businessId],
  );
}

/** Store a verification result, update the business and recompute the lead score. */
export async function recordCheck(tx: Tx, userId: string, businessId: string, r: CheckResult) {
  const check = await tx.one<{ id: string }>(
    `insert into public.website_checks
      (user_id, business_id, url, final_url, detection_source, status, http_status, dns_resolved, https, redirect_chain,
       response_time_ms, robots_allowed, mobile, performance, contact, outdated_signals, outdated_score, analysis, confidence, error)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb,$11,$12,$13::jsonb,$14::jsonb,$15::jsonb,$16::jsonb,$17,$18::jsonb,$19,$20)
     returning id`,
    [
      userId, businessId, r.url, r.finalUrl, r.detectionSource, r.status, r.httpStatus, r.dnsResolved, r.https,
      JSON.stringify(r.redirectChain), r.responseTimeMs, r.robotsAllowed, json(r.mobile), json(r.performance), json(r.contact),
      JSON.stringify(r.outdatedSignals), r.outdatedScore, JSON.stringify(r.analysis), r.confidence, r.error,
    ],
  );
  const finalDomain = r.finalUrl ? new URL(r.finalUrl).hostname.replace(/^www\./, '') : null;
  await tx.query(
    `update public.businesses set
       website_status = $3,
       website_confidence = $4,
       website_last_checked_at = now(),
       website_url = coalesce($5, website_url),
       website_domain = coalesce($6, website_domain),
       website_source = coalesce($7, website_source),
       social_url = coalesce(social_url, $8)
     where user_id = $1 and id = $2`,
    [userId, businessId, r.status, r.confidence, r.url ? (r.finalUrl ?? r.url) : null, finalDomain, r.detectionSource, r.socialUrl],
  );
  await ensureLead(tx, userId, businessId);
  await recomputeScore(tx, userId, businessId);
  return check?.id;
}

export async function recomputeScore(tx: Tx, userId: string, businessId: string) {
  const b = await getBusiness(tx, userId, businessId);
  if (!b) return null;
  const c = await latestCheck(tx, userId, businessId);
  const ai = await tx.one<{ score_adjustment: number; score_adjustment_reason: string | null }>(
    `select score_adjustment, score_adjustment_reason from public.ai_analyses where user_id = $1 and business_id = $2 order by created_at desc limit 1`,
    [userId, businessId],
  );
  const { score, factors } = computeLeadScore({
    website_status: b.website_status,
    website_confidence: b.website_confidence,
    industry: b.industry,
    phone: b.phone,
    email: b.email,
    address: b.address,
    social_url: b.social_url,
    check: c
      ? { outdated_score: c.outdated_score, outdated_signals: c.outdated_signals ?? [], mobile: c.mobile, contact: c.contact, https: c.https, analysis: c.analysis }
      : null,
    aiAdjustment: ai ? { points: ai.score_adjustment, reason: ai.score_adjustment_reason ?? 'AI assessment' } : null,
  });
  await ensureLead(tx, userId, businessId);
  await tx.query(
    `update public.leads set score = $3, score_breakdown = $4::jsonb, score_updated_at = now() where user_id = $1 and business_id = $2`,
    [userId, businessId, score, JSON.stringify(factors)],
  );
  return { score, factors };
}

/** Move a lead to a stage and record it in the sales history. */
export async function setStage(tx: Tx, userId: string, businessId: string, stage: Stage, note?: string) {
  await ensureLead(tx, userId, businessId);
  const prev = await tx.one<{ stage: Stage }>('select stage from public.leads where user_id = $1 and business_id = $2', [userId, businessId]);
  if (prev?.stage === stage) return;
  await tx.query(`update public.leads set stage = $3, stage_changed_at = now() where user_id = $1 and business_id = $2`, [userId, businessId, stage]);
  await tx.query(
    `insert into public.sales_notes (user_id, business_id, kind, title, body, metadata) values ($1, $2, 'stage_change', $3, $4, $5::jsonb)`,
    [userId, businessId, `Stage: ${stage}`, note ?? `Moved from ${prev?.stage ?? 'none'} to ${stage}`, JSON.stringify({ from: prev?.stage ?? null, to: stage })],
  );
}

/** Advance automatically only from earlier stages (never move a lead backwards). */
export async function advanceStage(tx: Tx, userId: string, businessId: string, to: Stage) {
  const order: Stage[] = ['new_lead', 'analyzed', 'preview_created', 'ready_for_contact'];
  const cur = await tx.one<{ stage: Stage }>('select stage from public.leads where user_id = $1 and business_id = $2', [userId, businessId]);
  const ci = order.indexOf(cur?.stage ?? 'new_lead');
  const ti = order.indexOf(to);
  if (ci >= 0 && ti > ci) await setStage(tx, userId, businessId, to, `Automatically moved to ${to}`);
}

function json(v: unknown) {
  return v == null ? null : JSON.stringify(v);
}
