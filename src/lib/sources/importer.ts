import 'server-only';
import type { Tx } from '../db';
import { classifyIndustry, regionForMunicipality } from '../slovenia';
import { cleanName, dedupeKey, detectLegalForm, isSocialDomain, normalizeEmail, normalizeName, normalizePhone, normalizeWebsite } from '../normalize';

/** A business record as delivered by any data source, before normalization. */
export interface RawBusiness {
  name: string;
  registration_number?: string | null;
  tax_number?: string | null;
  address?: string | null;
  postal_code?: string | null;
  city?: string | null;
  municipality?: string | null;
  region?: string | null;
  industry?: string | null;
  industry_code?: string | null;
  activity?: string | null;
  phone?: string | null;
  email?: string | null;
  website?: string | null;
  social?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  source_ref?: string | null;
}

export interface SourceMeta {
  type: 'csv_import' | 'osm_overpass' | 'ajpes' | 'manual';
  sourceId: string | null;
  label: string;
  license: string | null;
  retrievedAt: Date;
  websiteSourceLabel: string;
}

export interface ImportStats {
  received: number;
  inserted: number;
  merged: number;
  duplicatesInFile: number;
  invalid: number;
  insertedIds: string[];
  errors: string[];
}

interface Normalized {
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
  social_url: string | null;
  source_ref: string | null;
  dedupe_key: string;
}

function str(v: unknown, max = 300): string | null {
  if (v == null) return null;
  const s = String(v).replace(/\s+/g, ' ').trim();
  return s ? s.slice(0, max) : null;
}

export function normalizeRecord(r: RawBusiness): Normalized | null {
  const name = str(r.name, 250);
  if (!name || name.length < 2) return null;
  const clean = cleanName(name);
  let postal = str(r.postal_code, 20);
  let city = str(r.city, 120);
  // "1000 Ljubljana" in a single column
  if (postal && !city) {
    const m = postal.match(/^(\d{4})\s+(.+)$/);
    if (m) {
      postal = m[1];
      city = m[2];
    }
  }
  if (!postal && city) {
    const m = city.match(/^(\d{4})\s+(.+)$/);
    if (m) {
      postal = m[1];
      city = m[2];
    }
  }
  const municipality = str(r.municipality, 120) ?? null;
  const region = str(r.region, 120) ?? regionForMunicipality(municipality) ?? regionForMunicipality(city);
  const reg = str(r.registration_number, 20)?.replace(/\D/g, '') || null;
  const tax = str(r.tax_number, 20)?.replace(/^SI/i, '').replace(/\D/g, '') || null;
  const web = normalizeWebsite(str(r.website, 500));
  let social = str(r.social, 500);
  let websiteUrl: string | null = null;
  let websiteDomain: string | null = null;
  if (web) {
    if (isSocialDomain(web.domain)) social ??= web.url;
    else {
      websiteUrl = web.url;
      websiteDomain = web.domain;
    }
  }
  const industryCode = str(r.industry_code, 20);
  const activity = str(r.activity, 300);
  const industry = (r.industry && str(r.industry, 50)) || classifyIndustry(industryCode, `${clean} ${activity ?? ''}`);
  return {
    name: clean,
    normalized_name: normalizeName(clean),
    registration_number: reg && reg.length >= 7 ? reg : null,
    tax_number: tax && tax.length === 8 ? tax : null,
    legal_form: detectLegalForm(clean),
    industry,
    industry_code: industryCode,
    activity_description: activity,
    address: str(r.address, 250),
    postal_code: postal,
    city,
    municipality: municipality ?? city,
    region,
    latitude: Number.isFinite(r.latitude as number) ? Number(r.latitude) : null,
    longitude: Number.isFinite(r.longitude as number) ? Number(r.longitude) : null,
    phone: normalizePhone(str(r.phone, 60)),
    email: normalizeEmail(str(r.email, 200)),
    website_url: websiteUrl,
    website_domain: websiteDomain,
    social_url: social,
    source_ref: str(r.source_ref, 200),
    dedupe_key: dedupeKey({ registration_number: reg && reg.length >= 7 ? reg : null, name: clean, municipality: municipality ?? city, city }),
  };
}

/**
 * Normalize, de-duplicate and save records. Duplicates are detected by registration number,
 * source reference, normalized name + municipality, and website domain + municipality.
 * Duplicates are merged: empty fields of the existing record are filled, nothing is overwritten.
 */
export async function importBusinesses(tx: Tx, userId: string, records: RawBusiness[], meta: SourceMeta): Promise<ImportStats> {
  const stats: ImportStats = { received: records.length, inserted: 0, merged: 0, duplicatesInFile: 0, invalid: 0, insertedIds: [], errors: [] };

  const existing = await tx.query<{ id: string; registration_number: string | null; source_type: string; source_ref: string | null; dedupe_key: string; website_domain: string | null; municipality: string | null }>(
    `select id, registration_number, source_type, source_ref, dedupe_key, website_domain, municipality from public.businesses where user_id = $1`,
    [userId],
  );
  const byReg = new Map<string, string>();
  const byRef = new Map<string, string>();
  const byKey = new Map<string, string>();
  const byDomain = new Map<string, string>();
  for (const e of existing) {
    if (e.registration_number) byReg.set(e.registration_number, e.id);
    if (e.source_ref) byRef.set(`${e.source_type}|${e.source_ref}`, e.id);
    byKey.set(e.dedupe_key, e.id);
    if (e.website_domain) byDomain.set(`${e.website_domain}|${(e.municipality ?? '').toLowerCase()}`, e.id);
  }
  const seen = new Set<string>();

  for (const raw of records) {
    const n = normalizeRecord(raw);
    if (!n) {
      stats.invalid++;
      continue;
    }
    const fileKey = n.registration_number ? `reg:${n.registration_number}` : n.source_ref ? `ref:${n.source_ref}` : n.dedupe_key;
    if (seen.has(fileKey) || seen.has(n.dedupe_key)) {
      stats.duplicatesInFile++;
      continue;
    }
    seen.add(fileKey);
    seen.add(n.dedupe_key);

    const domainKey = n.website_domain ? `${n.website_domain}|${(n.municipality ?? '').toLowerCase()}` : null;
    const dupId =
      (n.registration_number && byReg.get(n.registration_number)) ||
      (n.source_ref && byRef.get(`${meta.type}|${n.source_ref}`)) ||
      byKey.get(n.dedupe_key) ||
      (domainKey && byDomain.get(domainKey)) ||
      null;

    if (dupId) {
      await tx.query(
        `update public.businesses set
           registration_number = coalesce(registration_number, $3),
           tax_number = coalesce(tax_number, $4),
           industry = coalesce(industry, $5),
           industry_code = coalesce(industry_code, $6),
           activity_description = coalesce(activity_description, $7),
           address = coalesce(address, $8),
           postal_code = coalesce(postal_code, $9),
           city = coalesce(city, $10),
           municipality = coalesce(municipality, $11),
           region = coalesce(region, $12),
           phone = coalesce(phone, $13),
           email = coalesce(email, $14),
           website_url = coalesce(website_url, $15),
           website_domain = coalesce(website_domain, $16),
           website_source = case when website_url is null and $15::text is not null then $17 else website_source end,
           social_url = coalesce(social_url, $18),
           latitude = coalesce(latitude, $19),
           longitude = coalesce(longitude, $20)
         where user_id = $1 and id = $2`,
        [
          userId, dupId, n.registration_number, n.tax_number, n.industry, n.industry_code, n.activity_description, n.address,
          n.postal_code, n.city, n.municipality, n.region, n.phone, n.email, n.website_url, n.website_domain,
          meta.websiteSourceLabel, n.social_url, n.latitude, n.longitude,
        ],
      );
      stats.merged++;
      continue;
    }

    try {
      const row = await tx.one<{ id: string }>(
        `insert into public.businesses
          (user_id, name, normalized_name, registration_number, tax_number, legal_form, industry, industry_code, activity_description,
           address, postal_code, city, municipality, region, latitude, longitude, phone, email, website_url, website_domain,
           website_status, website_source, social_url, source_id, source_type, source_ref, source_retrieved_at, source_license, dedupe_key)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,'NEEDS_MANUAL_REVIEW',$21,$22,$23,$24,$25,$26,$27,$28)
         returning id`,
        [
          userId, n.name, n.normalized_name, n.registration_number, n.tax_number, n.legal_form, n.industry, n.industry_code,
          n.activity_description, n.address, n.postal_code, n.city, n.municipality, n.region, n.latitude, n.longitude, n.phone,
          n.email, n.website_url, n.website_domain, n.website_url ? meta.websiteSourceLabel : null, n.social_url, meta.sourceId,
          meta.type, n.source_ref, meta.retrievedAt.toISOString(), meta.license, n.dedupe_key,
        ],
      );
      if (row) {
        stats.inserted++;
        stats.insertedIds.push(row.id);
        await tx.query('insert into public.leads (user_id, business_id) values ($1, $2) on conflict do nothing', [userId, row.id]);
        if (n.registration_number) byReg.set(n.registration_number, row.id);
        if (n.source_ref) byRef.set(`${meta.type}|${n.source_ref}`, row.id);
        byKey.set(n.dedupe_key, row.id);
        if (domainKey) byDomain.set(domainKey, row.id);
      }
    } catch (e: any) {
      stats.invalid++;
      if (stats.errors.length < 20) stats.errors.push(`${n.name}: ${e?.message ?? e}`);
    }
  }
  return stats;
}

/** Ensure a data_sources row exists for this user and type; returns its id. */
export async function ensureDataSource(tx: Tx, userId: string, type: SourceMeta['type'], name: string, license: string | null) {
  const row = await tx.one<{ id: string }>(
    `insert into public.data_sources (user_id, type, name, license) values ($1, $2, $3, $4)
     on conflict (user_id, type) do update set last_run_at = now() returning id`,
    [userId, type, name, license],
  );
  return row!.id;
}
