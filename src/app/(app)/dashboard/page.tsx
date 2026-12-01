import Link from 'next/link';
import { Activity, Brain, Building2, Clock, Euro, Globe2, Inbox, Search, Sparkles, Upload } from 'lucide-react';
import { requireUser } from '@/lib/auth';
import { asUser } from '@/lib/db';
import { STAGES, STAGE_LABEL, type Stage, type WebsiteStatus } from '@/lib/constants';
import { industryLabel } from '@/lib/slovenia';
import { Card, EmptyState, LinkButton, PageHeader, ScorePill, StatCard, StatusBadge, fmtDate, fmtMoney } from '@/components/ui';
import { ActivityChart, HorizontalBars, LeadQualityChart } from '@/components/charts';
import { MarkNotificationsRead } from './MarkRead';

export const metadata = { title: 'Dashboard' };

export default async function DashboardPage() {
  const user = await requireUser();
  const data = await asUser(user.id, async (tx) => {
    const stats = await tx.one<{
      total: number; no_site: number; outdated: number; unavailable: number; review: number; analyzed: number; previews: number;
      open_value: number; won_value: number; open_leads_without_value: number;
    }>(
      `select
         (select count(*)::int from public.businesses where user_id = $1) as total,
         (select count(*)::int from public.businesses where user_id = $1 and website_status = 'NO_WEBSITE_FOUND') as no_site,
         (select count(*)::int from public.businesses where user_id = $1 and website_status = 'OUTDATED_WEBSITE') as outdated,
         (select count(*)::int from public.businesses where user_id = $1 and website_status = 'WEBSITE_UNAVAILABLE') as unavailable,
         (select count(*)::int from public.businesses where user_id = $1 and website_status = 'NEEDS_MANUAL_REVIEW') as review,
         (select count(distinct business_id)::int from public.ai_analyses where user_id = $1) as analyzed,
         (select count(*)::int from public.generated_websites where user_id = $1) as previews,
         (select coalesce(sum(deal_value), 0)::float8 from public.leads where user_id = $1 and stage not in ('client','lost')) as open_value,
         (select coalesce(sum(deal_value), 0)::float8 from public.leads where user_id = $1 and stage = 'client') as won_value,
         (select count(*)::int from public.leads where user_id = $1 and stage not in ('client','lost','new_lead') and deal_value is null) as open_leads_without_value`,
      [user.id],
    );
    const recent = await tx.query<any>(
      `select b.id, b.name, b.municipality, b.industry, b.website_status, b.source_type, b.created_at, l.score
       from public.businesses b left join public.leads l on l.business_id = b.id where b.user_id = $1 order by b.created_at desc limit 6`,
      [user.id],
    );
    const analyzed = await tx.query<any>(
      `select distinct on (a.business_id) a.business_id, a.created_at, a.recommended_website_type, b.name, b.municipality, l.score
       from public.ai_analyses a join public.businesses b on b.id = a.business_id left join public.leads l on l.business_id = b.id
       where a.user_id = $1 order by a.business_id, a.created_at desc`,
      [user.id],
    );
    analyzed.sort((x, y) => +new Date(y.created_at) - +new Date(x.created_at));
    const buckets = await tx.query<{ bucket: number; n: number }>(
      `select least(floor(score / 20), 4)::int as bucket, count(*)::int as n from public.leads where user_id = $1 and score is not null group by 1`,
      [user.id],
    );
    const activity = await tx.query<{ day: string; discovered: number; checked: number }>(
      `with days as (select generate_series((now() - interval '29 days')::date, now()::date, interval '1 day')::date as d)
       select to_char(d, 'DD Mon') as day,
         (select count(*)::int from public.businesses where user_id = $1 and created_at::date = d) as discovered,
         (select count(*)::int from public.website_checks where user_id = $1 and checked_at::date = d) as checked
       from days order by d`,
      [user.id],
    );
    const stages = await tx.query<{ stage: Stage; n: number }>('select stage, count(*)::int as n from public.leads where user_id = $1 group by stage', [user.id]);
    const notifications = await tx.query<any>(
      'select id, title, body, business_id, created_at, read_at from public.notifications where user_id = $1 order by created_at desc limit 8',
      [user.id],
    );
    const runningJobs = await tx.one<{ n: number }>("select count(*)::int as n from public.discovery_jobs where user_id = $1 and status in ('queued','running')", [user.id]);
    return { stats: stats!, recent, analyzed: analyzed.slice(0, 6), buckets, activity, stages, notifications, runningJobs: runningJobs?.n ?? 0 };
  });

  const { stats } = data;
  const labels = ['0–19', '20–39', '40–59', '60–79', '80–100'];
  const quality = labels.map((bucket, i) => ({ bucket, count: data.buckets.find((b) => b.bucket === i)?.n ?? 0 }));
  const stageData = STAGES.map((s) => ({ label: STAGE_LABEL[s], count: data.stages.find((x) => x.stage === s)?.n ?? 0 }));
  const hasActivity = data.activity.some((d) => d.discovered || d.checked);
  const unread = data.notifications.filter((n) => !n.read_at).length;

  return (
    <>
      <PageHeader
        title="Dashboard"
        description="Live numbers from your database. Everything here reflects businesses you imported or discovered from an authorized source."
        actions={
          <>
            {data.runningJobs > 0 && (
              <Link href="/businesses#jobs" className="chip bg-brand-500/10 text-brand-200 ring-brand-500/30">
                <Activity size={12} className="animate-pulse" /> {data.runningJobs} job(s) running
              </Link>
            )}
            <LinkButton href="/businesses" variant="primary">
              <Search size={16} /> Find businesses
            </LinkButton>
          </>
        }
      />

      {stats.total === 0 ? (
        <Card>
          <EmptyState
            icon={Inbox}
            title="Your database is empty"
            description="Start by importing an authorized business register export (e.g. AJPES CSV) or run a discovery from OpenStreetMap open data. Nothing is shown here until real records exist."
            action={
              <>
                <LinkButton href="/businesses#import" variant="primary">
                  <Upload size={16} /> Import CSV
                </LinkButton>
                <LinkButton href="/businesses">
                  <Search size={16} /> Discover businesses
                </LinkButton>
              </>
            }
          />
        </Card>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-6">
            <StatCard label="Businesses discovered" value={stats.total.toLocaleString('sl-SI')} icon={Building2} hint={`${stats.review} need manual review`} />
            <StatCard label="No website detected" value={stats.no_site} icon={Globe2} tone="rose" hint="After multiple independent checks" />
            <StatCard label="Outdated websites" value={stats.outdated} icon={Clock} tone="amber" hint={`${stats.unavailable} unavailable`} />
            <StatCard label="Analyzed by AI" value={stats.analyzed} icon={Brain} tone="violet" />
            <StatCard label="Website previews" value={stats.previews} icon={Sparkles} tone="sky" />
            <StatCard
              label="Potential revenue"
              value={fmtMoney(stats.open_value)}
              icon={Euro}
              tone="emerald"
              hint={`Open deal values · won ${fmtMoney(stats.won_value)}${stats.open_leads_without_value ? ` · ${stats.open_leads_without_value} open leads have no value yet` : ''}`}
            />
          </div>

          <div className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-3">
            <Card className="xl:col-span-2" title="Business discovery activity" description="Businesses added and websites checked per day, last 30 days">
              {hasActivity ? <ActivityChart data={data.activity} /> : <p className="py-16 text-center text-sm text-ink-400">No activity in the last 30 days.</p>}
            </Card>
            <Card title="Lead quality" description="Distribution of lead scores">
              {quality.some((q) => q.count) ? <LeadQualityChart data={quality} /> : <p className="py-16 text-center text-sm text-ink-400">No scored leads yet. Run a website scan to score leads.</p>}
            </Card>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-3">
            <Card title="Recent discoveries" actions={<Link className="text-xs text-brand-300 hover:text-brand-200" href="/leads?sort=created">View all</Link>}>
              <ul className="-my-2 divide-y divide-white/[0.05]">
                {data.recent.map((b) => (
                  <li key={b.id} className="flex items-center justify-between gap-3 py-2.5">
                    <div className="min-w-0">
                      <Link href={`/leads/${b.id}`} className="block truncate text-sm font-medium text-white hover:text-brand-200">{b.name}</Link>
                      <div className="truncate text-xs text-ink-400">
                        {[b.municipality, industryLabel(b.industry)].filter(Boolean).join(' · ')} · {fmtDate(b.created_at)}
                      </div>
                    </div>
                    <StatusBadge status={b.website_status as WebsiteStatus} />
                  </li>
                ))}
              </ul>
            </Card>
            <Card title="Latest AI analyses" actions={<Link className="text-xs text-brand-300 hover:text-brand-200" href="/analysis">Open</Link>}>
              {data.analyzed.length ? (
                <ul className="-my-2 divide-y divide-white/[0.05]">
                  {data.analyzed.map((a) => (
                    <li key={a.business_id} className="flex items-center justify-between gap-3 py-2.5">
                      <div className="min-w-0">
                        <Link href={`/leads/${a.business_id}`} className="block truncate text-sm font-medium text-white hover:text-brand-200">{a.name}</Link>
                        <div className="truncate text-xs text-ink-400">{a.recommended_website_type || a.municipality} · {fmtDate(a.created_at)}</div>
                      </div>
                      <ScorePill score={a.score} />
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="py-8 text-center text-sm text-ink-400">No AI analyses yet.</p>
              )}
            </Card>
            <Card title="Lead status overview" actions={<Link className="text-xs text-brand-300 hover:text-brand-200" href="/pipeline">Pipeline</Link>}>
              <HorizontalBars data={stageData} />
            </Card>
          </div>
        </>
      )}

      <div id="notifications" className="mt-4">
        <Card title="Notifications" description="Promising leads above your score threshold (Settings → Discovery)" actions={unread > 0 ? <MarkNotificationsRead /> : null}>
          {data.notifications.length ? (
            <ul className="-my-2 divide-y divide-white/[0.05]">
              {data.notifications.map((n) => (
                <li key={n.id} className="flex items-start justify-between gap-3 py-2.5">
                  <div>
                    <div className="flex items-center gap-2 text-sm text-white">
                      {!n.read_at && <span className="h-1.5 w-1.5 rounded-full bg-brand-400" />}
                      {n.business_id ? <Link href={`/leads/${n.business_id}`} className="hover:text-brand-200">{n.title}</Link> : n.title}
                    </div>
                    {n.body && <div className="text-xs text-ink-400">{n.body}</div>}
                  </div>
                  <span className="shrink-0 text-xs text-ink-500">{fmtDate(n.created_at, true)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="py-4 text-center text-sm text-ink-400">No notifications yet.</p>
          )}
        </Card>
      </div>
    </>
  );
}
