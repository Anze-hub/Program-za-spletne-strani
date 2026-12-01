import { foldText } from './slovenia';

const LEGAL_FORMS = [
  'd\\.o\\.o\\.', 'd\\.o\\.o', 'doo', 'd\\.d\\.', 'd\\.d', 'k\\.d\\.', 'k\\.d', 'd\\.n\\.o\\.', 'd\\.n\\.o',
  's\\.p\\.', 's\\.p', 'sp', 'z\\.o\\.o\\.', 'so\\.p\\.', 'k\\.d\\.d\\.', 'gmbh', 'ltd', 'llc', 'inc',
];
const LEGAL_RE = new RegExp(`(^|[\\s,])(${LEGAL_FORMS.join('|')})(?=$|[\\s,])`, 'gi');

/** Detect a legal form suffix such as d.o.o. or s.p. */
export function detectLegalForm(name: string): string | null {
  const m = name.match(/\b(d\.?\s?o\.?\s?o\.?|s\.?\s?p\.?|d\.?\s?d\.?|k\.?\s?d\.?|d\.?\s?n\.?\s?o\.?)\s*$/i);
  if (!m) return null;
  const f = m[1].replace(/[\s.]/g, '').toLowerCase();
  return ({ doo: 'd.o.o.', sp: 's.p.', dd: 'd.d.', kd: 'k.d.', dno: 'd.n.o.' } as Record<string, string>)[f] ?? null;
}

/** Collapse whitespace and trim, keeping the original casing and diacritics for display. */
export function cleanName(name: string): string {
  return name.replace(/\s+/g, ' ').replace(/\s+,/g, ',').trim();
}

/** Normalized form used for matching: no diacritics, no legal form, no punctuation. */
export function normalizeName(name: string): string {
  return foldText(name)
    .replace(LEGAL_RE, ' ')
    .replace(/["'„“”«»()]/g, ' ')
    .replace(/[^a-z0-9 ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Turn arbitrary website input into a canonical URL, or null if it is not a plausible web address. */
export function normalizeWebsite(input: string | null | undefined): { url: string; domain: string } | null {
  if (!input) return null;
  let raw = input.trim();
  if (!raw || /\s/.test(raw.replace(/\s+$/, ''))) return null;
  if (!/^https?:\/\//i.test(raw)) raw = `https://${raw}`;
  try {
    const u = new URL(raw);
    if (!['http:', 'https:'].includes(u.protocol)) return null;
    if (u.username || u.password) return null;
    const host = u.hostname.toLowerCase().replace(/\.$/, '');
    if (!host.includes('.') || host.length > 253) return null;
    if (!/^[a-z0-9.-]+$/.test(host) && !/^xn--/.test(host)) {
      // allow IDN by converting via URL (already punycoded by WHATWG URL)
      if (!/^[a-z0-9.-]+$/.test(u.hostname)) return null;
    }
    const domain = host.replace(/^www\./, '');
    u.hash = '';
    return { url: u.toString(), domain };
  } catch {
    return null;
  }
}

export function normalizePhone(input: string | null | undefined): string | null {
  if (!input) return null;
  const s = input.replace(/[^\d+]/g, '');
  if (s.replace(/\D/g, '').length < 6) return null;
  return input.replace(/\s+/g, ' ').trim();
}

export function normalizeEmail(input: string | null | undefined): string | null {
  if (!input) return null;
  const s = input.trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/.test(s) ? s : null;
}

/**
 * Dedupe key: registration number when known, otherwise normalized name + municipality.
 * Domain matching is handled separately during import.
 */
export function dedupeKey(input: { registration_number?: string | null; name: string; municipality?: string | null; city?: string | null }): string {
  if (input.registration_number) return `reg:${input.registration_number.replace(/\D/g, '')}`;
  const place = foldText(input.municipality || input.city || '');
  return `name:${normalizeName(input.name)}|${place}`;
}

/** Social/directory domains that are not a business's own website. */
export const NON_OFFICIAL_DOMAINS = [
  'facebook.com', 'instagram.com', 'linkedin.com', 'twitter.com', 'x.com', 'tiktok.com', 'youtube.com',
  'bizi.si', 'najdi.si', 'imenik.si', 'ajpes.si', 'tripadvisor.com', 'tripadvisor.si', 'booking.com',
  'google.com', 'goo.gl', 'yelp.com', 'foursquare.com', 'zlatestrani.si', 'telefonski-imenik.si',
  'openstreetmap.org', 'wikipedia.org', 'erar.si', 'gov.si', 'mojaobcina.si', 'airbnb.com',
];

export function isNonOfficialDomain(domain: string): boolean {
  return NON_OFFICIAL_DOMAINS.some((d) => domain === d || domain.endsWith(`.${d}`));
}

export function isSocialDomain(domain: string): boolean {
  return ['facebook.com', 'instagram.com', 'linkedin.com', 'tiktok.com', 'x.com', 'twitter.com', 'youtube.com'].some(
    (d) => domain === d || domain.endsWith(`.${d}`),
  );
}
