import { KanbanSquare } from 'lucide-react';
import { requireUser } from '@/lib/auth';
import { asUser } from '@/lib/db';
import { getSettings } from '@/lib/settings';
import { Card, EmptyState, LinkButton, PageHeader, StatCard, fmtMoney } from '@/components/ui';
import { Board } from './Board';
import { RevenueCalculator } from './RevenueCalculator';
import { Euro, Trophy, XCircle, Target } from 'lucide-react';

export const metadata = { title: 'Sales Pipeline' };

export default async function PipelinePage({ searchParams }: { searchParams: Promise<{ all?: string }> }) {
  const user = await requireUser();
  const { all } = await searchParams;
  const data = await asUser(user.id, async (tx) => {
    // "New Lead" can contain thousands of raw records: show the best-scoring ones unless "all" is requested.
    const leads = await tx.query<any>(
      `select * from (
         select l.business_id, l.stage, l.score, l.deal_value::float8 as deal_value, l.is_favorite, l.stage_changed_at, b.name, b.municipality, b.website_status,
                row_number() over (partition by l.stage order by l.score desc nulls last, l.stage_changed_at desc) as rn
         from public.leads l join public.businesses b on b.id = l.business_id where l.user_id = $1
       ) x where ${all ? 'true' : 'rn <= 60'}`,
      [user.id],
    );
    const stats = await tx.query<{ stage: string; n: number; value: number }>(
      'select stage, count(*)::int as n, coalesce(sum(deal_value), 0)::float8 as value from public.leads where user_id = $1 group by stage',
      [user.id],
    );
    const settings = await getSettings(tx, user.id);
    return { leads, stats, settings };
  });
  const by = (s: string) => data.stats.find((x) => x.stage === s);
  const total = data.stats.reduce((a, s) => a + s.n, 0);
  const openValue = data.stats.filter((s) => !['client', 'lost'].includes(s.stage)).reduce((a, s) => a + s.value, 0);
  const contacted = data.stats.filter((s) => ['contacted', 'interested', 'negotiation', 'client', 'lost'].includes(s.stage)).reduce((a, s) => a + s.n, 0);
  const won = by('client')?.n ?? 0;

  return (
    <>
      <PageHeader title="Sales Pipeline" description="Drag leads between stages or use the stage menu. Every move is recorded in the lead’s sales history." />
      {total === 0 ? (
        <Card>
          <EmptyState icon={KanbanSquare} title="Your pipeline is empty" description="Leads appear here once businesses are imported or discovered." action={<LinkButton href="/businesses" variant="primary">Find businesses</LinkButton>} />
        </Card>
      ) : (
        <>
          <div className="mb-4 grid grid-cols-2 gap-4 lg:grid-cols-4">
            <StatCard label="Open pipeline value" value={fmtMoney(openValue)} icon={Euro} tone="brand" hint="Sum of deal values on open leads" />
            <StatCard label="Won deals" value={won} icon={Trophy} tone="emerald" hint={fmtMoney(by('client')?.value ?? 0)} />
            <StatCard label="Lost deals" value={by('lost')?.n ?? 0} icon={XCircle} tone="rose" hint={fmtMoney(by('lost')?.value ?? 0)} />
            <StatCard label="Win rate (contacted)" value={contacted ? `${Math.round((won / contacted) * 100)}%` : '—'} icon={Target} tone="amber" hint={`${contacted} contacted so far`} />
          </div>
          <Board leads={JSON.parse(JSON.stringify(data.leads))} stats={data.stats} showingAll={Boolean(all)} />
        </>
      )}
      <div className="mt-6">
        <RevenueCalculator pricing={data.settings.pricing} openLeads={total - (by('client')?.n ?? 0) - (by('lost')?.n ?? 0)} historicalWinRate={contacted ? won / contacted : null} />
      </div>
    </>
  );
}
