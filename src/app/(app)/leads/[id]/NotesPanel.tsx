'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowRight, Loader2, StickyNote, Trash2 } from 'lucide-react';
import { api } from '@/components/api';
import { STAGE_LABEL, type Stage } from '@/lib/constants';

export function NotesPanel({ businessId, notes }: { businessId: string; notes: any[] }) {
  const router = useRouter();
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (!body.trim()) return;
    setBusy(true);
    setErr(null);
    try {
      await api(`/api/businesses/${businessId}/notes`, { body: { body } });
      setBody('');
      router.refresh();
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function remove(id: string) {
    if (!window.confirm('Delete this note?')) return;
    await api(`/api/notes/${id}`, { method: 'DELETE' }).catch((e) => setErr(e.message));
    router.refresh();
  }

  return (
    <section className="card">
      <header className="border-b border-white/[0.05] px-5 py-3.5">
        <h2 className="text-sm font-semibold text-white">Sales notes & history</h2>
      </header>
      <div className="p-5">
        <form onSubmit={add} className="space-y-2">
          <textarea className="input min-h-[80px]" maxLength={5000} placeholder="Add a note (call outcome, follow-up…)" value={body} onChange={(e) => setBody(e.target.value)} />
          <div className="flex items-center justify-between">
            {err ? <span className="text-xs text-rose-300">{err}</span> : <span />}
            <button className="btn-secondary" disabled={busy || !body.trim()}>{busy && <Loader2 size={14} className="animate-spin" />} Add note</button>
          </div>
        </form>
        <ul className="mt-4 space-y-3">
          {notes.map((n) => (
            <li key={n.id} className="flex gap-3">
              <span className="mt-0.5 shrink-0 rounded-md bg-white/[0.05] p-1.5 text-ink-300">{n.kind === 'stage_change' ? <ArrowRight size={13} /> : <StickyNote size={13} />}</span>
              <div className="min-w-0 flex-1">
                {n.kind === 'stage_change' ? (
                  <p className="text-sm text-ink-200">
                    Moved to <b className="text-white">{STAGE_LABEL[n.metadata?.to as Stage] ?? n.metadata?.to}</b>
                    {n.metadata?.from && <> from {STAGE_LABEL[n.metadata.from as Stage] ?? n.metadata.from}</>}
                  </p>
                ) : (
                  <p className="whitespace-pre-wrap break-words text-sm text-ink-100">{n.body}</p>
                )}
                <div className="mt-0.5 flex items-center gap-2 text-[11px] text-ink-500">
                  {new Date(n.created_at).toLocaleString('en-GB')}
                  {n.kind === 'note' && <button className="hover:text-rose-300" onClick={() => remove(n.id)} aria-label="Delete note"><Trash2 size={11} /></button>}
                </div>
              </div>
            </li>
          ))}
          {!notes.length && <li className="text-sm text-ink-500">No notes or stage changes yet.</li>}
        </ul>
      </div>
    </section>
  );
}
