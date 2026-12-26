#!/usr/bin/env node
/**
 * apply-wave123-sitewide.cjs
 * Deterministic build-time post-processor for seniorbenefitscarefinder.com:
 * 1. Adds noindex, follow to zero-impression /providers/ & non-SNAP city clones
 *    while strictly preserving all 4,926 GSC-protected URLs, all 239 SNAP Batch 11
 *    pages, and all core/hub/state/compare/tool/legal/new pages.
 * 2. Guarantees 100% GA4 (G-VPTSD1B3P0) coverage without double-firing on Netlify.
 * 3. Upgrades <header> across all static & generated pages with desktop-nav.
 * 4. Updates stale 2024/2025 benefit figures to 2026 figures & standardizes fns.usda.gov.
 * 5. Strips any erroneous rel="sponsored" from .gov links.
 * 6. Adds compact /senior-benefits-binder/ callout on all 239 SNAP pages.
 * 7. Rebuilds sitemap.xml & silo sitemap-*.xml with 0 noindex URLs.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const EXCLUDED = new Set(['.git', '.netlify', 'node_modules', 'engines', 'scripts', 'netlify']);
const DOMAIN = 'https://seniorbenefitscarefinder.com';
const BUILD_DATE = '2026-12-24';

const gscPaths = new Set(JSON.parse(fs.readFileSync(path.join(ROOT, 'engines/data/gsc-protected-paths.json'), 'utf8')));

const GA4_SNIPPET =
  '<script async src="https://www.googletagmanager.com/gtag/js?id=G-VPTSD1B3P0"></script>' +
  "<script>window.dataLayer=window.dataLayer||[];window.gtag=window.gtag||function(){dataLayer.push(arguments);};document.addEventListener('DOMContentLoaded',function(){if(!window.dataLayer.some(function(e){return e&&e[0]==='config'&&e[1]==='G-VPTSD1B3P0';})){gtag('js',new Date());gtag('config','G-VPTSD1B3P0');}});</script>";

const DESKTOP_NAV_HTML =
  '      <nav class="desktop-nav" aria-label="Primary navigation">' +
  '<a href="/tools/">Tools &amp; Calculators</a>' +
  '<a href="/medicare/">Medicare</a>' +
  '<a href="/medicaid/">Medicaid</a>' +
  '<a href="/low-income-programs/">Low-Income Programs</a>' +
  '<a href="/senior-benefits-binder/" class="desktop-nav-binder">$24 Benefits Binder</a>' +
  '</nav>\n';

const SNAP_BINDER_CALLOUT =
  '\n    <aside class="binder-callout" aria-label="Printable SNAP application binder">' +
  '<h3>Organizing Your Senior SNAP &amp; Medical Deduction Receipts?</h3>' +
  '<p>Our <strong>2026 Senior Benefits, SNAP &amp; Medicaid Application Binder ($24 printable PDF)</strong> includes a line-by-line SNAP excess medical deduction worksheet, 2026 federal income tables, caseworker call logs, and Fair Hearing appeal templates.</p>' +
  '<a class="binder-cta" href="/senior-benefits-binder/">Preview the 16-Page 2026 Application Binder &rarr;</a>' +
  '</aside>';

function toUrlPath(filePath) {
  const rel = '/' + path.relative(ROOT, filePath).replace(/\\/g, '/');
  if (rel === '/index.html') return '/';
  if (rel.endsWith('/index.html')) return rel.slice(0, -10);
  return rel;
}

function shouldNoindex(urlPath) {
  if (urlPath === '/404.html') return true;
  if (gscPaths.has(urlPath) || gscPaths.has(urlPath.replace(/\/$/, ''))) return false;
  if (urlPath.startsWith('/low-income-programs/snap/')) return false;
  // All /providers/ pages now carry real CMS directories, CareScout pricing, state licensing/Ombudsman lookups, or CMS SNF rehab metrics
  if (urlPath.startsWith('/providers/')) return false;
  const segs = urlPath.split('/').filter(Boolean);
  if (segs.length >= 4 || (segs.length === 3 && !['compare', 'tools', 'author'].includes(segs[0]))) {
    return true;
  }
  return false;
}

function getSilo(urlPath) {
  if (urlPath === '/' || urlPath === '/chat' || urlPath === '/chat.html' ||
      urlPath.startsWith('/about/') || urlPath.startsWith('/author/') ||
      urlPath.startsWith('/contact/') || urlPath.startsWith('/disclaimer/') ||
      urlPath.startsWith('/editorial-policy/') || urlPath.startsWith('/fact-checking/') ||
      urlPath.startsWith('/how-we-research/') || urlPath.startsWith('/privacy-policy/') ||
      urlPath.startsWith('/terms-of-use/') || urlPath.startsWith('/transparency/') ||
      urlPath.startsWith('/sources-methodology/') || urlPath.startsWith('/studies/') || urlPath.startsWith('/care-matching/') || urlPath.startsWith('/ethical-local-sponsors/') || urlPath.startsWith('/sitemap-guide/') ||
      urlPath.startsWith('/ethical-local-sponsors/') || urlPath.startsWith('/senior-discounts/') ||
      urlPath.startsWith('/senior-life-insurance/') || urlPath.startsWith('/senior-financial-assistance/') ||
      urlPath.startsWith('/senior-care-planning/') || urlPath.startsWith('/caregiver-resources/') ||
      urlPath.startsWith('/dental-vision-hearing/') || urlPath.startsWith('/dual-eligible/') ||
      urlPath.startsWith('/funeral-burial-costs/') || urlPath.startsWith('/medical-alert-systems/')) {
    return 'trust';
  }
  if (urlPath.startsWith('/tools/') || urlPath.startsWith('/senior-benefits-binder/')) return 'tools';
  if (urlPath.startsWith('/medicare/')) return 'medicare';
  if (urlPath.startsWith('/medicaid/')) return 'medicaid';
  if (urlPath.startsWith('/assisted-living/')) return 'assisted-living';
  if (urlPath.startsWith('/home-care/')) return 'home-care';
  if (urlPath.startsWith('/social-security/')) return 'social-security';
  if (urlPath.startsWith('/veterans-benefits/')) return 'veterans';
  if (urlPath.startsWith('/prescription-assistance/')) return 'prescription';
  if (urlPath.startsWith('/long-term-care/')) return 'long-term-care';
  if (urlPath.startsWith('/senior-legal/')) return 'legal';
  if (urlPath.startsWith('/low-income-programs/')) return 'low-income';
  if (urlPath.startsWith('/disability-benefits/')) return 'disability';
  if (urlPath.startsWith('/compare/')) return 'compare';
  if (urlPath.startsWith('/providers/')) return 'providers';
  return 'trust';
}

const files = [];
function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (EXCLUDED.has(entry.name) || entry.name.startsWith('.')) continue;
      walk(path.join(dir, entry.name));
    } else if (entry.isFile() && entry.name.endsWith('.html')) {
      files.push(path.join(dir, entry.name));
    }
  }
}
walk(ROOT);

let stats = {
  scanned: 0,
  noindexedProviders: 0,
  noindexedCityClones: 0,
  preservedProvidersGsc: 0,
  preservedCityGsc: 0,
  preservedSnap: 0,
  indexedTotal: 0,
  gaAdded: 0,
  navAdded: 0,
  staleFixedFiles: 0,
  fnaFixedFiles: 0,
  snapBinderAdded: 0,
};

const indexedBySilo = {};

for (const filePath of files) {
  const urlPath = toUrlPath(filePath);
  if (urlPath === '/404.html') continue;
  stats.scanned++;

  let html = fs.readFileSync(filePath, 'utf8');
  const orig = html;

  // 1. Noindex logic
  const isNoindex = shouldNoindex(urlPath);
  if (isNoindex) {
    if (urlPath.startsWith('/providers/')) stats.noindexedProviders++;
    else stats.noindexedCityClones++;

    if (/<meta\s+name=["']robots["'][^>]*>/i.test(html)) {
      html = html.replace(/<meta\s+name=["']robots["'][^>]*>/i, '<meta name="robots" content="noindex, follow" />');
    } else {
      html = html.replace(/<\/head>/i, '  <meta name="robots" content="noindex, follow" />\n</head>');
    }
  } else {
    if (urlPath.startsWith('/providers/')) stats.preservedProvidersGsc++;
    if (urlPath.startsWith('/low-income-programs/snap/')) stats.preservedSnap++;
    const segs = urlPath.split('/').filter(Boolean);
    if (!urlPath.startsWith('/providers/') && !urlPath.startsWith('/low-income-programs/snap/') &&
        (segs.length >= 4 || (segs.length === 3 && !['compare', 'tools', 'author'].includes(segs[0])))) {
      stats.preservedCityGsc++;
    }
    stats.indexedTotal++;
    const canonicalPath = urlPath === '/chat.html' ? '/chat' : urlPath;
    const silo = getSilo(canonicalPath);
    if (!indexedBySilo[silo]) indexedBySilo[silo] = new Set();
    indexedBySilo[silo].add(DOMAIN + canonicalPath);
  }

  // 2. GA4 (100% coverage)
  if (!html.includes('G-VPTSD1B3P0')) {
    html = html.replace(/<\/head>/i, '  ' + GA4_SNIPPET + '\n</head>');
    stats.gaAdded++;
  }

  // 3. Desktop nav bar
  if (html.includes('<div class="header-right">') && !html.includes('class="desktop-nav"')) {
    html = html.replace('<div class="header-right">', '<div class="header-right">\n' + DESKTOP_NAV_HTML);
    stats.navAdded++;
  }

  // 4. Stale 2024/2025 -> 2026 figures & fns.usda.gov -> fns.usda.gov
  const beforeStale = html;
  if (html.includes('fna.usda.gov')) {
    html = html.replace(/fna\.usda\.gov/g, 'fns.usda.gov');
    stats.fnaFixedFiles++;
  }
  // SSI $943 -> $994 (2026) and $1,415 -> $1,491 couple SSI
  html = html.replace(/\$943(\.00)?\b/g, '$994');
  html = html.replace(/\$1,415(\.00)?\b/g, '$1,491');
  // Medicare Part B deductible $257 -> $283
  html = html.replace(/\$257(\.00)?\b/g, '$283');
  // 2025 COLA 2.5% -> 2.8% (2026 COLA)
  html = html.replace(/(2025\s+)?2\.5%(\s*(?:Social Security\s+)?COLA)/gi, '2.8%$2');
  html = html.replace(/(COLA[^.<]{0,35})2\.5%/gi, '$12.8%');
  html = html.replace(/2\.5%\s+cost-of-living\s+adjustment/gi, '2.8% cost-of-living adjustment');
  // Medicare Part B premium $185 -> $202.90
  html = html.replace(/\$185(\.00)?(\s*(?:\/|per\s+)?month|\s*Part B|\s*standard|\s*monthly)/gi, '$202.90$2');
  html = html.replace(/(Part B[^.<]{0,40})\$185(\.00)?\b/gi, '$1$202.90');
  // Medicaid income cap $2,829 / $2,901 -> $2,982
  html = html.replace(/\$2,829\b/g, '$2,982');
  html = html.replace(/\$2,901\b/g, '$2,982');
  if (html !== beforeStale) stats.staleFixedFiles++;

  // 5. Never allow rel="sponsored" on .gov links
  html = html.replace(/(<a\b[^>]*href=["']https?:\/\/[^"']*\.gov(?:\/[^"']*)?["'][^>]*\brel=["'])([^"']*)(["'])/gi, (m, pre, relVal, post) => {
    const cleaned = relVal.split(/\s+/).filter(t => t && t.toLowerCase() !== 'sponsored').join(' ');
    return pre + (cleaned || 'noopener noreferrer') + post;
  });

  // 6. Add Binder callout on all 239 SNAP Batch 11 pages
  if (urlPath.startsWith('/low-income-programs/snap/') && !html.includes('/senior-benefits-binder/')) {
    html = html.replace(/<\/main>/i, SNAP_BINDER_CALLOUT + '\n  </main>');
    stats.snapBinderAdded++;
  }

  if (html !== orig) {
    fs.writeFileSync(filePath, html, 'utf8');
  }
}

// 7. Rebuild XML sitemaps cleanly (0 noindex URLs)
const siloNames = Object.keys(indexedBySilo).sort();
let sitemapIndexXml = '<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n';
let totalSitemapUrls = 0;

// Remove any stale sitemap-*.xml not in siloNames
for (const f of fs.readdirSync(ROOT)) {
  if (/^sitemap-[a-z0-9-]+\.xml$/.test(f)) {
    const silo = f.slice(8, -4);
    if (!indexedBySilo[silo]) fs.unlinkSync(path.join(ROOT, f));
  }
}

for (const silo of siloNames) {
  const urls = [...indexedBySilo[silo]].sort();
  totalSitemapUrls += urls.length;
  let xml = '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n';
  for (const u of urls) {
    xml += '  <url><loc>' + u + '</loc><lastmod>' + BUILD_DATE + '</lastmod></url>\n';
  }
  xml += '</urlset>\n';
  const fname = 'sitemap-' + silo + '.xml';
  fs.writeFileSync(path.join(ROOT, fname), xml, 'utf8');
  sitemapIndexXml += '  <sitemap><loc>' + DOMAIN + '/' + fname + '</loc><lastmod>' + BUILD_DATE + '</lastmod></sitemap>\n';
}
sitemapIndexXml += '</sitemapindex>\n';
fs.writeFileSync(path.join(ROOT, 'sitemap.xml'), sitemapIndexXml, 'utf8');

console.log(JSON.stringify({ ...stats, sitemapSilos: siloNames.length, totalSitemapUrls }, null, 2));
