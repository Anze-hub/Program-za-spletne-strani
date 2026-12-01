'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Check, Copy, Loader2, MessageSquareText, Pencil, ShieldCheck, Trash2 } from 'lucide-react';
import { api } from '@/components/api';
import { DRAFT_KINDS, DRAFT_KIND_LABEL, type DraftKind } from '@/lib/constants';

export function AssistantPanel({ businessId, aiConfigured, drafts }: { businessId: string; aiConfigured: boolean; drafts: any[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [lang, setLang] = useState<'sl' | 'en'>('sl');
  const [instructions, setInstructions] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [editBody, setEditBody] = useState('');
  const [copied, setCopied] = useState<string | null>(null);

  async function create(kind: DraftKind) {
    setBusy(kind);
    setErr(null);
    try {
      await api(`/api/businesses/${businessId}/assistant`, { body: { kind, language: lang, instructions: instructions || undefined } });
      router.refresh();
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBusy(null);
    }
  }

  async function patch(id: string, body: Record<string, unknown>) {
    setErr(null);
    try {
      await api(`/api/notes/${id}`, { method: 'PATCH', body });
      setEditing(null);
      router.refresh();
    } catch (e: any) {
      setErr(e.message);
    }
  }

  return (
    <section className="card">
      <header className="flex flex-wrap items-start justify-between gap-3 border-b border-white/[0.05] px-5 py-3.5">
        <div>
          <h2 className="flex items-center gap-2 text-sm font-semibold text-white"><MessageSquareText size={15} className="text-brand-300" /> AI sales assistant</h2>
          <p className="mt-0.5 flex items-center gap-1 text-xs text-ink-400"><ShieldCheck size={12} /> Drafts only. Nothing is ever sent automatically; review, edit and send them yourself.</p>
        </div>
        <select className="input w-auto py-1 text-xs" value={lang} onChange={(e) => setLang(e.target.value as 'sl' | 'en')}>
          <option value="sl">Slovenian</option>
          <option value="en">English</option>
        </select>
      </header>
      <div className="space-y-4 p-5">
        <div className="flex flex-wrap gap-2">
          {DRAFT_KINDS.map((k) => (
            <button key={k} className="btn-secondary text-xs" disabled={!!busy || (k !== 'pricing' && !aiConfigured)} onClick={() => create(k)} title={k !== 'pricing' && !aiConfigured ? 'Requires an AI provider key' : ''}>
              {busy === k && <Loader2 size={14} className="animate-spin" />} {DRAFT_KIND_LABEL[k]}
            </button>
          ))}
        </div>
        <input className="input text-xs" maxLength={500} placeholder="Optional instructions, e.g. “mention the free preview”, “formal tone”" value={instructions} onChange={(e) => setInstructions(e.target.value)} />
        {!aiConfigured && <p className="text-xs text-ink-400">Pricing is calculated from your price list and works without AI. Other drafts need an AI key.</p>}
        {err && <p className="text-sm text-rose-300">{err}</p>}
        <ul className="space-y-3">
          {drafts.map((d) => (
            <li key={d.id} className="rounded-lg border border-white/[0.06] bg-white/[0.02] p-4">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="chip bg-brand-500/10 text-brand-200 ring-brand-500/30">{DRAFT_KIND_LABEL[d.kind as DraftKind] ?? d.kind}</span>
                  <span className={`chip ${d.draft_status === 'approved' ? 'bg-emerald-500/10 text-emerald-300 ring-emerald-500/30' : 'bg-amber-500/10 text-amber-200 ring-amber-500/30'}`}>
                    {d.draft_status === 'approved' ? 'Approved by you' : 'Draft, needs review'}
                  </span>
                  <span className="text-[11px] text-ink-500">{d.metadata?.generator === 'ai' ? `${d.metadata.provider} · ${d.metadata.model}` : 'Rule-based'}</span>
                </div>
                <div className="flex gap-1">
                  <button className="btn-ghost px-2 py-1 text-xs" onClick={() => { navigator.clipboard.writeText(d.body); setCopied(d.id); setTimeout(() => setCopied(null), 1500); }}>
                    {copied === d.id ? <Check size={13} /> : <Copy size={13} />} Copy
                  </button>
                  <button className="btn-ghost px-2 py-1 text-xs" onClick={() => { setEditing(d.id); setEditBody(d.body); }}><Pencil size={13} /> Edit</button>
                  {d.draft_status !== 'approved' && <button className="btn-ghost px-2 py-1 text-xs text-emerald-300" onClick={() => patch(d.id, { draft_status: 'approved' })}><Check size={13} /> Approve</button>}
                  <button className="btn-ghost px-2 py-1 text-xs text-rose-300" onClick={async () => { if (window.confirm('Delete this draft?')) { await api(`/api/notes/${d.id}`, { method: 'DELETE' }); router.refresh(); } }} aria-label="Delete draft"><Trash2 size={13} /></button>
                </div>
              </div>
              {d.title && <div className="mb-1 text-sm font-medium text-white">{d.title}</div>}
              {editing === d.id ? (
                <div className="space-y-2">
                  <textarea className="input min-h-[200px] font-mono text-xs" value={editBody} onChange={(e) => setEditBody(e.target.value)} maxLength={8000} />
                  <div className="flex justify-end gap-2">
                    <button className="btn-ghost text-xs" onClick={() => setEditing(null)}>Cancel</button>
                    <button className="btn-primary text-xs" onClick={() => patch(d.id, { body: editBody, draft_status: 'draft' })}>Save draft</button>
                  </div>
                </div>
              ) : (
                <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-ink-200">{d.body}</p>
              )}
              <div className="mt-2 text-[11px] text-ink-500">{new Date(d.created_at).toLocaleString('en-GB')}</div>
            </li>
          ))}
          {!drafts.length && <li className="text-sm text-ink-500">No drafts yet.</li>}
        </ul>
      </div>
    </section>
  );
}
