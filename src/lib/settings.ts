import 'server-only';
import { z } from 'zod';
import { asUser, type Tx } from './db';
import { decryptSecret, encryptSecret } from './crypto';
import { env } from './env';
import { SITE_STYLES } from './constants';

export const settingsSchema = z.object({
  ai: z.object({
    provider: z.enum(['anthropic', 'openai']).default('anthropic'),
    anthropicModel: z.string().trim().min(1).max(100).default('claude-sonnet-5-5'),
    openaiModel: z.string().trim().min(1).max(100).default('gpt-4.1-mini'),
    autoAnalyzeAfterCheck: z.boolean().default(false),
  }).default({}),
  scanning: z.object({
    respectRobotsTxt: z.boolean().default(true),
    useBrowserAnalysis: z.boolean().default(true),
    requestTimeoutMs: z.number().int().min(3000).max(60000).default(15000),
    maxBusinessesPerScan: z.number().int().min(1).max(2000).default(200),
    recheckAfterDays: z.number().int().min(1).max(365).default(30),
    guessDomains: z.boolean().default(true),
    searchProvider: z.enum(['none', 'brave_search', 'google_cse']).default('none'),
    googleCseCx: z.string().trim().max(100).default(''),
  }).default({}),
  generator: z.object({
    defaultStyle: z.enum(SITE_STYLES).default('modern'),
    useAi: z.boolean().default(true),
  }).default({}),
  discovery: z.object({
    defaultRegion: z.string().max(100).default(''),
    defaultMunicipality: z.string().max(100).default(''),
    defaultIndustries: z.array(z.string().max(50)).max(20).default([]),
    autoQueueWebsiteChecks: z.boolean().default(true),
    scheduleEnabled: z.boolean().default(false),
    scheduleIntervalHours: z.number().int().min(1).max(24 * 30).default(24),
    lastScheduledRunAt: z.string().nullable().default(null),
    notifyMinScore: z.number().int().min(0).max(100).default(70),
  }).default({}),
  pricing: z.object({
    currency: z.string().max(5).default('EUR'),
    basePrice: z.number().min(0).max(1_000_000).default(900),
    perPage: z.number().min(0).max(100_000).default(150),
    bookingFeature: z.number().min(0).max(100_000).default(350),
    multilingual: z.number().min(0).max(100_000).default(300),
    ecommerce: z.number().min(0).max(100_000).default(1200),
    monthlyMaintenance: z.number().min(0).max(100_000).default(39),
    defaultDealValue: z.number().min(0).max(1_000_000).default(1200),
  }).default({}),
});

export type Settings = z.infer<typeof settingsSchema>;

export function parseSettings(raw: unknown): Settings {
  const r = settingsSchema.safeParse(raw ?? {});
  return r.success ? r.data : settingsSchema.parse({});
}

export async function getSettings(tx: Tx, userId: string): Promise<Settings> {
  const row = await tx.one<{ settings: unknown }>('select settings from public.users where id = $1', [userId]);
  return parseSettings(row?.settings);
}

export async function loadSettings(userId: string) {
  return asUser(userId, (tx) => getSettings(tx, userId));
}

export type CredentialProvider = 'anthropic' | 'openai' | 'brave_search' | 'google_cse';

export async function saveCredential(tx: Tx, userId: string, provider: CredentialProvider, value: string) {
  const trimmed = value.trim();
  await tx.query(
    `insert into public.api_credentials (user_id, provider, ciphertext, last4) values ($1, $2, $3, $4)
     on conflict (user_id, provider) do update set ciphertext = excluded.ciphertext, last4 = excluded.last4`,
    [userId, provider, encryptSecret(trimmed), trimmed.slice(-4)],
  );
}

export async function deleteCredential(tx: Tx, userId: string, provider: CredentialProvider) {
  await tx.query('delete from public.api_credentials where user_id = $1 and provider = $2', [userId, provider]);
}

/** Server-only: returns the decrypted key, falling back to environment variables. */
export async function getCredential(tx: Tx, userId: string, provider: CredentialProvider): Promise<string | null> {
  const row = await tx.one<{ ciphertext: string }>(
    'select ciphertext from public.api_credentials where user_id = $1 and provider = $2',
    [userId, provider],
  );
  if (row) {
    try {
      return decryptSecret(row.ciphertext);
    } catch {
      return null;
    }
  }
  const fromEnv = {
    anthropic: env.anthropicApiKey,
    openai: env.openaiApiKey,
    brave_search: env.braveApiKey,
    google_cse: env.googleCseKey,
  }[provider];
  return fromEnv || null;
}

export interface CredentialStatus {
  provider: CredentialProvider;
  configured: boolean;
  source: 'saved' | 'environment' | null;
  masked: string;
}

/** Safe for the browser: never contains the key itself. */
export async function credentialStatuses(tx: Tx, userId: string): Promise<CredentialStatus[]> {
  const rows = await tx.query<{ provider: CredentialProvider; last4: string }>(
    'select provider, last4 from public.api_credentials where user_id = $1',
    [userId],
  );
  const envMap: Record<CredentialProvider, string> = {
    anthropic: env.anthropicApiKey,
    openai: env.openaiApiKey,
    brave_search: env.braveApiKey,
    google_cse: env.googleCseKey,
  };
  return (['anthropic', 'openai', 'brave_search', 'google_cse'] as CredentialProvider[]).map((p) => {
    const saved = rows.find((r) => r.provider === p);
    if (saved) return { provider: p, configured: true, source: 'saved', masked: `••••••••${saved.last4}` };
    if (envMap[p]) return { provider: p, configured: true, source: 'environment', masked: `••••••••${envMap[p].slice(-4)}` };
    return { provider: p, configured: false, source: null, masked: '' };
  });
}
