import { z } from 'zod';
import { AuthError, signIn } from '@/lib/auth';
import { clientIp, errorResponse, HttpError, json, parseBody } from '@/lib/http';
import { rateLimit } from '@/lib/rate-limit';
import { asUser } from '@/lib/db';
import { audit } from '@/lib/audit';

const schema = z.object({ email: z.string().trim().email().max(200), password: z.string().min(1).max(200) });

export async function POST(req: Request) {
  try {
    const ip = await clientIp();
    if (!rateLimit(`login:${ip}`, 10).ok) throw new HttpError(429, 'Too many sign-in attempts. Wait a minute and try again.');
    const { email, password } = await parseBody(req, schema);
    const user = await signIn(email, password).catch((e) => {
      if (e instanceof AuthError) throw new HttpError(401, e.message);
      throw e;
    });
    await asUser(user.id, (tx) => audit(tx, user.id, 'auth.login', undefined, { ip }));
    return json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
