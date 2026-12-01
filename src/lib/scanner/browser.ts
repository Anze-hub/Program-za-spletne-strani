import 'server-only';
import fs from 'node:fs';
import { env } from '../env';
import { assertSafeUrl } from './safe-url';
import { SCANNER_USER_AGENT } from './safe-fetch';

export interface BrowserAnalysis {
  available: boolean;
  error?: string;
  mobile?: {
    viewportWidth: number;
    scrollWidth: number;
    horizontalOverflow: boolean;
    smallTextRatio: number;
    smallTapTargets: number;
    tapTargets: number;
  };
  performance?: {
    domContentLoadedMs: number | null;
    loadMs: number | null;
    requestCount: number;
    transferKb: number | null;
    blockedRequests: number;
  };
}

const CANDIDATE_PATHS = [
  '/opt/pw-browsers/chromium-1243/chrome-linux/chrome',
  '/opt/pw-browsers/chromium/chrome-linux/chrome',
];

function chromiumPath(): string | undefined {
  if (env.chromiumPath) return env.chromiumPath;
  return CANDIDATE_PATHS.find((p) => fs.existsSync(p));
}

/**
 * Loads the page in headless Chromium with a phone viewport and measures mobile usability
 * and load performance. Every sub-request is checked against the SSRF rules and blocked if unsafe.
 */
export async function analyzeInBrowser(url: string, timeoutMs = 20000): Promise<BrowserAnalysis> {
  let pw: typeof import('playwright-core');
  try {
    pw = await import('playwright-core');
  } catch {
    return { available: false, error: 'playwright-core is not installed' };
  }
  let browser: import('playwright-core').Browser | null = null;
  try {
    browser = await pw.chromium.launch({
      executablePath: chromiumPath(),
      headless: true,
      args: ['--no-sandbox', '--disable-dev-shm-usage'],
    });
  } catch (e: any) {
    return {
      available: false,
      error: `Headless Chromium is not available (${String(e?.message || e).split('\n')[0]}). Set PLAYWRIGHT_CHROMIUM_EXECUTABLE or run "npx playwright-core install chromium".`,
    };
  }
  try {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 1,
      isMobile: true,
      hasTouch: true,
      userAgent: `${SCANNER_USER_AGENT} Mobile`,
      javaScriptEnabled: true,
      serviceWorkers: 'block',
    });
    const page = await context.newPage();
    let requestCount = 0;
    let blocked = 0;
    const hostCache = new Map<string, boolean>();
    await page.route('**/*', async (route) => {
      const reqUrl = route.request().url();
      if (reqUrl.startsWith('data:') || reqUrl.startsWith('blob:')) return route.continue();
      let host = '';
      try {
        host = new URL(reqUrl).host;
      } catch {
        blocked++;
        return route.abort();
      }
      if (!hostCache.has(host)) {
        try {
          await assertSafeUrl(reqUrl);
          hostCache.set(host, true);
        } catch {
          hostCache.set(host, false);
        }
      }
      if (!hostCache.get(host)) {
        blocked++;
        return route.abort('blockedbyclient');
      }
      requestCount++;
      return route.continue();
    });
    await page.goto(url, { waitUntil: 'load', timeout: timeoutMs }).catch(async (e) => {
      // fall back to whatever rendered so far
      if (!page.url() || page.url() === 'about:blank') throw e;
    });
    await page.waitForTimeout(500);
    const metrics = await page.evaluate(() => {
      const doc = document.documentElement;
      const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
      const resources = performance.getEntriesByType('resource') as PerformanceResourceTiming[];
      const transfer = resources.reduce((s, r) => s + (r.transferSize || 0), 0) + (nav?.transferSize || 0);
      const textNodes = Array.from(document.querySelectorAll('p, li, span, a, td, div')).slice(0, 600);
      let small = 0;
      let counted = 0;
      for (const el of textNodes) {
        if (!el.textContent || el.textContent.trim().length < 3 || el.children.length > 0) continue;
        counted++;
        const size = parseFloat(getComputedStyle(el).fontSize || '16');
        if (size < 12) small++;
      }
      const targets = Array.from(document.querySelectorAll('a, button, input, select')).slice(0, 400);
      let smallTargets = 0;
      for (const t of targets) {
        const r = t.getBoundingClientRect();
        if (r.width > 0 && r.height > 0 && (r.width < 24 || r.height < 24)) smallTargets++;
      }
      return {
        viewportWidth: window.innerWidth,
        scrollWidth: Math.max(doc.scrollWidth, document.body?.scrollWidth || 0),
        smallTextRatio: counted ? small / counted : 0,
        smallTapTargets: smallTargets,
        tapTargets: targets.length,
        domContentLoadedMs: nav ? Math.round(nav.domContentLoadedEventEnd - nav.startTime) : null,
        loadMs: nav && nav.loadEventEnd > 0 ? Math.round(nav.loadEventEnd - nav.startTime) : null,
        transferKb: transfer ? Math.round(transfer / 1024) : null,
      };
    });
    await context.close();
    return {
      available: true,
      mobile: {
        viewportWidth: metrics.viewportWidth,
        scrollWidth: metrics.scrollWidth,
        horizontalOverflow: metrics.scrollWidth > metrics.viewportWidth + 8,
        smallTextRatio: Math.round(metrics.smallTextRatio * 100) / 100,
        smallTapTargets: metrics.smallTapTargets,
        tapTargets: metrics.tapTargets,
      },
      performance: {
        domContentLoadedMs: metrics.domContentLoadedMs,
        loadMs: metrics.loadMs,
        requestCount,
        transferKb: metrics.transferKb,
        blockedRequests: blocked,
      },
    };
  } catch (e: any) {
    return { available: true, error: `Browser analysis failed: ${String(e?.message || e).split('\n')[0]}` };
  } finally {
    await browser?.close().catch(() => {});
  }
}
