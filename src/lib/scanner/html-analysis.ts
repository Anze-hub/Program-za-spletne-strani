/**
 * Static HTML heuristics. Every signal records the evidence it is based on so the
 * final classification and lead score can be explained.
 */
export interface Signal {
  key: string;
  label: string;
  weight: number; // contribution to the outdated score (0-100 scale)
  evidence: string;
}

export interface ContactInfo {
  phones: string[];
  emails: string[];
  hasTelLink: boolean;
  hasMailtoLink: boolean;
  hasContactPageLink: boolean;
  hasAddress: boolean;
  hasContactForm: boolean;
  visible: boolean;
}

export interface HtmlAnalysis {
  title: string | null;
  metaDescription: string | null;
  lang: string | null;
  hasViewport: boolean;
  generator: string | null;
  copyrightYear: number | null;
  wordCount: number;
  imageCount: number;
  imagesWithoutAlt: number;
  scriptCount: number;
  stylesheetCount: number;
  hasOpenGraph: boolean;
  hasStructuredData: boolean;
  hasFavicon: boolean;
  usesFlash: boolean;
  usesFrames: boolean;
  tableLayout: boolean;
  deprecatedTags: string[];
  jqueryVersion: string | null;
  contact: ContactInfo;
  outdatedSignals: Signal[];
  outdatedScore: number;
  socialLinks: string[];
  isParkedOrPlaceholder: boolean;
  textSample: string;
}

const PARKED_PATTERNS = [
  /domain (is )?for sale/i, /this domain (may be|is) for sale/i, /buy this domain/i, /parked (free|domain)/i,
  /under construction/i, /coming soon/i, /v izdelavi/i, /stran je v pripravi/i, /domena je naprodaj/i,
  /website is under construction/i, /account suspended/i, /default web site page/i, /it works!/i,
  /welcome to nginx/i, /apache2 (ubuntu|debian) default page/i, /index of \//i,
];

export function analyzeHtml(html: string, opts: { https: boolean; now?: Date } = { https: true }): HtmlAnalysis {
  const now = opts.now ?? new Date();
  const lower = html.toLowerCase();
  const text = stripTags(html);
  const words = text.split(/\s+/).filter(Boolean);
  const title = match1(html, /<title[^>]*>([\s\S]*?)<\/title>/i);
  const metaDescription = metaContent(html, 'description');
  const generator = metaContent(html, 'generator');
  const hasViewport = /<meta[^>]+name=["']?viewport["']?[^>]*>/i.test(html);
  const lang = match1(html, /<html[^>]*\blang=["']?([a-zA-Z-]+)/i);

  const years: number[] = [];
  const yearRe = /(?:©|&copy;|copyright|\(c\)|vse pravice pridržane)[^<]{0,40}?((?:19|20)\d{2})(?:\s*[-–]\s*((?:19|20)\d{2}))?/gi;
  let ym: RegExpExecArray | null;
  while ((ym = yearRe.exec(html))) {
    years.push(Number(ym[2] || ym[1]));
  }
  const copyrightYear = years.length ? Math.max(...years.filter((y) => y <= now.getFullYear() + 1)) : null;

  const images = html.match(/<img\b[^>]*>/gi) ?? [];
  const imagesWithoutAlt = images.filter((i) => !/\balt=["'][^"']+["']/i.test(i)).length;
  const scriptCount = (html.match(/<script\b/gi) ?? []).length;
  const stylesheetCount = (html.match(/<link[^>]+rel=["']?stylesheet/gi) ?? []).length;
  const usesFlash = /\.swf\b|application\/x-shockwave-flash/i.test(html);
  const usesFrames = /<frameset\b|<frame\b/i.test(html);
  const layoutTables = (html.match(/<table\b[^>]*(width=["']?\d|cellpadding|cellspacing|border=)/gi) ?? []).length;
  const tableLayout = layoutTables >= 2 && !/display:\s*(flex|grid)/i.test(html);
  const deprecatedTags = ['font', 'center', 'marquee', 'blink', 'frameset', 'applet', 'bgsound']
    .filter((t) => new RegExp(`<${t}\\b`, 'i').test(html));
  const jq = html.match(/jquery[.-]?(\d+\.\d+(?:\.\d+)?)(?:\.min)?\.js/i) ?? html.match(/jquery\/(\d+\.\d+(?:\.\d+)?)\//i);
  const jqueryVersion = jq?.[1] ?? null;
  const hasOpenGraph = /<meta[^>]+property=["']og:/i.test(html);
  const hasStructuredData = /application\/ld\+json/i.test(html);
  const hasFavicon = /<link[^>]+rel=["'][^"']*icon/i.test(html);

  const contact = extractContact(html, text);
  const socialLinks = Array.from(
    new Set((html.match(/https?:\/\/(?:www\.)?(?:facebook|instagram|linkedin|tiktok|youtube)\.com\/[^\s"'<>]+/gi) ?? []).map((s) => s.slice(0, 200))),
  ).slice(0, 10);
  const isParkedOrPlaceholder = PARKED_PATTERNS.some((p) => p.test(text.slice(0, 3000))) && words.length < 400;

  const signals: Signal[] = [];
  const add = (key: string, label: string, weight: number, evidence: string) => signals.push({ key, label, weight, evidence });

  if (!hasViewport) add('no_viewport', 'No mobile viewport tag', 20, 'The page has no <meta name="viewport">, so phones render a zoomed-out desktop layout.');
  if (copyrightYear && now.getFullYear() - copyrightYear >= 3) {
    add('old_copyright', 'Old copyright year', Math.min(20, 6 + (now.getFullYear() - copyrightYear) * 2), `Latest copyright year on the page is ${copyrightYear}.`);
  }
  if (usesFlash) add('flash', 'Uses Flash', 25, 'The page references Flash (.swf) content, which no modern browser runs.');
  if (usesFrames) add('frames', 'Uses frames', 20, 'The page uses <frameset>/<frame>, an obsolete layout technique.');
  if (tableLayout) add('table_layout', 'Table-based layout', 12, `${layoutTables} layout tables found.`);
  if (deprecatedTags.length) add('deprecated_tags', 'Deprecated HTML tags', Math.min(15, deprecatedTags.length * 5), `Found: ${deprecatedTags.map((t) => `<${t}>`).join(', ')}.`);
  if (jqueryVersion && compareVersion(jqueryVersion, '1.9.0') < 0) add('old_jquery', 'Very old jQuery', 8, `jQuery ${jqueryVersion} is in use.`);
  if (generator) {
    const g = generator.toLowerCase();
    const wp = g.match(/wordpress\s*(\d+)\.(\d+)/);
    if (wp && Number(wp[1]) < 5) add('old_cms', 'Outdated CMS version', 12, `Generator meta: ${generator}.`);
    if (/joomla!?\s*(1\.|2\.)/.test(g) || /frontpage|dreamweaver|iweb|microsoft word|netobjects/.test(g)) add('old_cms', 'Outdated site builder', 15, `Generator meta: ${generator}.`);
  }
  if (!opts.https) add('no_https', 'No HTTPS', 10, 'The website is served without HTTPS.');
  if (!metaDescription) add('no_meta_description', 'No meta description', 4, 'Search engines show no curated description.');
  if (!title || title.trim().length < 3) add('no_title', 'Missing page title', 5, 'The <title> element is missing or empty.');
  if (words.length < 80 && !isParkedOrPlaceholder) add('thin_content', 'Very little content', 8, `Only about ${words.length} words of text on the homepage.`);
  if (isParkedOrPlaceholder) add('placeholder', 'Placeholder or parked page', 35, 'The page looks like a parked domain or "under construction" page.');
  if (!contact.visible) add('no_contact', 'No visible contact information', 8, 'No phone number, email, contact link or form found on the homepage.');
  if (images.length >= 4 && imagesWithoutAlt / images.length > 0.7) add('images_no_alt', 'Images without alt text', 3, `${imagesWithoutAlt} of ${images.length} images lack alt text.`);
  if (/<body[^>]+bgcolor=|<td[^>]+bgcolor=/i.test(html)) add('bgcolor_attr', 'Legacy styling attributes', 6, 'Uses bgcolor attributes instead of CSS.');
  if (lower.includes('best viewed in') || lower.includes('internet explorer')) add('ie_era', 'Browser-era notice', 10, 'Mentions "best viewed in" or Internet Explorer.');

  const outdatedScore = Math.min(100, signals.reduce((s, x) => s + x.weight, 0));

  return {
    title: title ? decodeEntities(title).trim().slice(0, 200) : null,
    metaDescription,
    lang,
    hasViewport,
    generator,
    copyrightYear,
    wordCount: words.length,
    imageCount: images.length,
    imagesWithoutAlt,
    scriptCount,
    stylesheetCount,
    hasOpenGraph,
    hasStructuredData,
    hasFavicon,
    usesFlash,
    usesFrames,
    tableLayout,
    deprecatedTags,
    jqueryVersion,
    contact,
    outdatedSignals: signals,
    outdatedScore,
    socialLinks,
    isParkedOrPlaceholder,
    textSample: text.slice(0, 1500),
  };
}

export function extractContact(html: string, text: string): ContactInfo {
  const phones = Array.from(
    new Set((text.match(/(?:\+386|00386|\b0)\s?\(?\d{1,2}\)?[\s/.-]?\d{3}[\s/.-]?\d{2}[\s/.-]?\d{2}\b/g) ?? []).map((s) => s.trim())),
  ).slice(0, 5);
  const emails = Array.from(
    new Set((html.match(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/gi) ?? []).filter((e) => !/\.(png|jpg|jpeg|gif|webp|svg)$/i.test(e) && !/example\.|sentry|wixpress/i.test(e))),
  ).slice(0, 5);
  const hasTelLink = /href=["']tel:/i.test(html);
  const hasMailtoLink = /href=["']mailto:/i.test(html);
  const hasContactPageLink = /href=["'][^"']*(kontakt|contact)[^"']*["']/i.test(html);
  const hasAddress = /\b(ulica|cesta|trg|naselje|pot)\b[^<\n]{0,40}\d+/i.test(text) || /\b\d{4}\s+[A-ZČŠŽ][a-zčšž]+/.test(text);
  const hasContactForm = /<form\b[\s\S]{0,3000}?(email|e-pošta|sporočilo|message)/i.test(html);
  return {
    phones,
    emails,
    hasTelLink,
    hasMailtoLink,
    hasContactPageLink,
    hasAddress,
    hasContactForm,
    visible: phones.length > 0 || emails.length > 0 || hasTelLink || hasMailtoLink || hasContactPageLink || hasContactForm,
  };
}

function stripTags(html: string): string {
  return decodeEntities(
    html
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
      .replace(/<!--[\s\S]*?-->/g, ' ')
      .replace(/<[^>]+>/g, ' '),
  )
    .replace(/\s+/g, ' ')
    .trim();
}

function decodeEntities(s: string): string {
  return s
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&copy;/g, '©')
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)));
}

function match1(s: string, re: RegExp): string | null {
  const m = s.match(re);
  return m?.[1] ?? null;
}

function metaContent(html: string, name: string): string | null {
  const re1 = new RegExp(`<meta[^>]+name=["']${name}["'][^>]*content=["']([^"']*)["']`, 'i');
  const re2 = new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]*name=["']${name}["']`, 'i');
  const v = match1(html, re1) ?? match1(html, re2);
  return v ? decodeEntities(v).trim().slice(0, 300) || null : null;
}

function compareVersion(a: string, b: string): number {
  const pa = a.split('.').map(Number);
  const pb = b.split('.').map(Number);
  for (let i = 0; i < 3; i++) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d) return d;
  }
  return 0;
}
