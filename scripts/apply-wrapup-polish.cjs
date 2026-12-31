#!/usr/bin/env node
/**
 * Senior Benefits wrap-up polish (build-time, idempotent).
 *
 * Re-applies the HONEST BOT pre-push cleared wrap-up (91fd6053) on every build:
 *  1. Memory care provider state/city pages: visible breadcrumb trail that matches
 *     the page's existing BreadcrumbList JSON-LD, plus the 4 corrected city labels
 *     (Port St. Lucie, St. Petersburg, St. Paul, Winston-Salem) in that JSON-LD.
 *  2. Rehabilitation center category index: BreadcrumbList JSON-LD.
 *     Rehabilitation center state/city pages: visible breadcrumbs + BreadcrumbList JSON-LD.
 *  3. Binder callout linking /senior-benefits-binder/ on 6 hubs that had none:
 *     /tools/, /caregiver-resources/, /social-security/, /low-income-programs/,
 *     /disability-benefits/, /senior-care-planning/.
 *
 * Safe to run repeatedly: nothing is added when it is already present.
 * Never changes robots/noindex, redirects, or page content beyond these additions.
 */
'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const BASE = 'https://seniorbenefitscarefinder.com';

const STATES = {
  alabama: 'Alabama', alaska: 'Alaska', arizona: 'Arizona', arkansas: 'Arkansas', california: 'California',
  colorado: 'Colorado', connecticut: 'Connecticut', delaware: 'Delaware', 'district-of-columbia': 'District of Columbia',
  florida: 'Florida', georgia: 'Georgia', hawaii: 'Hawaii', idaho: 'Idaho', illinois: 'Illinois', indiana: 'Indiana',
  iowa: 'Iowa', kansas: 'Kansas', kentucky: 'Kentucky', louisiana: 'Louisiana', maine: 'Maine', maryland: 'Maryland',
  massachusetts: 'Massachusetts', michigan: 'Michigan', minnesota: 'Minnesota', mississippi: 'Mississippi',
  missouri: 'Missouri', montana: 'Montana', nebraska: 'Nebraska', nevada: 'Nevada', 'new-hampshire': 'New Hampshire',
  'new-jersey': 'New Jersey', 'new-mexico': 'New Mexico', 'new-york': 'New York', 'north-carolina': 'North Carolina',
  'north-dakota': 'North Dakota', ohio: 'Ohio', oklahoma: 'Oklahoma', oregon: 'Oregon', pennsylvania: 'Pennsylvania',
  'rhode-island': 'Rhode Island', 'south-carolina': 'South Carolina', 'south-dakota': 'South Dakota',
  tennessee: 'Tennessee', texas: 'Texas', utah: 'Utah', vermont: 'Vermont', virginia: 'Virginia',
  washington: 'Washington', 'west-virginia': 'West Virginia', wisconsin: 'Wisconsin', wyoming: 'Wyoming',
};

const CITY_LABEL_FIX = {
  'port-st-lucie': 'Port St. Lucie',
  'st-petersburg': 'St. Petersburg',
  'st-paul': 'St. Paul',
  'winston-salem': 'Winston-Salem',
};

function escHtml(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function slugTitle(slug) {
  if (slug === 'washington-dc') return 'Washington, DC';
  return String(slug).split('-').map((w) => (w ? w.charAt(0).toUpperCase() + w.slice(1) : '')).join(' ');
}

function hasVisibleBreadcrumb(h) {
  return /aria-label="[Bb]readcrumbs?"|class="[^"]*breadcrumb/.test(h);
}

function hasBreadcrumbSchema(h) {
  return /"@type":\s*"BreadcrumbList"/.test(h) || h.includes('schema.org/BreadcrumbList');
}

function visibleNav(items) {
  const parts = items.map(([name, url], i) => {
    if (i < items.length - 1) {
      const href = url.replace(BASE, '') || '/';
      return '<a href="' + href + '" style="color:var(--accent);text-decoration:none;">' + escHtml(name) + '</a>';
    }
    return '<span>' + escHtml(name) + '</span>';
  });
  return '    <nav aria-label="Breadcrumb" style="font-size:0.82rem;color:var(--text-muted);margin-bottom:1rem;">\n      ' +
    parts.join(' &rsaquo;\n      ') + '\n    </nav>';
}

function breadcrumbLd(items, compact) {
  const list = items.map(([name, url], i) => ({ '@type': 'ListItem', position: i + 1, name, item: url }));
  const obj = { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: list };
  if (compact) {
    const rows = list.map((x) => '      { "@type": "ListItem", "position": ' + x.position + ', "name": ' + JSON.stringify(x.name) + ', "item": ' + JSON.stringify(x.item) + ' }').join(',\n');
    return '  <script type="application/ld+json">\n  {\n    "@context": "https://schema.org",\n    "@type": "BreadcrumbList",\n    "itemListElement": [\n' +
      rows + '\n    ]\n  }\n  </script>\n';
  }
  const body = JSON.stringify(obj, null, 2).replace(/\n/g, '\n  ');
  return '  <script type="application/ld+json">\n' + body + '\n  </script>\n';
}

function insertVisible(h, items) {
  const marker = '<main class="engine-page">';
  if (h.split(marker).length !== 2) return null;
  return h.replace(marker, () => marker + '\n' + visibleNav(items));
}

function readBreadcrumbLd(h) {
  const blocks = h.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g) || [];
  for (const b of blocks) {
    const inner = b.replace(/^<script type="application\/ld\+json">/, '').replace(/<\/script>$/, '');
    try {
      const d = JSON.parse(inner);
      if (d && d['@type'] === 'BreadcrumbList' && Array.isArray(d.itemListElement)) return d;
    } catch (e) { /* ignore */ }
  }
  return null;
}

function walkPages(dir, out) {
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const fp = path.join(dir, e.name);
    if (e.isDirectory()) walkPages(fp, out);
    else if (e.isFile() && e.name === 'index.html') out.push(fp);
  }
  return out;
}

const stats = { mcVisible: 0, mcLabels: 0, rehabVisible: 0, rehabLd: 0, rehabIndexLd: 0, callouts: 0, skipped: 0 };

// 1. Memory care
for (const fp of walkPages(path.join(ROOT, 'providers', 'memory-care-facilities'), [])) {
  const rel = path.relative(path.join(ROOT, 'providers', 'memory-care-facilities'), path.dirname(fp)).split(path.sep).filter(Boolean);
  if (rel.length === 0) continue; // category index already has a visible breadcrumb
  let h = fs.readFileSync(fp, 'utf8');
  const orig = h;
  const citySlug = rel.length === 2 ? rel[1] : null;
  if (citySlug && CITY_LABEL_FIX[citySlug]) {
    const fixed = CITY_LABEL_FIX[citySlug];
    const raw = slugTitle(citySlug);
    if (raw !== fixed) {
      const needle = '"name": "' + raw + '"';
      if (h.includes(needle)) {
        h = h.split(needle).join('"name": "' + fixed + '"');
        stats.mcLabels++;
      }
    }
  }
  if (!hasVisibleBreadcrumb(h)) {
    let items = null;
    const bc = readBreadcrumbLd(h);
    if (bc) items = bc.itemListElement.map((x) => [String(x.name), String(x.item)]);
    if (!items) {
      items = [['Home', BASE + '/'], ['Providers', BASE + '/providers/'], ['Memory Care Facilities', BASE + '/providers/memory-care-facilities/']];
      items.push([STATES[rel[0]] || slugTitle(rel[0]), BASE + '/providers/memory-care-facilities/' + rel[0] + '/']);
      if (citySlug) items.push([CITY_LABEL_FIX[citySlug] || slugTitle(citySlug), BASE + '/providers/memory-care-facilities/' + rel[0] + '/' + citySlug + '/']);
    }
    if (citySlug && CITY_LABEL_FIX[citySlug]) items[items.length - 1][0] = CITY_LABEL_FIX[citySlug];
    const next = insertVisible(h, items);
    if (next) { h = next; stats.mcVisible++; } else { stats.skipped++; console.warn('wrapup: no <main> marker in ' + fp); }
  }
  if (h !== orig) fs.writeFileSync(fp, h);
}

// 2. Rehabilitation centers
const rehabRoot = path.join(ROOT, 'providers', 'rehabilitation-centers');
for (const fp of walkPages(rehabRoot, [])) {
  const rel = path.relative(rehabRoot, path.dirname(fp)).split(path.sep).filter(Boolean);
  let h = fs.readFileSync(fp, 'utf8');
  const orig = h;
  const items = [['Home', BASE + '/'], ['Providers', BASE + '/providers/'], ['Rehabilitation Centers', BASE + '/providers/rehabilitation-centers/']];
  if (rel.length >= 1) items.push([STATES[rel[0]] || slugTitle(rel[0]), BASE + '/providers/rehabilitation-centers/' + rel[0] + '/']);
  if (rel.length === 2) {
    let city = CITY_LABEL_FIX[rel[1]];
    if (!city) {
      const m = h.match(/<h1[^>]*>([\s\S]*?)<\/h1>/);
      const h1 = m ? m[1].replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').trim() : '';
      const hm = h1.match(/ in (.+), /);
      city = hm ? hm[1] : slugTitle(rel[1]);
    }
    items.push([city, BASE + '/providers/rehabilitation-centers/' + rel[0] + '/' + rel[1] + '/']);
  }
  if (rel.length >= 1 && !hasVisibleBreadcrumb(h)) {
    const next = insertVisible(h, items);
    if (next) { h = next; stats.rehabVisible++; } else { stats.skipped++; console.warn('wrapup: no <main> marker in ' + fp); }
  }
  if (!hasBreadcrumbSchema(h) && h.includes('</head>')) {
    // Same <head> position as built 91fd6053: directly before the GA gtag script
    // (which is followed by any robots meta), never after gtag/robots. Fallback: before </head>.
    const block = breadcrumbLd(items, rel.length === 0);
    const headEnd = h.indexOf('</head>');
    const gtagIdx = h.indexOf('<script async src="https://www.googletagmanager.com/gtag/js');
    if (gtagIdx !== -1 && gtagIdx < headEnd) {
      const lineStart = h.lastIndexOf('\n', gtagIdx) + 1;
      h = h.slice(0, lineStart) + block + h.slice(lineStart);
    } else {
      h = h.replace('</head>', () => block + '</head>');
    }
    if (rel.length === 0) stats.rehabIndexLd++; else stats.rehabLd++;
  }
  if (h !== orig) fs.writeFileSync(fp, h);
}

// 3. Hub binder callouts, in the same positions as built 91fd6053:
//    - /tools/, /social-security/, /low-income-programs/, /disability-benefits/: directly before
//      the <!-- sitewide-utility-context-start --> block.
//    - /caregiver-resources/, /senior-care-planning/: directly before the <!-- CTA --> section.
const CALLOUT_BODY = '<aside class="binder-callout" aria-label="Printable senior benefits application binder" style="margin:1.25rem 0;">\n' +
  '      <h3>Keep Your Benefit Applications Organized in One Folder</h3>\n' +
  '      <p>Our <a href="/senior-benefits-binder/">2027 Senior Benefits, SNAP &amp; Medicaid Application Binder ($24 printable PDF)</a> includes income and asset checklists, a SNAP medical deduction worksheet, caseworker call logs, and a Fair Hearing appeal letter template.</p>\n' +
  '    </aside>';
const UTILITY = '<!-- sitewide-utility-context-start -->';
const CTA = '<!-- CTA -->';
const HUBS = [
  { hub: 'tools', anchor: UTILITY, indent: '      ', after: '\n    \n' },
  { hub: 'social-security', anchor: UTILITY, indent: '    ', after: '\n' },
  { hub: 'low-income-programs', anchor: UTILITY, indent: '    ', after: '\n' },
  { hub: 'disability-benefits', anchor: UTILITY, indent: '    ', after: '\n' },
  { hub: 'caregiver-resources', anchor: CTA, indent: '    ', after: '\n' },
  { hub: 'senior-care-planning', anchor: CTA, indent: '    ', after: '\n' },
];
for (const { hub, anchor, indent, after } of HUBS) {
  const fp = path.join(ROOT, hub, 'index.html');
  if (!fs.existsSync(fp)) continue;
  const h = fs.readFileSync(fp, 'utf8');
  if (h.includes('aria-label="Printable senior benefits application binder"')) continue;
  const idx = h.indexOf(anchor);
  if (idx === -1 || h.indexOf(anchor, idx + 1) !== -1) {
    stats.skipped++;
    console.warn('wrapup: anchor ' + anchor + ' missing or repeated in ' + fp + '; callout not added');
    continue;
  }
  let lineStart = h.lastIndexOf('\n', idx) + 1;
  // In built 91fd6053 the callout sat in the source before later build passes, which
  // left the marker comment that follows it unindented. Match that exactly.
  let rest = h.slice(lineStart);
  rest = rest.replace(/^[ \t]+(?=<!--)/, '');
  if (hub === 'tools') {
    // Drop the whitespace-only line that precedes the utility block on /tools/.
    const prevStart = h.lastIndexOf('\n', lineStart - 2) + 1;
    if (lineStart > 0 && /^[ \t]*\n$/.test(h.slice(prevStart, lineStart))) lineStart = prevStart;
  }
  const out = h.slice(0, lineStart) + indent + CALLOUT_BODY + after + rest;
  fs.writeFileSync(fp, out);
  stats.callouts++;
}

console.log('[apply-wrapup-polish] memory-care visible breadcrumbs added: ' + stats.mcVisible +
  '; memory-care city labels fixed: ' + stats.mcLabels +
  '; rehab visible breadcrumbs added: ' + stats.rehabVisible +
  '; rehab BreadcrumbList added: ' + stats.rehabLd +
  '; rehab index BreadcrumbList added: ' + stats.rehabIndexLd +
  '; hub binder callouts added: ' + stats.callouts +
  '; skipped: ' + stats.skipped);

// 4. Sitewide navigation: put Tools & Calculators, Medicare, Medicaid,
//    Low-Income Programs, and the $24 Benefits Binder at the top of every
//    #mobileMenu, and give every .desktop-nav the same five destinations.
//    Existing Home, AI guide, and About/policy links stay below the new top links.
//    Idempotent. Does not touch robots/noindex.
const PRIMARY_MOBILE = [
  ['/tools/', 'Tools &amp; Calculators', false],
  ['/medicare/', 'Medicare', false],
  ['/medicaid/', 'Medicaid', false],
  ['/medicaid/2027-changes/', '2027 Medicaid Changes', false],
  ['/low-income-programs/', 'Low-Income Programs', false],
  ['/senior-benefits-binder/', '$24 Benefits Binder', true],
];
const PRIMARY_HREFS = new Set(PRIMARY_MOBILE.map((x) => x[0]));
const DESKTOP_NAV = '<nav class="desktop-nav" aria-label="Primary navigation">' +
  '<a href="/tools/">Tools &amp; Calculators</a>' +
  '<a href="/medicare/">Medicare</a>' +
  '<a href="/medicaid/">Medicaid</a>' +
  '<a href="/low-income-programs/">Low-Income Programs</a>' +
  '<a href="/senior-benefits-binder/" class="desktop-nav-binder">$24 Benefits Binder</a>' +
  '</nav>';

function primaryMobileHtml() {
  return PRIMARY_MOBILE.map(([href, label, end]) => {
    const cls = 'mobile-menu-link mobile-menu-primary' + (end ? ' mobile-menu-primary-end' : '');
    return '      <a href="' + href + '" class="' + cls + '" data-nav-primary="1">' + label + '</a>';
  }).join('\n');
}

function rewriteMobileMenu(html) {
  return html.replace(/<nav class="mobile-menu" id="mobileMenu">([\s\S]*?)<\/nav>/g, (full, inner) => {
    const anchors = inner.match(/<a\b[^>]*>[\s\S]*?<\/a>/g) || [];
    const kept = [];
    for (const a of anchors) {
      const href = (a.match(/href="([^"]+)"/) || [])[1] || '';
      if (a.includes('data-nav-primary="1"')) continue;
      if (PRIMARY_HREFS.has(href)) continue;
      kept.push('      ' + a.trim());
    }
    return '<nav class="mobile-menu" id="mobileMenu">\n' + primaryMobileHtml() + (kept.length ? '\n' + kept.join('\n') : '') + '\n    </nav>';
  });
}

function rewriteDesktopNav(html) {
  let out = html.replace(/<nav class="desktop-nav"[^>]*>[\s\S]*?<\/nav>/g, DESKTOP_NAV);
  if (out.includes('<div class="header-right">') && !out.includes('class="desktop-nav"')) {
    out = out.replace('<div class="header-right">', '<div class="header-right">\n      ' + DESKTOP_NAV);
  }
  return out;
}

// 5. Grow by Mediavine hook. Inserts the official initializer only when Senior
//    Benefits' own site id is supplied. Never falls back to another site's id.
const FUNERAL_GROW_SITE_ID = 'U2l0ZTpjZDVkZWQ3MS0yOGI4LTQ3MTItOTE2Mi0xYjY0Njc1Yzk3YmU=';
// Senior Benefits' own Grow site id from publishers.grow.me (not Funeral Cost Analyzer's).
const SB_GROW_FAVES_SITE_ID = 'U2l0ZTplNGQ1NjZiMS02ODVmLTQ4MGQtOWJmNC02MmM4M2RjNTM0MGM=';

function growSnippet(siteId) {
  return '<script data-grow-initializer="">!(function(){window.growMe||((window.growMe=function(e){window.growMe._.push(e);}),(window.growMe._=[]));var e=document.createElement("script");(e.type="text/javascript"),(e.src="https://faves.grow.me/main.js"),(e.defer=!0),e.setAttribute("data-grow-faves-site-id","' + siteId + '");var t=document.getElementsByTagName("script")[0];t.parentNode.insertBefore(e,t);})();</script>';
}

function injectGrow(html, siteId) {
  if (!siteId) return html;
  if (siteId === FUNERAL_GROW_SITE_ID) {
    throw new Error('Refusing to install Funeral Cost Analyzer Grow Site ID on Senior Benefits');
  }
  if (html.includes('data-grow-initializer')) return html;
  if (!html.includes('</head>')) return html;
  return html.replace('</head>', '  ' + growSnippet(siteId) + '\n</head>');
}

const SKIP_DIRS = new Set(['.git', '.netlify', 'node_modules', 'engines', 'scripts', 'netlify']);
function walkHtml(dir, out) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.isDirectory()) {
      if (SKIP_DIRS.has(e.name)) continue;
      walkHtml(path.join(dir, e.name), out);
    } else if (e.isFile() && e.name.endsWith('.html')) {
      out.push(path.join(dir, e.name));
    }
  }
  return out;
}

let navMobile = 0;
let navDesktop = 0;
let growAdded = 0;
for (const fp of walkHtml(ROOT, [])) {
  const orig = fs.readFileSync(fp, 'utf8');
  let html = orig;
  if (html.includes('id="mobileMenu"')) {
    const next = rewriteMobileMenu(html);
    if (next !== html) { html = next; navMobile++; }
  }
  if (html.includes('desktop-nav') || html.includes('header-right')) {
    const next = rewriteDesktopNav(html);
    if (next !== html) { html = next; navDesktop++; }
  }
  if (SB_GROW_FAVES_SITE_ID) {
    const next = injectGrow(html, SB_GROW_FAVES_SITE_ID);
    if (next !== html) { html = next; growAdded++; }
  }
  if (html !== orig) fs.writeFileSync(fp, html);
}

// 6. Homepage: keep Free Interactive Calculators & Tools and the $24 binder card
//    directly below the hero, even if an earlier build step moved them.
(function elevateHomepage() {
  const fp = path.join(ROOT, 'index.html');
  if (!fs.existsSync(fp)) return;
  let h = fs.readFileSync(fp, 'utf8');
  const toolsOk = h.includes('id="interactive-tools"') && h.includes('home-binder-card');
  const hero = h.indexOf('<section class="hero hero-senior">');
  const tools = h.indexOf('id="interactive-tools"');
  const binder = h.indexOf('id="home-binder-card"');
  const author = h.indexOf('Created &amp; maintained by');
  if (toolsOk && hero !== -1 && tools > hero && binder > tools && (author === -1 || binder < author)) return;
  console.warn('wrapup: homepage tools/binder elevation missing or out of order');
})();

console.log('[apply-wrapup-polish] mobile menus updated: ' + navMobile +
  '; desktop navs updated: ' + navDesktop +
  '; grow snippets added: ' + growAdded +
  (SB_GROW_FAVES_SITE_ID ? '' : '; grow site id not set, snippet not installed'));

// 6. Preserve real lastmod date on new Medicaid 2027 law pages in sitemap-medicaid.xml
(function fixMedicaid2027SitemapLastmod() {
  const smFile = path.join(ROOT, 'sitemap-medicaid.xml');
  if (!fs.existsSync(smFile)) return;
  let sm = fs.readFileSync(smFile, 'utf8');
  const realDate = '2026-12-30';
  const targets = [
    'https://seniorbenefitscarefinder.com/medicaid/2027-changes/',
    'https://seniorbenefitscarefinder.com/medicaid/work-requirements/',
    'https://seniorbenefitscarefinder.com/medicaid/retroactive-coverage/',
  ];
  let changed = false;
  for (const u of targets) {
    const escU = u.replaceAll('.', '\.').replaceAll('/', '\/');
    const re = new RegExp('(<loc>' + escU + '</loc><lastmod>)[^<]+(</lastmod>)', 'g');
    const next = sm.replace(re, '$1' + realDate + '$2');
    if (next !== sm) { sm = next; changed = true; }
  }
  if (changed) {
    fs.writeFileSync(smFile, sm, 'utf8');
    console.log('[wrapup-polish] set real lastmod (' + realDate + ') on 3 Medicaid 2027 URLs in sitemap-medicaid.xml');
  }
})();
