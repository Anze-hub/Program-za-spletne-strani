'use client';

import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useMemo, useState } from 'react';
import { Filter, X } from 'lucide-react';
import { REGIONS, INDUSTRIES, ALL_MUNICIPALITIES } from '@/lib/slovenia';
import { WEBSITE_STATUSES, WEBSITE_STATUS_LABEL, STAGES, STAGE_LABEL } from '@/lib/constants';

export interface FilterField {
  key: 'q' | 'region' | 'municipality' | 'industry' | 'status' | 'minScore' | 'stage' | 'favorite' | 'tag' | 'sort';
}

export function FilterBar({ fields, tags = [] }: { fields: FilterField['key'][]; tags?: string[] }) {
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const [v, setV] = useState<Record<string, string>>(() => Object.fromEntries(sp.entries()));
  const municipalities = useMemo(() => (v.region ? REGIONS.find((r) => r.name === v.region)?.municipalities ?? ALL_MUNICIPALITIES : ALL_MUNICIPALITIES), [v.region]);

  function apply(next = v) {
    const params = new URLSearchParams();
    for (const [k, val] of Object.entries(next)) if (val && k !== 'page') params.set(k, val);
    router.push(`${pathname}?${params.toString()}`);
  }
  const set = (k: string, val: string) => setV((p) => ({ ...p, [k]: val, ...(k === 'region' ? { municipality: '' } : {}) }));
  const active = Object.entries(v).filter(([k, val]) => val && !['page', 'sort', 'dir'].includes(k)).length;

  return (
    <form
      className="card mb-4 grid grid-cols-1 gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-8"
      onSubmit={(e) => {
        e.preventDefault();
        apply();
      }}
    >
      {fields.includes('q') && (
        <div className="sm:col-span-2">
          <label className="label">Business name</label>
          <input className="input" placeholder="Name, domain or registration no." value={v.q ?? ''} onChange={(e) => set('q', e.target.value)} />
        </div>
      )}
      {fields.includes('region') && (
        <div>
          <label className="label">Region</label>
          <select className="input" value={v.region ?? ''} onChange={(e) => set('region', e.target.value)}>
            <option value="">All regions</option>
            {REGIONS.map((r) => <option key={r.key} value={r.name}>{r.name}</option>)}
          </select>
        </div>
      )}
      {fields.includes('municipality') && (
        <div>
          <label className="label">Municipality</label>
          <input className="input" list="wl-municipalities" placeholder="Any" value={v.municipality ?? ''} onChange={(e) => set('municipality', e.target.value)} />
          <datalist id="wl-municipalities">{municipalities.map((m) => <option key={m} value={m} />)}</datalist>
        </div>
      )}
      {fields.includes('industry') && (
        <div>
          <label className="label">Industry</label>
          <select className="input" value={v.industry ?? ''} onChange={(e) => set('industry', e.target.value)}>
            <option value="">All industries</option>
            {INDUSTRIES.map((i) => <option key={i.key} value={i.key}>{i.label}</option>)}
          </select>
        </div>
      )}
      {fields.includes('status') && (
        <div>
          <label className="label">Website status</label>
          <select className="input" value={v.status ?? ''} onChange={(e) => set('status', e.target.value)}>
            <option value="">Any status</option>
            {WEBSITE_STATUSES.map((s) => <option key={s} value={s}>{WEBSITE_STATUS_LABEL[s]}</option>)}
          </select>
        </div>
      )}
      {fields.includes('minScore') && (
        <div>
          <label className="label">Min. lead score</label>
          <input className="input" type="number" min={0} max={100} placeholder="0" value={v.minScore ?? ''} onChange={(e) => set('minScore', e.target.value)} />
        </div>
      )}
      {fields.includes('stage') && (
        <div>
          <label className="label">Sales stage</label>
          <select className="input" value={v.stage ?? ''} onChange={(e) => set('stage', e.target.value)}>
            <option value="">Any stage</option>
            {STAGES.map((s) => <option key={s} value={s}>{STAGE_LABEL[s]}</option>)}
          </select>
        </div>
      )}
      {fields.includes('tag') && (
        <div>
          <label className="label">Tag</label>
          <select className="input" value={v.tag ?? ''} onChange={(e) => set('tag', e.target.value)}>
            <option value="">Any tag</option>
            {tags.map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
        </div>
      )}
      {fields.includes('sort') && (
        <div>
          <label className="label">Sort by</label>
          <select className="input" value={`${v.sort ?? 'created'}:${v.dir ?? 'desc'}`} onChange={(e) => {
            const [sort, dir] = e.target.value.split(':');
            const next = { ...v, sort, dir };
            setV(next);
            apply(next);
          }}>
            <option value="created:desc">Newest first</option>
            <option value="score:desc">Highest score</option>
            <option value="score:asc">Lowest score</option>
            <option value="name:asc">Name A–Z</option>
            <option value="municipality:asc">Municipality</option>
            <option value="checked:desc">Recently checked</option>
            <option value="analyzed:desc">Recently analyzed</option>
          </select>
        </div>
      )}
      <div className="flex items-end gap-2 sm:col-span-2 lg:col-span-1">
        {fields.includes('favorite') && (
          <label className="mb-2 mr-auto flex items-center gap-2 text-sm text-ink-300">
            <input type="checkbox" className="accent-brand-500" checked={v.favorite === 'true'} onChange={(e) => set('favorite', e.target.checked ? 'true' : '')} /> Favorites
          </label>
        )}
        <button className="btn-primary" type="submit"><Filter size={15} /> Apply</button>
        {active > 0 && (
          <button type="button" className="btn-ghost px-2" title="Clear filters" onClick={() => { setV({}); router.push(pathname); }}>
            <X size={16} />
          </button>
        )}
      </div>
    </form>
  );
}
