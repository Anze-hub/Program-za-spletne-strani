import 'server-only';
import http from 'node:http';
import https from 'node:https';
import zlib from 'node:zlib';
import { assertSafeUrl, safeLookup, UnsafeUrlError } from './safe-url';

export const SCANNER_USER_AGENT = 'WebLeadAI-Checker/1.0 (+website quality check; respects robots.txt)';

export interface Hop {
  url: string;
  status: number;
  location?: string;
}

export interface SafeResponse {
  finalUrl: string;
  status: number;
  headers: Record<string, string>;
  body: string;
  bytes: number;
  truncated: boolean;
  timeMs: number;
  ttfbMs: number;
  redirects: Hop[];
  downgradedToHttp: boolean;
}

interface Options {
  timeoutMs?: number;
  maxBytes?: number;
  maxRedirects?: number;
  method?: 'GET' | 'HEAD';
}

/**
 * Fetch with SSRF protection: every hop (including redirects) is re-validated,
 * the socket connects only to public IPs, size and time are capped.
 */
export async function safeFetch(input: string, opts: Options = {}): Promise<SafeResponse> {
  const timeoutMs = opts.timeoutMs ?? 15000;
  const maxBytes = opts.maxBytes ?? 2_500_000;
  const maxRedirects = opts.maxRedirects ?? 5;
  const started = Date.now();
  const redirects: Hop[] = [];
  let current = input;
  let downgraded = false;

  for (let i = 0; i <= maxRedirects; i++) {
    const { url } = await assertSafeUrl(current);
    const remaining = timeoutMs - (Date.now() - started);
    if (remaining <= 0) throw new Error('Timed out');
    const res = await requestOnce(url, remaining, maxBytes, opts.method ?? 'GET');
    if (res.status >= 300 && res.status < 400 && res.headers.location) {
      const next = new URL(res.headers.location, url).toString();
      redirects.push({ url: url.toString(), status: res.status, location: next });
      if (url.protocol === 'https:' && next.startsWith('http:')) downgraded = true;
      if (!/^https?:/i.test(next)) throw new UnsafeUrlError('Redirect to a non-web protocol was blocked');
      current = next;
      continue;
    }
    return {
      finalUrl: url.toString(),
      status: res.status,
      headers: res.headers,
      body: res.body,
      bytes: res.bytes,
      truncated: res.truncated,
      timeMs: Date.now() - started,
      ttfbMs: res.ttfbMs,
      redirects,
      downgradedToHttp: downgraded,
    };
  }
  throw new Error(`Too many redirects (>${maxRedirects})`);
}

function requestOnce(url: URL, timeoutMs: number, maxBytes: number, method: string) {
  return new Promise<{ status: number; headers: Record<string, string>; body: string; bytes: number; truncated: boolean; ttfbMs: number }>(
    (resolve, reject) => {
      const lib = url.protocol === 'https:' ? https : http;
      const t0 = Date.now();
      const req = lib.request(
        url,
        {
          method,
          lookup: safeLookup as any,
          headers: {
            'user-agent': SCANNER_USER_AGENT,
            accept: 'text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.5',
            'accept-encoding': 'gzip, deflate, br',
            'accept-language': 'sl,en;q=0.8',
          },
          timeout: timeoutMs,
          // do not use the environment's proxy: connect directly so IP checks apply
          agent: false,
        },
        (res) => {
          const ttfbMs = Date.now() - t0;
          const headers: Record<string, string> = {};
          for (const [k, v] of Object.entries(res.headers)) headers[k] = Array.isArray(v) ? v.join(', ') : String(v ?? '');
          const status = res.statusCode ?? 0;
          if ((status >= 300 && status < 400) || method === 'HEAD') {
            res.resume();
            return resolve({ status, headers, body: '', bytes: 0, truncated: false, ttfbMs });
          }
          let stream: NodeJS.ReadableStream = res;
          const enc = (headers['content-encoding'] || '').toLowerCase();
          if (enc.includes('gzip')) stream = res.pipe(zlib.createGunzip());
          else if (enc.includes('br')) stream = res.pipe(zlib.createBrotliDecompress());
          else if (enc.includes('deflate')) stream = res.pipe(zlib.createInflate());
          const chunks: Buffer[] = [];
          let bytes = 0;
          let truncated = false;
          stream.on('data', (c: Buffer) => {
            bytes += c.length;
            if (bytes > maxBytes) {
              truncated = true;
              res.destroy();
              return;
            }
            chunks.push(c);
          });
          const finish = () =>
            resolve({ status, headers, body: decodeBody(Buffer.concat(chunks), headers['content-type']), bytes, truncated, ttfbMs });
          stream.on('end', finish);
          stream.on('close', finish);
          stream.on('error', (e) => (truncated ? finish() : reject(e)));
        },
      );
      req.on('timeout', () => req.destroy(new Error('Timed out')));
      req.on('error', reject);
      req.end();
    },
  );
}

function decodeBody(buf: Buffer, contentType?: string): string {
  const m = (contentType || '').match(/charset=([\w-]+)/i);
  const charset = (m?.[1] || 'utf-8').toLowerCase();
  try {
    return new TextDecoder(charset as any).decode(buf);
  } catch {
    return buf.toString('utf8');
  }
}
