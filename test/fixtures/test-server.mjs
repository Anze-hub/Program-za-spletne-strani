// TEST FIXTURE ONLY. Serves sample websites and a mock AI endpoint so the end-to-end test
// can exercise the scanner and AI flows offline. Never used by the application itself.
import http from 'node:http';

const OLD = `<html><head><title>Gostilna Testna</title><meta name="generator" content="Microsoft FrontPage 4.0"></head>
<body bgcolor="#ffffcc"><center><font face="Comic Sans MS" size="5">Dobrodošli</font></center>
<table width="760" cellpadding="0" cellspacing="0" border="0"><tr><td><img src="a.gif"><img src="b.gif"><img src="c.gif"><img src="d.gif"></td></tr></table>
<table width="760" cellpadding="2"><tr><td>Domača hrana. Najboljše v mestu.</td></tr></table>
<marquee>Akcija!</marquee><p>Copyright © 2011 Gostilna Testna</p></body></html>`;

const MODERN = `<!doctype html><html lang="sl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Frizerski salon Primer</title><meta name="description" content="Frizerski salon v Ljubljani"><link rel="icon" href="/favicon.ico">
<style>body{font-family:sans-serif;margin:0}main{max-width:900px;margin:auto;padding:16px;display:grid;gap:16px}</style></head>
<body><main><h1>Frizerski salon Primer</h1><p>${'Striženje, barvanje in nega las. '.repeat(20)}</p>
<a href="tel:+38612345678">+386 1 234 56 78</a> <a href="mailto:info@primer.test">info@primer.test</a> <a href="/kontakt">Kontakt</a>
<p>© 2026 Frizerski salon Primer</p></main></body></html>`;

function aiAnalysis() {
  return JSON.stringify({
    industry: 'restaurant',
    services: [{ name: 'Domača hrana', basis: 'verified' }, { name: 'Catering', basis: 'inferred' }],
    website_benefit: 'TEST RESPONSE: the current site is outdated and not mobile friendly.',
    recommended_website_type: 'One-page restaurant site with menu and reservations',
    recommended_features: ['Mobile menu', 'Reservation form', 'Map'],
    problems_solved: ['Guests cannot read the site on phones'],
    suggested_improvements: ['Add viewport', 'Show opening hours'],
    verified_facts: ['Website uses FrontPage'],
    assumptions: ['Offers catering'],
    confidence: 0.7,
    score_adjustment: 4,
    score_adjustment_reason: 'Restaurants rely on mobile visitors',
  });
}

function aiSite() {
  return JSON.stringify({
    tagline: 'Domača kuhinja', heroTitle: 'Gostilna Testna', heroSubtitle: '[[Kratek opis]]', aboutTitle: 'O nas',
    about: 'Domača hrana. [[Zgodba gostilne]]', servicesTitle: 'Ponudba', services: [{ title: 'Domača hrana', description: '[[Opis]]' }],
    contactTitle: 'Kontakt', contactIntro: 'Pokličite nas.', ctaLabel: 'Rezerviraj',
  });
}

http
  .createServer((req, res) => {
    if (req.url === '/robots.txt') return res.writeHead(404).end();
    if (req.url?.startsWith('/old')) return res.writeHead(200, { 'content-type': 'text/html' }).end(OLD);
    if (req.url?.startsWith('/modern')) return res.writeHead(200, { 'content-type': 'text/html' }).end(MODERN);
    if (req.url?.startsWith('/gone')) return res.writeHead(404).end('not found');
    if (req.url?.startsWith('/redirect')) return res.writeHead(301, { location: '/modern' }).end();
    if (req.method === 'POST' && req.url === '/v1/messages') {
      let body = '';
      req.on('data', (c) => (body += c));
      req.on('end', () => {
        const isSite = body.includes('website copy');
        const isDraft = body.includes('sales assistant');
        const text = isDraft ? JSON.stringify({ title: 'TEST draft', body: 'TEST RESPONSE draft body. [[Your name]]' }) : isSite ? aiSite() : aiAnalysis();
        res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ content: [{ type: 'text', text }] }));
      });
      return;
    }
    res.writeHead(404).end();
  })
  .listen(4010, () => console.log('test fixtures on :4010'));
