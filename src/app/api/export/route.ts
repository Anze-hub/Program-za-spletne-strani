import { asUser } from '@/lib/db';
import { route } from '@/lib/http';
import { buildWhere, BUSINESS_SELECT } from '@/lib/businesses';
import { filtersFromSearch } from '@/lib/validation';
import { WEBSITE_STATUS_LABEL, STAGE_LABEL } from '@/lib/constants';
import { industryLabel } from '@/lib/slovenia';
import { audit } from '@/lib/audit';

function cell(v: unknown): string {
  if (v == null) return '';
  let s = v instanceof Date ? v.toISOString() : Array.isArray(v) ? v.join('; ') : String(v);
  // prevent CSV/formula injection in spreadsheet apps
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",;\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/**
 * Export leads to CSV. Only records from authorized sources that this user owns are included,
 * with their source, licence and retrieval date so downstream use can respect the source terms.
 */
export const GET = route(async ({ req, user }) => {
  const sp = new URL(req.url).searchParams;
  const f = filtersFromSearch(sp);
  const ids = sp.get('ids')?.split(',').filter((x) => /^[0-9a-f-]{36}$/i.test(x)) ?? [];
  const rows = await asUser(user.id, async (tx) => {
    const { where, params } = buildWhere(user.id, f);
    const extra = ids.length ? ` and b.id = any($${params.length + 1}::uuid[])` : '';
    const r = await tx.query<any>(
      `select ${BUSINESS_SELECT} from public.businesses b left join public.leads l on l.business_id = b.id where ${where}${extra} order by l.score desc nulls last limit 20000`,
      ids.length ? [...params, ids] : params,
    );
    await audit(tx, user.id, 'export.csv', undefined, { count: r.length });
    return r;
  });
  const headers = [
    'Business name', 'Registration number', 'Tax number', 'Industry', 'Municipality', 'Region', 'Address', 'Postal code', 'City', 'Phone', 'Email',
    'Website status', 'Website URL', 'Website confidence', 'Website last checked', 'Lead score', 'Sales stage', 'Deal value', 'Favorite', 'Tags',
    'Last AI analysis', 'Source', 'Source reference', 'Source licence', 'Retrieved at',
  ];
  const lines = [headers.join(',')];
  for (const b of rows) {
    lines.push(
      [
        b.name, b.registration_number, b.tax_number, industryLabel(b.industry), b.municipality, b.region, b.address, b.postal_code, b.city, b.phone, b.email,
        WEBSITE_STATUS_LABEL[b.website_status as keyof typeof WEBSITE_STATUS_LABEL], b.website_url, b.website_confidence, b.website_last_checked_at, b.score,
        b.stage ? STAGE_LABEL[b.stage as keyof typeof STAGE_LABEL] : '', b.deal_value, b.is_favorite ? 'yes' : '', b.tags, b.last_analyzed_at,
        b.source_type, b.source_ref, b.source_license, b.source_retrieved_at,
      ]
        .map(cell)
        .join(','),
    );
  }
  return new Response('﻿' + lines.join('\r\n'), {
    headers: {
      'content-type': 'text/csv; charset=utf-8',
      'content-disposition': `attachment; filename="weblead-leads-${new Date().toISOString().slice(0, 10)}.csv"`,
    },
  });
}, { limit: 10 });
