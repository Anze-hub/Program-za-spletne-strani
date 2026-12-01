'use client';

import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { StatusBadge } from '@/components/ui';

export function CheckHistory({ checks }: { checks: any[] }) {
  const [open, setOpen] = useState<string | null>(checks[0]?.id ?? null);
  if (!checks.length) return <p className="text-sm text-ink-400">No checks yet. Use “Recheck website” or START SCANNING on Find Businesses.</p>;
  return (
    <ul className="space-y-2">
      {checks.map((c) => {
        const isOpen = open === c.id;
        return (
          <li key={c.id} className="rounded-lg border border-white/[0.06]">
            <button className="flex w-full items-center justify-between gap-3 px-3 py-2.5 text-left" onClick={() => setOpen(isOpen ? null : c.id)}>
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                <StatusBadge status={c.status} />
                <span className="truncate text-xs text-ink-300">{c.final_url ?? c.url ?? 'No URL'}</span>
              </div>
              <div className="flex shrink-0 items-center gap-3 text-xs text-ink-400">
                {c.http_status && <span>HTTP {c.http_status}</span>}
                {c.confidence != null && <span>{Math.round(c.confidence * 100)}%</span>}
                <span>{new Date(c.checked_at).toLocaleString('en-GB')}</span>
                <ChevronDown size={14} className={isOpen ? 'rotate-180 transition' : 'transition'} />
              </div>
            </button>
            {isOpen && (
              <div className="space-y-3 border-t border-white/[0.05] px-3 py-3 text-xs">
                {c.analysis?.summary && <p className="text-sm text-ink-100">{c.analysis.summary}</p>}
                <div className="grid grid-cols-2 gap-x-6 gap-y-1 text-ink-300 sm:grid-cols-4">
                  <span>Detection: {c.detection_source ?? '—'}</span>
                  <span>DNS: {c.dns_resolved == null ? '—' : c.dns_resolved ? 'resolves' : 'does not resolve'}</span>
                  <span>HTTPS: {c.https == null ? '—' : c.https ? 'yes' : 'no'}</span>
                  <span>robots.txt: {c.robots_allowed == null ? '—' : c.robots_allowed ? 'allowed' : 'disallowed'}</span>
                  <span>Response: {c.response_time_ms != null ? `${c.response_time_ms} ms` : '—'}</span>
                  <span>Page load (phone): {c.performance?.loadMs != null ? `${(c.performance.loadMs / 1000).toFixed(1)} s` : '—'}</span>
                  <span>Mobile viewport: {c.mobile?.hasViewport == null ? '—' : c.mobile.hasViewport ? 'yes' : 'no'}</span>
                  <span>Overflows on phone: {c.mobile?.horizontalOverflow == null ? '—' : c.mobile.horizontalOverflow ? 'yes' : 'no'}</span>
                </div>
                {c.redirect_chain?.length > 0 && (
                  <div className="text-ink-400">Redirects: {c.redirect_chain.map((h: any) => `${h.status} → ${h.location}`).join(' · ')}</div>
                )}
                {c.outdated_signals?.length > 0 && (
                  <div>
                    <div className="mb-1 font-semibold text-ink-200">Findings (outdated score {c.outdated_score}/100)</div>
                    <ul className="space-y-1">
                      {c.outdated_signals.map((s: any, i: number) => (
                        <li key={i} className="flex justify-between gap-3 rounded bg-white/[0.02] px-2 py-1">
                          <span><b className="text-ink-100">{s.label}</b> · <span className="text-ink-400">{s.evidence}</span></span>
                          <span className="text-amber-300">+{s.weight}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {c.analysis?.methods && <div className="text-ink-500">Methods: {c.analysis.methods.join('; ')}</div>}
                {c.error && <div className="text-rose-300">Error: {c.error}</div>}
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
