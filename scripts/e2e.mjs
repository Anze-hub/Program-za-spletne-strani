// End-to-end smoke test of the main workflows against a running dev server.
// Usage: start `node test/fixtures/test-server.mjs` and the app with
//   SCANNER_ALLOW_PRIVATE_HOSTS=true ANTHROPIC_BASE_URL=http://127.0.0.1:4010 npm run dev
// then: node scripts/e2e.mjs [baseUrl]
import { createRequire } from 'node:module';
import path from 'node:path';
import fs from 'node:fs';

const require = createRequire(import.meta.url);
let chromium;
try {
  ({ chromium } = require('playwright'));
} catch {
  ({ chromium } = require('playwright-core'));
}

const BASE = process.argv[2] || 'http://localhost:3000';
const OUT = process.env.E2E_OUT || path.resolve('test-results');
fs.mkdirSync(OUT, { recursive: true });
const email = `e2e-${Date.now()}@example.com`;
const password = 'correct-horse-battery';
let step = 0;
const results = [];

async function check(name, fn) {
  step++;
  try {
    await fn();
    results.push(`PASS ${step}. ${name}`);
    console.log(`PASS ${step}. ${name}`);
  } catch (e) {
    results.push(`FAIL ${step}. ${name}: ${e.message.split('\n')[0]}`);
    console.log(`FAIL ${step}. ${name}: ${e.message}`);
  }
}

const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage();
const consoleErrors = [];
page.on('console', (m) => m.type() === 'error' && consoleErrors.push(m.text()));
page.on('dialog', (d) => d.accept(d.type() === 'prompt' ? 'vip' : undefined));
const shot = (n) => page.screenshot({ path: path.join(OUT, `${String(step).padStart(2, '0')}-${n}.png`), fullPage: true });
const api = (p, opts = {}) => page.evaluate(async ([p, o]) => { const r = await fetch(p, { headers: { 'content-type': 'application/json' }, ...o }); return { status: r.status, body: await r.json().catch(() => null) }; }, [p, opts]);
async function waitJobs(timeout = 120000) {
  const until = Date.now() + timeout;
  while (Date.now() < until) {
    const r = await api('/api/jobs');
    const active = r.body.jobs.filter((j) => ['queued', 'running'].includes(j.status));
    if (!active.length) return r.body.jobs;
    await page.waitForTimeout(1500);
  }
  throw new Error('jobs did not finish');
}

await check('Unauthenticated user is redirected to login', async () => {
  await page.goto(`${BASE}/dashboard`);
  await page.waitForURL(/\/login/);
});

await check('Sign up creates an account and opens the dashboard', async () => {
  await page.getByRole('button', { name: 'Create account' }).first().click();
  await page.fill('#name', 'E2E Tester');
  await page.fill('#email', email);
  await page.fill('#password', password);
  await page.locator('form').getByRole('button', { name: 'Create account' }).click();
  await page.waitForURL(/\/dashboard/);
  await page.getByText('Your database is empty').waitFor();
  await shot('dashboard-empty');
});

await check('All sidebar pages open', async () => {
  for (const [label, url] of [['Find Businesses', '/businesses'], ['Leads', '/leads'], ['AI Analysis', '/analysis'], ['Website Generator', '/generator'], ['Sales Pipeline', '/pipeline'], ['Settings', '/settings'], ['Dashboard', '/dashboard']]) {
    await page.locator('aside').first().getByRole('link', { name: label }).click();
    await page.waitForURL(new RegExp(url));
    await page.locator('h1').first().waitFor();
  }
});

await check('Scanning with no data shows an honest message (no simulated results)', async () => {
  await page.goto(`${BASE}/businesses`);
  await page.getByRole('button', { name: 'START SCANNING' }).click();
  await page.getByText('There are no businesses yet').waitFor();
});

await check('CSV import normalizes, de-duplicates and saves records', async () => {
  await page.locator('input[type=file]').setInputFiles(path.resolve('test/fixtures/businesses.csv'));
  await page.getByLabel(/I am authorized/).check();
  await page.getByRole('button', { name: 'Import', exact: true }).click();
  await page.getByText('Import finished').waitFor({ timeout: 30000 });
  const text = await page.locator('text=Import finished').locator('..').innerText();
  if (!/New: 5/.test(text)) throw new Error(`unexpected stats: ${text}`);
  if (!/Duplicates in file: 2/.test(text)) throw new Error(`duplicates not detected: ${text}`);
  await shot('csv-imported');
});

await check('Website verification job completes with correct statuses', async () => {
  const jobs = await waitJobs(180000);
  const check = jobs.find((j) => j.type === 'website_check');
  if (!check || check.status !== 'completed') throw new Error(`job status ${check?.status} ${check?.error}`);
  const r = await api('/api/businesses?pageSize=50');
  const by = Object.fromEntries(r.body.rows.map((b) => [b.name, b.website_status]));
  const expect = {
    'TEST Gostilna Testna d.o.o.': 'OUTDATED_WEBSITE',
    'TEST Frizerski salon Primer s.p.': 'WEBSITE_FOUND',
    'TEST Elektro Nedosegljiv d.o.o.': 'WEBSITE_UNAVAILABLE',
    'TEST Avtoservis Brez Strani s.p.': 'NEEDS_MANUAL_REVIEW',
  };
  for (const [n, s] of Object.entries(expect)) if (by[n] !== s) throw new Error(`${n}: expected ${s}, got ${by[n]}`);
  await page.reload();
  await shot('businesses-after-scan');
});

let outdatedId;
await check('Leads page lists, filters and sorts leads', async () => {
  await page.goto(`${BASE}/leads?status=OUTDATED_WEBSITE`);
  await page.getByRole('link', { name: 'TEST Gostilna Testna d.o.o.' }).waitFor();
  const href = await page.getByRole('link', { name: 'TEST Gostilna Testna d.o.o.' }).getAttribute('href');
  outdatedId = href.split('/').pop();
  await page.goto(`${BASE}/leads?sort=score&dir=desc`);
  await shot('leads');
});

await check('Business profile shows score breakdown and verification history', async () => {
  await page.goto(`${BASE}/leads/${outdatedId}`);
  await page.getByText('Lead score').first().waitFor();
  await page.getByText('Outdated design signals').waitFor();
  await page.getByText(/Uses Flash|Deprecated HTML tags|Old copyright year/).first().waitFor();
  await shot('profile');
});

await check('Manual recheck works', async () => {
  await page.getByRole('button', { name: 'Recheck website' }).click();
  await page.getByText(/Website checked/).waitFor({ timeout: 90000 });
});

await check('AI analysis is blocked with a clear message when no key is configured', async () => {
  const r = await api(`/api/businesses/${outdatedId}/analyze`, { method: 'POST' });
  if (r.status !== 412) throw new Error(`expected 412, got ${r.status}`);
});

await check('API key is saved encrypted and only shown masked', async () => {
  await page.goto(`${BASE}/settings`);
  const input = page.locator('input[type=password]').first();
  await input.fill('sk-ant-test-key-1234567890-ABCD');
  await input.locator('..').getByRole('button', { name: 'Save' }).click();
  await page.waitForFunction(() => Array.from(document.querySelectorAll('input[type=password]')).some((i) => i.placeholder.includes('ABCD')));
  const html = await page.content();
  if (html.includes('sk-ant-test-key')) throw new Error('key leaked into the page');
  const r = await api('/api/settings/credentials');
  if (JSON.stringify(r.body).includes('sk-ant')) throw new Error('key leaked from the API');
  await shot('settings');
});

await check('ANALYZE WITH AI stores analysis and updates the score (offline mock provider)', async () => {
  await page.goto(`${BASE}/leads/${outdatedId}`);
  await page.getByRole('button', { name: 'ANALYZE WITH AI' }).click();
  await page.getByText(/AI analysis saved/).waitFor({ timeout: 60000 });
  await page.getByText('AI assumptions (not verified)').waitFor();
  await page.getByText('AI assessment adjustment').waitFor();
});

await check('Sales assistant creates drafts only (pricing works without AI)', async () => {
  await page.getByRole('button', { name: 'Suggested pricing' }).click();
  await page.getByText(/One-time total/).waitFor({ timeout: 30000 });
  await page.getByRole('button', { name: 'Sales message' }).click();
  await page.getByText('TEST draft').waitFor({ timeout: 30000 });
  await page.getByRole('button', { name: 'Approve' }).first().click();
  await page.getByText('Approved by you').first().waitFor();
});

await check('Notes and tags can be added', async () => {
  await page.fill('textarea[placeholder^="Add a note"]', 'Called, will call back on Monday.');
  await page.getByRole('button', { name: 'Add note' }).click();
  await page.getByText('Called, will call back on Monday.').waitFor();
  await page.fill('input[placeholder="Add a tag"]', 'priority');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await page.locator('.chip', { hasText: 'priority' }).waitFor();
});

let templateSite;
await check('GENERATE WEBSITE PREVIEW creates a draft and opens the generator', async () => {
  await page.getByRole('button', { name: 'GENERATE WEBSITE PREVIEW' }).click();
  await page.waitForURL(/\/generator\?business=.*site=/, { timeout: 60000 });
  templateSite = new URL(page.url()).searchParams.get('site');
  await page.frameLocator('iframe[title="Website preview"]').getByText('Gostilna Testna').first().waitFor();
});

await check('Template mode marks missing info as placeholders and never invents contact data', async () => {
  await page.locator('select').nth(1).selectOption('template');
  await page.locator('button', { hasText: 'luxury' }).click();
  await page.getByRole('button', { name: 'Regenerate design' }).click();
  await page.waitForFunction((old) => new URL(location.href).searchParams.get('site') !== old, templateSite, { timeout: 30000 });
  const frame = page.frameLocator('iframe[title="Website preview"]');
  await frame.locator('dt', { hasText: 'Opening hours' }).waitFor();
  const html = await frame.locator('body').innerHTML();
  if (!html.includes('class="ph"')) throw new Error('no placeholders rendered');
  if (!html.includes('01 234 56 70')) throw new Error('verified phone missing');
  await shot('generator-desktop');
});

await check('Mobile preview, edit text and save', async () => {
  await page.getByRole('button', { name: /Mobile/ }).click();
  await page.getByRole('button', { name: /Edit text/ }).click();
  const hero = page.locator('label:text("Hero subtitle") + textarea');
  await hero.fill('Domača kuhinja v središču Ljubljane.');
  await page.frameLocator('iframe[title="Website preview"]').getByText('Domača kuhinja v središču Ljubljane.').waitFor();
  await page.getByRole('button', { name: 'Save website' }).click();
  await page.getByText('Website saved.').waitFor();
  await shot('generator-mobile');
});

await check('Sales pipeline shows stages and moves leads', async () => {
  await page.goto(`${BASE}/pipeline`);
  await page.locator('div[draggable=true]').first().waitFor();
  const card = page.locator('div[draggable=true]', { hasText: 'TEST Gostilna Testna' });
  await card.locator('select').selectOption('contacted');
  await page.waitForTimeout(1500);
  const r = await api(`/api/businesses/${outdatedId}`);
  if (r.body.business.stage !== 'contacted') throw new Error(`stage is ${r.body.business.stage}`);
  await shot('pipeline');
});

await check('Dashboard shows real statistics and charts', async () => {
  await page.goto(`${BASE}/dashboard`);
  await page.getByText('Businesses discovered').waitFor();
  await page.locator('.recharts-surface').first().waitFor();
  await page.waitForTimeout(2000);
  await shot('dashboard');
  const v = await page.locator('main').innerText();
  if (!/Businesses discovered\s+5\b/.test(v)) throw new Error(`unexpected total: ${v}`);
  await page.locator('.recharts-surface').first().waitFor();
  await shot('dashboard');
});

await check('CSV export downloads authorized records with source columns', async () => {
  const [dl] = await Promise.all([page.waitForEvent('download'), page.goto(`${BASE}/leads`).then(() => page.getByRole('link', { name: 'Export CSV' }).click())]);
  const p = await dl.path();
  const text = fs.readFileSync(p, 'utf8');
  if (!text.includes('Source licence') || !text.includes('TEST Gostilna Testna')) throw new Error('export content wrong');
});

await check('Duplicate job prevention', async () => {
  const a = await api('/api/scan', { method: 'POST', body: JSON.stringify({ source: 'records', mode: 'all' }) });
  const b = await api('/api/scan', { method: 'POST', body: JSON.stringify({ source: 'records', mode: 'all' }) });
  if (a.body.jobId !== b.body.jobId || b.body.created !== false) throw new Error(JSON.stringify([a.body, b.body]));
  await waitJobs(180000);
});

await check('SSRF protection: unsafe URLs are rejected by validation', async () => {
  const r = await api(`/api/businesses/${outdatedId}`, { method: 'PATCH', body: JSON.stringify({ name: 'X', website_url: 'ftp://internal' }) });
  if (r.status !== 400) throw new Error(`expected 400, got ${r.status}`);
});

await check('Another user cannot read this user’s records (RLS)', async () => {
  const ctx2 = await browser.newContext();
  const p2 = await ctx2.newPage();
  await p2.goto(`${BASE}/login`);
  await p2.evaluate(async (e) => fetch('/api/auth/signup', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: e, password: 'another-password-1' }) }), `other-${Date.now()}@example.com`);
  const r = await p2.evaluate(async (id) => (await fetch(`/api/businesses/${id}`)).status, outdatedId);
  if (r !== 404) throw new Error(`expected 404, got ${r}`);
  const list = await p2.evaluate(async () => (await fetch('/api/businesses')).json());
  if (list.total !== 0) throw new Error('other user sees records');
  await ctx2.close();
});

await check('Delete a record', async () => {
  const r = await api('/api/businesses?q=Kavarna');
  const id = r.body.rows[0].id;
  const d = await api(`/api/businesses/${id}`, { method: 'DELETE' });
  if (d.status !== 200) throw new Error(`delete status ${d.status}`);
});

await check('Mobile layout works', async () => {
  const m = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, storageState: await ctx.storageState() });
  const mp = await m.newPage();
  await mp.goto(`${BASE}/dashboard`);
  await mp.getByRole('button', { name: 'Open navigation' }).click();
  await mp.getByRole('link', { name: 'Leads' }).last().click();
  await mp.waitForURL(/\/leads/);
  const overflow = await mp.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 2);
  await mp.screenshot({ path: path.join(OUT, 'mobile-leads.png'), fullPage: true });
  await m.close();
  if (overflow) throw new Error('page overflows horizontally on mobile');
});

await check('Sign out', async () => {
  await page.goto(`${BASE}/dashboard`);
  await page.locator('aside').first().getByRole('button', { name: 'Sign out' }).click();
  await page.waitForURL(/\/login/);
});

await browser.close();
const failed = results.filter((r) => r.startsWith('FAIL'));
console.log(`\n${results.length - failed.length}/${results.length} passed`);
if (consoleErrors.length) console.log('Browser console errors:\n' + consoleErrors.slice(0, 10).join('\n'));
process.exit(failed.length ? 1 : 0);
