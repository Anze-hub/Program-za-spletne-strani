import 'server-only';

/** Central server-side configuration. Secrets are only ever read on the server. */
export const env = {
  supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL || '',
  supabaseAnonKey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '',
  databaseUrl: process.env.DATABASE_URL || '',
  encryptionKey: process.env.APP_ENCRYPTION_KEY || '',
  sessionSecret: process.env.SESSION_SECRET || '',
  cronSecret: process.env.CRON_SECRET || '',
  anthropicApiKey: process.env.ANTHROPIC_API_KEY || '',
  openaiApiKey: process.env.OPENAI_API_KEY || '',
  braveApiKey: process.env.BRAVE_SEARCH_API_KEY || '',
  googleCseKey: process.env.GOOGLE_CSE_API_KEY || '',
  googleCseCx: process.env.GOOGLE_CSE_CX || '',
  dataDir: process.env.WEBLEAD_DATA_DIR || '.data',
  chromiumPath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || '',
  /** Development-only escape hatch so the scanner can be tested against a local test server. */
  allowPrivateScanTargets:
    process.env.NODE_ENV !== 'production' && process.env.SCANNER_ALLOW_PRIVATE_HOSTS === 'true',
  internalScheduler: process.env.ENABLE_INTERNAL_SCHEDULER !== 'false',
  isProduction: process.env.NODE_ENV === 'production',
};

/** Supabase Auth is used when its public URL and anon key are configured; otherwise local auth. */
export const authMode: 'supabase' | 'local' = env.supabaseUrl && env.supabaseAnonKey ? 'supabase' : 'local';

/** Postgres via DATABASE_URL (Supabase or any Postgres), otherwise an embedded PGlite database. */
export const dbMode: 'postgres' | 'pglite' = env.databaseUrl ? 'postgres' : 'pglite';
