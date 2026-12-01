'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import clsx from 'clsx';
import { AlertTriangle, CheckCircle2, Clock, Loader2, RotateCcw, XCircle } from 'lucide-react';
import { api } from './api';

const LABEL: Record<string, string> = {
  discovery: 'Business discovery',
  csv_import: 'CSV import',
  website_check: 'Website verification',
  ai_analysis: 'AI analysis',
  scheduled_scan: 'Scheduled scan',
};

export function JobsPanel({ initial, compact = false }: { initial: any[]; compact?: boolean }) {
  const [jobs, setJobs] = useState<any[]>(initial);
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();
  const prevActive = useRef(new Set(initial.filter((j) => ['queued', 'running'].includes(j.status)).map((j) => j.id)));

  const refresh = useCallback(async () => {
    try {
      const { jobs: next } = await api<{ jobs: any[] }>('/api/jobs');
      setJobs(next);
      const active = new Set(next.filter((j) => ['queued', 'running'].includes(j.status)).map((j) => j.id));
      const finished = Array.from(prevActive.current).some((id) => !active.has(id));
      prevActive.current = active;
      if (finished) router.refresh();
    } catch {
      /* ignore transient polling errors */
    }
  }, [router]);

  useEffect(() => {
    const onNew = () => refresh();
    window.addEventListener('weblead:job', onNew);
    return () => window.removeEventListener('weblead:job', onNew);
  }, [refresh]);

  const hasActive = jobs.some((j) => ['queued', 'running'].includes(j.status));
  useEffect(() => {
    if (!hasActive) return;
    const t = setInterval(refresh, 2000);
    return () => clearInterval(t);
  }, [hasActive, refresh]);

  async function act(id: string, action: 'retry' | 'cancel') {
    setError(null);
    try {
      await api(`/api/jobs/${id}/${action}`, { method: 'POST' });
      await refresh();
    } catch (e: any) {
      setError(e.message);
    }
  }

  if (!jobs.length) return <p className="py-6 text-center text-sm text-ink-400">No jobs yet. Imports, scans and AI batches appear here with live progress.</p>;

  return (
    <div className="space-y-2">
      {error && <p className="text-sm text-rose-300">{error}</p>}
      {jobs.slice(0, compact ? 5 : 25).map((j) => {
        const icon =
          j.status === 'completed' ? <CheckCircle2 size={16} className="text-emerald-400" />
          : j.status === 'failed' ? <AlertTriangle size={16} className="text-rose-400" />
          : j.status === 'cancelled' ? <XCircle size={16} className="text-ink-400" />
          : j.status === 'running' ? <Loader2 size={16} className="animate-spin text-brand-300" />
          : <Clock size={16} className="text-amber-300" />;
        const r = j.result ?? {};
        const summary =
          j.type === 'csv_import' ? `${r.inserted ?? 0} new · ${r.merged ?? 0} duplicates merged · ${r.duplicatesInFile ?? 0} duplicates in file · ${r.invalid ?? 0} invalid`
          : j.type === 'discovery' && r.totals ? `${r.totals.received} found · ${r.totals.inserted} new · ${r.totals.merged} already known`
          : j.type === 'website_check' && r.statusCounts ? Object.entries(r.statusCounts).map(([k, v]) => `${v} ${k.toLowerCase().replace(/_/g, ' ')}`).join(' · ')
          : r.message ?? '';
        return (
          <div key={j.id} className="rounded-lg border border-white/[0.06] bg-white/[0.02] px-3 py-2.5">
            <div className="flex items-center justify-between gap-3">
              <div className="flex min-w-0 items-center gap-2">
                {icon}
                <span className="truncate text-sm font-medium text-white">{LABEL[j.type] ?? j.type}</span>
                <span className="hidden text-xs text-ink-400 sm:inline">
                  {j.params?.municipality || j.params?.region || j.params?.fileName || (j.params?.businessIds ? `${j.params.businessIds.length} business(es)` : '')}
                </span>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <span className="text-xs tabular-nums text-ink-300">
                  {j.total ? `${j.processed}/${j.total}` : ''} {j.failed ? <span className="text-rose-300">· {j.failed} failed</span> : null}
                </span>
                {['failed', 'cancelled'].includes(j.status) && j.type !== 'csv_import' && (
                  <button className="btn-ghost px-2 py-1 text-xs" onClick={() => act(j.id, 'retry')}>
                    <RotateCcw size={13} /> Retry
                  </button>
                )}
                {['queued', 'running'].includes(j.status) && (
                  <button className="btn-ghost px-2 py-1 text-xs" onClick={() => act(j.id, 'cancel')}>
                    Cancel
                  </button>
                )}
              </div>
            </div>
            {['queued', 'running'].includes(j.status) && (
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/[0.06]">
                <div className={clsx('h-full rounded-full bg-gradient-to-r from-brand-500 to-sky-400 transition-all', j.status === 'queued' && 'opacity-40')} style={{ width: `${Math.max(3, j.progress)}%` }} />
              </div>
            )}
            {(summary || j.error) && (
              <div className="mt-1.5 text-xs text-ink-400">
                {summary}
                {j.error && <div className={clsx('mt-0.5', j.status === 'failed' ? 'text-rose-300' : 'text-amber-200')}>{j.error}</div>}
                {Array.isArray(r.errors) && r.errors.length > 0 && <div className="mt-0.5 text-amber-200/80">{r.errors.length} item error(s), e.g. {r.errors[0]}</div>}
              </div>
            )}
            <div className="mt-1 text-[11px] text-ink-500">
              {new Date(j.created_at).toLocaleString('en-GB')} {j.attempts > 1 ? `· attempt ${j.attempts}/${j.max_attempts}` : ''}
            </div>
          </div>
        );
      })}
    </div>
  );
}

/** Tell any JobsPanel on the page that a job was created. */
export function announceJob() {
  window.dispatchEvent(new Event('weblead:job'));
}
