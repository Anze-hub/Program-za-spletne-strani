import Link from 'next/link';
import { Sparkles } from 'lucide-react';
import { requireUser } from '@/lib/auth';
import { asUser } from '@/lib/db';
import { getBusiness } from '@/lib/businesses';
import { getSettings } from '@/lib/settings';
import { isAiConfigured } from '@/lib/ai/provider';
import { uuid } from '@/lib/validation';
import { Card, EmptyState, LinkButton, PageHeader, fmtDate } from '@/components/ui';
import { GeneratorStudio } from './GeneratorStudio';

export const metadata = { title: 'Website Generator' };

export default async function GeneratorPage({ searchParams }: { searchParams: Promise<{ business?: string; site?: string }> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const businessId = sp.business && uuid.safeParse(sp.business).success ? sp.business : null;
  const siteId = sp.site && uuid.safeParse(sp.site).success ? sp.site : null;

  const data = await asUser(user.id, async (tx) => {
    const options = await tx.query<{ id: string; name: string; municipality: string | null; score: number | null }>(
      `select b.id, b.name, b.municipality, l.score from public.businesses b left join public.leads l on l.business_id = b.id
       where b.user_id = $1 order by l.score desc nulls last, b.name limit 500`,
      [user.id],
    );
    const business = businessId ? await getBusiness(tx, user.id, businessId) : null;
    const sites = businessId
      ? await tx.query<any>('select id, style, variant, generator, status, created_at, model from public.generated_websites where user_id = $1 and business_id = $2 order by created_at desc', [user.id, businessId])
      : [];
    const current = siteId
      ? await tx.one<any>('select * from public.generated_websites where user_id = $1 and id = $2', [user.id, siteId])
      : sites[0]
        ? await tx.one<any>('select * from public.generated_websites where user_id = $1 and id = $2', [user.id, sites[0].id])
        : null;
    const recent = await tx.query<any>(
      `select g.id, g.business_id, g.style, g.status, g.generator, g.created_at, b.name from public.generated_websites g join public.businesses b on b.id = g.business_id
       where g.user_id = $1 order by g.created_at desc limit 12`,
      [user.id],
    );
    const settings = await getSettings(tx, user.id);
    const ai = await isAiConfigured(tx, user.id);
    return { options, business, sites, current, recent, settings, ai };
  });

  return (
    <>
      <PageHeader
        title="Website Generator"
        description="Generate a draft website from verified business information. Missing details become clearly marked placeholders; nothing is invented. Drafts are stored separately from business data."
      />
      {data.options.length === 0 ? (
        <Card>
          <EmptyState icon={Sparkles} title="No businesses yet" description="Import or discover businesses first, then generate a preview for one of them." action={<LinkButton href="/businesses" variant="primary">Find businesses</LinkButton>} />
        </Card>
      ) : (
        <GeneratorStudio
          options={data.options}
          business={data.business ? JSON.parse(JSON.stringify(data.business)) : null}
          sites={JSON.parse(JSON.stringify(data.sites))}
          current={data.current ? JSON.parse(JSON.stringify(data.current)) : null}
          defaultStyle={data.settings.generator.defaultStyle}
          aiConfigured={data.ai.configured}
          preferAi={data.settings.generator.useAi}
        />
      )}
      {!data.business && data.recent.length > 0 && (
        <Card className="mt-4" title="Recent previews">
          <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {data.recent.map((s) => (
              <li key={s.id}>
                <Link href={`/generator?business=${s.business_id}&site=${s.id}`} className="block rounded-lg border border-white/[0.06] p-3 transition hover:border-brand-500/40">
                  <div className="truncate text-sm font-medium text-white">{s.name}</div>
                  <div className="text-xs capitalize text-ink-400">{s.style} · {s.generator === 'ai' ? 'AI' : 'template'} · {s.status} · {fmtDate(s.created_at)}</div>
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </>
  );
}
