import 'server-only';
import { createHmac, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { createServerClient } from '@supabase/ssr';
import { authMode, env } from './env';
import { getSecret } from './secrets';
import { asService } from './db';

export interface SessionUser {
  id: string;
  email: string;
}

export const LOCAL_SESSION_COOKIE = 'wl_session';
const SESSION_TTL_S = 60 * 60 * 24 * 14;

// ---------------------------------------------------------------------------
// Supabase
// ---------------------------------------------------------------------------
export async function supabaseServer() {
  const store = await cookies();
  return createServerClient(env.supabaseUrl, env.supabaseAnonKey, {
    cookies: {
      getAll: () => store.getAll(),
      setAll: (list) => {
        try {
          list.forEach(({ name, value, options }) => store.set(name, value, options));
        } catch {
          // called from a Server Component: the middleware refreshes the session instead
        }
      },
    },
  });
}

// ---------------------------------------------------------------------------
// Local auth (development / self-hosted without Supabase)
// ---------------------------------------------------------------------------
function sign(payload: string) {
  return createHmac('sha256', getSecret('SESSION_SECRET')).update(payload).digest('base64url');
}

export function hashPassword(pw: string): string {
  const salt = randomBytes(16);
  const hash = scryptSync(pw, salt, 64, { N: 16384, r: 8, p: 1 });
  return `scrypt$${salt.toString('base64')}$${hash.toString('base64')}`;
}

export function verifyPassword(pw: string, stored: string): boolean {
  const [alg, salt, hash] = stored.split('$');
  if (alg !== 'scrypt' || !salt || !hash) return false;
  const expected = Buffer.from(hash, 'base64');
  const actual = scryptSync(pw, Buffer.from(salt, 'base64'), expected.length, { N: 16384, r: 8, p: 1 });
  return timingSafeEqual(expected, actual);
}

async function setLocalSession(user: SessionUser) {
  const payload = Buffer.from(
    JSON.stringify({ sub: user.id, email: user.email, exp: Math.floor(Date.now() / 1000) + SESSION_TTL_S }),
  ).toString('base64url');
  const store = await cookies();
  store.set(LOCAL_SESSION_COOKIE, `${payload}.${sign(payload)}`, {
    httpOnly: true,
    sameSite: 'lax',
    secure: env.isProduction,
    path: '/',
    maxAge: SESSION_TTL_S,
  });
}

function readLocalSession(value: string | undefined): SessionUser | null {
  if (!value) return null;
  const [payload, sig] = value.split('.');
  if (!payload || !sig) return null;
  const expected = sign(payload);
  if (expected.length !== sig.length || !timingSafeEqual(Buffer.from(expected), Buffer.from(sig))) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (typeof data.exp !== 'number' || data.exp < Date.now() / 1000) return null;
    return { id: data.sub, email: data.email };
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------
export async function getCurrentUser(): Promise<SessionUser | null> {
  if (authMode === 'supabase') {
    const sb = await supabaseServer();
    const { data } = await sb.auth.getUser();
    if (!data.user) return null;
    return { id: data.user.id, email: data.user.email ?? '' };
  }
  const store = await cookies();
  const user = readLocalSession(store.get(LOCAL_SESSION_COOKIE)?.value);
  if (!user) return null;
  const exists = await asService((tx) => tx.one('select id from public.users where id = $1', [user.id]));
  return exists ? user : null;
}

export async function requireUser(): Promise<SessionUser> {
  const user = await getCurrentUser();
  if (!user) redirect('/login');
  return user;
}

export class AuthError extends Error {}

export async function signUp(
  email: string,
  password: string,
  fullName?: string,
): Promise<{ user: SessionUser | null; needsConfirmation: boolean }> {
  if (authMode === 'supabase') {
    const sb = await supabaseServer();
    const { data, error } = await sb.auth.signUp({ email, password, options: { data: { full_name: fullName ?? null } } });
    if (error) throw new AuthError(error.message);
    if (!data.session) return { user: null, needsConfirmation: true };
    return { user: { id: data.user!.id, email }, needsConfirmation: false };
  }
  const normalized = email.trim().toLowerCase();
  const user = await asService(async (tx) => {
    const existing = await tx.one('select id from auth.users where email = $1', [normalized]);
    if (existing) throw new AuthError('An account with this email already exists.');
    return tx.one<{ id: string; email: string }>(
      `insert into auth.users (email, encrypted_password, raw_user_meta_data) values ($1, $2, $3::jsonb) returning id, email`,
      [normalized, hashPassword(password), JSON.stringify({ full_name: fullName ?? null })],
    );
  });
  await setLocalSession(user!);
  return { user: user!, needsConfirmation: false };
}

export async function signIn(email: string, password: string): Promise<SessionUser> {
  if (authMode === 'supabase') {
    const sb = await supabaseServer();
    const { data, error } = await sb.auth.signInWithPassword({ email, password });
    if (error || !data.user) throw new AuthError(error?.message || 'Invalid email or password.');
    return { id: data.user.id, email: data.user.email ?? email };
  }
  const normalized = email.trim().toLowerCase();
  const row = await asService((tx) =>
    tx.one<{ id: string; email: string; encrypted_password: string }>(
      'select id, email, encrypted_password from auth.users where email = $1',
      [normalized],
    ),
  );
  if (!row || !verifyPassword(password, row.encrypted_password)) throw new AuthError('Invalid email or password.');
  await asService((tx) => tx.query('update auth.users set last_sign_in_at = now() where id = $1', [row.id]));
  await setLocalSession({ id: row.id, email: row.email });
  return { id: row.id, email: row.email };
}

export async function signOut() {
  if (authMode === 'supabase') {
    const sb = await supabaseServer();
    await sb.auth.signOut();
    return;
  }
  const store = await cookies();
  store.set(LOCAL_SESSION_COOKIE, '', { path: '/', maxAge: 0 });
}
