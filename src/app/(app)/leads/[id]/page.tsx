import Link from 'next/link';
import { notFound } from 'next/navigation';
import { AlertCircle, CheckCircle2, ExternalLink, Globe, Info, Sparkles } from 'lucide-react';
import { requireUser } from '@/lib/auth';
import { asUser } from '@/lib/db';
import { getBusiness } from '@/lib/businesses';
import { uuid } from '@/lib/validation';
import { industryLabel } from '@/lib/slovenia';
import { isAiConfigured } from '@/lib/ai/provider';
import { STAGE_LABEL, type Stage } from '@/lib/constants';
import { Card, KV, Notice, ScorePill, StatusBadge, fmtDate } from '@/components/ui';
import { ProfileActions } from './ProfileActions';
import { LeadControls } from './LeadControls';
import { NotesPanel } from './NotesPanel';
import { AssistantPanel } from './AssistantPanel';
import { CheckHistory } from './CheckHistory';

export default async function BusinessProfile({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  if (!uuid.safeParse(id).success) notFound();
  const data = await asUser(user.id, async (tx) => {
    const b = await getBusiness(tx, user.id, id);
    if (!b) return null;
    const lead = await tx.one<any>('select *, deal_value::float8 as deal_value from public.leads where business_id = $1', [id]);
    const checks = await tx.query<any>('select *, confidence::float8 as confidence from public.website_checks where user_id = $1 and business_id = $2 order by checked_at desc limit 20', [user.id, id]);
    const analyses = await tx.query<any>('select *, confidence::float8 as confidence from public.ai_analyses where user_id = $1 and business_id = $2 order by created_at desc limit 5', [user.id, id]);
    const sites = await tx.query<any>('select id, style, generator, status, created_at, title from public.generated_websites where user_id = $1 and business_id = $2 order by created_at desc', [user.id, id]);
    const notes = await tx.query<any>('select * from public.sales_notes where user_id = $1 and business_id = $2 order by created_at desc', [user.id, id]);
    const ai = await isAiConfigured(tx, user.id);
    return { b, lead, checks, analyses, sites, notes, ai };
  });
  if (!data) notFound();
  const { b, lead, checks, analyses, sites, notes, ai } = data;
  const analysis = analyses[0];
  const latest = checks[0];
  const factors: any[] = lead?.score_breakdown ?? [];
  const contact = latest?.contact;

  return (
    <>
      <div className="mb-2 text-xs text-ink-400">
        <Link href="/leads" className="hover:text-white">Leads</Link> / <span className="text-ink-300">{b.name}</span>
      </div>
      <div className="mb-6 flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold tracking-tight text-white">{b.name}</h1>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-ink-300">
            <StatusBadge status={b.website_status} />
            <span>{industryLabel(b.industry)}</span>
            {b.municipality && <span>· {b.municipality}</span>}
            {b.region && <span className="text-ink-400">({b.region})</span>}
            {lead && <span className="chip bg-sky-500/10 text-sky-300 ring-sky-500/30">{STAGE_LABEL[lead.stage as Stage]}</span>}
          </div>
        </div>
        <ProfileActions business={JSON.parse(JSON.stringify(b))} aiConfigured={ai.configured} />
      </div>

      {!ai.configured && (
        <div className="mb-4">
          <Notice tone="info" title="AI is not configured">
            ANALYZE WITH AI and the sales assistant need an Anthropic or OpenAI API key. <Link href="/settings#ai" className="underline">Add one in Settings</Link>. Website previews still work in template mode using only verified data.
          </Notice>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <div className="space-y-4 xl:col-span-2">
          <Card title="Lead score" description="Explainable: every point comes from a listed factor" actions={<ScorePill score={lead?.score} />}>
            {factors.length ? (
              <ul className="space-y-2">
                {factors.map((f, i) => (
                  <li key={i} className="flex items-start justify-between gap-4 rounded-lg bg-white/[0.02] px-3 py-2">
                    <div>
                      <div className="flex items-center gap-2 text-sm text-white">
                        {f.label}
                        <span className={`chip ${f.basis === 'verified' ? 'bg-emerald-500/10 text-emerald-300 ring-emerald-500/30' : 'bg-violet-500/10 text-violet-300 ring-violet-500/30'}`}>
                          {f.basis === 'verified' ? 'Verified data' : 'AI assumption'}
                        </span>
                      </div>
                      <div className="text-xs text-ink-400">{f.evidence}</div>
                    </div>
                    <span className={`shrink-0 text-sm font-semibold tabular-nums ${f.points > 0 ? 'text-amber-300' : f.points < 0 ? 'text-sky-300' : 'text-ink-400'}`}>
                      {f.points > 0 ? '+' : ''}{f.points}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-ink-400">Not scored yet. Run a website check to calculate the score.</p>
            )}
          </Card>

          <Card
            title="AI analysis"
            description={analysis ? `${analysis.provider} · ${analysis.model} · ${fmtDate(analysis.created_at, true)}` : 'AI-generated assessment, clearly separated from verified facts'}
            actions={analysis ? <span className="text-xs text-ink-400">AI confidence {Math.round(Number(analysis.confidence) * 100)}%</span> : null}
          >
            {analysis ? (
              <div className="space-y-4 text-sm">
                <div>
                  <div className="label">Would a website benefit this business?</div>
                  <p className="text-ink-100">{analysis.website_benefit}</p>
                </div>
                <div className="grid gap-4 md:grid-cols-2">
                  <div>
                    <div className="label">Recommended website type</div>
                    <p className="text-white">{analysis.recommended_website_type || '—'}</p>
                  </div>
                  <div>
                    <div className="label">Services</div>
                    <ul className="flex flex-wrap gap-1.5">
                      {(analysis.services ?? []).map((s: any, i: number) => (
                        <li key={i} className={`chip ${s.basis === 'verified' ? 'bg-emerald-500/10 text-emerald-200 ring-emerald-500/30' : 'bg-violet-500/10 text-violet-200 ring-violet-500/30'}`} title={s.basis === 'verified' ? 'Stated in verified data' : 'Inferred by AI'}>
                          {s.name}{s.basis !== 'verified' && ' *'}
                        </li>
                      ))}
                    </ul>
                    <p className="mt-1 text-[11px] text-ink-500">* inferred by AI, not verified</p>
                  </div>
                </div>
                <div className="grid gap-4 md:grid-cols-3">
                  <ListBlock title="Recommended features" items={analysis.recommended_features} />
                  <ListBlock title="Problems a website would solve" items={analysis.problems_solved} />
                  <ListBlock title="Suggested improvements" items={analysis.suggested_improvements} />
                </div>
                <div className="grid gap-4 md:grid-cols-2">
                  <div className="rounded-lg border border-emerald-500/20 bg-emerald-500/[0.04] p-3">
                    <div className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-emerald-300"><CheckCircle2 size={13} /> Verified facts used</div>
                    <ul className="list-inside list-disc space-y-0.5 text-xs text-ink-200">{(analysis.verified_facts ?? []).map((x: string, i: number) => <li key={i}>{x}</li>)}</ul>
                  </div>
                  <div className="rounded-lg border border-violet-500/20 bg-violet-500/[0.04] p-3">
                    <div className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-violet-300"><AlertCircle size={13} /> AI assumptions (not verified)</div>
                    <ul className="list-inside list-disc space-y-0.5 text-xs text-ink-200">{(analysis.assumptions ?? []).map((x: string, i: number) => <li key={i}>{x}</li>)}</ul>
                  </div>
                </div>
                {analyses.length > 1 && <p className="text-xs text-ink-500">{analyses.length - 1} earlier analysis(es) stored.</p>}
              </div>
            ) : (
              <p className="text-sm text-ink-400">No AI analysis yet. Use ANALYZE WITH AI above.</p>
            )}
          </Card>

          <Card title="Website verification history" description="Each check is stored with its source, HTTP status and confidence">
            <CheckHistory checks={JSON.parse(JSON.stringify(checks))} />
          </Card>

          <AssistantPanel businessId={b.id} aiConfigured={ai.configured} drafts={JSON.parse(JSON.stringify(notes.filter((n) => !['note', 'stage_change'].includes(n.kind))))} />
        </div>

        <div className="space-y-4">
          <Card title="Sales">
            <LeadControls businessId={b.id} lead={JSON.parse(JSON.stringify(lead ?? {}))} />
          </Card>

          <Card title="Business information" description="Verified data from the source record">
            <dl className="divide-y divide-white/[0.04]">
              <KV label="Legal name">{b.name}</KV>
              <KV label="Legal form">{b.legal_form}</KV>
              <KV label="Registration no.">{b.registration_number}</KV>
              <KV label="Tax no.">{b.tax_number}</KV>
              <KV label="Industry">{b.industry ? `${industryLabel(b.industry)}${b.industry_code ? ` (SKD ${b.industry_code})` : ''}` : null}</KV>
              <KV label="Registered activity">{b.activity_description}</KV>
              <KV label="Address">{[b.address, [b.postal_code, b.city].filter(Boolean).join(' ')].filter(Boolean).join(', ') || null}</KV>
              <KV label="Municipality">{b.municipality}</KV>
              <KV label="Region">{b.region}</KV>
            </dl>
          </Card>

          <Card title="Contact information" description="From the record, and what is visible on the website">
            <dl className="divide-y divide-white/[0.04]">
              <KV label="Phone (record)">{b.phone ? <a href={`tel:${b.phone}`} className="text-brand-300">{b.phone}</a> : null}</KV>
              <KV label="Email (record)">{b.email}</KV>
              <KV label="Website">
                {b.website_url ? (
                  <a href={b.website_url} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex items-center gap-1 text-brand-300">
                    {b.website_domain} <ExternalLink size={12} />
                  </a>
                ) : null}
              </KV>
              <KV label="Website source">{b.website_source}</KV>
              <KV label="Confidence">{b.website_confidence != null ? `${Math.round(Number(b.website_confidence) * 100)}%` : null}</KV>
              <KV label="Last checked">{b.website_last_checked_at ? fmtDate(b.website_last_checked_at, true) : null}</KV>
              <KV label="Social profile">{b.social_url ? <a href={b.social_url} target="_blank" rel="noopener noreferrer nofollow" className="text-brand-300 break-all">{b.social_url}</a> : null}</KV>
              {contact && (
                <KV label="On the website">
                  {contact.visible ? (
                    <span className="text-xs text-ink-200">
                      {[...(contact.phones ?? []), ...(contact.emails ?? [])].join(', ') || 'Contact link or form found'}
                    </span>
                  ) : (
                    <span className="text-xs text-amber-300">No contact information visible</span>
                  )}
                </KV>
              )}
            </dl>
          </Card>

          <Card title="Data source">
            <dl className="divide-y divide-white/[0.04]">
              <KV label="Source">{b.source_type === 'csv_import' ? 'CSV import' : b.source_type === 'osm_overpass' ? 'OpenStreetMap' : b.source_type === 'manual' ? 'Manual entry' : b.source_type}</KV>
              <KV label="Licence">{b.source_license}</KV>
              <KV label="Reference">{b.source_ref ? (b.source_type === 'osm_overpass' ? <a className="text-brand-300" target="_blank" rel="noopener noreferrer" href={`https://www.openstreetmap.org/${b.source_ref}`}>{b.source_ref}</a> : b.source_ref) : null}</KV>
              <KV label="Retrieved">{fmtDate(b.source_retrieved_at, true)}</KV>
              <KV label="Added">{fmtDate(b.created_at, true)}</KV>
            </dl>
          </Card>

          <Card title="Suggested website design" description="Based on the latest AI analysis">
            {analysis ? (
              <div className="space-y-2 text-sm">
                <p className="text-white">{analysis.recommended_website_type || 'No recommendation'}</p>
                <ul className="list-inside list-disc text-xs text-ink-300">{(analysis.recommended_features ?? []).slice(0, 6).map((f: string, i: number) => <li key={i}>{f}</li>)}</ul>
              </div>
            ) : (
              <p className="flex items-start gap-2 text-sm text-ink-400"><Info size={15} className="mt-0.5 shrink-0" /> Run an AI analysis to get a design recommendation.</p>
            )}
          </Card>

          <Card title="Generated website previews" actions={<Link href={`/generator?business=${b.id}`} className="text-xs text-brand-300 hover:text-brand-200">Open generator</Link>}>
            {sites.length ? (
              <ul className="-my-1 divide-y divide-white/[0.04]">
                {sites.map((s) => (
                  <li key={s.id} className="flex items-center justify-between gap-2 py-2">
                    <Link href={`/generator?business=${b.id}&site=${s.id}`} className="flex items-center gap-2 text-sm text-white hover:text-brand-200">
                      <Sparkles size={14} className="text-brand-300" /> <span className="capitalize">{s.style}</span>
                      <span className="text-xs text-ink-500">{s.generator === 'ai' ? 'AI' : 'Template'}</span>
                    </Link>
                    <span className="text-xs text-ink-400">{s.status === 'saved' ? <span className="text-emerald-300">Saved</span> : 'Draft'} · {fmtDate(s.created_at)}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="flex items-center gap-2 text-sm text-ink-400"><Globe size={15} /> No previews yet.</p>
            )}
          </Card>

          <NotesPanel businessId={b.id} notes={JSON.parse(JSON.stringify(notes.filter((n) => ['note', 'stage_change'].includes(n.kind))))} />
        </div>
      </div>
    </>
  );
}

function ListBlock({ title, items }: { title: string; items: string[] | null }) {
  return (
    <div>
      <div className="label">{title}</div>
      {items?.length ? <ul className="list-inside list-disc space-y-0.5 text-xs text-ink-200">{items.map((x, i) => <li key={i}>{x}</li>)}</ul> : <p className="text-xs text-ink-500">—</p>}
    </div>
  );
}
