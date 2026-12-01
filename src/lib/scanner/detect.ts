import 'server-only';
import type { WebsiteStatus } from '../constants';
import { normalizeName, normalizeWebsite, isNonOfficialDomain, isSocialDomain } from '../normalize';
import { foldText } from '../slovenia';
import type { SearchProvider } from '../sources/search';
import { analyzeHtml, type HtmlAnalysis, type Signal } from './html-analysis';
import { analyzeInBrowser, type BrowserAnalysis } from './browser';
import { isAllowedByRobots } from './robots';
import { safeFetch, type Hop } from './safe-fetch';
import { assertSafeUrlSyntax, resolveHost, UnsafeUrlError } from './safe-url';

export interface BusinessForCheck {
  id: string;
  name: string;
  municipality: string | null;
  city: string | null;
  website_url: string | null;
  website_source: string | null;
  social_url: string | null;
}

export interface CheckOptions {
  respectRobotsTxt: boolean;
  useBrowserAnalysis: boolean;
  timeoutMs: number;
  guessDomains: boolean;
  search: SearchProvider | null;
}

export interface CheckResult {
  url: string | null;
  finalUrl: string | null;
  detectionSource: string | null;
  status: WebsiteStatus;
  httpStatus: number | null;
  dnsResolved: boolean | null;
  https: boolean | null;
  redirectChain: Hop[];
  responseTimeMs: number | null;
  robotsAllowed: boolean | null;
  mobile: Record<string, unknown> | null;
  performance: Record<string, unknown> | null;
  contact: Record<string, unknown> | null;
  outdatedSignals: Signal[];
  outdatedScore: number | null;
  analysis: Record<string, unknown>;
  confidence: number;
  error: string | null;
  socialUrl: string | null;
}

interface Candidate {
  url: string;
  source: string;
  confidence: number;
}

/**
 * Full verification workflow for one business:
 *   1. collect candidate URLs (record from the data source, permitted search API, domain guesses)
 *   2. verify DNS, HTTP/HTTPS availability and redirects (SSRF-safe)
 *   3. analyze content, contact info, mobile usability and performance
 *   4. classify into a website status with a confidence score and explanation
 */
export async function checkBusinessWebsite(b: BusinessForCheck, opts: CheckOptions): Promise<CheckResult> {
  const notes: string[] = [];
  const methods: string[] = [];
  const candidates: Candidate[] = [];
  let socialUrl = b.social_url;

  const recorded = normalizeWebsite(b.website_url);
  if (recorded) {
    if (isSocialDomain(recorded.domain)) {
      socialUrl = recorded.url;
      notes.push(`The recorded website is a social media profile (${recorded.domain}), not an own website.`);
    } else {
      candidates.push({ url: recorded.url, source: b.website_source || 'Business record', confidence: 0.9 });
    }
  }
  methods.push(recorded ? 'website field in business record' : 'business record (no website field)');

  if (!candidates.length && opts.search) {
    methods.push(opts.search.label);
    try {
      const q = `"${b.name}" ${b.municipality || b.city || ''}`.trim();
      const results = await opts.search.search(q);
      const nameTokens = normalizeName(b.name).split(' ').filter((t) => t.length >= 3);
      for (const r of results) {
        const w = normalizeWebsite(r.url);
        if (!w) continue;
        if (isSocialDomain(w.domain)) {
          socialUrl ??= w.url;
          continue;
        }
        if (isNonOfficialDomain(w.domain)) continue;
        const hay = foldText(`${w.domain} ${r.title}`);
        const hits = nameTokens.filter((t) => hay.includes(t)).length;
        const domainHit = nameTokens.some((t) => w.domain.includes(t));
        if (hits === 0) continue;
        const conf = Math.min(0.85, 0.35 + 0.15 * hits + (domainHit ? 0.2 : 0));
        candidates.push({ url: `https://${w.domain}/`, source: `${opts.search.label} result`, confidence: conf });
      }
      candidates.sort((a, b2) => b2.confidence - a.confidence);
      candidates.splice(2);
      if (!results.length) notes.push('The search API returned no results for this business.');
    } catch (e: any) {
      notes.push(`Search failed: ${e?.message || e}`);
    }
  }

  let guessesChecked = 0;
  if (!candidates.length && opts.guessDomains) {
    methods.push('domain name guesses (.si/.com) verified by DNS and page content');
    for (const domain of guessDomains(b.name)) {
      guessesChecked++;
      const dns = await resolveHost(domain);
      if (!dns.resolved) continue;
      try {
        const res = await safeFetch(`https://${domain}/`, { timeoutMs: Math.min(opts.timeoutMs, 10000), maxBytes: 600_000 });
        const text = foldText(res.body.slice(0, 200_000));
        const tokens = normalizeName(b.name).split(' ').filter((t) => t.length >= 3);
        const hits = tokens.filter((t) => text.includes(t)).length;
        if (res.status < 400 && tokens.length && hits / tokens.length >= 0.6) {
          candidates.push({ url: `https://${domain}/`, source: 'Domain guess confirmed by page content', confidence: 0.55 + 0.1 * Math.min(hits, 3) });
          break;
        }
      } catch {
        // not a usable candidate
      }
    }
  }

  if (!candidates.length) {
    // Never conclude "no website" from a single empty search: require several independent negative checks.
    const independentChecks = (opts.search ? 1 : 0) + (guessesChecked > 0 ? 1 : 0) + 1;
    const strongEnough = opts.search && guessesChecked > 0;
    const status: WebsiteStatus = strongEnough ? 'NO_WEBSITE_FOUND' : 'NEEDS_MANUAL_REVIEW';
    if (!strongEnough) {
      notes.push(
        opts.search
          ? 'Domain guessing is disabled, so the absence of a website cannot be established with enough confidence.'
          : 'No search API is configured, so the absence of a website cannot be established. Configure a search provider in Settings or verify manually.',
      );
    } else {
      notes.push('No website was detected by any check. This is "not detected", not proof that no website exists.');
    }
    return {
      ...emptyResult(),
      status,
      detectionSource: null,
      confidence: strongEnough ? 0.6 : 0.3,
      socialUrl,
      analysis: { summary: notes.join(' '), methods, independentChecks, socialOnly: Boolean(socialUrl) },
    };
  }

  // Verify the best candidate (fall back to the next on DNS failure).
  let lastResult: CheckResult | null = null;
  for (const c of candidates.slice(0, 2)) {
    const r = await verifyUrl(c, opts, methods, notes);
    r.socialUrl = socialUrl;
    if (r.status !== 'WEBSITE_UNAVAILABLE' || c === candidates[candidates.length - 1]) return r;
    lastResult = r;
  }
  return lastResult!;
}

async function verifyUrl(c: Candidate, opts: CheckOptions, methods: string[], notes: string[]): Promise<CheckResult> {
  const base: CheckResult = { ...emptyResult(), url: c.url, detectionSource: c.source };
  let url: URL;
  try {
    url = assertSafeUrlSyntax(c.url);
  } catch (e: any) {
    return { ...base, status: 'NEEDS_MANUAL_REVIEW', confidence: 0.2, error: e.message, analysis: { summary: `URL was not scanned: ${e.message}`, methods } };
  }

  const dns = await resolveHost(url.hostname);
  base.dnsResolved = dns.resolved;
  if (!dns.resolved) {
    return {
      ...base,
      status: 'WEBSITE_UNAVAILABLE',
      confidence: c.confidence * 0.9,
      error: `DNS: ${dns.error}`,
      analysis: { summary: `The domain ${url.hostname} does not resolve (${dns.error}). The website is not reachable.`, methods, notes },
    };
  }

  if (opts.respectRobotsTxt) {
    const robots = await isAllowedByRobots(url, Math.min(opts.timeoutMs, 8000));
    base.robotsAllowed = robots.allowed;
    if (!robots.allowed) {
      return {
        ...base,
        status: 'NEEDS_MANUAL_REVIEW',
        confidence: 0.4,
        analysis: { summary: `The website exists (DNS resolves) but ${robots.reason.toLowerCase()}; automated analysis was skipped. Review manually.`, methods, notes },
      };
    }
  }

  // Try HTTPS first, then HTTP.
  let res: Awaited<ReturnType<typeof safeFetch>> | null = null;
  let fetchError: string | null = null;
  const attempts = url.protocol === 'https:' ? [url.toString(), url.toString().replace(/^https:/, 'http:')] : [url.toString().replace(/^http:/, 'https:'), url.toString()];
  for (const a of attempts) {
    try {
      res = await safeFetch(a, { timeoutMs: opts.timeoutMs });
      break;
    } catch (e: any) {
      fetchError = e instanceof UnsafeUrlError ? `Blocked: ${e.message}` : e?.code || e?.message || String(e);
    }
  }
  if (!res) {
    return {
      ...base,
      status: 'WEBSITE_UNAVAILABLE',
      confidence: c.confidence * 0.85,
      error: fetchError,
      analysis: { summary: `The domain resolves but the website did not respond over HTTPS or HTTP (${fetchError}).`, methods, notes },
    };
  }

  const finalUrl = new URL(res.finalUrl);
  base.finalUrl = res.finalUrl;
  base.httpStatus = res.status;
  base.https = finalUrl.protocol === 'https:';
  base.redirectChain = res.redirects;
  base.responseTimeMs = res.timeMs;

  if (res.status >= 400) {
    return {
      ...base,
      status: 'WEBSITE_UNAVAILABLE',
      confidence: c.confidence * 0.85,
      error: `HTTP ${res.status}`,
      analysis: { summary: `The website responded with HTTP ${res.status}.`, methods, notes },
    };
  }

  const finalDomain = finalUrl.hostname.replace(/^www\./, '');
  if (isSocialDomain(finalDomain) || isNonOfficialDomain(finalDomain)) {
    return {
      ...base,
      status: 'NEEDS_MANUAL_REVIEW',
      confidence: 0.4,
      socialUrl: res.finalUrl,
      analysis: { summary: `The address redirects to ${finalDomain}, which is not an own website.`, methods, notes },
    };
  }

  const html = analyzeHtml(res.body, { https: base.https });
  base.contact = html.contact as unknown as Record<string, unknown>;

  let browser: BrowserAnalysis | null = null;
  if (opts.useBrowserAnalysis) {
    browser = await analyzeInBrowser(res.finalUrl, Math.max(opts.timeoutMs, 15000));
  }

  const signals: Signal[] = [...html.outdatedSignals];
  if (browser?.mobile?.horizontalOverflow) {
    signals.push({ key: 'mobile_overflow', label: 'Content overflows on phones', weight: 15, evidence: `Page is ${browser.mobile.scrollWidth}px wide on a ${browser.mobile.viewportWidth}px phone screen.` });
  }
  if (browser?.mobile && browser.mobile.smallTextRatio > 0.4) {
    signals.push({ key: 'small_text', label: 'Text too small on phones', weight: 8, evidence: `${Math.round(browser.mobile.smallTextRatio * 100)}% of text elements are smaller than 12px.` });
  }
  const loadMs = browser?.performance?.loadMs ?? null;
  if (loadMs && loadMs > 6000) signals.push({ key: 'slow_load', label: 'Slow page load', weight: 8, evidence: `Full page load took ${(loadMs / 1000).toFixed(1)}s on a simulated phone.` });
  else if (!loadMs && res.timeMs > 4000) signals.push({ key: 'slow_response', label: 'Slow server response', weight: 6, evidence: `HTML took ${(res.timeMs / 1000).toFixed(1)}s to download.` });
  if (res.downgradedToHttp) signals.push({ key: 'https_downgrade', label: 'Redirects from HTTPS to HTTP', weight: 6, evidence: 'The site redirects secure visitors to an insecure address.' });

  const outdatedScore = Math.min(100, signals.reduce((s, x) => s + x.weight, 0));
  const poorMobile = !html.hasViewport || Boolean(browser?.mobile?.horizontalOverflow);

  let status: WebsiteStatus;
  let confidence = c.confidence;
  if (html.isParkedOrPlaceholder) {
    status = 'OUTDATED_WEBSITE';
    confidence *= 0.8;
  } else if (outdatedScore >= 45 || (poorMobile && outdatedScore >= 30)) {
    status = 'OUTDATED_WEBSITE';
  } else {
    status = 'WEBSITE_FOUND';
  }
  if (c.confidence < 0.6) {
    // weakly matched candidate (e.g. from search): ask a human to confirm it is the official site
    status = 'NEEDS_MANUAL_REVIEW';
    notes.push(`The website was matched with low confidence (${Math.round(c.confidence * 100)}%) from "${c.source}". Confirm it belongs to this business.`);
  }

  const summaryParts = [
    `Website ${res.finalUrl} responded with HTTP ${res.status} in ${res.timeMs} ms${base.https ? ' over HTTPS' : ' without HTTPS'}.`,
    html.isParkedOrPlaceholder ? 'The page looks like a parked or placeholder page.' : '',
    poorMobile ? 'Mobile usability problems were detected.' : html.hasViewport ? 'The page declares a mobile viewport.' : '',
    signals.length ? `${signals.length} outdated/quality signal(s) found (score ${outdatedScore}/100).` : 'No outdated design signals were found.',
    html.contact.visible ? 'Contact information is visible on the homepage.' : 'No contact information is visible on the homepage.',
    browser && !browser.available ? `Browser analysis unavailable: ${browser.error}` : browser?.error ? browser.error : '',
    ...notes,
  ].filter(Boolean);

  return {
    ...base,
    status,
    confidence: Math.round(Math.min(0.99, confidence) * 1000) / 1000,
    outdatedSignals: signals,
    outdatedScore,
    mobile: {
      hasViewport: html.hasViewport,
      poorMobile,
      ...(browser?.mobile ?? {}),
      browserChecked: Boolean(browser?.mobile),
    },
    performance: { htmlResponseMs: res.timeMs, ttfbMs: res.ttfbMs, htmlKb: Math.round(res.bytes / 1024), ...(browser?.performance ?? {}) },
    analysis: {
      summary: summaryParts.join(' '),
      methods,
      title: html.title,
      metaDescription: html.metaDescription,
      generator: html.generator,
      copyrightYear: html.copyrightYear,
      wordCount: html.wordCount,
      lang: html.lang,
      socialLinks: html.socialLinks,
      parked: html.isParkedOrPlaceholder,
      textSample: html.textSample.slice(0, 800),
      browserError: browser?.error ?? null,
    },
  };
}

function emptyResult(): CheckResult {
  return {
    url: null,
    finalUrl: null,
    detectionSource: null,
    status: 'NEEDS_MANUAL_REVIEW',
    httpStatus: null,
    dnsResolved: null,
    https: null,
    redirectChain: [],
    responseTimeMs: null,
    robotsAllowed: null,
    mobile: null,
    performance: null,
    contact: null,
    outdatedSignals: [],
    outdatedScore: null,
    analysis: {},
    confidence: 0,
    error: null,
    socialUrl: null,
  };
}

/** Plausible own domains derived from the business name, e.g. "Frizerski salon Ana" -> frizerskisalonana.si */
export function guessDomains(name: string): string[] {
  const n = normalizeName(name);
  if (!n) return [];
  const words = n.split(' ').filter(Boolean);
  const joined = words.join('');
  const dashed = words.join('-');
  const out = new Set<string>();
  if (joined.length >= 3 && joined.length <= 40) {
    out.add(`${joined}.si`);
    if (dashed !== joined) out.add(`${dashed}.si`);
    out.add(`${joined}.com`);
  }
  return Array.from(out).slice(0, 3);
}

export type { HtmlAnalysis };
