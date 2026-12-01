import 'server-only';
import type { Tx } from './db';

export async function audit(
  tx: Tx,
  userId: string,
  action: string,
  entity?: { type: string; id?: string | null },
  details: Record<string, unknown> = {},
) {
  await tx.query(
    `insert into public.audit_logs (user_id, action, entity_type, entity_id, details) values ($1, $2, $3, $4, $5::jsonb)`,
    [userId, action, entity?.type ?? null, entity?.id ?? null, JSON.stringify(details)],
  );
}
