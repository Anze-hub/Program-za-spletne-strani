import Link from 'next/link';
import { Brain, KeyRound } from 'lucide-react';
import { requireUser } from '@/lib/auth';
import { asUser } from '@/lib/db';
import { isAiConfigured } from '@/lib/ai/provider';
import { industryLabel } from '@/lib/slovenia';
import { Card, EmptyState, LinkButton, Notice, PageHeader, ScorePill, StatusBadge, fmtDate } from '@/components/ui';
import { BatchAnalyze } from './BatchAnalyze';

export const metadata = { title: 'AI Analysis' };

export default async function AnalysisPage() {
  const user = await requireUser();
  const data = await asUser(user.id, async (tx) => {
    const ai = await isAiConfigured(tx, user.id);
    const analyses = await tx.query<any>(
      `select distinct on (a.business_id) a.id, a.business_id, a.created_at, a.recommended_website_type, a.confidence::float8 as confidence, a.provider, a.model,
         a.website_benefit, b.name, b.municipality, b.industry, b.website_status, l.score
       from public.ai_analyses a join public.businesses b on b.id = a.business_id left join public.leads l on l.business_id = b.id
       where a.user_id = $1 order by a.business_id, a.created_at desc`,
      [user.id],
    );
    analyses.sort((x, y) => +new Date(y.created_at) - +new Date(x.created_at));
    const waiting = await tx.query<any>(
      `select b.id, b.name, b.municipality, b.website_status, l.score from public.businesses b join public.leads l on l.business_id = b.id
       where b.user_id = $1 and l.last_analyzed_at is null and l.score is not null order by l.score desc limit 10`,
      [user.id],
    );
    const counts = await tx.one<{ unanalyzed: number; total: number }>(
      `select count(*) filter (where last_analyzed_at is null)::int as unanalyzed, count(*)::int as total from public.leads where user_id = $1`,
      [user.id],
    );
    return { ai, analyses: analyses.slice(0, 50), waiting, counts };
  });

  return (
    <>
      <PageHeader
        title="AI Analysis"
        description="AI assesses each business using only verified information, recommends a website type and features, and adjusts the explainable lead score by at most ±10 points."
      />
      {!data.ai.configured ? (
        <Card className="mb-4">
          <EmptyState
            icon={KeyRound}
            title="Connect an AI provider"
            description={`AI analysis needs an API key for Anthropic Claude or OpenAI. Keys are encrypted on the server and never shown in full. Current provider: ${data.ai.provider}.`}
            action={<LinkButton href="/settings#ai" variant="primary">Open AI settings</LinkButton>}
          />
        </Card>
      ) : (
        <div className="mb-4">
          <Notice tone="success" title={`Connected: ${data.ai.provider === 'anthropic' ? 'Anthropic Claude' : 'OpenAI'} · ${data.ai.model}`}>
            {data.counts?.unanalyzed ?? 0} of {data.counts?.total ?? 0} leads have not been analyzed yet.
          </Notice>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <div className="xl:col-span-2">
          <Card title="Analyzed businesses" description="Latest analysis per business">
            {data.analyses.length ? (
              <div className="-m-5 overflow-x-auto">
                <table className="w-full min-w-[760px]">
                  <thead className="border-b border-white/[0.05]">
                    <tr>
                      <th className="table-head">Business</th>
                      <th className="table-head">Score</th>
                      <th className="table-head">Recommended website</th>
                      <th className="table-head">AI confidence</th>
                      <th className="table-head">Analyzed</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.04]">
                    {data.analyses.map((a) => (
                      <tr key={a.id} className="hover:bg-white/[0.02]">
                        <td className="table-cell">
                          <Link href={`/leads/${a.business_id}`} className="font-medium text-white hover:text-brand-200">{a.name}</Link>
                          <div className="text-xs text-ink-400">{[industryLabel(a.industry), a.municipality].filter(Boolean).join(' · ')}</div>
                        </td>
                        <td className="table-cell"><ScorePill score={a.score} /></td>
                        <td className="table-cell max-w-[260px] text-sm text-ink-200">{a.recommended_website_type || '—'}</td>
                        <td className="table-cell text-sm text-ink-300">{Math.round(a.confidence * 100)}%</td>
                        <td className="table-cell text-xs text-ink-400">{fmtDate(a.created_at, true)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <EmptyState icon={Brain} title="No analyses yet" description="Analyze a business from its profile, or queue a batch on the right." />
            )}
          </Card>
        </div>
        <div className="space-y-4">
          <BatchAnalyze disabled={!data.ai.configured} />
          <Card title="Top leads waiting for analysis">
            {data.waiting.length ? (
              <ul className="-my-1 divide-y divide-white/[0.04]">
                {data.waiting.map((b) => (
                  <li key={b.id} className="flex items-center justify-between gap-2 py-2">
                    <div className="min-w-0">
                      <Link href={`/leads/${b.id}`} className="block truncate text-sm text-white hover:text-brand-200">{b.name}</Link>
                      <div className="mt-0.5"><StatusBadge status={b.website_status} /></div>
                    </div>
                    <ScorePill score={b.score} />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-ink-400">No scored leads are waiting.</p>
            )}
          </Card>
        </div>
      </div>
    </>
  );
}
