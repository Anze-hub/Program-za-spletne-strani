import 'server-only';
import { NextResponse } from 'next/server';
import { headers } from 'next/headers';
import { ZodError, type ZodSchema } from 'zod';
import { getCurrentUser, type SessionUser } from './auth';
import { rateLimit } from './rate-limit';
import { logError } from './log';

export class HttpError extends Error {
  constructor(public status: number, message: string, public details?: unknown) {
    super(message);
  }
}

export function json(data: unknown, init?: number | ResponseInit) {
  return NextResponse.json(data, typeof init === 'number' ? { status: init } : init);
}

export async function clientIp(): Promise<string> {
  const h = await headers();
  return (h.get('x-forwarded-for')?.split(',')[0] || h.get('x-real-ip') || 'local').trim();
}

interface Opts {
  /** requests per minute per user for this route */
  limit?: number;
  bucket?: string;
}

/**
 * Wraps an authenticated API route: checks the session, applies rate limiting,
 * validates input with zod and converts errors to safe JSON responses.
 */
export function route<P = Record<string, string>>(
  handler: (ctx: { req: Request; user: SessionUser; params: P }) => Promise<Response | unknown>,
  opts: Opts = {},
) {
  return async (req: Request, ctx: { params: Promise<P> }) => {
    try {
      const user = await getCurrentUser();
      if (!user) throw new HttpError(401, 'Not signed in');
      const bucket = opts.bucket ?? new URL(req.url).pathname.replace(/[0-9a-f-]{36}/g, ':id');
      const rl = rateLimit(`${user.id}:${req.method}:${bucket}`, opts.limit ?? 120);
      if (!rl.ok) throw new HttpError(429, `Too many requests. Try again in ${Math.ceil(rl.retryAfterMs / 1000)}s.`);
      const params = ((await ctx?.params) ?? {}) as P;
      const out = await handler({ req, user, params });
      if (out instanceof Response) return out;
      return json(out ?? { ok: true });
    } catch (e) {
      return errorResponse(e);
    }
  };
}

export function errorResponse(e: unknown) {
  if (e instanceof HttpError) return json({ error: e.message, details: e.details }, e.status);
  if (e instanceof ZodError) {
    return json({ error: 'Invalid input', details: e.issues.map((i) => `${i.path.join('.')}: ${i.message}`) }, 400);
  }
  logError('api', e);
  return json({ error: 'Something went wrong on the server. The error was logged.' }, 500);
}

export async function parseBody<T>(req: Request, schema: ZodSchema<T>): Promise<T> {
  let data: unknown;
  try {
    data = await req.json();
  } catch {
    throw new HttpError(400, 'Request body must be JSON');
  }
  return schema.parse(data);
}
