import { requireUser } from '@/lib/auth';
import { authMode } from '@/lib/env';
import { asUser } from '@/lib/db';
import { Sidebar } from '@/components/Sidebar';

export const dynamic = 'force-dynamic';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const unread = await asUser(user.id, (tx) =>
    tx.one<{ n: number }>('select count(*)::int as n from public.notifications where user_id = $1 and read_at is null', [user.id]),
  );
  return (
    <div className="min-h-screen">
      <Sidebar email={user.email} mode={authMode} unread={unread?.n ?? 0} />
      <main className="lg:pl-60">
        <div className="mx-auto max-w-[1400px] px-4 py-6 sm:px-6 lg:px-8 lg:py-8">{children}</div>
      </main>
    </div>
  );
}
