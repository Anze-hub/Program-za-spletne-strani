import 'server-only';
import { createHash, randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { env } from './env';

/**
 * Returns a secret from the environment. In local development, when the variable is missing,
 * a random secret is generated once and persisted under the data directory.
 * In production a missing secret is a configuration error.
 */
export function getSecret(name: 'APP_ENCRYPTION_KEY' | 'SESSION_SECRET'): Buffer {
  const fromEnv = name === 'APP_ENCRYPTION_KEY' ? env.encryptionKey : env.sessionSecret;
  if (fromEnv) return decode(fromEnv);
  if (env.isProduction && !process.env.WEBLEAD_ALLOW_GENERATED_SECRETS) {
    throw new Error(`${name} must be set in production. Generate one with: openssl rand -base64 32`);
  }
  const dir = path.resolve(env.dataDir);
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${name.toLowerCase()}.secret`);
  if (!fs.existsSync(file)) fs.writeFileSync(file, randomBytes(32).toString('base64'), { mode: 0o600 });
  return decode(fs.readFileSync(file, 'utf8').trim());
}

function decode(v: string): Buffer {
  const b = Buffer.from(v, 'base64');
  if (b.length >= 32) return b.subarray(0, 32);
  // fall back to treating the value as a passphrase
  return createHash('sha256').update(v).digest();
}
