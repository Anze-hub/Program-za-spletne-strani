-- WebLead AI: initial schema
-- Runs unchanged on Supabase (auth schema provided by Supabase) and in local mode
-- (auth schema provided by supabase/local/auth_shim.sql).
-- Every user-owned table has Row Level Security: a user can only see and change their own rows.

-- ---------------------------------------------------------------------------
-- helpers
-- ---------------------------------------------------------------------------
create or replace function public.set_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- users (profile row mirrored from auth.users)
-- ---------------------------------------------------------------------------
create table if not exists public.users (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  full_name text,
  settings jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create or replace function public.handle_new_auth_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.users (id, email, full_name)
  values (new.id, coalesce(new.email, ''), new.raw_user_meta_data->>'full_name')
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_auth_user();

-- ---------------------------------------------------------------------------
-- api_credentials: encrypted (AES-256-GCM, app-level) third-party API keys
-- ---------------------------------------------------------------------------
create table if not exists public.api_credentials (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  provider text not null check (provider in ('anthropic','openai','brave_search','google_cse')),
  ciphertext text not null,
  last4 text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, provider)
);

-- ---------------------------------------------------------------------------
-- data_sources: configured business data providers
-- ---------------------------------------------------------------------------
create table if not exists public.data_sources (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  type text not null check (type in ('csv_import','osm_overpass','ajpes','manual')),
  name text not null,
  enabled boolean not null default true,
  config jsonb not null default '{}'::jsonb,
  license text,
  last_run_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, type)
);

-- ---------------------------------------------------------------------------
-- businesses: verified business records from an authorized source
-- ---------------------------------------------------------------------------
create table if not exists public.businesses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  name text not null,
  normalized_name text not null,
  registration_number text,
  tax_number text,
  legal_form text,
  industry text,
  industry_code text,
  activity_description text,
  address text,
  postal_code text,
  city text,
  municipality text,
  region text,
  latitude double precision,
  longitude double precision,
  phone text,
  email text,
  website_url text,
  website_domain text,
  website_status text not null default 'NEEDS_MANUAL_REVIEW'
    check (website_status in ('NO_WEBSITE_FOUND','WEBSITE_FOUND','WEBSITE_UNAVAILABLE','OUTDATED_WEBSITE','NEEDS_MANUAL_REVIEW')),
  website_source text,
  website_confidence numeric(4,3),
  website_last_checked_at timestamptz,
  social_url text,
  source_id uuid references public.data_sources(id) on delete set null,
  source_type text not null,
  source_ref text,
  source_retrieved_at timestamptz not null,
  source_license text,
  dedupe_key text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists businesses_user_regnum_uq on public.businesses (user_id, registration_number) where registration_number is not null;
create unique index if not exists businesses_user_source_ref_uq on public.businesses (user_id, source_type, source_ref) where source_ref is not null;
create unique index if not exists businesses_user_dedupe_uq on public.businesses (user_id, dedupe_key);
create index if not exists businesses_user_domain_idx on public.businesses (user_id, website_domain);
create index if not exists businesses_user_municipality_idx on public.businesses (user_id, municipality);
create index if not exists businesses_user_region_idx on public.businesses (user_id, region);
create index if not exists businesses_user_industry_idx on public.businesses (user_id, industry);
create index if not exists businesses_user_status_idx on public.businesses (user_id, website_status);
create index if not exists businesses_user_created_idx on public.businesses (user_id, created_at desc);

-- ---------------------------------------------------------------------------
-- website_checks: history of every verification run
-- ---------------------------------------------------------------------------
create table if not exists public.website_checks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  business_id uuid not null references public.businesses(id) on delete cascade,
  url text,
  final_url text,
  detection_source text,
  status text not null check (status in ('NO_WEBSITE_FOUND','WEBSITE_FOUND','WEBSITE_UNAVAILABLE','OUTDATED_WEBSITE','NEEDS_MANUAL_REVIEW')),
  http_status integer,
  dns_resolved boolean,
  https boolean,
  redirect_chain jsonb not null default '[]'::jsonb,
  response_time_ms integer,
  robots_allowed boolean,
  mobile jsonb,
  performance jsonb,
  contact jsonb,
  outdated_signals jsonb not null default '[]'::jsonb,
  outdated_score integer,
  analysis jsonb not null default '{}'::jsonb,
  confidence numeric(4,3),
  error text,
  checked_at timestamptz not null default now()
);
create index if not exists website_checks_business_idx on public.website_checks (business_id, checked_at desc);
create index if not exists website_checks_user_idx on public.website_checks (user_id, checked_at desc);

-- ---------------------------------------------------------------------------
-- ai_analyses
-- ---------------------------------------------------------------------------
create table if not exists public.ai_analyses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  business_id uuid not null references public.businesses(id) on delete cascade,
  provider text not null,
  model text not null,
  industry text,
  services jsonb not null default '[]'::jsonb,
  website_benefit text,
  recommended_website_type text,
  recommended_features jsonb not null default '[]'::jsonb,
  problems_solved jsonb not null default '[]'::jsonb,
  suggested_improvements jsonb not null default '[]'::jsonb,
  verified_facts jsonb not null default '[]'::jsonb,
  assumptions jsonb not null default '[]'::jsonb,
  confidence numeric(4,3),
  score_adjustment integer not null default 0,
  score_adjustment_reason text,
  lead_score integer,
  score_breakdown jsonb not null default '[]'::jsonb,
  raw_response jsonb,
  created_at timestamptz not null default now()
);
create index if not exists ai_analyses_business_idx on public.ai_analyses (business_id, created_at desc);
create index if not exists ai_analyses_user_idx on public.ai_analyses (user_id, created_at desc);

-- ---------------------------------------------------------------------------
-- generated_websites: stored separately from the business record
-- ---------------------------------------------------------------------------
create table if not exists public.generated_websites (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  business_id uuid not null references public.businesses(id) on delete cascade,
  style text not null check (style in ('modern','minimalist','luxury','corporate','creative')),
  variant integer not null default 0,
  title text not null,
  content jsonb not null,
  html text not null,
  generator text not null check (generator in ('ai','template')),
  provider text,
  model text,
  status text not null default 'draft' check (status in ('draft','saved')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists generated_websites_business_idx on public.generated_websites (business_id, created_at desc);
create index if not exists generated_websites_user_idx on public.generated_websites (user_id, created_at desc);

-- ---------------------------------------------------------------------------
-- leads: sales state for a business (1:1)
-- ---------------------------------------------------------------------------
create table if not exists public.leads (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  business_id uuid not null unique references public.businesses(id) on delete cascade,
  stage text not null default 'new_lead' check (stage in
    ('new_lead','analyzed','preview_created','ready_for_contact','contacted','interested','negotiation','client','lost')),
  score integer check (score between 0 and 100),
  score_breakdown jsonb not null default '[]'::jsonb,
  score_updated_at timestamptz,
  deal_value numeric(12,2),
  is_favorite boolean not null default false,
  tags text[] not null default '{}',
  last_analyzed_at timestamptz,
  stage_changed_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists leads_user_stage_idx on public.leads (user_id, stage);
create index if not exists leads_user_score_idx on public.leads (user_id, score desc nulls last);

-- ---------------------------------------------------------------------------
-- sales_notes: notes, stage history and AI sales drafts (never sent automatically)
-- ---------------------------------------------------------------------------
create table if not exists public.sales_notes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  business_id uuid not null references public.businesses(id) on delete cascade,
  kind text not null check (kind in ('note','stage_change','proposal','message','improvements','preview_description','pricing')),
  title text,
  body text not null,
  metadata jsonb not null default '{}'::jsonb,
  draft_status text check (draft_status in ('draft','approved','archived')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists sales_notes_business_idx on public.sales_notes (business_id, created_at desc);

-- ---------------------------------------------------------------------------
-- discovery_jobs: background job queue (discovery, checks, AI, generation)
-- ---------------------------------------------------------------------------
create table if not exists public.discovery_jobs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  type text not null check (type in ('discovery','csv_import','website_check','ai_analysis','scheduled_scan')),
  status text not null default 'queued' check (status in ('queued','running','completed','failed','cancelled')),
  params jsonb not null default '{}'::jsonb,
  progress integer not null default 0 check (progress between 0 and 100),
  total integer not null default 0,
  processed integer not null default 0,
  succeeded integer not null default 0,
  failed integer not null default 0,
  result jsonb not null default '{}'::jsonb,
  error text,
  attempts integer not null default 0,
  max_attempts integer not null default 3,
  dedupe_key text,
  scheduled_for timestamptz not null default now(),
  locked_at timestamptz,
  started_at timestamptz,
  finished_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
-- duplicate-job prevention: only one active job per dedupe key and user
create unique index if not exists discovery_jobs_active_dedupe_uq on public.discovery_jobs (user_id, dedupe_key)
  where dedupe_key is not null and status in ('queued','running');
create index if not exists discovery_jobs_queue_idx on public.discovery_jobs (status, scheduled_for);
create index if not exists discovery_jobs_user_idx on public.discovery_jobs (user_id, created_at desc);

-- ---------------------------------------------------------------------------
-- notifications: promising leads and job results
-- ---------------------------------------------------------------------------
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  business_id uuid references public.businesses(id) on delete cascade,
  title text not null,
  body text,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists notifications_user_idx on public.notifications (user_id, created_at desc);

-- ---------------------------------------------------------------------------
-- audit_logs (append-only for users)
-- ---------------------------------------------------------------------------
create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.users(id) on delete cascade,
  action text not null,
  entity_type text,
  entity_id uuid,
  details jsonb not null default '{}'::jsonb,
  ip text,
  created_at timestamptz not null default now()
);
create index if not exists audit_logs_user_idx on public.audit_logs (user_id, created_at desc);

-- ---------------------------------------------------------------------------
-- updated_at triggers
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['users','api_credentials','data_sources','businesses','generated_websites','leads','sales_notes','discovery_jobs']
  loop
    execute format('drop trigger if exists %I_updated_at on public.%I', t, t);
    execute format('create trigger %I_updated_at before update on public.%I for each row execute function public.set_updated_at()', t, t);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------
alter table public.users enable row level security;
drop policy if exists users_self on public.users;
create policy users_self on public.users for all to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

do $$
declare t text;
begin
  foreach t in array array['api_credentials','data_sources','businesses','website_checks','ai_analyses','generated_websites','leads','sales_notes','discovery_jobs','notifications']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists %I_owner on public.%I', t, t);
    execute format('create policy %I_owner on public.%I for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid())', t, t);
  end loop;
end $$;

alter table public.audit_logs enable row level security;
drop policy if exists audit_logs_read on public.audit_logs;
drop policy if exists audit_logs_insert on public.audit_logs;
create policy audit_logs_read on public.audit_logs for select to authenticated using (user_id = auth.uid());
create policy audit_logs_insert on public.audit_logs for insert to authenticated with check (user_id = auth.uid());

-- Grants: the API key credentials table is never exposed to the browser-facing anon role.
revoke all on all tables in schema public from anon;
grant usage on schema public to authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
revoke update, delete on public.audit_logs from authenticated;
