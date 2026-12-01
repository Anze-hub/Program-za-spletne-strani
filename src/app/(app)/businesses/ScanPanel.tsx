'use client';

import { useMemo, useState } from 'react';
import { Loader2, Radar } from 'lucide-react';
import { REGIONS, INDUSTRIES, ALL_MUNICIPALITIES } from '@/lib/slovenia';
import { WEBSITE_STATUSES, WEBSITE_STATUS_LABEL } from '@/lib/constants';
import { api } from '@/components/api';
import { announceJob } from '@/components/JobsPanel';

export function ScanPanel({ defaults, osmEnabled }: { defaults: { region: string; municipality: string }; osmEnabled: boolean }) {
  const [source, setSource] = useState<'records' | 'osm_overpass'>('records');
  const [region, setRegion] = useState(defaults.region);
  const [municipality, setMunicipality] = useState(defaults.municipality);
  const [industry, setIndustry] = useState('');
  const [status, setStatus] = useState('');
  const [name, setName] = useState('');
  const [minScore, setMinScore] = useState('');
  const [mode, setMode] = useState<'unchecked' | 'stale' | 'all'>('unchecked');
  const [analyzeAfter, setAnalyzeAfter] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);
  const municipalities = useMemo(() => (region ? REGIONS.find((r) => r.name === region)?.municipalities ?? ALL_MUNICIPALITIES : ALL_MUNICIPALITIES), [region]);

  async function start() {
    setBusy(true);
    setMsg(null);
    try {
      const r = await api<any>('/api/scan', {
        body: {
          source,
          region: region || undefined,
          municipality: municipality || undefined,
          industry: industry || undefined,
          status: source === 'records' && status ? status : undefined,
          q: source === 'records' && name ? name : undefined,
          minScore: source === 'records' && minScore ? Number(minScore) : undefined,
          mode,
          analyzeAfter,
        },
      });
      announceJob();
      setMsg({
        tone: 'ok',
        text: !r.created
          ? 'An identical scan is already running. Follow it in the Jobs panel.'
          : r.type === 'discovery'
            ? 'Discovery started: fetching businesses from OpenStreetMap. New businesses are then queued for website verification.'
            : `Scan started for ${Math.min(r.matching, r.limit)} business(es)${r.matching > r.limit ? ` (limit ${r.limit} per scan, change in Settings)` : ''}.`,
      });
    } catch (e: any) {
      setMsg({ tone: 'err', text: e.message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card overflow-hidden">
      <div className="relative border-b border-white/[0.05] bg-gradient-to-r from-brand-500/10 via-transparent to-sky-500/5 px-5 py-4">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-white"><Radar size={16} className="text-brand-300" /> Business scanner</h2>
        <p className="mt-0.5 text-xs text-ink-400">Discover new businesses or verify websites of businesses you already have. Results are never simulated.</p>
      </div>
      <div className="space-y-4 p-5">
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {([
            ['records', 'Verify websites of my businesses', 'Uses records imported via CSV, OSM or manual entry'],
            ['osm_overpass', 'Discover from OpenStreetMap', osmEnabled ? 'Open data (ODbL) by municipality and industry' : 'Disabled in Settings'],
          ] as const).map(([val, title, sub]) => (
            <button
              key={val}
              type="button"
              disabled={val === 'osm_overpass' && !osmEnabled}
              onClick={() => setSource(val)}
              className={`rounded-lg border p-3 text-left transition disabled:opacity-50 ${source === val ? 'border-brand-500/60 bg-brand-500/10' : 'border-white/10 hover:border-white/20'}`}
            >
              <div className="text-sm font-medium text-white">{title}</div>
              <div className="text-xs text-ink-400">{sub}</div>
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <label className="label">Region</label>
            <select className="input" value={region} onChange={(e) => { setRegion(e.target.value); setMunicipality(''); }}>
              <option value="">{source === 'osm_overpass' ? 'Choose a region…' : 'All regions'}</option>
              {REGIONS.map((r) => <option key={r.key} value={r.name}>{r.name} ({r.center})</option>)}
            </select>
          </div>
          <div>
            <label className="label">Municipality</label>
            <input className="input" list="scan-municipalities" placeholder={source === 'osm_overpass' && region ? 'All in region' : 'Any'} value={municipality} onChange={(e) => setMunicipality(e.target.value)} />
            <datalist id="scan-municipalities">{municipalities.map((m) => <option key={m} value={m} />)}</datalist>
          </div>
          <div>
            <label className="label">Industry</label>
            <select className="input" value={industry} onChange={(e) => setIndustry(e.target.value)}>
              <option value="">All industries</option>
              {INDUSTRIES.filter((i) => source === 'records' || i.osm.length).map((i) => <option key={i.key} value={i.key}>{i.label}</option>)}
            </select>
          </div>
          {source === 'records' && (
            <>
              <div>
                <label className="label">Website status</label>
                <select className="input" value={status} onChange={(e) => setStatus(e.target.value)}>
                  <option value="">Any status</option>
                  {WEBSITE_STATUSES.map((s) => <option key={s} value={s}>{WEBSITE_STATUS_LABEL[s]}</option>)}
                </select>
              </div>
              <div>
                <label className="label">Business name</label>
                <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Contains…" />
              </div>
              <div>
                <label className="label">Min. lead score</label>
                <input className="input" type="number" min={0} max={100} value={minScore} onChange={(e) => setMinScore(e.target.value)} placeholder="Any" />
              </div>
              <div className="sm:col-span-2 lg:col-span-3">
                <label className="label">Which businesses</label>
                <div className="flex flex-wrap gap-2">
                  {([['unchecked', 'Never checked'], ['stale', 'Not checked recently'], ['all', 'Re-check all matching']] as const).map(([v, l]) => (
                    <button key={v} type="button" onClick={() => setMode(v)} className={`rounded-md px-3 py-1.5 text-xs ring-1 ring-inset ${mode === v ? 'bg-brand-500/15 text-brand-200 ring-brand-500/40' : 'text-ink-300 ring-white/10 hover:text-white'}`}>{l}</button>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <label className="flex items-center gap-2 text-sm text-ink-300">
            <input type="checkbox" className="accent-brand-500" checked={analyzeAfter} onChange={(e) => setAnalyzeAfter(e.target.checked)} />
            Run AI analysis after the website check (needs an AI key)
          </label>
          <button className="btn-primary px-6 py-2.5 text-[15px] font-semibold tracking-wide" onClick={start} disabled={busy || (source === 'osm_overpass' && !region && !municipality)}>
            {busy ? <Loader2 size={17} className="animate-spin" /> : <Radar size={17} />} START SCANNING
          </button>
        </div>
        {msg && <p className={`rounded-md px-3 py-2 text-sm ${msg.tone === 'ok' ? 'bg-emerald-500/10 text-emerald-200' : 'bg-rose-500/10 text-rose-200'}`}>{msg.text}</p>}
      </div>
    </section>
  );
}
