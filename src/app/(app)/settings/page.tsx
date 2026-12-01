import { requireUser } from '@/lib/auth';
import { asUser } from '@/lib/db';
import { credentialStatuses, getSettings } from '@/lib/settings';
import { authMode, dbMode, env } from '@/lib/env';
import { PROVIDERS } from '@/lib/sources/providers';
import { Card, KV, PageHeader } from '@/components/ui';
import { SettingsForm } from './SettingsForm';

export const metadata = { title: 'Settings' };

export default async function SettingsPage() {
  const user = await requireUser();
  const data = await asUser(user.id, async (tx) => ({
    settings: await getSettings(tx, user.id),
    creds: await credentialStatuses(tx, user.id),
    sources: await tx.query<{ type: string; enabled: boolean; config: any; last_run_at: Date | null }>('select type, enabled, config, last_run_at from public.data_sources where user_id = $1', [user.id]),
  }));
  const providers = PROVIDERS.map((p) => {
    const row = data.sources.find((s) => s.type === p.type);
    return { type: p.type, name: p.name, description: p.description, license: p.license, enabled: row?.enabled ?? true, config: row?.config ?? {}, reason: p.unavailableReason(row?.config ?? {}) };
  });

  return (
    <>
      <PageHeader title="Settings" description="AI provider, API keys, data sources, scanning, generator, automation and pricing. API keys are encrypted on the server and only the last 4 characters are ever shown." />
      <SettingsForm initial={data.settings} creds={data.creds} providers={JSON.parse(JSON.stringify(providers))} />
      <Card className="mt-4" title="System">
        <dl className="divide-y divide-white/[0.04]">
          <KV label="Authentication">{authMode === 'supabase' ? 'Supabase Auth' : 'Local accounts (development mode)'}</KV>
          <KV label="Database">{dbMode === 'postgres' ? 'PostgreSQL (DATABASE_URL)' : 'Embedded PGlite (local file storage)'}</KV>
          <KV label="Encryption key">{env.encryptionKey ? 'APP_ENCRYPTION_KEY set' : 'Generated locally (set APP_ENCRYPTION_KEY in production)'}</KV>
          <KV label="Scheduler">{env.internalScheduler ? 'In-process timer active' : 'Disabled'}{env.cronSecret ? ' · /api/cron/tick enabled' : ' · set CRON_SECRET to enable /api/cron/tick'}</KV>
          <KV label="Scanner safety">{env.allowPrivateScanTargets ? 'WARNING: private hosts allowed (development flag)' : 'Private/internal addresses blocked (SSRF protection)'}</KV>
        </dl>
      </Card>
    </>
  );
}
