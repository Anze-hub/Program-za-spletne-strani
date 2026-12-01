'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Brain, Loader2, Pencil, RefreshCw, Sparkles, Trash2, X } from 'lucide-react';
import { api, waitForJob } from '@/components/api';
import { BusinessFields, toForm, type BusinessForm } from '@/components/BusinessFields';

export function ProfileActions({ business, aiConfigured }: { business: any; aiConfigured: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState<BusinessForm>(() => toForm(business));

  async function run(name: string, fn: () => Promise<string | void>) {
    setBusy(name);
    setMsg(null);
    try {
      const text = await fn();
      if (text) setMsg({ tone: 'ok', text });
      router.refresh();
    } catch (e: any) {
      setMsg({ tone: 'err', text: e.message });
    } finally {
      setBusy(null);
    }
  }

  const recheck = () =>
    run('check', async () => {
      const { jobId } = await api<{ jobId: string }>(`/api/businesses/${business.id}/check`, { method: 'POST' });
      const job = await waitForJob(jobId, undefined, 3 * 60_000);
      if (job.status === 'failed') throw new Error(job.error ?? 'Website check failed');
      const status = Object.keys(job.result?.statusCounts ?? {})[0];
      return `Website checked${status ? `: ${status.replace(/_/g, ' ').toLowerCase()}` : ''}.`;
    });

  const analyze = () =>
    run('ai', async () => {
      const r = await api<{ score: number | null }>(`/api/businesses/${business.id}/analyze`, { method: 'POST' });
      return `AI analysis saved. Lead score: ${r.score ?? '—'}.`;
    });

  const generate = () =>
    run('gen', async () => {
      const r = await api<{ id: string }>('/api/generator', { body: { businessId: business.id, mode: 'auto' } });
      router.push(`/generator?business=${business.id}&site=${r.id}`);
    });

  const remove = () => {
    if (!window.confirm(`Delete ${business.name} with all checks, analyses, previews and notes? This cannot be undone.`)) return;
    run('delete', async () => {
      await api(`/api/businesses/${business.id}`, { method: 'DELETE' });
      router.push('/leads');
    });
  };

  async function save(e: React.FormEvent) {
    e.preventDefault();
    await run('save', async () => {
      const r = await api<{ websiteChanged: boolean }>(`/api/businesses/${business.id}`, { method: 'PATCH', body: form });
      setEditing(false);
      return r.websiteChanged ? 'Saved. The website changed, so recheck it to update the status.' : 'Saved.';
    });
  }

  return (
    <div className="flex flex-col items-stretch gap-2 lg:items-end">
      <div className="flex flex-wrap gap-2">
        <button className="btn-primary" onClick={analyze} disabled={!!busy || !aiConfigured} title={aiConfigured ? '' : 'Configure an AI provider in Settings'}>
          {busy === 'ai' ? <Loader2 size={16} className="animate-spin" /> : <Brain size={16} />} ANALYZE WITH AI
        </button>
        <button className="btn-primary bg-none bg-sky-600 hover:bg-sky-500" onClick={generate} disabled={!!busy}>
          {busy === 'gen' ? <Loader2 size={16} className="animate-spin" /> : <Sparkles size={16} />} GENERATE WEBSITE PREVIEW
        </button>
        <button className="btn-secondary" onClick={recheck} disabled={!!busy}>
          {busy === 'check' ? <Loader2 size={16} className="animate-spin" /> : <RefreshCw size={16} />} Recheck website
        </button>
        <button className="btn-secondary" onClick={() => setEditing(true)} disabled={!!busy}><Pencil size={16} /> Edit</button>
        <button className="btn-danger" onClick={remove} disabled={!!busy} aria-label="Delete business"><Trash2 size={16} /></button>
      </div>
      {busy === 'check' && <p className="text-xs text-ink-400">Checking DNS, HTTP, robots.txt, content and mobile rendering…</p>}
      {busy === 'ai' && <p className="text-xs text-ink-400">The AI is analyzing verified data. This can take up to a minute.</p>}
      {msg && <p className={`text-sm ${msg.tone === 'ok' ? 'text-emerald-300' : 'text-rose-300'}`}>{msg.text}</p>}

      {editing && (
        <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/60 p-4 pt-16" onClick={() => setEditing(false)}>
          <form onSubmit={save} className="card w-full max-w-2xl p-5" onClick={(e) => e.stopPropagation()}>
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-base font-semibold text-white">Edit business information</h2>
              <button type="button" className="btn-ghost px-2" onClick={() => setEditing(false)} aria-label="Close"><X size={16} /></button>
            </div>
            <BusinessFields value={form} onChange={setForm} />
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" className="btn-ghost" onClick={() => setEditing(false)}>Cancel</button>
              <button className="btn-primary" disabled={busy === 'save'}>{busy === 'save' && <Loader2 size={16} className="animate-spin" />} Save changes</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
