'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState } from 'react';
import clsx from 'clsx';
import { BarChart3, Bell, Brain, Building2, KanbanSquare, LayoutDashboard, LogOut, Menu, Search, Settings, Sparkles, X } from 'lucide-react';

export const NAV = [
  { href: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { href: '/businesses', label: 'Find Businesses', icon: Search },
  { href: '/leads', label: 'Leads', icon: Building2 },
  { href: '/analysis', label: 'AI Analysis', icon: Brain },
  { href: '/generator', label: 'Website Generator', icon: Sparkles },
  { href: '/pipeline', label: 'Sales Pipeline', icon: KanbanSquare },
  { href: '/settings', label: 'Settings', icon: Settings },
];

function NavList({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  return (
    <nav className="flex flex-col gap-0.5">
      {NAV.map(({ href, label, icon: Icon }) => {
        const active = pathname === href || pathname.startsWith(`${href}/`);
        return (
          <Link
            key={href}
            href={href}
            onClick={onNavigate}
            className={clsx(
              'group flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition',
              active ? 'bg-gradient-to-r from-brand-500/20 to-brand-500/5 text-white ring-1 ring-inset ring-brand-500/25' : 'text-ink-300 hover:bg-white/[0.04] hover:text-white',
            )}
          >
            <Icon size={17} className={clsx(active ? 'text-brand-300' : 'text-ink-400 group-hover:text-ink-200')} />
            {label}
          </Link>
        );
      })}
    </nav>
  );
}

function Brand() {
  return (
    <Link href="/dashboard" className="flex items-center gap-2.5 px-2">
      <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-brand-400 to-brand-600 shadow-[0_6px_20px_-6px_rgba(99,102,241,.8)]">
        <BarChart3 size={16} className="text-white" />
      </span>
      <span className="text-[15px] font-semibold tracking-tight text-white">
        WebLead <span className="text-brand-300">AI</span>
      </span>
    </Link>
  );
}

function Footer({ email, mode, unread }: { email: string; mode: string; unread: number }) {
  return (
    <div className="mt-auto space-y-3 border-t border-white/[0.05] pt-4">
      <Link href="/dashboard#notifications" className="flex items-center justify-between rounded-lg px-3 py-2 text-sm text-ink-300 hover:bg-white/[0.04] hover:text-white">
        <span className="flex items-center gap-3">
          <Bell size={17} className="text-ink-400" /> Notifications
        </span>
        {unread > 0 && <span className="rounded-full bg-brand-500 px-1.5 text-[11px] font-semibold text-white">{unread}</span>}
      </Link>
      <div className="flex items-center justify-between gap-2 px-3">
        <div className="min-w-0">
          <div className="truncate text-xs text-ink-200" title={email}>{email}</div>
          <div className="text-[11px] text-ink-500">{mode === 'local' ? 'Local mode' : 'Supabase'}</div>
        </div>
        <form action="/api/auth/logout" method="post">
          <button className="btn-ghost px-2 py-1.5" title="Sign out" aria-label="Sign out">
            <LogOut size={16} />
          </button>
        </form>
      </div>
    </div>
  );
}

export function Sidebar({ email, mode, unread }: { email: string; mode: string; unread: number }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 flex-col gap-6 border-r border-white/[0.05] bg-ink-950/80 px-3 py-5 backdrop-blur lg:flex">
        <Brand />
        <NavList />
        <Footer email={email} mode={mode} unread={unread} />
      </aside>

      <div className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-white/[0.05] bg-ink-950/90 px-4 backdrop-blur lg:hidden">
        <Brand />
        <button className="btn-ghost px-2" onClick={() => setOpen(true)} aria-label="Open navigation">
          <Menu size={20} />
        </button>
      </div>
      {open && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-black/60" onClick={() => setOpen(false)} />
          <aside className="absolute inset-y-0 left-0 flex w-72 flex-col gap-6 border-r border-white/[0.06] bg-ink-950 px-3 py-5">
            <div className="flex items-center justify-between">
              <Brand />
              <button className="btn-ghost px-2" onClick={() => setOpen(false)} aria-label="Close navigation">
                <X size={18} />
              </button>
            </div>
            <NavList onNavigate={() => setOpen(false)} />
            <Footer email={email} mode={mode} unread={unread} />
          </aside>
        </div>
      )}
    </>
  );
}
