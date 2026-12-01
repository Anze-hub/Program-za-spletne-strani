import { z } from 'zod';
import { AuthError, signUp } from '@/lib/auth';
import { clientIp, errorResponse, HttpError, json, parseBody } from '@/lib/http';
import { rateLimit } from '@/lib/rate-limit';

const schema = z.object({
  email: z.string().trim().email().max(200),
  password: z.string().min(10, 'Password must be at least 10 characters').max(200),
  fullName: z.string().trim().max(100).optional(),
});

export async function POST(req: Request) {
  try {
    const ip = await clientIp();
    if (!rateLimit(`signup:${ip}`, 5).ok) throw new HttpError(429, 'Too many sign-up attempts. Wait a minute and try again.');
    const { email, password, fullName } = await parseBody(req, schema);
    const r = await signUp(email, password, fullName).catch((e) => {
      if (e instanceof AuthError) throw new HttpError(400, e.message);
      throw e;
    });
    return json({ ok: true, needsConfirmation: r.needsConfirmation });
  } catch (e) {
    return errorResponse(e);
  }
}
