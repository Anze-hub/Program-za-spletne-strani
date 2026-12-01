import 'server-only';
import fs from 'node:fs';
import path from 'node:path';
import { authMode, dbMode, env } from './env';

export interface Tx {
  query<T = Record<string, any>>(sql: string, params?: unknown[]): Promise<T[]>;
  one<T = Record<string, any>>(sql: string, params?: unknown[]): Promise<T | null>;
}

interface Driver {
  /** Runs fn inside a transaction. When userId is set, RLS applies as that user. */
  tx<T>(userId: string | null, fn: (tx: Tx) => Promise<T>): Promise<T>;
  exec(sql: string): Promise<void>;
}

type G = typeof globalThis & { __wlDriver?: Promise<Driver>; __wlMigrated?: Promise<void> };
const g = globalThis as G;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function createPglite(): Promise<Driver> {
  const { PGlite } = await import('@electric-sql/pglite');
  const dir = path.resolve(env.dataDir, 'pglite');
  fs.mkdirSync(dir, { recursive: true });
  const db = new PGlite(dir);
  await db.waitReady;
  return {
    async exec(sql) {
      await db.exec(sql);
    },
    async tx(userId, fn) {
      return db.transaction(async (t) => {
        if (userId) {
          await t.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: userId, role: 'authenticated' })]);
          await t.exec('set local role authenticated');
        }
        const wrapped: Tx = {
          async query(sql, params) {
            return (await t.query(sql, params as any[])).rows as any[];
          },
          async one(sql, params) {
            const r = (await t.query(sql, params as any[])).rows as any[];
            return r[0] ?? null;
          },
        };
        return fn(wrapped);
      });
    },
  };
}

/**
 * postgres.js infers parameter types from the server; a JSON string bound to a jsonb parameter would be
 * JSON-encoded a second time. Casting through text keeps the value exactly as we serialized it.
 */
function pgText(q: string) {
  return q.replace(/(\$\d+)::jsonb/g, '$1::text::jsonb');
}

async function createPostgres(): Promise<Driver> {
  const postgres = (await import('postgres')).default;
  const sql = postgres(env.databaseUrl, {
    prepare: false, // required for the Supabase transaction pooler
    max: Number(process.env.DATABASE_POOL_SIZE || 5),
    idle_timeout: 20,
    connect_timeout: 15,
    onnotice: () => {},
  });
  return {
    async exec(text) {
      await sql.unsafe(text);
    },
    async tx(userId, fn) {
      return (await sql.begin(async (t: any) => {
        if (userId) {
          await t.unsafe(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: userId, role: 'authenticated' })]);
          await t.unsafe('set local role authenticated');
        }
        const wrapped: Tx = {
          async query(q, params) {
            return Array.from(await t.unsafe(pgText(q), (params ?? []) as any[])) as any[];
          },
          async one(q, params) {
            const r = Array.from(await t.unsafe(pgText(q), (params ?? []) as any[])) as any[];
            return r[0] ?? null;
          },
        };
        return fn(wrapped);
      })) as any;
    },
  };
}

async function getDriver(): Promise<Driver> {
  if (!g.__wlDriver) g.__wlDriver = dbMode === 'pglite' ? createPglite() : createPostgres();
  const driver = await g.__wlDriver;
  if (!g.__wlMigrated) g.__wlMigrated = migrate(driver).catch((e) => { g.__wlMigrated = undefined; throw e; });
  await g.__wlMigrated;
  return driver;
}

/**
 * Applies migrations automatically in local mode. With Supabase, migrations are applied with
 * `npm run db:migrate` or the Supabase CLI (set AUTO_MIGRATE=true to apply them at startup).
 */
async function migrate(driver: Driver) {
  const auto = authMode === 'local' || process.env.AUTO_MIGRATE === 'true';
  if (!auto) return;
  const root = process.cwd();
  if (authMode === 'local') {
    await driver.exec(fs.readFileSync(path.join(root, 'supabase/local/auth_shim.sql'), 'utf8'));
  }
  await driver.exec(`create table if not exists public._weblead_migrations (name text primary key, applied_at timestamptz not null default now())`);
  const dir = path.join(root, 'supabase/migrations');
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.sql')).sort();
  for (const f of files) {
    const done = await driver.tx(null, (t) => t.one(`select name from public._weblead_migrations where name = $1`, [f]));
    if (done) continue;
    await driver.exec(fs.readFileSync(path.join(dir, f), 'utf8'));
    await driver.tx(null, (t) => t.query(`insert into public._weblead_migrations(name) values ($1) on conflict do nothing`, [f]));
  }
}

/** Run queries as a user: Row Level Security restricts access to that user's rows. */
export async function asUser<T>(userId: string, fn: (tx: Tx) => Promise<T>): Promise<T> {
  if (!UUID_RE.test(userId)) throw new Error('Invalid user id');
  const d = await getDriver();
  return d.tx(userId, fn);
}

/** Privileged access (bypasses RLS). Only for auth bookkeeping, the job claimer and the scheduler. */
export async function asService<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
  const d = await getDriver();
  return d.tx(null, fn);
}
