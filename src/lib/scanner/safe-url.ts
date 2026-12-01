import 'server-only';
import dns from 'node:dns';
import net from 'node:net';
import { env } from '../env';

/**
 * SSRF protection. A scan target must:
 *  - use http or https on the default port,
 *  - contain no credentials,
 *  - not be localhost / an internal hostname,
 *  - resolve only to public IP addresses (checked again at connect time, see safe-fetch).
 */
export class UnsafeUrlError extends Error {}

const BLOCKED_HOST_SUFFIXES = ['.localhost', '.local', '.internal', '.intranet', '.lan', '.home', '.corp', '.private', '.test', '.invalid'];

export function isPrivateIp(ip: string): boolean {
  if (net.isIPv4(ip)) return isPrivateV4(ip);
  if (net.isIPv6(ip)) {
    const lower = ip.toLowerCase();
    if (lower === '::' || lower === '::1') return true;
    const mapped = lower.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (mapped) return isPrivateV4(mapped[1]);
    if (lower.startsWith('::ffff:')) return true;
    const first = parseInt(lower.split(':')[0] || '0', 16);
    if ((first & 0xfe00) === 0xfc00) return true; // fc00::/7 unique local
    if ((first & 0xffc0) === 0xfe80) return true; // fe80::/10 link local
    if ((first & 0xff00) === 0xff00) return true; // multicast
    if (lower.startsWith('64:ff9b:')) return true; // NAT64
    if (lower.startsWith('2001:db8') || lower.startsWith('2001:0db8')) return true; // documentation
    if (lower.startsWith('100::')) return true; // discard
    return false;
  }
  return true;
}

function isPrivateV4(ip: string): boolean {
  const [a, b, c] = ip.split('.').map(Number);
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
  if (a === 169 && b === 254) return true; // link local / cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 192 && b === 0 && (c === 0 || c === 2)) return true;
  if (a === 198 && (b === 18 || b === 19)) return true;
  if (a === 198 && b === 51 && c === 100) return true;
  if (a === 203 && b === 0 && c === 113) return true;
  if (a >= 224) return true; // multicast + reserved + broadcast
  return false;
}

export function assertSafeUrlSyntax(input: string): URL {
  let u: URL;
  try {
    u = new URL(input);
  } catch {
    throw new UnsafeUrlError('Invalid URL');
  }
  if (!['http:', 'https:'].includes(u.protocol)) throw new UnsafeUrlError('Only http and https URLs can be scanned');
  if (u.username || u.password) throw new UnsafeUrlError('URLs with credentials are not allowed');
  if (u.port && !['80', '443'].includes(u.port) && !env.allowPrivateScanTargets) {
    throw new UnsafeUrlError('Only standard web ports (80/443) can be scanned');
  }
  const host = u.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!env.allowPrivateScanTargets) {
    if (host === 'localhost' || BLOCKED_HOST_SUFFIXES.some((s) => host.endsWith(s)) || !host.includes('.') && !net.isIP(host)) {
      throw new UnsafeUrlError('Internal hostnames cannot be scanned');
    }
    if (net.isIP(host) && isPrivateIp(host)) throw new UnsafeUrlError('Private or internal IP addresses cannot be scanned');
  }
  return u;
}

export interface DnsResult {
  resolved: boolean;
  addresses: string[];
  error?: string;
}

export async function resolveHost(hostname: string): Promise<DnsResult> {
  const host = hostname.replace(/^\[|\]$/g, '');
  if (net.isIP(host)) return { resolved: true, addresses: [host] };
  try {
    const res = await dns.promises.lookup(host, { all: true, verbatim: true });
    return { resolved: res.length > 0, addresses: res.map((r) => r.address) };
  } catch (e: any) {
    return { resolved: false, addresses: [], error: e?.code || 'DNS lookup failed' };
  }
}

/** Validates syntax and that every resolved address is public. */
export async function assertSafeUrl(input: string): Promise<{ url: URL; dns: DnsResult }> {
  const url = assertSafeUrlSyntax(input);
  const result = await resolveHost(url.hostname);
  if (result.resolved && !env.allowPrivateScanTargets && result.addresses.some(isPrivateIp)) {
    throw new UnsafeUrlError('The domain resolves to a private or internal address and was not scanned');
  }
  return { url, dns: result };
}

/** dns.lookup replacement for http(s).request that refuses private addresses at connect time (blocks DNS rebinding). */
export function safeLookup(
  hostname: string,
  options: dns.LookupOptions,
  callback: (err: NodeJS.ErrnoException | null, address: string | dns.LookupAddress[], family?: number) => void,
) {
  dns.lookup(hostname, { ...options, all: true }, (err, addresses) => {
    if (err) return callback(err, '', 0);
    const list = addresses as dns.LookupAddress[];
    if (!env.allowPrivateScanTargets && list.some((a) => isPrivateIp(a.address))) {
      const e = new Error(`Blocked private address for ${hostname}`) as NodeJS.ErrnoException;
      e.code = 'EBLOCKED';
      return callback(e, '', 0);
    }
    if ((options as any).all) return callback(null, list);
    callback(null, list[0].address, list[0].family);
  });
}
