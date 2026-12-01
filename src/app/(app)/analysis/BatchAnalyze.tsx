'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Brain, Loader2 } from 'lucide-react';
import { api } from '@/components/api';
import { WEBSITE_STATUSES, WEBSITE_STATUS_LABEL } from '@/lib/constants';

export function BatchAnalyze({ disabled }: { disabled: boolean }) {
  const [minScore, setMinScore] = useState('50');
  const [status, setStatus] = useState('');
  const [limit, setLimit] = useState('25');
  const [onlyNew, setOnlyNew] = useState(true);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);

  async function start() {
    setBusy(true);
    setMsg(null);
    try {
      const r = await api<any>('/api/analysis', {
        body: { minScore: minScore ? Number(minScore) : undefined, status: status || undefined, limit: Number(limit) || 25, onlyUnanalyzed: onlyNew },
      });
      setMsg({ tone: 'ok', text: r.created ? 'Batch queued.' : 'An identical batch is already running.' });
    } catch (e: any) {
      setMsg({ tone: 'err', text: e.message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card p-5">
      <h2 className="flex items-center gap-2 text-sm font-semibold text-white"><Brain size={15} className="text-brand-300" /> Batch analysis</h2>
      <p className="mt-1 text-xs text-ink-400">Runs as a background job with progress and automatic retries.</p>
      <div className="mt-4 grid grid-cols-2 gap-3">
        <div>
          <label className="label">Min. lead score</label>
          <input className="input" type="number" min={0} max={100} value={minScore} onChange={(e) => setMinScore(e.target.value)} />
        </div>
        <div>
          <label className="label">Max. businesses</label>
          <input className="input" type="number" min={1} max={500} value={limit} onChange={(e) => setLimit(e.target.value)} />
        </div>
        <div className="col-span-2">
          <label className="label">Website status</label>
          <select className="input" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">Any</option>
            {WEBSITE_STATUSES.map((s) => <option key={s} value={s}>{WEBSITE_STATUS_LABEL[s]}</option>)}
          </select>
        </div>
        <label className="col-span-2 flex items-center gap-2 text-sm text-ink-300">
          <input type="checkbox" className="accent-brand-500" checked={onlyNew} onChange={(e) => setOnlyNew(e.target.checked)} /> Only leads not analyzed yet
        </label>
      </div>
      <button className="btn-primary mt-4 w-full" onClick={start} disabled={busy || disabled}>
        {busy ? <Loader2 size={16} className="animate-spin" /> : <Brain size={16} />} Analyze leads
      </button>
      {msg && (
        <p className={`mt-2 text-sm ${msg.tone === 'ok' ? 'text-emerald-300' : 'text-rose-300'}`}>
          {msg.text} {msg.tone === 'ok' && <Link className="underline" href="/businesses#jobs">View jobs</Link>}
        </p>
      )}
    </section>
  );
}
