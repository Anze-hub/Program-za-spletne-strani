'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import clsx from 'clsx';
import { Star } from 'lucide-react';
import { api } from '@/components/api';
import { STAGES, STAGE_LABEL, type Stage } from '@/lib/constants';
import { ScorePill, fmtMoney } from '@/components/ui';

const ACCENT: Record<Stage, string> = {
  new_lead: 'bg-slate-400',
  analyzed: 'bg-sky-400',
  preview_created: 'bg-cyan-400',
  ready_for_contact: 'bg-indigo-400',
  contacted: 'bg-violet-400',
  interested: 'bg-fuchsia-400',
  negotiation: 'bg-amber-400',
  client: 'bg-emerald-400',
  lost: 'bg-rose-400',
};

export function Board({ leads: initial, stats, showingAll }: { leads: any[]; stats: Array<{ stage: string; n: number; value: number }>; showingAll: boolean }) {
  const router = useRouter();
  const [leads, setLeads] = useState(initial);
  const [dragId, setDragId] = useState<string | null>(null);
  const [over, setOver] = useState<Stage | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => setLeads(initial), [initial]);

  async function move(id: string, stage: Stage) {
    const prev = leads;
    setLeads((ls) => ls.map((l) => (l.business_id === id ? { ...l, stage } : l)));
    setErr(null);
    try {
      await api(`/api/businesses/${id}/lead`, { method: 'PATCH', body: { stage } });
      router.refresh();
    } catch (e: any) {
      setLeads(prev);
      setErr(e.message);
    }
  }

  return (
    <>
      {err && <p className="mb-2 text-sm text-rose-300">{err}</p>}
      <div className="-mx-4 overflow-x-auto px-4 pb-2 sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8">
        <div className="flex gap-3" style={{ minWidth: `${STAGES.length * 260}px` }}>
          {STAGES.map((stage) => {
            const items = leads.filter((l) => l.stage === stage);
            const st = stats.find((s) => s.stage === stage);
            return (
              <div
                key={stage}
                onDragOver={(e) => { e.preventDefault(); setOver(stage); }}
                onDragLeave={() => setOver((o) => (o === stage ? null : o))}
                onDrop={(e) => { e.preventDefault(); setOver(null); if (dragId) move(dragId, stage); setDragId(null); }}
                className={clsx('flex w-[250px] shrink-0 flex-col rounded-xl border bg-ink-900/60 transition', over === stage ? 'border-brand-500/60 bg-brand-500/[0.06]' : 'border-white/[0.06]')}
              >
                <div className="border-b border-white/[0.05] px-3 py-2.5">
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-2 text-xs font-semibold text-white"><span className={clsx('h-2 w-2 rounded-full', ACCENT[stage])} />{STAGE_LABEL[stage]}</span>
                    <span className="rounded-md bg-white/[0.06] px-1.5 text-[11px] tabular-nums text-ink-200">{st?.n ?? 0}</span>
                  </div>
                  <div className="mt-0.5 text-[11px] text-ink-400">{fmtMoney(st?.value ?? 0)}</div>
                </div>
                <div className="flex max-h-[560px] min-h-[120px] flex-col gap-2 overflow-y-auto p-2">
                  {items.map((l) => (
                    <div
                      key={l.business_id}
                      draggable
                      onDragStart={() => setDragId(l.business_id)}
                      onDragEnd={() => setDragId(null)}
                      className={clsx('cursor-grab rounded-lg border border-white/[0.06] bg-ink-850 p-2.5 shadow-sm transition hover:border-white/15 active:cursor-grabbing', dragId === l.business_id && 'opacity-50')}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <Link href={`/leads/${l.business_id}`} className="line-clamp-2 text-sm font-medium text-white hover:text-brand-200">{l.name}</Link>
                        {l.is_favorite && <Star size={13} className="mt-0.5 shrink-0 fill-amber-400 text-amber-400" />}
                      </div>
                      <div className="mt-1 text-[11px] text-ink-400">{l.municipality ?? '—'}</div>
                      <div className="mt-2 flex items-center justify-between">
                        <ScorePill score={l.score} />
                        <span className="text-[11px] text-ink-300">{l.deal_value != null ? fmtMoney(l.deal_value) : ''}</span>
                      </div>
                      <select
                        aria-label="Move to stage"
                        className="mt-2 w-full rounded-md border border-white/10 bg-ink-900 px-1.5 py-1 text-[11px] text-ink-300"
                        value={l.stage}
                        onChange={(e) => move(l.business_id, e.target.value as Stage)}
                      >
                        {STAGES.map((s) => <option key={s} value={s}>{STAGE_LABEL[s]}</option>)}
                      </select>
                    </div>
                  ))}
                  {!items.length && <div className="py-6 text-center text-[11px] text-ink-500">Drop leads here</div>}
                  {!showingAll && (st?.n ?? 0) > items.length && (
                    <Link href="/pipeline?all=1" className="py-1 text-center text-[11px] text-brand-300 hover:text-brand-200">+{(st?.n ?? 0) - items.length} more</Link>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </>
  );
}
