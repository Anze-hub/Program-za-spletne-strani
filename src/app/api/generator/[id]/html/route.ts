import { asUser } from '@/lib/db';
import { getCurrentUser } from '@/lib/auth';
import { uuid } from '@/lib/validation';

/** Serves a generated draft as a standalone page (owner only) for full-screen preview or download. */
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return new Response('Not signed in', { status: 401 });
  const parsed = uuid.safeParse((await ctx.params).id);
  if (!parsed.success) return new Response('Not found', { status: 404 });
  const row = await asUser(user.id, (tx) =>
    tx.one<{ html: string; title: string }>('select html, title from public.generated_websites where user_id = $1 and id = $2', [user.id, parsed.data]),
  );
  if (!row) return new Response('Not found', { status: 404 });
  const download = new URL(req.url).searchParams.get('download') === '1';
  return new Response(row.html, {
    headers: {
      'content-type': 'text/html; charset=utf-8',
      // the draft contains no scripts; forbid any script execution and framing by other sites
      'content-security-policy': "default-src 'none'; style-src 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src data: https:; frame-ancestors 'self'",
      'x-robots-tag': 'noindex',
      ...(download ? { 'content-disposition': `attachment; filename="${row.title.replace(/[^\w.-]+/g, '-').slice(0, 80)}.html"` } : {}),
    },
  });
}
