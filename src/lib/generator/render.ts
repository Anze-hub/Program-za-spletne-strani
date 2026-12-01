import type { SiteStyle } from '../constants';
import { PLACEHOLDER_RE, THEMES, type SiteContent } from './content';

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

/** Escape text and turn [[placeholders]] into clearly highlighted markers. */
function t(s: string): string {
  return esc(s).replace(PLACEHOLDER_RE, (_m, label) => `<mark class="ph" title="Placeholder: information not verified">${label}</mark>`);
}

function hasPh(s: string) {
  return new RegExp(PLACEHOLDER_RE.source).test(s);
}

/** Renders a complete, self-contained responsive HTML page (no scripts). */
export function renderSite(c: SiteContent, style: SiteStyle, variant = 0): string {
  const themes = THEMES[style];
  const th = themes[variant % themes.length];
  const heroDark = style === 'corporate' || style === 'luxury' || (style === 'creative' && variant % 2 === 1);
  const heroText = heroDark ? (style === 'corporate' ? '#ffffff' : th.text) : th.text;
  const layoutAlt = variant % 2 === 1;
  const phoneHref = hasPh(c.contact.phone) ? '' : ` href="tel:${esc(c.contact.phone.replace(/[^\d+]/g, ''))}"`;
  const emailHref = hasPh(c.contact.email) ? '' : ` href="mailto:${esc(c.contact.email)}"`;

  return `<!doctype html>
<html lang="sl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(c.businessName.replace(PLACEHOLDER_RE, '$1'))}</title>
<link rel="preconnect" href="https://fonts.googleapis.com"><link href="${th.fontsHref}" rel="stylesheet">
<style>
*{box-sizing:border-box;margin:0;padding:0}
:root{--bg:${th.bg};--surface:${th.surface};--text:${th.text};--muted:${th.muted};--accent:${th.accent};--accent-text:${th.accentText};--radius:${th.radius}}
html{scroll-behavior:smooth}
body{font-family:${th.body};background:var(--bg);color:var(--text);line-height:1.65;-webkit-font-smoothing:antialiased}
h1,h2,h3{font-family:${th.heading};line-height:1.15;letter-spacing:${style === 'luxury' ? '0.01em' : '-0.02em'}}
.wrap{max-width:1120px;margin:0 auto;padding:0 24px}
header.nav{position:sticky;top:0;z-index:10;background:${heroDark ? 'rgba(0,0,0,.35)' : 'rgba(255,255,255,.85)'};backdrop-filter:blur(10px);border-bottom:1px solid ${heroDark ? 'rgba(255,255,255,.08)' : 'rgba(0,0,0,.06)'}}
header.nav .wrap{display:flex;align-items:center;justify-content:space-between;height:64px;gap:16px}
.brand{font-family:${th.heading};font-weight:700;font-size:18px;color:${heroDark ? heroText : th.text};text-decoration:none;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
nav a{color:${heroDark ? heroText : th.muted};text-decoration:none;margin-left:22px;font-size:15px}
nav a:hover{color:var(--accent)}
.hero{background:${th.heroBg};color:${heroText};padding:${style === 'minimalist' ? '120px' : '104px'} 0 96px}
.hero .wrap{display:grid;grid-template-columns:${layoutAlt ? '1fr' : '1.4fr 1fr'};gap:48px;align-items:center;${layoutAlt ? 'text-align:center' : ''}}
.eyebrow{display:inline-block;font-size:13px;font-weight:600;letter-spacing:.12em;text-transform:uppercase;color:var(--accent);margin-bottom:16px}
.hero h1{font-size:clamp(36px,6vw,${style === 'luxury' ? '68px' : '60px'});font-weight:${style === 'minimalist' ? 500 : 800};margin-bottom:20px}
.hero p{font-size:19px;opacity:.85;max-width:620px;${layoutAlt ? 'margin:0 auto' : ''}}
.btn{display:inline-block;margin-top:32px;background:var(--accent);color:var(--accent-text);padding:14px 28px;border-radius:var(--radius);font-weight:600;text-decoration:none;transition:transform .2s,box-shadow .2s}
.btn:hover{transform:translateY(-2px);box-shadow:0 10px 24px -8px var(--accent)}
.hero-card{background:${heroDark ? 'rgba(255,255,255,.06)' : 'var(--bg)'};border:1px solid ${heroDark ? 'rgba(255,255,255,.12)' : 'rgba(0,0,0,.06)'};border-radius:var(--radius);padding:28px;${layoutAlt ? 'display:none' : ''}}
.hero-card div{padding:10px 0;border-bottom:1px solid ${heroDark ? 'rgba(255,255,255,.1)' : 'rgba(0,0,0,.06)'};font-size:15px}
.hero-card div:last-child{border:0}
.hero-card b{display:block;font-size:12px;text-transform:uppercase;letter-spacing:.08em;opacity:.6;margin-bottom:2px}
section{padding:88px 0}
section.alt{background:var(--surface)}
h2{font-size:clamp(28px,4vw,40px);margin-bottom:20px}
.lead{color:var(--muted);font-size:18px;max-width:760px}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(250px,1fr));gap:20px;margin-top:36px}
.card{background:var(--bg);border:1px solid ${style === 'luxury' || (style === 'creative' && variant % 2) ? 'rgba(255,255,255,.08)' : 'rgba(0,0,0,.07)'};border-radius:var(--radius);padding:28px;transition:transform .2s}
.card:hover{transform:translateY(-3px)}
.card .num{width:40px;height:40px;border-radius:${style === 'creative' ? '50%' : 'var(--radius)'};background:var(--accent);color:var(--accent-text);display:flex;align-items:center;justify-content:center;font-weight:700;margin-bottom:16px}
.card h3{font-size:20px;margin-bottom:8px}
.card p{color:var(--muted);font-size:15px}
.contact{display:grid;grid-template-columns:1fr 1fr;gap:40px}
.contact dl div{padding:16px 0;border-bottom:1px solid ${style === 'luxury' ? 'rgba(255,255,255,.08)' : 'rgba(0,0,0,.07)'}}
.contact dt{font-size:12px;text-transform:uppercase;letter-spacing:.1em;color:var(--muted)}
.contact dd{font-size:18px;margin-top:4px}
.contact a{color:var(--text);text-decoration:none}
footer{padding:32px 0;font-size:14px;color:var(--muted);border-top:1px solid ${style === 'luxury' ? 'rgba(255,255,255,.08)' : 'rgba(0,0,0,.07)'}}
mark.ph{background:repeating-linear-gradient(45deg,#fff3bf,#fff3bf 6px,#ffe58f 6px,#ffe58f 12px);color:#5c4400;border:1px dashed #d4a000;border-radius:4px;padding:0 4px;font-style:italic;font-size:.92em}
@media (max-width:820px){
  .hero .wrap,.contact{grid-template-columns:1fr}
  nav{display:none}
  .hero{padding:72px 0 64px}
  section{padding:64px 0}
}
</style>
</head>
<body>
<header class="nav"><div class="wrap"><a class="brand" href="#top">${t(c.businessName)}</a><nav><a href="#about">${t(c.aboutTitle)}</a><a href="#services">${t(c.servicesTitle)}</a><a href="#contact">${t(c.contactTitle)}</a></nav></div></header>
<main id="top">
<section class="hero"><div class="wrap">
  <div>
    <span class="eyebrow">${t(c.tagline)}</span>
    <h1>${t(c.heroTitle)}</h1>
    <p>${t(c.heroSubtitle)}</p>
    <a class="btn" href="#contact">${t(c.ctaLabel)}</a>
  </div>
  <aside class="hero-card">
    <div><b>Address</b>${t(c.contact.address)}</div>
    <div><b>Phone</b>${t(c.contact.phone)}</div>
    <div><b>Opening hours</b>${t(c.contact.hours)}</div>
  </aside>
</div></section>
<section id="about"><div class="wrap">
  <h2>${t(c.aboutTitle)}</h2>
  <p class="lead">${t(c.about).replace(/\n+/g, '</p><p class="lead" style="margin-top:14px">')}</p>
</div></section>
<section id="services" class="alt"><div class="wrap">
  <h2>${t(c.servicesTitle)}</h2>
  <div class="grid">
    ${c.services.map((s, i) => `<article class="card"><div class="num">${i + 1}</div><h3>${t(s.title)}</h3><p>${t(s.description)}</p></article>`).join('\n    ')}
  </div>
</div></section>
<section id="contact"><div class="wrap contact">
  <div><h2>${t(c.contactTitle)}</h2><p class="lead">${t(c.contactIntro)}</p><a class="btn" ${emailHref || phoneHref || 'href="#contact"'}>${t(c.ctaLabel)}</a></div>
  <dl>
    <div><dt>Address</dt><dd>${t(c.contact.address)}</dd></div>
    <div><dt>Phone</dt><dd><a${phoneHref}>${t(c.contact.phone)}</a></dd></div>
    <div><dt>Email</dt><dd><a${emailHref}>${t(c.contact.email)}</a></dd></div>
    <div><dt>Opening hours</dt><dd>${t(c.contact.hours)}</dd></div>
  </dl>
</div></section>
</main>
<footer><div class="wrap">${t(c.footerNote)}</div></footer>
</body>
</html>`;
}
