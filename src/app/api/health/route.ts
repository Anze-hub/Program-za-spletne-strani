import { asService } from '@/lib/db';
import { authMode, dbMode } from '@/lib/env';
import { json } from '@/lib/http';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    await asService((tx) => tx.one('select 1 as ok'));
    return json({ ok: true, auth: authMode, db: dbMode });
  } catch {
    return json({ ok: false, auth: authMode, db: dbMode }, 503);
  }
}
