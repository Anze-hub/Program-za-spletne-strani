import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/lib/auth';
import { authMode } from '@/lib/env';
import { LoginForm } from './LoginForm';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Sign in' };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  if (await getCurrentUser()) redirect('/dashboard');
  const { next } = await searchParams;
  const safeNext = next && next.startsWith('/') && !next.startsWith('//') ? next : '/dashboard';
  return (
    <main className="flex min-h-screen items-center justify-center px-4 py-12">
      <div className="w-full max-w-md">
        <div className="mb-8 text-center">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-brand-400 to-brand-600 shadow-[0_10px_30px_-8px_rgba(99,102,241,.8)]">
            <svg viewBox="0 0 32 32" className="h-7 w-7"><path d="M6 10l3.5 12 3.5-8 3.5 8L20 10" fill="none" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" /><circle cx="25" cy="9" r="2.2" fill="#a5f3fc" /></svg>
          </div>
          <h1 className="text-2xl font-semibold tracking-tight text-white">WebLead AI</h1>
          <p className="mt-1 text-sm text-ink-300">Find Slovenian businesses that need a better website.</p>
        </div>
        <LoginForm next={safeNext} mode={authMode} />
      </div>
    </main>
  );
}
