import Link from 'next/link';
import { Download, Inbox } from 'lucide-react';
import { requireUser } from '@/lib/auth';
import { asUser } from '@/lib/db';
import { listBusinesses } from '@/lib/businesses';
import { filtersFromSearch } from '@/lib/validation';
import { Card, EmptyState, LinkButton, PageHeader } from '@/components/ui';
import { FilterBar } from '@/components/FilterBar';
import { LeadsTable } from './LeadsTable';

export const metadata = { title: 'Leads' };

export default async function LeadsPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const filters = filtersFromSearch(sp);
  const { list, tags } = await asUser(user.id, async (tx) => ({
    list: await listBusinesses(tx, user.id, { sort: 'created', ...filters, pageSize: filters.pageSize ?? 50 }),
    tags: (await tx.query<{ t: string }>('select distinct unnest(tags) as t from public.leads where user_id = $1 order by 1', [user.id])).map((r) => r.t),
  }));
  const exportQs = new URLSearchParams(Object.entries(sp).filter(([k, v]) => v && !['page', 'pageSize'].includes(k))).toString();
  const totalPages = Math.max(1, Math.ceil(list.total / list.pageSize));
  const pageLink = (p: number) => `/leads?${new URLSearchParams({ ...sp, page: String(p) }).toString()}`;

  return (
    <>
      <PageHeader
        title="Leads"
        description="Every business you discovered, with its website status, lead score and sales status."
        actions={
          <a className="btn-secondary" href={`/api/export${exportQs ? `?${exportQs}` : ''}`}>
            <Download size={16} /> Export CSV
          </a>
        }
      />
      <FilterBar fields={['q', 'region', 'municipality', 'industry', 'status', 'minScore', 'stage', 'tag', 'sort', 'favorite']} tags={tags} />
      {list.total === 0 ? (
        <Card>
          <EmptyState
            icon={Inbox}
            title={Object.keys(filters).length ? 'No leads match these filters' : 'No leads yet'}
            description={Object.keys(filters).length ? 'Adjust or clear the filters.' : 'Leads are created automatically for every business you import or discover.'}
            action={!Object.keys(filters).length ? <LinkButton href="/businesses" variant="primary">Find businesses</LinkButton> : undefined}
          />
        </Card>
      ) : (
        <LeadsTable rows={JSON.parse(JSON.stringify(list.rows))} total={list.total} />
      )}
      {totalPages > 1 && (
        <div className="mt-3 flex items-center justify-between text-sm text-ink-300">
          <span>Page {list.page} of {totalPages}</span>
          <div className="flex gap-2">
            {list.page > 1 && <Link className="btn-secondary" href={pageLink(list.page - 1)}>Previous</Link>}
            {list.page < totalPages && <Link className="btn-secondary" href={pageLink(list.page + 1)}>Next</Link>}
          </div>
        </div>
      )}
    </>
  );
}
