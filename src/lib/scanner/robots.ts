import 'server-only';
import { safeFetch } from './safe-fetch';

/** Minimal robots.txt evaluation for our user agent and "*" (longest-match rule wins, Allow beats Disallow on ties). */
export async function isAllowedByRobots(target: URL, timeoutMs = 8000): Promise<{ allowed: boolean; reason: string }> {
  const robotsUrl = new URL('/robots.txt', target.origin).toString();
  let body = '';
  try {
    const res = await safeFetch(robotsUrl, { timeoutMs, maxBytes: 200_000 });
    if (res.status >= 400 && res.status < 500) return { allowed: true, reason: 'No robots.txt' };
    if (res.status >= 500) return { allowed: false, reason: `robots.txt returned ${res.status}; treated as disallow` };
    body = res.body;
  } catch {
    return { allowed: true, reason: 'robots.txt not reachable' };
  }
  const rules = parseRobots(body);
  const path = target.pathname + target.search;
  const group = rules.get('weblead') ?? rules.get('webleadai-checker') ?? rules.get('*') ?? [];
  let best: { allow: boolean; len: number } | null = null;
  for (const r of group) {
    if (!r.path) continue;
    if (matches(path, r.path)) {
      const len = r.path.length;
      if (!best || len > best.len || (len === best.len && r.allow)) best = { allow: r.allow, len };
    }
  }
  if (best && !best.allow) return { allowed: false, reason: 'Disallowed by robots.txt' };
  return { allowed: true, reason: 'Allowed by robots.txt' };
}

function parseRobots(text: string) {
  const groups = new Map<string, Array<{ allow: boolean; path: string }>>();
  let agents: string[] = [];
  let lastWasAgent = false;
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.replace(/#.*/, '').trim();
    if (!line) continue;
    const idx = line.indexOf(':');
    if (idx < 0) continue;
    const key = line.slice(0, idx).trim().toLowerCase();
    const value = line.slice(idx + 1).trim();
    if (key === 'user-agent') {
      if (!lastWasAgent) agents = [];
      agents.push(value.toLowerCase());
      lastWasAgent = true;
      continue;
    }
    lastWasAgent = false;
    if (key === 'allow' || key === 'disallow') {
      for (const a of agents) {
        const name = a === '*' ? '*' : a.split('/')[0];
        if (!groups.has(name)) groups.set(name, []);
        groups.get(name)!.push({ allow: key === 'allow', path: value });
      }
    }
  }
  return groups;
}

function matches(path: string, pattern: string): boolean {
  const anchored = pattern.endsWith('$');
  const p = anchored ? pattern.slice(0, -1) : pattern;
  const re = new RegExp('^' + p.split('*').map((s) => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*') + (anchored ? '$' : ''));
  return re.test(path);
}
