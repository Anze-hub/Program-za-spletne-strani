# WebLead AI

AI-powered business prospecting for Slovenia. WebLead AI imports businesses from authorized sources, verifies whether they have a working, modern website, scores them as leads with an explainable 0–100 score, analyzes them with AI, generates website previews you can show them, and tracks the sale in a pipeline.

**Stack:** Next.js 15 (App Router, TypeScript) · Tailwind CSS · PostgreSQL / Supabase with Row Level Security · Playwright (headless Chromium) · Recharts · Lucide · provider-independent AI service (Anthropic Claude or OpenAI).

---

## Quick start (local, no accounts or keys needed)

```bash
npm install
npm run dev
# open http://localhost:3000 and create an account
```

Without Supabase variables the app runs in **local mode**:

- accounts are stored in an embedded PostgreSQL database (PGlite) under `./.data`,
- the same SQL schema and the same Row Level Security policies as production are applied automatically,
- encryption and session secrets are generated once into `./.data`.

To get started, go to **Find Businesses** and either import a CSV (for example an AJPES export) or run a discovery from OpenStreetMap.

For mobile/performance analysis, Chromium must be available: `npx playwright-core install chromium` (or set `PLAYWRIGHT_CHROMIUM_EXECUTABLE`). Without it, website checks still run (DNS, HTTP, content and contact analysis), and the check records that the browser analysis was unavailable.

## What works without API keys

| Feature | Without keys | Needs |
|---|---|---|
| Auth, dashboard, leads, profiles, notes, tags, favorites, CSV export | ✅ | |
| CSV import (AJPES / licensed exports) with normalization and duplicate detection | ✅ | |
| OpenStreetMap discovery (ODbL open data) | ✅ | Outbound access to the Overpass API |
| Website verification: DNS, HTTP/HTTPS, redirects, robots.txt, content, contact info, outdated signals | ✅ | |
| Mobile usability and load performance (headless Chromium) | ✅ | Chromium installed |
| Finding websites for businesses that have none on record | ⚠️ Marked *Needs manual review* | Brave Search API or Google Programmable Search key |
| Explainable lead score | ✅ | |
| Website generator (template mode, verified data plus placeholders) | ✅ | |
| Pricing estimate, revenue calculator, pipeline | ✅ | |
| AI analysis, AI website copy, AI sales drafts | ❌ (clear setup screen) | Anthropic or OpenAI key |
| AJPES direct API | ❌ (shown as *Not connected*) | AJPES data-use agreement |

API keys can be saved per user in **Settings → API keys** (encrypted with AES-256-GCM, only the last 4 characters are ever shown) or provided as environment variables.

## Production deployment (Supabase)

1. Create a Supabase project.
2. Apply the schema: `DATABASE_URL="<supabase connection string>" npm run db:migrate` (or paste `supabase/migrations/0001_init.sql` into the SQL editor).
3. Set the environment variables from `.env.example`:
   - `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` (Supabase Auth),
   - `DATABASE_URL` (server-side connection; use the transaction pooler on serverless hosts),
   - `APP_ENCRYPTION_KEY`, `SESSION_SECRET`, `CRON_SECRET` (`openssl rand -base64 32`),
   - optionally `ANTHROPIC_API_KEY` / `OPENAI_API_KEY`, `BRAVE_SEARCH_API_KEY` or `GOOGLE_CSE_API_KEY` + `GOOGLE_CSE_CX`.
4. Deploy.

**Recommended host: a long-running Node server** (Docker, Railway, Render, Fly.io, a VPS). The included `Dockerfile` installs Chromium, and the in-process scheduler and job worker run continuously.

**Vercel / serverless:** set `ENABLE_INTERNAL_SCHEDULER=false`. `vercel.json` calls `/api/cron/tick` every 10 minutes to run scheduled scans and process the job queue (sub-daily crons need a paid Vercel plan). Headless Chromium is not available there by default, so mobile rendering checks are skipped and recorded as unavailable.

## How it works

### Data model (`supabase/migrations/0001_init.sql`)
`users`, `businesses`, `website_checks`, `ai_analyses`, `generated_websites`, `leads`, `sales_notes`, `discovery_jobs`, `data_sources`, `audit_logs` (plus `api_credentials` and `notifications`). Every table has RLS policies of the form `user_id = auth.uid()`. The server connects with `DATABASE_URL` and runs each request inside a transaction as the `authenticated` role with the user's JWT claims, so RLS is enforced on every query, in addition to explicit `user_id` filters.

### Discovery and duplicate detection (`src/lib/sources`)
Providers are modular (`providers.ts`): CSV import, OpenStreetMap Overpass, and an AJPES placeholder that honestly reports *Not connected*. All records go through `importer.ts`: names are normalized (legal forms such as d.o.o. and s.p. stripped, diacritics folded), URLs canonicalized, social profiles separated from own websites, industries classified from SKD codes, and regions derived from municipalities. Duplicates are matched by registration number, source reference, normalized name + municipality, and website domain + municipality. Duplicates are merged by filling empty fields only. Every business stores its source, licence and retrieval date.

### Website verification (`src/lib/scanner`)
1. Candidate URLs: the source record, then a permitted search API, then domain guesses (`name.si`), which are accepted only if the page content matches the business name.
2. DNS resolution, HTTPS then HTTP, safe redirect following (max 5, each hop re-validated).
3. robots.txt is respected (configurable).
4. HTML analysis: viewport, copyright year, Flash/frames/table layouts, deprecated tags, old CMS versions, HTTPS, parked pages, and visible contact information.
5. Headless Chromium on a 390 px phone viewport: horizontal overflow, small text, load time, and request count.
6. Classification into *No website found / Website found / Website unavailable / Outdated website / Needs manual review* with a confidence score. **"No website found" requires several independent negative checks** (search plus domain guesses). An empty search alone only yields *Needs manual review*.

**SSRF protection:** only http(s) on ports 80/443; no credentials; localhost, internal TLDs, private, loopback, link-local, CGNAT, multicast and metadata IPs are blocked. The check happens at DNS lookup *and* at socket connect time (prevents DNS rebinding), on every redirect, and for every sub-request the headless browser makes.

### Lead score (`src/lib/scoring.ts`)
A rule-based score from verified data: website status, outdated design signals, poor mobile experience, no HTTPS, missing contact info, missing business info, social-only presence, and industry value. The AI may adjust it by at most ±10 points, and that adjustment is listed separately and labelled *AI assumption*. The profile page shows every factor with its evidence.

### AI (`src/lib/ai`)
`provider.ts` exposes one `json(system, user)` interface implemented for Anthropic and OpenAI. Prompts forbid inventing facts, and responses are validated with zod. The analysis separates *verified facts* from *assumptions*, and each service is tagged verified or inferred. If no key is configured, the UI says so, and nothing is simulated.

### Website generator (`src/lib/generator`)
Builds a self-contained, script-free, responsive HTML page in 5 styles (Modern, Minimalist, Luxury, Corporate, Creative), each with variants. Contact details always come from the verified record, never from the model. Missing information becomes a highlighted `[[placeholder]]`. Drafts are stored in `generated_websites`, separately from business data, with desktop/mobile preview, regenerate, text editing, save, open and download.

### Sales
The pipeline has 9 stages with drag-and-drop, and every move is written to the sales history. The AI sales assistant creates **drafts only** (proposal, message, improvement list, preview description) that must be reviewed and approved by a person. Nothing is ever sent automatically. Pricing estimates are rule-based, from your price list.

### Background jobs (`src/lib/jobs`)
A Postgres-backed queue (`discovery_jobs`) with status, progress, per-item error collection, automatic retries with exponential backoff, manual retry/cancel, stale-worker recovery, and **duplicate-job prevention** through a partial unique index on active jobs. It is processed in-process (`kickQueue`) and by the scheduler (in-process timer or `/api/cron/tick`). Scheduled scans re-check stale websites and optionally discover new businesses. Promising leads above the configured score create notifications.

### Security
Server-side only API keys (encrypted at rest), zod validation on every route, per-user rate limiting, login/sign-up throttling, RLS, an audit log of mutations, CSV formula-injection protection in exports, security headers, a CSP on served previews, and structured error logging without secrets.

## Testing

`scripts/e2e.mjs` drives a real browser through 26 workflows: auth, every page, CSV import and dedupe, scanning, status classification, profile, recheck, encrypted keys, AI analysis, assistant drafts, notes/tags, generator (template + edit + save + mobile), pipeline, dashboard, export, duplicate-job prevention, SSRF validation, cross-user isolation (RLS), delete, mobile layout, and sign-out. It runs offline against the fixtures in `test/fixtures` (sample websites and a mock AI endpoint used **only** by the test):

```bash
node test/fixtures/test-server.mjs &
SCANNER_ALLOW_PRIVATE_HOSTS=true ANTHROPIC_BASE_URL=http://127.0.0.1:4010 npm run dev &
npm run test:e2e
```

It passes on both the embedded database and a real PostgreSQL 16 (`DATABASE_URL=...`).

## Compliance notes
- No scraping of Google Maps or of sites that prohibit it. Website search uses official APIs only.
- OpenStreetMap data is ODbL: keep the attribution "© OpenStreetMap contributors" when you publish derived data.
- Only import data you are licensed to use. The CSV import asks for confirmation and stores the licence.
- Outreach must follow GDPR and ZEKom-2: drafts include sender placeholders and an opt-out line, and sending is always manual.
