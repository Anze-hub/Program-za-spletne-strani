'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import clsx from 'clsx';
import { Brain, Download, Loader2, RefreshCw, Star, Tag, Trash2 } from 'lucide-react';
import { api } from '@/components/api';
import { ScorePill, StageBadge, StatusBadge, fmtDate } from '@/components/ui';
import { industryLabel } from '@/lib/slovenia';
import { STAGES, STAGE_LABEL } from '@/lib/constants';

export function LeadsTable({ rows, total }: { rows: any[]; total: number }) {
  const router = useRouter();
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);
  const all = rows.length > 0 && rows.every((r) => sel.has(r.id));
  const ids = Array.from(sel);

  const toggle = (id: string) => setSel((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  async function bulk(action: string, extra: Record<string, unknown> = {}) {
    if (action === 'delete' && !window.confirm(`Delete ${ids.length} business(es) and all their checks, analyses and previews? This cannot be undone.`)) return;
    setBusy(action);
    setMsg(null);
    try {
      const r = await api<any>('/api/businesses/bulk', { body: { ids, action, ...extra } });
      setMsg({ tone: 'ok', text: r.jobId ? `Job started for ${r.count} business(es). Progress is shown on Find Businesses → Jobs.` : `Updated ${r.count} business(es).` });
      if (action === 'delete') setSel(new Set());
      router.refresh();
    } catch (e: any) {
      setMsg({ tone: 'err', text: e.message });
    } finally {
      setBusy(null);
    }
  }

  async function star(id: string, value: boolean) {
    await api(`/api/businesses/${id}/lead`, { method: 'PATCH', body: { is_favorite: value } }).catch(() => {});
    router.refresh();
  }

  return (
    <div className="card overflow-hidden">
      <div className="flex flex-wrap items-center gap-2 border-b border-white/[0.05] px-4 py-2.5">
        <span className="mr-2 text-xs text-ink-400">{sel.size ? `${sel.size} selected` : `${total.toLocaleString('sl-SI')} leads`}</span>
        {sel.size > 0 && (
          <>
            <button className="btn-ghost px-2 py-1 text-xs" onClick={() => bulk('favorite')} disabled={!!busy}><Star size={14} /> Favorite</button>
            <button className="btn-ghost px-2 py-1 text-xs" onClick={() => bulk('check')} disabled={!!busy}>{busy === 'check' ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />} Recheck websites</button>
            <button className="btn-ghost px-2 py-1 text-xs" onClick={() => bulk('analyze')} disabled={!!busy}><Brain size={14} /> Analyze with AI</button>
            <button className="btn-ghost px-2 py-1 text-xs" onClick={() => { const t = window.prompt('Tag to add'); if (t) bulk('tag', { tag: t }); }} disabled={!!busy}><Tag size={14} /> Add tag</button>
            <select className="input w-auto py-1 text-xs" value="" onChange={(e) => e.target.value && bulk('stage', { stage: e.target.value })} disabled={!!busy}>
              <option value="">Move to stage…</option>
              {STAGES.map((s) => <option key={s} value={s}>{STAGE_LABEL[s]}</option>)}
            </select>
            <a className="btn-ghost px-2 py-1 text-xs" href={`/api/export?ids=${ids.join(',')}`}><Download size={14} /> Export</a>
            <button className="btn-ghost px-2 py-1 text-xs text-rose-300 hover:text-rose-200" onClick={() => bulk('delete')} disabled={!!busy}><Trash2 size={14} /> Delete</button>
          </>
        )}
        {msg && <span className={clsx('ml-auto text-xs', msg.tone === 'ok' ? 'text-emerald-300' : 'text-rose-300')}>{msg.text}</span>}
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[1100px]">
          <thead className="border-b border-white/[0.05]">
            <tr>
              <th className="table-head w-10"><input type="checkbox" aria-label="Select all" className="accent-brand-500" checked={all} onChange={() => setSel(all ? new Set() : new Set(rows.map((r) => r.id)))} /></th>
              <th className="table-head w-8" />
              <th className="table-head">Business</th>
              <th className="table-head">Industry</th>
              <th className="table-head">Municipality</th>
              <th className="table-head">Website status</th>
              <th className="table-head">Website</th>
              <th className="table-head">Score</th>
              <th className="table-head">Analyzed</th>
              <th className="table-head">Sales status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/[0.04]">
            {rows.map((b) => (
              <tr key={b.id} className={clsx('transition hover:bg-white/[0.02]', sel.has(b.id) && 'bg-brand-500/[0.05]')}>
                <td className="table-cell"><input type="checkbox" aria-label={`Select ${b.name}`} className="accent-brand-500" checked={sel.has(b.id)} onChange={() => toggle(b.id)} /></td>
                <td className="table-cell px-0">
                  <button onClick={() => star(b.id, !b.is_favorite)} aria-label={b.is_favorite ? 'Remove favorite' : 'Mark favorite'}>
                    <Star size={15} className={b.is_favorite ? 'fill-amber-400 text-amber-400' : 'text-ink-500 hover:text-ink-300'} />
                  </button>
                </td>
                <td className="table-cell">
                  <Link href={`/leads/${b.id}`} className="font-medium text-white hover:text-brand-200">{b.name}</Link>
                  {b.tags?.length > 0 && (
                    <div className="mt-1 flex flex-wrap gap-1">{b.tags.map((t: string) => <span key={t} className="chip bg-white/[0.04] text-ink-300 ring-white/10">{t}</span>)}</div>
                  )}
                </td>
                <td className="table-cell text-ink-300">{industryLabel(b.industry)}</td>
                <td className="table-cell text-ink-300">{b.municipality ?? '—'}</td>
                <td className="table-cell"><StatusBadge status={b.website_status} /></td>
                <td className="table-cell max-w-[200px] truncate text-xs">
                  {b.website_url ? <a href={b.website_url} target="_blank" rel="noopener noreferrer nofollow" className="text-brand-300 hover:underline">{b.website_domain}</a> : <span className="text-ink-500">—</span>}
                </td>
                <td className="table-cell"><ScorePill score={b.score} /></td>
                <td className="table-cell text-xs text-ink-400">{fmtDate(b.last_analyzed_at)}</td>
                <td className="table-cell"><StageBadge stage={b.stage} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
