'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Star, X } from 'lucide-react';
import { api } from '@/components/api';
import { STAGES, STAGE_LABEL, WEBSITE_STATUSES, WEBSITE_STATUS_LABEL } from '@/lib/constants';

export function LeadControls({ businessId, lead }: { businessId: string; lead: any }) {
  const router = useRouter();
  const [deal, setDeal] = useState(lead.deal_value != null ? String(lead.deal_value) : '');
  const [tag, setTag] = useState('');
  const [err, setErr] = useState<string | null>(null);

  async function patch(body: Record<string, unknown>) {
    setErr(null);
    try {
      await api(`/api/businesses/${businessId}/lead`, { method: 'PATCH', body });
      router.refresh();
    } catch (e: any) {
      setErr(e.message);
    }
  }

  const tags: string[] = lead.tags ?? [];

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <span className="text-xs text-ink-400">Favorite</span>
        <button onClick={() => patch({ is_favorite: !lead.is_favorite })} className="btn-ghost px-2 py-1 text-xs">
          <Star size={16} className={lead.is_favorite ? 'fill-amber-400 text-amber-400' : ''} /> {lead.is_favorite ? 'Favorited' : 'Mark favorite'}
        </button>
      </div>
      <div>
        <label className="label">Sales stage</label>
        <select className="input" value={lead.stage ?? 'new_lead'} onChange={(e) => patch({ stage: e.target.value })}>
          {STAGES.map((s) => <option key={s} value={s}>{STAGE_LABEL[s]}</option>)}
        </select>
      </div>
      <div>
        <label className="label">Estimated deal value (EUR)</label>
        <div className="flex gap-2">
          <input className="input" type="number" min={0} step={50} value={deal} onChange={(e) => setDeal(e.target.value)} placeholder="Not set" />
          <button className="btn-secondary" onClick={() => patch({ deal_value: deal === '' ? null : Number(deal) })}>Save</button>
        </div>
      </div>
      <div>
        <label className="label">Tags</label>
        <div className="mb-2 flex flex-wrap gap-1.5">
          {tags.map((t) => (
            <span key={t} className="chip bg-white/[0.05] text-ink-200 ring-white/10">
              {t}
              <button aria-label={`Remove tag ${t}`} onClick={() => patch({ tags: tags.filter((x) => x !== t) })}><X size={11} /></button>
            </span>
          ))}
          {!tags.length && <span className="text-xs text-ink-500">No tags</span>}
        </div>
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (tag.trim()) { patch({ tags: [...tags, tag.trim()] }); setTag(''); } }}>
          <input className="input" maxLength={40} value={tag} onChange={(e) => setTag(e.target.value)} placeholder="Add a tag" />
          <button className="btn-secondary">Add</button>
        </form>
      </div>
      <div>
        <label className="label">Manual website review</label>
        <select className="input" value="" onChange={(e) => e.target.value && patch({ website_status: e.target.value })}>
          <option value="">Set status after reviewing…</option>
          {WEBSITE_STATUSES.map((s) => <option key={s} value={s}>{WEBSITE_STATUS_LABEL[s]}</option>)}
        </select>
        <p className="mt-1 text-[11px] text-ink-500">Recorded as a human decision in the verification history.</p>
      </div>
      {err && <p className="text-sm text-rose-300">{err}</p>}
    </div>
  );
}
