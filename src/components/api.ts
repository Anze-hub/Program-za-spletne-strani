'use client';

export class ApiError extends Error {
  constructor(message: string, public status: number, public details?: unknown) {
    super(message);
  }
}

/** Small client-side fetch helper for our JSON API routes. */
export async function api<T = any>(path: string, opts: { method?: string; body?: unknown; form?: FormData } = {}): Promise<T> {
  const res = await fetch(path, {
    method: opts.method ?? (opts.body || opts.form ? 'POST' : 'GET'),
    headers: opts.form ? undefined : { 'content-type': 'application/json' },
    body: opts.form ?? (opts.body !== undefined ? JSON.stringify(opts.body) : undefined),
    credentials: 'same-origin',
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const details = Array.isArray(data?.details) ? ` (${data.details.join('; ')})` : '';
    throw new ApiError((data?.error ?? `Request failed (${res.status})`) + details, res.status, data?.details);
  }
  return data as T;
}

/** Poll a job until it finishes. */
export async function waitForJob(id: string, onProgress?: (job: any) => void, timeoutMs = 10 * 60_000) {
  const until = Date.now() + timeoutMs;
  while (Date.now() < until) {
    const { job } = await api<{ job: any }>(`/api/jobs/${id}`);
    onProgress?.(job);
    if (['completed', 'failed', 'cancelled'].includes(job.status)) return job;
    await new Promise((r) => setTimeout(r, 1500));
  }
  throw new Error('Timed out waiting for the job');
}
