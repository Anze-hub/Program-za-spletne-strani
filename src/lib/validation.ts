import { z } from 'zod';
import { STAGES, WEBSITE_STATUSES, SITE_STYLES, DRAFT_KINDS } from './constants';

export const uuid = z.string().uuid();

const optStr = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .nullable()
    .transform((v) => (v ? v : null));

export const businessEditSchema = z.object({
  name: z.string().trim().min(2).max(250),
  registration_number: optStr(20),
  tax_number: optStr(20),
  industry: optStr(50),
  industry_code: optStr(20),
  activity_description: optStr(300),
  address: optStr(250),
  postal_code: optStr(20),
  city: optStr(120),
  municipality: optStr(120),
  region: optStr(120),
  phone: optStr(60),
  email: z.string().trim().max(200).email().optional().nullable().or(z.literal('')).transform((v) => (v ? v : null)),
  website_url: optStr(500),
  social_url: optStr(500),
});

export const businessCreateSchema = businessEditSchema.extend({
  source_note: z.string().trim().max(200).optional(),
});

export const leadPatchSchema = z.object({
  stage: z.enum(STAGES).optional(),
  deal_value: z.number().min(0).max(10_000_000).nullable().optional(),
  is_favorite: z.boolean().optional(),
  tags: z.array(z.string().trim().min(1).max(40)).max(20).optional(),
  website_status: z.enum(WEBSITE_STATUSES).optional(),
});

export const filtersSchema = z.object({
  q: z.string().trim().max(200).optional(),
  region: z.string().trim().max(120).optional(),
  municipality: z.string().trim().max(120).optional(),
  industry: z.string().trim().max(50).optional(),
  status: z.enum(WEBSITE_STATUSES).optional(),
  minScore: z.coerce.number().int().min(0).max(100).optional(),
  maxScore: z.coerce.number().int().min(0).max(100).optional(),
  stage: z.enum(STAGES).optional(),
  favorite: z.coerce.boolean().optional(),
  tag: z.string().trim().max(40).optional(),
  sort: z.enum(['name', 'score', 'created', 'checked', 'analyzed', 'municipality', 'industry', 'status', 'stage']).optional(),
  dir: z.enum(['asc', 'desc']).optional(),
  page: z.coerce.number().int().min(1).max(100000).optional(),
  pageSize: z.coerce.number().int().min(1).max(200).optional(),
});

/** Read filters from URLSearchParams, ignoring empty values. */
export function filtersFromSearch(sp: URLSearchParams | Record<string, string | string[] | undefined>) {
  const obj: Record<string, string> = {};
  const entries = sp instanceof URLSearchParams ? Array.from(sp.entries()) : Object.entries(sp).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v] as const);
  for (const [k, v] of entries) if (v) obj[k] = String(v);
  if (obj.favorite && obj.favorite !== 'true') delete obj.favorite;
  const r = filtersSchema.safeParse(obj);
  return r.success ? r.data : {};
}

export const styleSchema = z.enum(SITE_STYLES);
export const draftKindSchema = z.enum(DRAFT_KINDS);
