'use client';

import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import { api } from '@/components/api';

export function LoginForm({ next, mode }: { next: string; mode: 'local' | 'supabase' }) {
  const [tab, setTab] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setInfo(null);
    try {
      if (tab === 'signin') {
        await api('/api/auth/login', { body: { email, password } });
        window.location.href = next;
      } else {
        const r = await api<{ needsConfirmation: boolean }>('/api/auth/signup', { body: { email, password, fullName: name } });
        if (r.needsConfirmation) setInfo('Check your inbox to confirm your email, then sign in.');
        else window.location.href = next;
      }
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="card p-6">
      <div className="mb-6 grid grid-cols-2 rounded-lg bg-ink-850 p-1 text-sm">
        {(['signin', 'signup'] as const).map((t) => (
          <button key={t} type="button" onClick={() => setTab(t)} className={`rounded-md py-1.5 transition ${tab === t ? 'bg-white/10 text-white' : 'text-ink-300 hover:text-white'}`}>
            {t === 'signin' ? 'Sign in' : 'Create account'}
          </button>
        ))}
      </div>
      <form onSubmit={submit} className="space-y-4">
        {tab === 'signup' && (
          <div>
            <label className="label" htmlFor="name">Name</label>
            <input id="name" className="input" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" maxLength={100} />
          </div>
        )}
        <div>
          <label className="label" htmlFor="email">Email</label>
          <input id="email" type="email" required className="input" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
        </div>
        <div>
          <label className="label" htmlFor="password">Password</label>
          <input id="password" type="password" required minLength={tab === 'signup' ? 10 : 1} className="input" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={tab === 'signin' ? 'current-password' : 'new-password'} />
          {tab === 'signup' && <p className="mt-1 text-xs text-ink-400">At least 10 characters.</p>}
        </div>
        {error && <p className="rounded-md border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-sm text-rose-200">{error}</p>}
        {info && <p className="rounded-md border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-sm text-emerald-200">{info}</p>}
        <button className="btn-primary w-full py-2.5" disabled={busy}>
          {busy && <Loader2 size={16} className="animate-spin" />}
          {tab === 'signin' ? 'Sign in' : 'Create account'}
        </button>
      </form>
      <p className="mt-5 text-center text-xs text-ink-400">
        {mode === 'local' ? 'Local mode: accounts are stored in the local database. Configure Supabase for production.' : 'Secured by Supabase Auth.'}
      </p>
    </div>
  );
}
