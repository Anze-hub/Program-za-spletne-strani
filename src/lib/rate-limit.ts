/**
 * In-memory sliding-window rate limiter. Good for a single server instance.
 * For multiple instances, replace with a shared store (e.g. Upstash Redis) behind the same function.
 */
type G = typeof globalThis & { __wlRate?: Map<string, number[]> };
const g = globalThis as G;
const buckets = (g.__wlRate ??= new Map<string, number[]>());

export function rateLimit(key: string, perMinute: number): { ok: boolean; retryAfterMs: number } {
  const now = Date.now();
  const windowStart = now - 60_000;
  const hits = (buckets.get(key) ?? []).filter((t) => t > windowStart);
  if (hits.length >= perMinute) {
    buckets.set(key, hits);
    return { ok: false, retryAfterMs: hits[0] + 60_000 - now };
  }
  hits.push(now);
  buckets.set(key, hits);
  if (buckets.size > 10_000) {
    for (const [k, v] of buckets) if (!v.some((t) => t > windowStart)) buckets.delete(k);
  }
  return { ok: true, retryAfterMs: 0 };
}
