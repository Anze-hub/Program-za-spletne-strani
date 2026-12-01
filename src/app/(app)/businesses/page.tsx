import Link from 'next/link';
import { Database, FileSpreadsheet, Globe, Inbox, Landmark, ListChecks } from 'lucide-react';
import { requireUser } from '@/lib/auth';
import { asUser } from '@/lib/db';
import { listBusinesses } from '@/lib/businesses';
import { listJobs } from '@/lib/jobs/queue';
import { filtersFromSearch } from '@/lib/validation';
import { getSettings, credentialStatuses } from '@/lib/settings';
import { PROVIDERS } from '@/lib/sources/providers';
import { industryLabel } from '@/lib/slovenia';
import { Card, EmptyState, Notice, PageHeader, ScorePill, StatusBadge, fmtDate } from '@/components/ui';
import { FilterBar } from '@/components/FilterBar';
import { JobsPanel } from '@/components/JobsPanel';
import { ScanPanel } from './ScanPanel';
import { CsvImport } from './CsvImport';
import { AddBusiness } from './AddBusiness';

export const metadata = { title: 'Find Businesses' };

const SOURCE_LABEL: Record<string, string> = {
  csv_import: 'CSV import',
  osm_overpass: 'OpenStreetMap',
  ajpes: 'AJPES',
  manual: 'Manual entry',
};

export default async function BusinessesPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const filters = filtersFromSearch(sp);
  const data = await asUser(user.id, async (tx) => {
    const list = await listBusinesses(tx, user.id, { ...filters, pageSize: 25 });
    const jobs = await listJobs(tx, user.id, 25);
    const settings = await getSettings(tx, user.id);
    const creds = await credentialStatuses(tx, user.id);
    const sources = await tx.query<{ type: string; enabled: boolean; config: any; last_run_at: Date | null }>(
      'select type, enabled, config, last_run_at from public.data_sources where user_id = $1',
      [user.id],
    );
    const bySource = await tx.query<{ source_type: string; n: number; latest: Date }>(
      'select source_type, count(*)::int as n, max(source_retrieved_at) as latest from public.businesses where user_id = $1 group by source_type',
      [user.id],
    );
    return { list, jobs, settings, creds, sources, bySource };
  });

  const searchProvider = data.settings.scanning.searchProvider;
  const searchReady = searchProvider !== 'none' && data.creds.find((c) => c.provider === searchProvider)?.configured;
  const osmEnabled = data.sources.find((s) => s.type === 'osm_overpass')?.enabled ?? true;
  const totalPages = Math.max(1, Math.ceil(data.list.total / data.list.pageSize));
  const pageLink = (p: number) => `/businesses?${new URLSearchParams({ ...sp, page: String(p) }).toString()}`;

  return (
    <>
      <PageHeader
        title="Find Businesses"
        description="Discover Slovenian businesses from authorized sources, remove duplicates, and verify their websites. Every record shows where it came from and when."
        actions={<AddBusiness />}
      />

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <div className="space-y-4 xl:col-span-2">
          <ScanPanel defaults={{ region: data.settings.discovery.defaultRegion, municipality: data.settings.discovery.defaultMunicipality }} osmEnabled={osmEnabled} />
          {!searchReady && (
            <Notice tone="warn" title="Website search is not configured">
              Without a permitted search API (Brave Search or Google Programmable Search), businesses without a website in their record are marked
              <b> Needs manual review</b> instead of “No website found”. Configure it in <Link className="underline" href="/settings#scanning">Settings → Scanning</Link>.
            </Notice>
          )}
        </div>
        <Card title="Data sources" description="Modular providers; add more later">
          <ul className="space-y-3">
            {PROVIDERS.map((p) => {
              const cfg = data.sources.find((s) => s.type === p.type);
              const reason = p.unavailableReason(cfg?.config ?? {});
              const count = data.bySource.find((b) => b.source_type === p.type);
              const Icon = p.type === 'csv_import' ? FileSpreadsheet : p.type === 'osm_overpass' ? Globe : Landmark;
              const ready = !reason && (p.type !== 'osm_overpass' || osmEnabled);
              return (
                <li key={p.type} className="rounded-lg border border-white/[0.06] p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-2 text-sm font-medium text-white"><Icon size={15} className="text-brand-300" /> {p.name}</span>
                    <span className={`chip ${ready ? 'bg-emerald-500/10 text-emerald-300 ring-emerald-500/30' : 'bg-slate-500/10 text-slate-300 ring-slate-400/30'}`}>
                      {ready ? (p.supportsAutomaticDiscovery ? 'Ready' : 'Upload') : p.type === 'osm_overpass' ? 'Disabled' : 'Not connected'}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-ink-400">{reason ?? p.description}</p>
                  <p className="mt-1 text-[11px] text-ink-500">Licence: {p.license}{count ? ` · ${count.n} records · last retrieved ${fmtDate(count.latest)}` : ''}</p>
                </li>
              );
            })}
          </ul>
          <Link href="/settings#sources" className="mt-3 inline-block text-xs text-brand-300 hover:text-brand-200">Configure data sources →</Link>
        </Card>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-3">
        <div id="import" className="xl:col-span-2">
          <CsvImport />
        </div>
        <div id="jobs">
          <Card title={<span className="flex items-center gap-2"><ListChecks size={15} /> Jobs</span>} description="Live progress, errors and retries">
            <JobsPanel initial={JSON.parse(JSON.stringify(data.jobs))} compact />
          </Card>
        </div>
      </div>

      <h2 className="mb-3 mt-8 text-sm font-semibold text-white">Results</h2>
      <FilterBar fields={['q', 'region', 'municipality', 'industry', 'status', 'minScore']} />
      <Card>
        {data.list.rows.length === 0 ? (
          <EmptyState
            icon={data.list.total === 0 && !Object.keys(filters).length ? Inbox : Database}
            title={Object.keys(filters).length ? 'No businesses match these filters' : 'No businesses yet'}
            description={Object.keys(filters).length ? 'Try removing a filter.' : 'Import an authorized CSV export or discover businesses from OpenStreetMap to get started.'}
          />
        ) : (
          <div className="-m-5 overflow-x-auto">
            <table className="w-full min-w-[900px]">
              <thead className="border-b border-white/[0.05]">
                <tr>
                  <th className="table-head">Business</th>
                  <th className="table-head">Industry</th>
                  <th className="table-head">Municipality</th>
                  <th className="table-head">Website</th>
                  <th className="table-head">Score</th>
                  <th className="table-head">Source · retrieved</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.04]">
                {data.list.rows.map((b) => (
                  <tr key={b.id} className="hover:bg-white/[0.02]">
                    <td className="table-cell">
                      <Link href={`/leads/${b.id}`} className="font-medium text-white hover:text-brand-200">{b.name}</Link>
                      {b.registration_number && <div className="text-xs text-ink-500">MŠ {b.registration_number}</div>}
                    </td>
                    <td className="table-cell text-ink-300">{industryLabel(b.industry)}</td>
                    <td className="table-cell text-ink-300">{b.municipality ?? '—'}</td>
                    <td className="table-cell">
                      <StatusBadge status={b.website_status} />
                      {b.website_domain && <div className="mt-1 max-w-[220px] truncate text-xs text-ink-400">{b.website_domain}</div>}
                    </td>
                    <td className="table-cell"><ScorePill score={b.score} /></td>
                    <td className="table-cell text-xs text-ink-400">
                      {SOURCE_LABEL[b.source_type] ?? b.source_type}
                      <div className="text-ink-500">{fmtDate(b.source_retrieved_at)}</div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      {totalPages > 1 && (
        <div className="mt-3 flex items-center justify-between text-sm text-ink-300">
          <span>{data.list.total.toLocaleString('sl-SI')} businesses · page {data.list.page} of {totalPages}</span>
          <div className="flex gap-2">
            {data.list.page > 1 && <Link className="btn-secondary" href={pageLink(data.list.page - 1)}>Previous</Link>}
            {data.list.page < totalPages && <Link className="btn-secondary" href={pageLink(data.list.page + 1)}>Next</Link>}
          </div>
        </div>
      )}
    </>
  );
}
