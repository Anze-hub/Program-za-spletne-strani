import Link from 'next/link';
import clsx from 'clsx';
import type { LucideIcon } from 'lucide-react';
import { WEBSITE_STATUS_LABEL, STAGE_LABEL, type WebsiteStatus, type Stage } from '@/lib/constants';

export function PageHeader({ title, description, actions }: { title: string; description?: string; actions?: React.ReactNode }) {
  return (
    <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-white sm:text-2xl">{title}</h1>
        {description && <p className="mt-1 max-w-3xl text-sm text-ink-300">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function Card({ className, children, title, description, actions }: { className?: string; children: React.ReactNode; title?: React.ReactNode; description?: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <section className={clsx('card animate-fade-in', className)}>
      {(title || actions) && (
        <header className="flex items-start justify-between gap-3 border-b border-white/[0.05] px-5 py-3.5">
          <div className="min-w-0">
            {title && <h2 className="text-sm font-semibold text-white">{title}</h2>}
            {description && <p className="mt-0.5 text-xs text-ink-400">{description}</p>}
          </div>
          {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
        </header>
      )}
      <div className="card-pad">{children}</div>
    </section>
  );
}

export function StatCard({ label, value, hint, icon: Icon, tone = 'brand' }: { label: string; value: React.ReactNode; hint?: string; icon: LucideIcon; tone?: 'brand' | 'amber' | 'rose' | 'emerald' | 'sky' | 'violet' }) {
  const tones: Record<string, string> = {
    brand: 'from-brand-500/20 text-brand-300',
    amber: 'from-amber-500/20 text-amber-300',
    rose: 'from-rose-500/20 text-rose-300',
    emerald: 'from-emerald-500/20 text-emerald-300',
    sky: 'from-sky-500/20 text-sky-300',
    violet: 'from-violet-500/20 text-violet-300',
  };
  return (
    <div className="card card-pad relative overflow-hidden">
      <div className={clsx('pointer-events-none absolute -right-8 -top-8 h-28 w-28 rounded-full bg-gradient-to-br to-transparent blur-2xl', tones[tone])} />
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-ink-300">{label}</span>
        <span className={clsx('rounded-lg bg-white/[0.04] p-1.5', tones[tone].split(' ')[1])}>
          <Icon size={16} />
        </span>
      </div>
      <div className="mt-3 text-2xl font-semibold tracking-tight text-white">{value}</div>
      {hint && <div className="mt-1 text-xs text-ink-400">{hint}</div>}
    </div>
  );
}

const STATUS_STYLE: Record<WebsiteStatus, string> = {
  NO_WEBSITE_FOUND: 'bg-rose-500/10 text-rose-300 ring-rose-500/30',
  WEBSITE_FOUND: 'bg-emerald-500/10 text-emerald-300 ring-emerald-500/30',
  WEBSITE_UNAVAILABLE: 'bg-orange-500/10 text-orange-300 ring-orange-500/30',
  OUTDATED_WEBSITE: 'bg-amber-500/10 text-amber-300 ring-amber-500/30',
  NEEDS_MANUAL_REVIEW: 'bg-slate-500/10 text-slate-300 ring-slate-400/30',
};

export function StatusBadge({ status }: { status: WebsiteStatus }) {
  return <span className={clsx('chip whitespace-nowrap', STATUS_STYLE[status])}>{WEBSITE_STATUS_LABEL[status]}</span>;
}

export function StageBadge({ stage }: { stage: Stage | null }) {
  if (!stage) return <span className="text-ink-400">—</span>;
  const tone =
    stage === 'client' ? 'bg-emerald-500/10 text-emerald-300 ring-emerald-500/30'
    : stage === 'lost' ? 'bg-rose-500/10 text-rose-300 ring-rose-500/30'
    : ['interested', 'negotiation'].includes(stage) ? 'bg-violet-500/10 text-violet-300 ring-violet-500/30'
    : 'bg-sky-500/10 text-sky-300 ring-sky-500/30';
  return <span className={clsx('chip whitespace-nowrap', tone)}>{STAGE_LABEL[stage]}</span>;
}

export function ScorePill({ score }: { score: number | null | undefined }) {
  if (score == null) return <span className="text-xs text-ink-400">Not scored</span>;
  const tone = score >= 70 ? 'from-rose-500 to-orange-400' : score >= 45 ? 'from-amber-400 to-yellow-300' : 'from-sky-500 to-cyan-400';
  return (
    <span className="inline-flex items-center gap-2">
      <span className="relative h-1.5 w-12 overflow-hidden rounded-full bg-white/10">
        <span className={clsx('absolute inset-y-0 left-0 rounded-full bg-gradient-to-r', tone)} style={{ width: `${score}%` }} />
      </span>
      <span className="text-sm font-semibold tabular-nums text-white">{score}</span>
    </span>
  );
}

export function EmptyState({ icon: Icon, title, description, action }: { icon: LucideIcon; title: string; description: string; action?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
      <div className="mb-4 rounded-2xl border border-white/10 bg-gradient-to-b from-white/[0.06] to-transparent p-3 text-brand-300">
        <Icon size={22} />
      </div>
      <h3 className="text-sm font-semibold text-white">{title}</h3>
      <p className="mt-1 max-w-md text-sm text-ink-300">{description}</p>
      {action && <div className="mt-5 flex flex-wrap justify-center gap-2">{action}</div>}
    </div>
  );
}

export function Notice({ tone = 'info', title, children }: { tone?: 'info' | 'warn' | 'error' | 'success'; title?: string; children: React.ReactNode }) {
  const tones = {
    info: 'border-sky-500/20 bg-sky-500/[0.06] text-sky-200',
    warn: 'border-amber-500/25 bg-amber-500/[0.07] text-amber-100',
    error: 'border-rose-500/25 bg-rose-500/[0.07] text-rose-100',
    success: 'border-emerald-500/25 bg-emerald-500/[0.07] text-emerald-100',
  };
  return (
    <div className={clsx('rounded-lg border px-4 py-3 text-sm', tones[tone])}>
      {title && <div className="mb-0.5 font-semibold">{title}</div>}
      <div className="opacity-90">{children}</div>
    </div>
  );
}

export function LinkButton({ href, children, variant = 'secondary', className }: { href: string; children: React.ReactNode; variant?: 'primary' | 'secondary' | 'ghost'; className?: string }) {
  return (
    <Link href={href} className={clsx(variant === 'primary' ? 'btn-primary' : variant === 'ghost' ? 'btn-ghost' : 'btn-secondary', className)}>
      {children}
    </Link>
  );
}

export function KV({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5 py-2 sm:flex-row sm:gap-4">
      <dt className="w-40 shrink-0 text-xs font-medium text-ink-400">{label}</dt>
      <dd className="min-w-0 break-words text-sm text-ink-100">{children ?? <span className="text-ink-500">—</span>}</dd>
    </div>
  );
}

export function fmtDate(d: Date | string | null | undefined, withTime = false) {
  if (!d) return '—';
  const date = typeof d === 'string' ? new Date(d) : d;
  return date.toLocaleString('en-GB', withTime ? { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' } : { day: '2-digit', month: 'short', year: 'numeric' });
}

export function fmtMoney(n: number | null | undefined, currency = 'EUR') {
  if (n == null) return '—';
  return new Intl.NumberFormat('sl-SI', { style: 'currency', currency, maximumFractionDigits: 0 }).format(n);
}
