'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Bot, CalendarClock, Database, Euro, KeyRound, Loader2, Palette, Radar, Trash2 } from 'lucide-react';
import { api } from '@/components/api';
import { REGIONS, INDUSTRIES } from '@/lib/slovenia';
import { SITE_STYLES } from '@/lib/constants';

type Settings = any;
type Cred = { provider: string; configured: boolean; source: string | null; masked: string };

function Section({ id, icon: Icon, title, description, children, onSave, saving, saved }: { id: string; icon: any; title: string; description: string; children: React.ReactNode; onSave?: () => void; saving?: boolean; saved?: boolean }) {
  return (
    <section id={id} className="card scroll-mt-6">
      <header className="flex items-start justify-between gap-3 border-b border-white/[0.05] px-5 py-3.5">
        <div>
          <h2 className="flex items-center gap-2 text-sm font-semibold text-white"><Icon size={15} className="text-brand-300" /> {title}</h2>
          <p className="mt-0.5 text-xs text-ink-400">{description}</p>
        </div>
        {onSave && (
          <button className="btn-secondary shrink-0 text-xs" onClick={onSave} disabled={saving}>
            {saving && <Loader2 size={14} className="animate-spin" />} {saved ? 'Saved' : 'Save'}
          </button>
        )}
      </header>
      <div className="p-5">{children}</div>
    </section>
  );
}

function Toggle({ label, checked, onChange, hint }: { label: string; checked: boolean; onChange: (v: boolean) => void; hint?: string }) {
  return (
    <label className="flex items-start gap-3 text-sm">
      <input type="checkbox" className="mt-1 accent-brand-500" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>
        <span className="text-ink-100">{label}</span>
        {hint && <span className="block text-xs text-ink-400">{hint}</span>}
      </span>
    </label>
  );
}

const CRED_LABEL: Record<string, string> = {
  anthropic: 'Anthropic API key',
  openai: 'OpenAI API key',
  brave_search: 'Brave Search API key',
  google_cse: 'Google Custom Search API key',
};

function KeyField({ cred, onChange }: { cred: Cred; onChange: (c: Cred[]) => void }) {
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  async function save() {
    setBusy(true);
    setErr(null);
    try {
      const r = await api<{ credentials: Cred[] }>('/api/settings/credentials', { method: 'PUT', body: { provider: cred.provider, key: value } });
      setValue('');
      onChange(r.credentials);
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  }
  async function remove() {
    if (!window.confirm('Remove this saved key?')) return;
    const r = await api<{ credentials: Cred[] }>('/api/settings/credentials', { method: 'DELETE', body: { provider: cred.provider } });
    onChange(r.credentials);
  }
  return (
    <div>
      <label className="label">{CRED_LABEL[cred.provider]}</label>
      <div className="flex gap-2">
        <input
          className="input font-mono"
          type="password"
          autoComplete="off"
          placeholder={cred.configured ? `${cred.masked}${cred.source === 'environment' ? ' (from environment)' : ''}` : 'Not configured'}
          value={value}
          onChange={(e) => setValue(e.target.value)}
        />
        <button className="btn-secondary" disabled={busy || value.trim().length < 10} onClick={save}>{busy && <Loader2 size={14} className="animate-spin" />} Save</button>
        {cred.source === 'saved' && <button className="btn-ghost px-2" onClick={remove} aria-label="Remove key"><Trash2 size={15} /></button>}
      </div>
      {err && <p className="mt-1 text-xs text-rose-300">{err}</p>}
    </div>
  );
}

export function SettingsForm({ initial, creds: initialCreds, providers }: { initial: Settings; creds: Cred[]; providers: any[] }) {
  const router = useRouter();
  const [s, setS] = useState<Settings>(initial);
  const [creds, setCreds] = useState<Cred[]>(initialCreds);
  const [saving, setSaving] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [osmEndpoint, setOsmEndpoint] = useState(providers.find((p) => p.type === 'osm_overpass')?.config?.endpoint ?? '');

  const set = (section: string, key: string, value: unknown) => setS((p: Settings) => ({ ...p, [section]: { ...p[section], [key]: value } }));
  const cred = (p: string) => creds.find((c) => c.provider === p)!;

  async function save(section: string) {
    setSaving(section);
    setErr(null);
    try {
      const r = await api<{ settings: Settings }>('/api/settings', { method: 'PATCH', body: { [section]: s[section] } });
      setS(r.settings);
      setSaved(section);
      setTimeout(() => setSaved(null), 2000);
      router.refresh();
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setSaving(null);
    }
  }

  async function saveSource(type: string, patch: Record<string, unknown>) {
    setErr(null);
    try {
      await api('/api/data-sources', { method: 'PATCH', body: { type, ...patch } });
      router.refresh();
    } catch (e: any) {
      setErr(e.message);
    }
  }

  const num = (v: string) => (v === '' ? 0 : Number(v));

  return (
    <div className="space-y-4">
      {err && <p className="rounded-md bg-rose-500/10 px-3 py-2 text-sm text-rose-200">{err}</p>}

      <Section id="ai" icon={Bot} title="AI provider" description="Provider-independent: switch between Anthropic Claude and OpenAI at any time." onSave={() => save('ai')} saving={saving === 'ai'} saved={saved === 'ai'}>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <div>
            <label className="label">Active provider</label>
            <select className="input" value={s.ai.provider} onChange={(e) => set('ai', 'provider', e.target.value)}>
              <option value="anthropic">Anthropic Claude</option>
              <option value="openai">OpenAI</option>
            </select>
          </div>
          <div>
            <label className="label">Anthropic model</label>
            <input className="input" value={s.ai.anthropicModel} onChange={(e) => set('ai', 'anthropicModel', e.target.value)} />
          </div>
          <div>
            <label className="label">OpenAI model</label>
            <input className="input" value={s.ai.openaiModel} onChange={(e) => set('ai', 'openaiModel', e.target.value)} />
          </div>
          <div className="md:col-span-3">
            <Toggle label="Analyze leads with AI automatically after each website check" checked={s.ai.autoAnalyzeAfterCheck} onChange={(v) => set('ai', 'autoAnalyzeAfterCheck', v)} hint="Uses API credits for every checked business." />
          </div>
        </div>
      </Section>

      <Section id="keys" icon={KeyRound} title="API keys" description="Stored encrypted (AES-256-GCM) on the server. Keys are never sent back to the browser; only the last 4 characters are shown. Environment variables are used as a fallback.">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <KeyField cred={cred('anthropic')} onChange={setCreds} />
          <KeyField cred={cred('openai')} onChange={setCreds} />
          <KeyField cred={cred('brave_search')} onChange={setCreds} />
          <KeyField cred={cred('google_cse')} onChange={setCreds} />
        </div>
      </Section>

      <Section id="sources" icon={Database} title="Data sources" description="Only authorized sources. Each imported business stores its source, licence and retrieval date.">
        <div className="space-y-3">
          {providers.map((p) => (
            <div key={p.type} className="rounded-lg border border-white/[0.06] p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-sm font-medium text-white">{p.name}</div>
                {p.type === 'osm_overpass' && <Toggle label="Enabled" checked={p.enabled} onChange={(v) => saveSource(p.type, { enabled: v })} />}
                {p.type === 'ajpes' && <span className="chip bg-slate-500/10 text-slate-300 ring-slate-400/30">Not connected</span>}
                {p.type === 'csv_import' && <span className="chip bg-emerald-500/10 text-emerald-300 ring-emerald-500/30">Always available</span>}
              </div>
              <p className="mt-1 text-xs text-ink-400">{p.reason ?? p.description}</p>
              <p className="mt-1 text-[11px] text-ink-500">Licence: {p.license}</p>
              {p.type === 'osm_overpass' && (
                <div className="mt-3 flex gap-2">
                  <input className="input text-xs" placeholder="Overpass endpoint (default https://overpass-api.de/api/interpreter)" value={osmEndpoint} onChange={(e) => setOsmEndpoint(e.target.value)} />
                  <button className="btn-secondary text-xs" onClick={() => saveSource(p.type, { config: { endpoint: osmEndpoint } })}>Save</button>
                </div>
              )}
            </div>
          ))}
        </div>
      </Section>

      <Section id="scanning" icon={Radar} title="Scanning preferences" description="How websites are found and analyzed." onSave={() => save('scanning')} saving={saving === 'scanning'} saved={saved === 'scanning'}>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <div>
            <label className="label">Website search provider</label>
            <select className="input" value={s.scanning.searchProvider} onChange={(e) => set('scanning', 'searchProvider', e.target.value)}>
              <option value="none">None (no search)</option>
              <option value="brave_search">Brave Search API {cred('brave_search').configured ? '' : '(needs key)'}</option>
              <option value="google_cse">Google Programmable Search {cred('google_cse').configured ? '' : '(needs key)'}</option>
            </select>
          </div>
          {s.scanning.searchProvider === 'google_cse' && (
            <div>
              <label className="label">Google search engine ID (cx)</label>
              <input className="input" value={s.scanning.googleCseCx} onChange={(e) => set('scanning', 'googleCseCx', e.target.value)} />
            </div>
          )}
          <div>
            <label className="label">Request timeout (ms)</label>
            <input className="input" type="number" min={3000} max={60000} step={1000} value={s.scanning.requestTimeoutMs} onChange={(e) => set('scanning', 'requestTimeoutMs', num(e.target.value))} />
          </div>
          <div>
            <label className="label">Max businesses per scan</label>
            <input className="input" type="number" min={1} max={2000} value={s.scanning.maxBusinessesPerScan} onChange={(e) => set('scanning', 'maxBusinessesPerScan', num(e.target.value))} />
          </div>
          <div>
            <label className="label">Re-check websites after (days)</label>
            <input className="input" type="number" min={1} max={365} value={s.scanning.recheckAfterDays} onChange={(e) => set('scanning', 'recheckAfterDays', num(e.target.value))} />
          </div>
          <div className="space-y-3 md:col-span-3">
            <Toggle label="Respect robots.txt" checked={s.scanning.respectRobotsTxt} onChange={(v) => set('scanning', 'respectRobotsTxt', v)} hint="Recommended. Sites that disallow crawlers are marked for manual review." />
            <Toggle label="Headless browser analysis (mobile layout & load time)" checked={s.scanning.useBrowserAnalysis} onChange={(v) => set('scanning', 'useBrowserAnalysis', v)} hint="Uses Playwright/Chromium. Slower but measures real mobile usability." />
            <Toggle label="Try likely domains (name.si / name.com)" checked={s.scanning.guessDomains} onChange={(v) => set('scanning', 'guessDomains', v)} hint="A guessed domain is only accepted if the page content matches the business name." />
          </div>
        </div>
      </Section>

      <Section id="discovery" icon={CalendarClock} title="Business discovery & automation" description="Defaults for discovery and the scheduled background scan." onSave={() => save('discovery')} saving={saving === 'discovery'} saved={saved === 'discovery'}>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <div>
            <label className="label">Default region</label>
            <select className="input" value={s.discovery.defaultRegion} onChange={(e) => set('discovery', 'defaultRegion', e.target.value)}>
              <option value="">None</option>
              {REGIONS.map((r) => <option key={r.key} value={r.name}>{r.name}</option>)}
            </select>
          </div>
          <div>
            <label className="label">Default municipality</label>
            <input className="input" value={s.discovery.defaultMunicipality} onChange={(e) => set('discovery', 'defaultMunicipality', e.target.value)} />
          </div>
          <div>
            <label className="label">Notify me at lead score ≥</label>
            <input className="input" type="number" min={0} max={100} value={s.discovery.notifyMinScore} onChange={(e) => set('discovery', 'notifyMinScore', num(e.target.value))} />
          </div>
          <div className="md:col-span-3">
            <label className="label">Industries for scheduled discovery</label>
            <div className="flex flex-wrap gap-1.5">
              {INDUSTRIES.filter((i) => i.osm.length).map((i) => {
                const on = s.discovery.defaultIndustries.includes(i.key);
                return (
                  <button key={i.key} type="button" onClick={() => set('discovery', 'defaultIndustries', on ? s.discovery.defaultIndustries.filter((x: string) => x !== i.key) : [...s.discovery.defaultIndustries, i.key])}
                    className={`rounded-md px-2.5 py-1 text-xs ring-1 ring-inset ${on ? 'bg-brand-500/15 text-brand-200 ring-brand-500/40' : 'text-ink-300 ring-white/10'}`}>
                    {i.label}
                  </button>
                );
              })}
            </div>
            <p className="mt-1 text-[11px] text-ink-500">None selected = all industries.</p>
          </div>
          <div className="space-y-3 md:col-span-3">
            <Toggle label="Queue website verification for newly discovered businesses" checked={s.discovery.autoQueueWebsiteChecks} onChange={(v) => set('discovery', 'autoQueueWebsiteChecks', v)} />
            <Toggle label="Enable scheduled scanning" checked={s.discovery.scheduleEnabled} onChange={(v) => set('discovery', 'scheduleEnabled', v)} hint="Re-checks stale websites and, if a default region/municipality is set, discovers new businesses from OpenStreetMap." />
          </div>
          {s.discovery.scheduleEnabled && (
            <div>
              <label className="label">Run every (hours)</label>
              <input className="input" type="number" min={1} max={720} value={s.discovery.scheduleIntervalHours} onChange={(e) => set('discovery', 'scheduleIntervalHours', num(e.target.value))} />
              <p className="mt-1 text-[11px] text-ink-500">Last run: {s.discovery.lastScheduledRunAt ? new Date(s.discovery.lastScheduledRunAt).toLocaleString('en-GB') : 'never'}</p>
            </div>
          )}
        </div>
      </Section>

      <Section id="generator" icon={Palette} title="Website generator" description="Defaults for new website previews." onSave={() => save('generator')} saving={saving === 'generator'} saved={saved === 'generator'}>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <div>
            <label className="label">Default style</label>
            <select className="input capitalize" value={s.generator.defaultStyle} onChange={(e) => set('generator', 'defaultStyle', e.target.value)}>
              {SITE_STYLES.map((x) => <option key={x} value={x}>{x}</option>)}
            </select>
          </div>
          <div className="md:col-span-2 md:pt-6">
            <Toggle label="Use AI for website copy when a key is configured" checked={s.generator.useAi} onChange={(v) => set('generator', 'useAi', v)} hint="Otherwise drafts use verified data and placeholders only." />
          </div>
        </div>
      </Section>

      <Section id="pricing" icon={Euro} title="Pricing" description="Used by the sales assistant's pricing estimate and the revenue calculator." onSave={() => save('pricing')} saving={saving === 'pricing'} saved={saved === 'pricing'}>
        <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
          {([
            ['basePrice', 'Base website'],
            ['perPage', 'Per extra page'],
            ['bookingFeature', 'Booking feature'],
            ['multilingual', 'Second language'],
            ['ecommerce', 'Online shop'],
            ['monthlyMaintenance', 'Maintenance / month'],
            ['defaultDealValue', 'Typical deal value'],
          ] as const).map(([k, l]) => (
            <div key={k}>
              <label className="label">{l} ({s.pricing.currency})</label>
              <input className="input" type="number" min={0} value={s.pricing[k]} onChange={(e) => set('pricing', k, num(e.target.value))} />
            </div>
          ))}
        </div>
      </Section>
    </div>
  );
}
