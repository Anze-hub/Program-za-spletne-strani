'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2, Plus, X } from 'lucide-react';
import { api } from '@/components/api';
import { BusinessFields, emptyBusiness, type BusinessForm } from '@/components/BusinessFields';

export function AddBusiness() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [v, setV] = useState<BusinessForm>(emptyBusiness);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const r = await api<{ id: string }>('/api/businesses', { body: v });
      setOpen(false);
      setV(emptyBusiness);
      router.push(`/leads/${r.id}`);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button className="btn-secondary" onClick={() => setOpen(true)}><Plus size={16} /> Add manually</button>
      {open && (
        <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/60 p-4 pt-16" onClick={() => setOpen(false)}>
          <form onSubmit={save} className="card w-full max-w-2xl p-5" onClick={(e) => e.stopPropagation()}>
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-base font-semibold text-white">Add a business manually</h2>
              <button type="button" className="btn-ghost px-2" onClick={() => setOpen(false)} aria-label="Close"><X size={16} /></button>
            </div>
            <p className="mb-4 text-xs text-ink-400">Use this for businesses you verified yourself. The record is marked with source “Manual entry” and goes through duplicate detection.</p>
            <BusinessFields value={v} onChange={setV} />
            {error && <p className="mt-3 text-sm text-rose-300">{error}</p>}
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" className="btn-ghost" onClick={() => setOpen(false)}>Cancel</button>
              <button className="btn-primary" disabled={busy}>{busy && <Loader2 size={16} className="animate-spin" />} Save business</button>
            </div>
          </form>
        </div>
      )}
    </>
  );
}
