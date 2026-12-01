import { INDUSTRY_BY_KEY } from './slovenia';
import type { WebsiteStatus } from './constants';

/** One explainable contribution to a lead score. */
export interface ScoreFactor {
  key: string;
  label: string;
  points: number;
  evidence: string;
  basis: 'verified' | 'ai_assumption';
}

export interface ScoreInput {
  website_status: WebsiteStatus;
  website_confidence: number | null;
  industry: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  social_url: string | null;
  check: {
    outdated_score: number | null;
    outdated_signals: Array<{ key: string; label: string; weight: number; evidence: string }>;
    mobile: Record<string, any> | null;
    contact: Record<string, any> | null;
    https: boolean | null;
    analysis?: Record<string, any> | null;
  } | null;
  aiAdjustment?: { points: number; reason: string } | null;
}

/**
 * Rule-based, explainable lead score (0-100): how much a business would benefit from
 * a new professional website, based only on verified data. An optional AI adjustment
 * (max ±10) is listed separately and marked as an AI assumption.
 */
export function computeLeadScore(input: ScoreInput): { score: number; factors: ScoreFactor[] } {
  const f: ScoreFactor[] = [];
  const add = (key: string, label: string, points: number, evidence: string, basis: ScoreFactor['basis'] = 'verified') => {
    if (points !== 0) f.push({ key, label, points, evidence, basis });
  };
  const c = input.check;

  switch (input.website_status) {
    case 'NO_WEBSITE_FOUND':
      add('no_website', 'No website detected', 40, `Several independent checks found no website (confidence ${pct(input.website_confidence)}).`);
      break;
    case 'WEBSITE_UNAVAILABLE':
      add('website_unavailable', 'Website unavailable', 35, 'The known website address does not resolve or respond.');
      break;
    case 'OUTDATED_WEBSITE':
      add('outdated', 'Outdated website', 20, 'The website was classified as outdated by the analysis.');
      break;
    case 'NEEDS_MANUAL_REVIEW':
      add('unverified', 'Website status unverified', c?.outdated_score != null ? 0 : 12, 'Website presence could not be confirmed automatically; potential is uncertain.');
      break;
    case 'WEBSITE_FOUND':
      add('has_website', 'Working website found', 0, 'A working website was found.');
      break;
  }

  if (c && c.outdated_score != null) {
    const design = Math.round(Math.min(25, c.outdated_score * 0.25));
    const top = c.outdated_signals.slice().sort((a, b) => b.weight - a.weight).slice(0, 3).map((s) => s.label).join(', ');
    add('design_signals', 'Outdated design signals', design, top ? `Signals: ${top}.` : 'No signals.');
    if (c.mobile?.poorMobile) {
      add('poor_mobile', 'Poor mobile experience', 12, c.mobile.horizontalOverflow ? 'Content overflows the screen on a phone.' : 'No mobile viewport is declared.');
    }
    if (c.https === false) add('no_https', 'Not secure (no HTTPS)', 5, 'Browsers mark the site as "Not secure".');
    if (c.contact && c.contact.visible === false) add('no_contact', 'Contact information missing on website', 8, 'Visitors cannot find a phone, email or contact form on the homepage.');
  }

  const missing = [!input.phone && 'phone', !input.email && 'email', !input.address && 'address'].filter(Boolean) as string[];
  if (missing.length >= 2) add('missing_info', 'Important business information missing', 5, `No ${missing.join(', ')} in the verified record.`);

  if (input.social_url && ['NO_WEBSITE_FOUND', 'NEEDS_MANUAL_REVIEW', 'WEBSITE_UNAVAILABLE'].includes(input.website_status)) {
    add('social_only', 'Weak online presence (social media only)', 6, 'Only a social media profile was found.');
  }

  const industry = input.industry ? INDUSTRY_BY_KEY[input.industry] : null;
  add('industry_value', 'Value of a website for this industry', industry?.websiteValue ?? 4, industry ? `${industry.label}: customers usually look these businesses up online.` : 'Industry unknown.');

  if (input.aiAdjustment && input.aiAdjustment.points) {
    const p = Math.max(-10, Math.min(10, Math.round(input.aiAdjustment.points)));
    add('ai_adjustment', 'AI assessment adjustment', p, input.aiAdjustment.reason, 'ai_assumption');
  }

  const score = Math.max(0, Math.min(100, f.reduce((s, x) => s + x.points, 0)));
  return { score, factors: f };
}

function pct(n: number | null) {
  return n == null ? 'unknown' : `${Math.round(Number(n) * 100)}%`;
}

export function scoreTone(score: number | null | undefined): 'hot' | 'warm' | 'cold' | 'none' {
  if (score == null) return 'none';
  if (score >= 70) return 'hot';
  if (score >= 45) return 'warm';
  return 'cold';
}
