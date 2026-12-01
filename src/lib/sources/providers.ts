import 'server-only';
import { INDUSTRIES, INDUSTRY_BY_KEY, foldText, regionForMunicipality } from '../slovenia';
import type { RawBusiness } from './importer';

/**
 * Modular discovery providers. Each provider declares whether it is usable and what it needs,
 * so the UI never pretends an integration works when it is not configured.
 */
export interface DiscoveryQuery {
  municipality: string;
  industries: string[];
}

export interface DiscoveryProvider {
  type: 'osm_overpass' | 'ajpes' | 'csv_import';
  name: string;
  description: string;
  license: string;
  /** null when ready, otherwise what is missing */
  unavailableReason(config: Record<string, any>): string | null;
  supportsAutomaticDiscovery: boolean;
  discover?(q: DiscoveryQuery, config: Record<string, any>): Promise<RawBusiness[]>;
}

export const OVERPASS_DEFAULT = 'https://overpass-api.de/api/interpreter';

export const csvProvider: DiscoveryProvider = {
  type: 'csv_import',
  name: 'CSV import (AJPES / authorized exports)',
  description: 'Upload an authorized CSV export, for example from the AJPES Slovenian Business Register (ePRS) or a licensed directory. Columns are detected automatically.',
  license: 'As licensed by the file’s provider',
  unavailableReason: () => null,
  supportsAutomaticDiscovery: false,
};

export const ajpesProvider: DiscoveryProvider = {
  type: 'ajpes',
  name: 'AJPES Business Register API',
  description: 'Direct access to AJPES PRS data requires a data-use agreement with AJPES (paid web services). Until credentials are provided, import authorized AJPES exports via CSV.',
  license: 'AJPES terms of use',
  unavailableReason: (cfg) =>
    cfg?.endpoint && cfg?.username
      ? 'AJPES web service client is not implemented yet: the SOAP contract is only available to agreement holders. Use CSV import.'
      : 'Not connected: an AJPES data-use agreement and web-service credentials are required.',
  supportsAutomaticDiscovery: false,
};

export const osmProvider: DiscoveryProvider = {
  type: 'osm_overpass',
  name: 'OpenStreetMap (Overpass API)',
  description: 'Open data under the ODbL licence. Finds businesses mapped in OpenStreetMap by municipality and industry, including their website tag when one is mapped.',
  license: 'ODbL 1.0 — © OpenStreetMap contributors',
  unavailableReason: () => null,
  supportsAutomaticDiscovery: true,
  async discover(q, config) {
    const endpoint = (config?.endpoint as string) || OVERPASS_DEFAULT;
    const industries = q.industries.length ? q.industries : INDUSTRIES.filter((i) => i.osm.length).map((i) => i.key);
    const filters: string[] = [];
    for (const key of industries) {
      for (const [k, v] of INDUSTRY_BY_KEY[key]?.osm ?? []) {
        filters.push(`nwr["${k}"~"${v}"]["name"](area.m)(area.si);`);
      }
    }
    if (!filters.length) return [];
    const mun = q.municipality.replace(/["\\]/g, '');
    const escaped = mun.replace(/[.*+?^${}()|[\]]/g, '\\\\$&').replace(/ - /g, '[ -]+');
    const query = `[out:json][timeout:90];
area["ISO3166-1"="SI"]["admin_level"="2"]->.si;
area["boundary"="administrative"]["admin_level"="8"]["name"~"^((Mestna )?[Oo]bčina )?${escaped}$",i]->.m;
(
${filters.join('\n')}
);
out center tags 2000;`;
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded', 'user-agent': 'WebLeadAI/1.0 (business data import)' },
      body: `data=${encodeURIComponent(query)}`,
      signal: AbortSignal.timeout(120_000),
    });
    if (res.status === 429) throw new Error('Overpass API rate limit reached. Try again in a few minutes.');
    if (!res.ok) throw new Error(`Overpass API returned HTTP ${res.status}`);
    const data = await res.json();
    const out: RawBusiness[] = [];
    for (const el of data.elements ?? []) {
      const t = el.tags ?? {};
      if (!t.name) continue;
      const industry = industryFromTags(t);
      const street = [t['addr:street'] ?? t['addr:place'], t['addr:housenumber']].filter(Boolean).join(' ');
      out.push({
        name: t.name,
        address: street || null,
        postal_code: t['addr:postcode'] ?? null,
        city: t['addr:city'] ?? null,
        municipality: mun,
        region: regionForMunicipality(mun),
        industry,
        activity: describeTags(t),
        phone: t.phone ?? t['contact:phone'] ?? t['contact:mobile'] ?? null,
        email: t.email ?? t['contact:email'] ?? null,
        website: t.website ?? t['contact:website'] ?? t.url ?? null,
        social: t['contact:facebook'] ?? t.facebook ?? t['contact:instagram'] ?? null,
        latitude: el.lat ?? el.center?.lat ?? null,
        longitude: el.lon ?? el.center?.lon ?? null,
        source_ref: `${el.type}/${el.id}`,
      });
    }
    return out;
  },
};

function industryFromTags(t: Record<string, string>): string | null {
  for (const ind of INDUSTRIES) {
    for (const [k, v] of ind.osm) {
      if (t[k] && new RegExp(v).test(t[k])) return ind.key;
    }
  }
  return null;
}

function describeTags(t: Record<string, string>): string {
  const parts = ['amenity', 'shop', 'craft', 'tourism', 'office', 'healthcare'].filter((k) => t[k]).map((k) => `${k}=${t[k]}`);
  if (t.cuisine) parts.push(`cuisine=${t.cuisine}`);
  return parts.join(', ');
}

export const PROVIDERS: DiscoveryProvider[] = [csvProvider, osmProvider, ajpesProvider];

export function providerByType(type: string) {
  return PROVIDERS.find((p) => p.type === type) ?? null;
}

export function matchesMunicipality(a: string, b: string) {
  return foldText(a) === foldText(b);
}
