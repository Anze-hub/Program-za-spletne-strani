import { z } from 'zod';
import { asUser } from '@/lib/db';
import { HttpError, parseBody, route } from '@/lib/http';
import { providerByType } from '@/lib/sources/providers';
import { audit } from '@/lib/audit';

const schema = z.object({
  type: z.enum(['osm_overpass', 'ajpes', 'csv_import']),
  enabled: z.boolean().optional(),
  config: z
    .object({
      endpoint: z.string().trim().url().max(300).refine((u) => u.startsWith('https://'), 'Endpoint must use https').optional().or(z.literal('')),
      username: z.string().trim().max(100).optional(),
      notes: z.string().trim().max(500).optional(),
    })
    .optional(),
});

export const PATCH = route(async ({ req, user }) => {
  const body = await parseBody(req, schema);
  const provider = providerByType(body.type);
  if (!provider) throw new HttpError(400, 'Unknown data source');
  return asUser(user.id, async (tx) => {
    await tx.query(
      `insert into public.data_sources (user_id, type, name, enabled, config, license) values ($1, $2, $3, coalesce($4, true), coalesce($5::jsonb, '{}'::jsonb), $6)
       on conflict (user_id, type) do update set enabled = coalesce($4, data_sources.enabled), config = coalesce($5::jsonb, data_sources.config)`,
      [user.id, body.type, provider.name, body.enabled ?? null, body.config ? JSON.stringify(body.config) : null, provider.license],
    );
    await audit(tx, user.id, 'data_source.update', undefined, { type: body.type, enabled: body.enabled });
    return { ok: true };
  });
}, { limit: 30 });
