import { z } from 'zod';
import { asUser } from '@/lib/db';
import { parseBody, route } from '@/lib/http';
import { credentialStatuses, deleteCredential, saveCredential } from '@/lib/settings';
import { audit } from '@/lib/audit';

const provider = z.enum(['anthropic', 'openai', 'brave_search', 'google_cse']);
const putSchema = z.object({ provider, key: z.string().trim().min(10, 'That does not look like a valid API key').max(500) });
const delSchema = z.object({ provider });

/** API keys are encrypted (AES-256-GCM) before storage and never returned to the browser. */
export const GET = route(async ({ user }) => {
  return { credentials: await asUser(user.id, (tx) => credentialStatuses(tx, user.id)) };
});

export const PUT = route(async ({ req, user }) => {
  const { provider: p, key } = await parseBody(req, putSchema);
  return asUser(user.id, async (tx) => {
    await saveCredential(tx, user.id, p, key);
    await audit(tx, user.id, 'credential.save', undefined, { provider: p });
    return { credentials: await credentialStatuses(tx, user.id) };
  });
}, { limit: 20 });

export const DELETE = route(async ({ req, user }) => {
  const { provider: p } = await parseBody(req, delSchema);
  return asUser(user.id, async (tx) => {
    await deleteCredential(tx, user.id, p);
    await audit(tx, user.id, 'credential.delete', undefined, { provider: p });
    return { credentials: await credentialStatuses(tx, user.id) };
  });
}, { limit: 20 });
