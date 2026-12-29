#!/usr/bin/env node
/*
 * Renders key templates of https://ifca.unican.es/ with Playwright:
 *   - legacy/rendered/<slug>.html   full DOM after JavaScript execution
 *   - legacy/screenshots/<slug>-desktop.png / -mobile.png
 *   - legacy/rendered/_index.json   metadata + internal links seen after render
 *
 * Usage (playwright must be installed, e.g. `npm i playwright` somewhere):
 *   NODE_PATH=/path/to/node_modules node scripts/render_snapshots.js --out legacy
 */
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const ORIGIN = 'https://ifca.unican.es';
const PAGES = [
  { slug: 'es-home', url: '/es-es', shots: ['desktop', 'mobile'] },
  { slug: 'es-news-list', url: '/es-es/news', shots: ['desktop'] },
  { slug: 'es-news-article', url: '/es-es/news/Paginas/Un-equipo-IFCA-desarrolla-sistema-comprobar-tiempo-real-radiacion-tratamientos-cancer.aspx', shots: ['desktop', 'mobile'] },
  { slug: 'es-research-line', url: '/es-es/investigacion/galaxias-y-agns', shots: ['desktop'] },
  { slug: 'es-about', url: '/es-es/acerca-del-ifca/presentacion', shots: ['desktop'] },
  { slug: 'es-staff', url: '/es-es/acerca-del-ifca/personal', shots: ['desktop'] },
  { slug: 'es-member', url: '/es-es/member?exp=1', shots: ['desktop'] },
  { slug: 'es-seminar', url: '/es-es/seminar?exp=264', shots: ['desktop'] },
  { slug: 'es-events', url: '/es-es/seminarios-y-congresos/Seminarios-y-Congresos', shots: ['desktop'] },
  { slug: 'es-publications', url: '/es-es/publicaciones', shots: ['desktop'] },
  { slug: 'es-documents', url: '/es-es/acerca-del-ifca/documentos', shots: ['desktop'] },
  { slug: 'en-home', url: '/en-us', shots: ['desktop', 'mobile'] },
  { slug: 'en-news-list', url: '/en-us/news', shots: ['desktop'] },
  { slug: 'en-events', url: '/en-us/seminars-and-workshops', shots: ['desktop'] },
  { slug: 'en-job-openings', url: '/en-us/training-and-employment/job-openings', shots: ['desktop'] },
  { slug: 'en-research-line', url: '/en-us/research/galaxies-and-agns', shots: ['desktop'] },
];
const VIEWPORTS = {
  desktop: { width: 1440, height: 900 },
  mobile: { width: 390, height: 844 },
};

function parseArgs() {
  const args = process.argv.slice(2);
  let out = path.resolve(__dirname, '..', 'legacy');
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--out' && args[i + 1]) out = path.resolve(args[i + 1]);
  }
  return { out };
}

(async () => {
  const { out } = parseArgs();
  const renderedDir = path.join(out, 'rendered');
  const shotsDir = path.join(out, 'screenshots');
  fs.mkdirSync(renderedDir, { recursive: true });
  fs.mkdirSync(shotsDir, { recursive: true });

  // all scraped URLs, to flag links that only appear after JS rendering
  const known = new Set();
  try {
    const lines = fs.readFileSync(path.join(out, 'urls.jsonl'), 'utf8').split('\n');
    for (const l of lines) {
      if (!l.trim()) continue;
      try { const r = JSON.parse(l); known.add(r.url); if (r.final_url) known.add(r.final_url); } catch (e) {}
    }
  } catch (e) {}

  const browser = await chromium.launch();
  const index = [];
  const extraLinks = new Set();
  for (const spec of PAGES) {
    const url = ORIGIN + spec.url;
    console.log('render', spec.slug, url);
    const ctx = await browser.newContext({ viewport: VIEWPORTS.desktop, locale: spec.slug.startsWith('en') ? 'en-GB' : 'es-ES' });
    const page = await ctx.newPage();
    await page.route('**/*', (route) => {
      const u = route.request().url();
      if (/analytics\.unican|matomo|twitter\.com|syndication\.twitter|facebook\.com|linkedin\.com|instagram\.com|doubleclick|google-analytics|googletagmanager/.test(u)) return route.abort();
      return route.continue();
    });
    let status = 0;
    try {
      const resp = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
      status = resp ? resp.status() : 0;
      try { await page.waitForLoadState('networkidle', { timeout: 10000 }); } catch (e) {}
      await page.waitForTimeout(2000);
    } catch (e) {
      console.log('  goto error:', e.message);
    }
    const data = await page.evaluate(() => {
      const main = document.querySelector('#DeltaPlaceHolderMain') || document.body;
      const links = [...new Set([...document.querySelectorAll('a[href]')].map((a) => a.href))];
      return {
        title: document.title,
        html: '<!DOCTYPE html>\n' + document.documentElement.outerHTML,
        text: (main.innerText || '').replace(/\s+/g, ' ').trim(),
        links,
      };
    });
    fs.writeFileSync(path.join(renderedDir, spec.slug + '.html'), data.html);
    for (const l of data.links) {
      try {
        const u = new URL(l);
        if (u.hostname === 'ifca.unican.es' && !known.has(u.origin + u.pathname + u.search)) {
          extraLinks.add(u.origin + u.pathname + u.search);
        }
      } catch (e) {}
    }
    // screenshots (desktop viewport already loaded)
    for (const vp of spec.shots) {
      try {
        if (vp === 'desktop') {
          await page.setViewportSize(VIEWPORTS.desktop);
        } else {
          await page.setViewportSize(VIEWPORTS.mobile);
        }
        await page.waitForTimeout(800);
        await page.screenshot({ path: path.join(shotsDir, `${spec.slug}-${vp}.png`), fullPage: true });
      } catch (e) {
        console.log('  screenshot error', vp, e.message);
      }
    }
    index.push({
      slug: spec.slug,
      url,
      status,
      title: data.title,
      rendered_html: `rendered/${spec.slug}.html`,
      screenshots: spec.shots.map((v) => `screenshots/${spec.slug}-${v}.png`),
      main_text_chars: data.text.length,
      rendered_at: new Date().toISOString(),
    });
    await ctx.close();
  }
  fs.writeFileSync(path.join(renderedDir, '_index.json'), JSON.stringify({ pages: index, extra_internal_links_after_render: [...extraLinks].sort() }, null, 1));
  await browser.close();
  console.log('done: rendered', index.length, 'pages; extra links after render:', extraLinks.size);
})();
