import { asUser } from '@/lib/db';
import { parseBody, route } from '@/lib/http';
import { getSettings, settingsSchema } from '@/lib/settings';
import { audit } from '@/lib/audit';

const patchSchema = settingsSchema.deepPartial();

export const PATCH = route(async ({ req, user }) => {
  const patch = await parseBody(req, patchSchema);
  return asUser(user.id, async (tx) => {
    const current = await getSettings(tx, user.id);
    const merged: Record<string, any> = { ...current };
    for (const [section, values] of Object.entries(patch)) {
      if (values && typeof values === 'object') merged[section] = { ...(current as any)[section], ...values };
    }
    // preserve server-managed field
    merged.discovery.lastScheduledRunAt = current.discovery.lastScheduledRunAt;
    const next = settingsSchema.parse(merged);
    await tx.query('update public.users set settings = $2::jsonb where id = $1', [user.id, JSON.stringify(next)]);
    await audit(tx, user.id, 'settings.update', undefined, { sections: Object.keys(patch) });
    return { settings: next };
  });
}, { limit: 60 });
