import 'server-only';
import Papa from 'papaparse';
import { foldText } from '../slovenia';
import type { RawBusiness } from './importer';

/** Header aliases (Slovenian AJPES / ePRS exports and common English headers). */
const ALIASES: Record<keyof RawBusiness, string[]> = {
  name: ['naziv', 'polni naziv', 'kratki naziv', 'ime', 'firma', 'naziv podjetja', 'naziv subjekta', 'name', 'business name', 'company', 'company name'],
  registration_number: ['maticna stevilka', 'maticna st', 'maticna', 'ms', 'mat st', 'registration number', 'reg no', 'registration no', 'company number'],
  tax_number: ['davcna stevilka', 'davcna st', 'davcna', 'id za ddv', 'ddv', 'vat', 'vat number', 'tax number', 'tax id'],
  address: ['naslov', 'ulica', 'ulica in hisna stevilka', 'sedez', 'address', 'street', 'street address'],
  postal_code: ['posta', 'postna stevilka', 'postna st', 'postal code', 'zip', 'postcode', 'post code'],
  city: ['kraj', 'mesto', 'naselje', 'city', 'town', 'ime poste'],
  municipality: ['obcina', 'municipality', 'ime obcine'],
  region: ['regija', 'statisticna regija', 'region'],
  industry: ['industry key'],
  industry_code: ['skd', 'skd koda', 'skd 2008', 'sifra dejavnosti', 'sifra skd', 'dejavnost koda', 'nace', 'nace code', 'activity code'],
  activity: ['dejavnost', 'opis dejavnosti', 'glavna dejavnost', 'activity', 'industry', 'category', 'kategorija'],
  phone: ['telefon', 'tel', 'telefonska stevilka', 'phone', 'phone number', 'mobile'],
  email: ['email', 'e-posta', 'eposta', 'e posta', 'e-mail', 'mail', 'elektronska posta'],
  website: ['spletna stran', 'spletni naslov', 'splet', 'www', 'website', 'web', 'url', 'homepage', 'spletna stran podjetja'],
  social: ['facebook', 'instagram', 'social'],
  latitude: ['lat', 'latitude', 'sirina'],
  longitude: ['lon', 'lng', 'longitude', 'dolzina'],
  source_ref: ['id', 'source id', 'ref'],
};

function key(h: string) {
  return foldText(h).replace(/[._:/()#]+/g, ' ').replace(/\s+/g, ' ').trim();
}

export interface CsvParseResult {
  records: RawBusiness[];
  mapping: Record<string, string>;
  unmappedHeaders: string[];
  rowCount: number;
  errors: string[];
}

export const MAX_CSV_ROWS = 20000;

export function parseBusinessCsv(text: string): CsvParseResult {
  const parsed = Papa.parse<Record<string, string>>(text.replace(/^﻿/, ''), {
    header: true,
    skipEmptyLines: 'greedy',
    delimitersToGuess: [',', ';', '\t', '|'],
    transformHeader: (h) => h.trim(),
  });
  const headers = parsed.meta.fields ?? [];
  const mapping: Record<string, string> = {};
  for (const [field, aliases] of Object.entries(ALIASES)) {
    const keys = aliases.map(key);
    const h = headers.find((hh) => keys.includes(key(hh)));
    if (h && !Object.values(mapping).includes(h)) mapping[field] = h;
  }
  const errors = parsed.errors.slice(0, 10).map((e) => `Row ${e.row ?? '?'}: ${e.message}`);
  if (!mapping.name) {
    return { records: [], mapping, unmappedHeaders: headers, rowCount: parsed.data.length, errors: [...errors, 'No business name column found. Expected a header such as "Naziv" or "Name".'] };
  }
  const rows = parsed.data.slice(0, MAX_CSV_ROWS);
  if (parsed.data.length > MAX_CSV_ROWS) errors.push(`Only the first ${MAX_CSV_ROWS} rows were imported.`);
  const num = (v: string | undefined) => (v ? Number(String(v).replace(',', '.')) : null);
  const records: RawBusiness[] = rows.map((r) => {
    const get = (f: keyof RawBusiness) => (mapping[f] ? r[mapping[f]] ?? null : null);
    return {
      name: get('name') ?? '',
      registration_number: get('registration_number'),
      tax_number: get('tax_number'),
      address: get('address'),
      postal_code: get('postal_code'),
      city: get('city'),
      municipality: get('municipality'),
      region: get('region'),
      industry: get('industry'),
      industry_code: get('industry_code'),
      activity: get('activity'),
      phone: get('phone'),
      email: get('email'),
      website: get('website'),
      social: get('social'),
      latitude: num(get('latitude') ?? undefined),
      longitude: num(get('longitude') ?? undefined),
      source_ref: get('source_ref'),
    };
  });
  return { records, mapping, unmappedHeaders: headers.filter((h) => !Object.values(mapping).includes(h)), rowCount: parsed.data.length, errors };
}
