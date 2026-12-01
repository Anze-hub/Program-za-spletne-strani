'use client';

import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { FileUp, Loader2, Upload } from 'lucide-react';
import { api } from '@/components/api';
import { announceJob } from '@/components/JobsPanel';

export function CsvImport() {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState('');
  const [sourceName, setSourceName] = useState('AJPES PRS export');
  const [license, setLicense] = useState('');
  const [retrievedAt, setRetrievedAt] = useState(() => new Date().toISOString().slice(0, 10));
  const [confirm, setConfirm] = useState(false);
  const [queueChecks, setQueueChecks] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<any>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const file = fileRef.current?.files?.[0];
    if (!file) return setError('Choose a CSV file first.');
    setBusy(true);
    setError(null);
    setResult(null);
    const form = new FormData();
    form.set('file', file);
    form.set('sourceName', sourceName);
    if (license) form.set('license', license);
    form.set('retrievedAt', retrievedAt);
    form.set('confirmAuthorized', String(confirm));
    form.set('queueChecks', String(queueChecks));
    try {
      const r = await api('/api/import/csv', { form });
      setResult(r);
      announceJob();
      router.refresh();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card">
      <header className="border-b border-white/[0.05] px-5 py-3.5">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-white"><FileUp size={15} className="text-brand-300" /> Import businesses from CSV</h2>
        <p className="mt-0.5 text-xs text-ink-400">
          For authorized exports such as the AJPES Slovenian Business Register (ePRS). Columns like <i>Naziv, Matična številka, Davčna številka, Naslov, Pošta, Občina, SKD, Telefon, E-pošta, Spletna stran</i> (or English equivalents) are detected automatically. Comma, semicolon and tab separators work.
        </p>
      </header>
      <form onSubmit={submit} className="grid grid-cols-1 gap-4 p-5 md:grid-cols-2">
        <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-white/15 bg-white/[0.02] px-4 py-6 text-center transition hover:border-brand-500/50 md:row-span-3">
          <Upload size={20} className="text-brand-300" />
          <span className="text-sm text-white">{fileName || 'Choose a .csv file'}</span>
          <span className="text-xs text-ink-400">Max 5 MB · up to 20,000 rows</span>
          <input ref={fileRef} type="file" accept=".csv,.tsv,.txt,text/csv" className="sr-only" onChange={(e) => setFileName(e.target.files?.[0]?.name ?? '')} />
        </label>
        <div>
          <label className="label">Source name</label>
          <input className="input" required minLength={2} maxLength={120} value={sourceName} onChange={(e) => setSourceName(e.target.value)} />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label">Licence / terms</label>
            <input className="input" maxLength={200} placeholder="e.g. AJPES ToU" value={license} onChange={(e) => setLicense(e.target.value)} />
          </div>
          <div>
            <label className="label">Retrieval date</label>
            <input className="input" type="date" value={retrievedAt} onChange={(e) => setRetrievedAt(e.target.value)} />
          </div>
        </div>
        <div className="space-y-2 text-sm text-ink-300">
          <label className="flex items-start gap-2">
            <input type="checkbox" className="mt-0.5 accent-brand-500" checked={confirm} onChange={(e) => setConfirm(e.target.checked)} />
            I am authorized to use this data for business prospecting under its licence and applicable law (GDPR, ZEKom-2).
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" className="accent-brand-500" checked={queueChecks} onChange={(e) => setQueueChecks(e.target.checked)} />
            Queue website verification for new businesses
          </label>
        </div>
        <div className="flex items-center justify-end gap-3 md:col-span-2">
          {error && <p className="mr-auto text-sm text-rose-300">{error}</p>}
          <button className="btn-primary" disabled={busy || !confirm || !fileName}>
            {busy ? <Loader2 size={16} className="animate-spin" /> : <Upload size={16} />} Import
          </button>
        </div>
        {result && (
          <div className="rounded-lg border border-emerald-500/25 bg-emerald-500/[0.06] p-4 text-sm text-emerald-100 md:col-span-2">
            <div className="font-semibold">Import finished</div>
            <div className="mt-1 grid grid-cols-2 gap-x-6 gap-y-1 text-xs sm:grid-cols-5">
              <span>Rows: {result.stats.received}</span>
              <span>New: {result.stats.inserted}</span>
              <span>Merged duplicates: {result.stats.merged}</span>
              <span>Duplicates in file: {result.stats.duplicatesInFile}</span>
              <span>Invalid: {result.stats.invalid}</span>
            </div>
            <div className="mt-2 text-xs text-emerald-200/80">
              Detected columns: {Object.entries(result.mapping).map(([k, v]) => `${k} ← "${v}"`).join(', ')}
              {result.unmappedHeaders?.length ? ` · ignored: ${result.unmappedHeaders.join(', ')}` : ''}
            </div>
            {result.checkJobId && <div className="mt-1 text-xs">Website verification queued. Follow it in the Jobs panel.</div>}
            {result.parseErrors?.length > 0 && <div className="mt-1 text-xs text-amber-200">{result.parseErrors.join(' · ')}</div>}
          </div>
        )}
      </form>
    </section>
  );
}
