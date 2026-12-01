// Applies supabase/migrations/*.sql to DATABASE_URL (e.g. your Supabase project's direct connection string).
// Usage: DATABASE_URL=postgres://... npm run db:migrate
// For local development without Supabase this is not needed: the app migrates its embedded database on start.
import fs from 'node:fs';
import path from 'node:path';
import postgres from 'postgres';

const url = process.env.DATABASE_URL;
if (!url) {
  console.error('DATABASE_URL is not set');
  process.exit(1);
}
const sql = postgres(url, { prepare: false, max: 1, onnotice: () => {} });
const withShim = process.argv.includes('--local-auth-shim');
try {
  if (withShim) await sql.unsafe(fs.readFileSync('supabase/local/auth_shim.sql', 'utf8'));
  await sql.unsafe('create table if not exists public._weblead_migrations (name text primary key, applied_at timestamptz not null default now())');
  const dir = 'supabase/migrations';
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.sql')).sort()) {
    const [done] = await sql`select 1 from public._weblead_migrations where name = ${f}`;
    if (done) {
      console.log(`skip  ${f}`);
      continue;
    }
    await sql.begin(async (tx) => {
      await tx.unsafe(fs.readFileSync(path.join(dir, f), 'utf8'));
      await tx`insert into public._weblead_migrations (name) values (${f})`;
    });
    console.log(`apply ${f}`);
  }
  console.log('Migrations complete.');
} catch (e) {
  console.error('Migration failed:', e.message);
  process.exitCode = 1;
} finally {
  await sql.end();
}
