'use strict';
/**
 * Wave 4 Provider Directory Enrichment:
 * Enriches all 756 CMS-backed provider pages (Nursing Homes, Home Health, Hospice:
 * 50 states + 202 cities each) with real Dec 2, 2026 CMS Care Compare tables,
 * direct factual answers, Dataset + ItemList JSON-LD, <=65 char Titles/H1s,
 * and client-side search/filter reading /data/cms/*.json.
 * Also adds the official Local Help office block to all 1,736 provider state/city pages
 * and rewrites /providers/index.html.
 *
 * Preserves <meta name="robots"> untouched on every page. Idempotent.
 */
const fs = require('fs');
const path = require('path');

const REPO_ROOT = path.resolve(__dirname, '..', '..');
const CMS_DIR = path.join(REPO_ROOT, 'data', 'cms');
const OFFICES_PATH = path.join(REPO_ROOT, 'data', 'offices', 'state-offices.json');
const PROVIDERS_DIR = path.join(REPO_ROOT, 'providers');

const officesData = JSON.parse(fs.readFileSync(OFFICES_PATH, 'utf8'));
const localOfficesData = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'data', 'offices', 'local-offices.json'), 'utf8'));
const alRegistriesData = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'data', 'offices', 'assisted-living-registries.json'), 'utf8'));
const AL_REG_BY_ABBR = Object.fromEntries((alRegistriesData.states || []).map((r) => [r.state_abbr, r]));
const AUDITED_LOCAL_BY_KEY = {};
for (const row of (localOfficesData.audited_local_offices || [])) {
  const k = `${row.state_slug}/${row.city_slug}`;
  if (!AUDITED_LOCAL_BY_KEY[k]) AUDITED_LOCAL_BY_KEY[k] = [];
  AUDITED_LOCAL_BY_KEY[k].push(row);
}
const METRO_AAAS_BY_ABBR = {};
for (const row of (localOfficesData.top_50_metro_aaas || [])) {
  if (!METRO_AAAS_BY_ABBR[row.state]) METRO_AAAS_BY_ABBR[row.state] = [];
  METRO_AAAS_BY_ABBR[row.state].push(row);
}
const cityMetroMap = JSON.parse(fs.readFileSync(path.join(CMS_DIR, 'city-metro-map.json'), 'utf8'));

const STATE_BY_SLUG = {};
for (const st of Object.values(officesData.states)) {
  STATE_BY_SLUG[st.slug] = st;
}

function escHtml(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function slugToTitle(slug) {
  const overrides = {
    'st-louis': 'St. Louis',
    'st-paul': 'St. Paul',
    'st-petersburg': 'St. Petersburg',
    'winston-salem': 'Winston-Salem',
    'coeur-dalene': "Coeur d'Alene",
    'port-st-lucie': 'Port St. Lucie',
    'cape-coral': 'Cape Coral',
    'mc-allen': 'McAllen',
    'mcallen': 'McAllen',
    'des-moines': 'Des Moines',
    'el-paso': 'El Paso',
    'las-vegas': 'Las Vegas',
    'los-angeles': 'Los Angeles',
    'san-antonio': 'San Antonio',
    'san-diego': 'San Diego',
    'san-francisco': 'San Francisco',
    'san-jose': 'San Jose',
    'santa-ana': 'Santa Ana',
    'santa-clarita': 'Santa Clarita',
    'santa-fe': 'Santa Fe',
    'santa-rosa': 'Santa Rosa',
    'fort-lauderdale': 'Fort Lauderdale',
    'fort-wayne': 'Fort Wayne',
    'fort-worth': 'Fort Worth',
    'corpus-christi': 'Corpus Christi',
    'baton-rouge': 'Baton Rouge',
    'boise-city': 'Boise',
    'sioux-falls': 'Sioux Falls',
    'grand-rapids': 'Grand Rapids',
    'new-orleans': 'New Orleans',
    'new-york': 'New York',
    'new-haven': 'New Haven',
    'virginia-beach': 'Virginia Beach',
    'colorado-springs': 'Colorado Springs',
    'kansas-city': 'Kansas City',
    'oklahoma-city': 'Oklahoma City',
    'salt-lake-city': 'Salt Lake City',
    'west-valley-city': 'West Valley City',
    'rancho-cucamonga': 'Rancho Cucamonga',
    'coral-springs': 'Coral Springs',
    'chula-vista': 'Chula Vista',
    'long-beach': 'Long Beach',
    'palm-bay': 'Palm Bay',
    'little-rock': 'Little Rock',
    'north-las-vegas': 'North Las Vegas',
    'overland-park': 'Overland Park',
    'cedar-rapids': 'Cedar Rapids',
    'charleston': 'Charleston',
    'jersey-city': 'Jersey City',
    'ann-arbor': 'Ann Arbor',
    'green-bay': 'Green Bay',
    'boca-raton': 'Boca Raton',
    'scottsdale': 'Scottsdale',
  };
  if (overrides[slug]) return overrides[slug];
  return slug
    .split('-')
    .map((w) => (w ? w.charAt(0).toUpperCase() + w.slice(1) : ''))
    .join(' ');
}

function normCity(s) {
  return String(s || '')
    .toLowerCase()
    .replace(/\bsaint\b/g, 'st')
    .replace(/[^a-z0-9]/g, '');
}

function starBadge(v) {
  if (v === null || v === undefined || v === '') return '<span class="cms-star cms-star-na">N/R</span>';
  const n = Math.round(Number(v));
  const cls = n >= 4 ? 'cms-star-5' : n === 3 ? 'cms-star-3' : 'cms-star-1';
  return `<span class="cms-star ${cls}">${escHtml(v)}&#9733;</span>`;
}

function fmtNum(n) {
  return Number(n || 0).toLocaleString('en-US');
}

function fmtUsd(n) {
  if (!n || Number(n) <= 0) return '$0';
  return '$' + Math.round(Number(n)).toLocaleString('en-US');
}

function makeTitle(prefix, place, suffix) {
  const full = `${prefix} in ${place}: ${suffix}`;
  if (full.length <= 65) return full;
  const shorter = `${prefix} in ${place} (2026 CMS)`;
  if (shorter.length <= 65) return shorter;
  return `${prefix} in ${place} (2026)`;
}

function buildLocalHelpSection(stOffice, citySlug, cityName) {
  const sn = stOffice.snap || {};
  const md = stOffice.medicaid || {};
  const ec = stOffice.eldercare || { name: 'Eldercare Locator', phone: '1-800-677-1116', website: 'https://eldercare.acl.gov/' };

  const auditedMatches = citySlug ? (AUDITED_LOCAL_BY_KEY[`${stOffice.slug}/${citySlug}`] || []) : [];
  const metroAaas = METRO_AAAS_BY_ABBR[stOffice.abbr] || [];
  let matchedMetroAaas = [];
  if (cityName) {
    const cn = cityName.toLowerCase();
    matchedMetroAaas = metroAaas.filter((m) =>
      (m.metro || '').toLowerCase().includes(cn) ||
      (m.counties_or_city_covered || '').toLowerCase().includes(cn)
    );
  } else {
    matchedMetroAaas = metroAaas.slice(0, 2);
  }

  let localCards = '';
  const seenNames = new Set();
  for (const lo of auditedMatches.slice(0, 2)) {
    const nm = (lo.name || '').trim();
    if (!nm || seenNames.has(nm.toLowerCase())) continue;
    seenNames.add(nm.toLowerCase());
    const href = lo.final_url || lo.website_url || '';
    localCards += `
        <div class="local-help-card">
          <h3>${escHtml(nm)} (${escHtml(lo.kind || 'Local Office')})</h3>
          ${lo.details ? `<p>${escHtml(lo.details)}</p>` : ''}
          ${lo.phones ? `<p><strong>Phone:</strong> ${escHtml(lo.phones)}</p>` : ''}
          ${href ? `<p><a href="${escHtml(href)}" target="_blank" rel="noopener noreferrer">Official office page &rarr;</a></p>` : ''}
        </div>`;
  }
  for (const ma of matchedMetroAaas.slice(0, 2)) {
    const nm = (ma.aaa_name || '').trim();
    if (!nm || seenNames.has(nm.toLowerCase())) continue;
    seenNames.add(nm.toLowerCase());
    const href = ma.final_url || ma.website_url || '';
    localCards += `
        <div class="local-help-card">
          <h3>${escHtml(nm)} (Area Agency on Aging)</h3>
          ${ma.counties_or_city_covered ? `<p><strong>Service Area:</strong> ${escHtml(ma.counties_or_city_covered)}</p>` : ''}
          ${ma.phone ? `<p><strong>Phone:</strong> ${escHtml(ma.phone)}</p>` : ''}
          ${href ? `<p><a href="${escHtml(href)}" target="_blank" rel="noopener noreferrer">Official AAA website &rarr;</a></p>` : ''}
        </div>`;
  }

  const placeLabel = cityName ? `${cityName}, ${stOffice.abbr}` : stOffice.state;
  const snapLinks = [];
  if (sn.website) snapLinks.push(`<a href="${escHtml(sn.website)}" target="_blank" rel="noopener noreferrer">Official SNAP page</a>`);
  if (sn.applyOnline && sn.applyOnline !== sn.website) snapLinks.push(`<a href="${escHtml(sn.applyOnline)}" target="_blank" rel="noopener noreferrer">Apply online</a>`);
  if (sn.localOfficeDirectory && sn.localOfficeDirectory !== sn.website) snapLinks.push(`<a href="${escHtml(sn.localOfficeDirectory)}" target="_blank" rel="noopener noreferrer">Local office directory</a>`);

  const medLinks = [];
  if (md.website) medLinks.push(`<a href="${escHtml(md.website)}" target="_blank" rel="noopener noreferrer">Official Medicaid site</a>`);
  if (md.contactsPage && md.contactsPage !== md.website) medLinks.push(`<a href="${escHtml(md.contactsPage)}" target="_blank" rel="noopener noreferrer">State contacts</a>`);
  if (md.enrollmentPage && md.enrollmentPage !== md.website && md.enrollmentPage !== md.contactsPage) medLinks.push(`<a href="${escHtml(md.enrollmentPage)}" target="_blank" rel="noopener noreferrer">How to apply</a>`);

  return `<!-- wave4-local-help-start -->
    <section class="content-section" id="local-help">
      <h2>Local Help &amp; Official Agencies in ${escHtml(placeLabel)}</h2>
      <p>Need help verifying Medicaid long-term care eligibility, applying for SNAP food assistance, or contacting your local Area Agency on Aging? Use these official government resources (free, no commercial referral fees):</p>
      <div class="local-help-grid">
        <div class="local-help-card">
          <h3>${escHtml(md.agency || stOffice.state + ' Medicaid')}</h3>
          ${md.phones ? `<p><strong>Phone:</strong> ${escHtml(md.phones)}</p>` : ''}
          ${medLinks.length ? `<p>${medLinks.join(' &middot; ')}</p>` : ''}
        </div>
        <div class="local-help-card">
          <h3>${escHtml(sn.program || stOffice.state + ' SNAP')}</h3>
          ${sn.phone ? `<p><strong>Phone:</strong> ${escHtml(sn.phone)}</p>` : ''}
          ${snapLinks.length ? `<p>${snapLinks.join(' &middot; ')}</p>` : ''}
        </div>
        <div class="local-help-card">
          <h3>${escHtml(ec.name)}</h3>
          <p><strong>Toll-Free Phone:</strong> ${escHtml(ec.phone)} (Monday&ndash;Friday, 9 a.m.&ndash;8 p.m. ET)</p>
          <p><a href="${escHtml(ec.website)}" target="_blank" rel="noopener noreferrer">Find your local Area Agency on Aging (AAA) &rarr;</a></p>
        </div>
        <div class="local-help-card">
          <h3>Independent Care Guidance</h3>
          <p>Compare free official options &mdash; including your State Long-Term Care Ombudsman and SHIP Medicare counselors &mdash; with zero spam or lead resale.</p>
          <p><a href="/care-matching/">See free official care-matching options &rarr;</a> &middot; <a href="/tools/benefits-screener/">Run Benefits Screener &rarr;</a></p>
        </div>${localCards}
      </div>
    </section>
<!-- wave4-local-help-end -->`;
}

function selectRepresentativeNhForState(facilities) {
  if (facilities.length <= 45) return { rows: facilities, groupedByMetro: false };
  // Group by metro (cbsa_title) or city, pick top 6 metros by facility count, take top 5 per metro
  const byMetro = new Map();
  for (const f of facilities) {
    const key = f.ct || f.c || 'Other';
    if (!byMetro.has(key)) byMetro.set(key, []);
    byMetro.get(key).push(f);
  }
  const topMetros = [...byMetro.entries()]
    .sort((a, b) => b[1].length - a[1].length)
    .slice(0, 8);
  const picked = [];
  const seen = new Set();
  for (const [, list] of topMetros) {
    for (const f of list.slice(0, 5)) {
      if (!seen.has(f.id)) {
        seen.add(f.id);
        picked.push(f);
      }
    }
  }
  return { rows: picked.slice(0, 40), groupedByMetro: true };
}

function renderNhRow(f) {
  const url = `https://www.medicare.gov/care-compare/details/nursing-home/${encodeURIComponent(f.id)}`;
  return `<tr><td><a href="${url}" target="_blank" rel="noopener noreferrer">${escHtml(f.n)}</a></td><td>${escHtml(f.c)}</td><td>${f.b || '&mdash;'}</td><td>${starBadge(f.o)}</td><td>${starBadge(f.hi)}</td><td>${starBadge(f.st)}</td><td>${starBadge(f.qm)}</td><td>${f.ab ? '<span class="cms-abuse-flag">Flagged</span>' : 'No'}</td><td>${f.mc ? 'Yes' : 'Medicare only'}</td><td>${f.d1 !== null && f.d1 !== undefined ? escHtml(f.d1) : '&mdash;'}</td><td>${fmtUsd(f.fn)}</td></tr>`;
}

function renderHhRow(a) {
  const url = `https://www.medicare.gov/care-compare/details/home-health/${encodeURIComponent(a.id)}`;
  return `<tr><td><a href="${url}" target="_blank" rel="noopener noreferrer">${escHtml(a.n)}</a></td><td>${escHtml(a.c)}</td><td>${starBadge(a.q)}</td><td>${a.nu ? 'Skilled Nursing' : 'See Care Compare'}</td><td>${escHtml(a.ow || '&mdash;')}</td><td>${escHtml(a.p || '&mdash;')}</td></tr>`;
}

function renderHospRow(h) {
  const url = `https://www.medicare.gov/care-compare/details/hospice/${encodeURIComponent(h.id)}`;
  return `<tr><td><a href="${url}" target="_blank" rel="noopener noreferrer">${escHtml(h.n)}</a></td><td>${escHtml(h.c)}</td><td>${escHtml(h.co || '&mdash;')}</td><td>${escHtml(h.ow || '&mdash;')}</td><td>${escHtml(h.p || '&mdash;')}</td></tr>`;
}

function buildJsonLd(datasetName, datasetDesc, canonicalUrl, itemListName, items, urlPrefix) {
  const dataset = {
    '@context': 'https://schema.org',
    '@type': 'Dataset',
    name: datasetName,
    description: datasetDesc,
    url: canonicalUrl,
    creator: {
      '@type': 'GovernmentOrganization',
      name: 'Centers for Medicare & Medicaid Services (CMS)',
      url: 'https://www.medicare.gov/care-compare/',
    },
    datePublished: '2026-12-02',
    dateModified: '2026-12-24',
    license: 'https://www.usa.gov/government-copyright',
    isAccessibleForFree: true,
  };
  const itemList = {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: itemListName,
    numberOfItems: items.length,
    itemListElement: items.slice(0, 25).map((item, idx) => ({
      '@type': 'ListItem',
      position: idx + 1,
      name: item.n,
      url: `${urlPrefix}${encodeURIComponent(item.id)}`,
    })),
  };
  return `<!-- wave4-jsonld-start -->
  <script type="application/ld+json">${JSON.stringify(dataset)}</script>
  <script type="application/ld+json">${JSON.stringify(itemList)}</script>
<!-- wave4-jsonld-end -->`;
}

function applyCommonTransforms(html, { newTitle, directAnswerHtml, directorySectionHtml, localHelpHtml, jsonLdHtml, addCmsScript, replaceNoDirText }) {
  let out = html;

  // Strip any previous Wave 4 injected blocks for idempotency
  out = out.replace(/<!-- wave4-jsonld-start -->[\s\S]*?<!-- wave4-jsonld-end -->\s*/g, '');
  out = out.replace(/<!-- wave4-cms-dir-start -->[\s\S]*?<!-- wave4-cms-dir-end -->\s*/g, '');
  out = out.replace(/<!-- wave4-local-help-start -->[\s\S]*?<!-- wave4-local-help-end -->\s*/g, '');
  out = out.replace(/<script src="\/assets\/cms-directory\.js" defer><\/script>\s*/g, '');

  if (newTitle) {
    const tEsc = escHtml(newTitle);
    out = out.replace(/<title>[^<]*<\/title>/, `<title>${tEsc}</title>`);
    out = out.replace(/(<meta property="og:title" content=")[^"]*(")/, `$1${tEsc}$2`);
    out = out.replace(/(<meta name="twitter:title" content=")[^"]*(")/, `$1${tEsc}$2`);
    out = out.replace(/<h1>[^<]*<\/h1>/, `<h1>${tEsc}</h1>`);
    // Update last BreadcrumbList name
    out = out.replace(
      /("@type":\s*"ListItem",\s*"position":\s*[45],\s*"name":\s*")How to Find [^"]+(")/,
      `$1${newTitle.replace(/"/g, '\\"')}$2`
    );
  }

  if (directAnswerHtml) {
    out = out.replace(
      /(<div class="intro-text">)[\s\S]*?(<\/div>)/,
      `$1\n        <p>${directAnswerHtml}</p>\n      $2`
    );
    out = out.replace(/Updated May 9, 2026/g, 'Updated Dec 24, 2026');
    out = out.replace(/Updated: May 9, 2026/g, 'Updated: Dec 24, 2026');
  }

  if (jsonLdHtml) {
    out = out.replace(/<\/head>/, `${jsonLdHtml}\n</head>`);
  }

  if (directorySectionHtml) {
    // Insert right after #overview section
    const overviewRe = /(<section class="content-section" id="overview">[\s\S]*?<\/section>)/;
    if (overviewRe.test(out)) {
      out = out.replace(overviewRe, `$1\n\n${directorySectionHtml}`);
    } else if (/<section class="content-section" id="find-real">/.test(out)) {
      out = out.replace(/(<section class="content-section" id="find-real">)/, `${directorySectionHtml}\n\n$1`);
    } else if (/<!-- wave4-local-help-start -->/.test(out)) {
      out = out.replace(/(<!-- wave4-local-help-start -->)/, `${directorySectionHtml}\n\n$1`);
    } else if (/<footer class="site-footer">/.test(out)) {
      out = out.replace(/(<footer class="site-footer">)/, `${directorySectionHtml}\n\n$1`);
    } else {
      out = out.replace(/<\/main>/, `${directorySectionHtml}\n</main>`);
    }
  }

  if (replaceNoDirText) {
    out = out.replace(
      /<p><em>We do not maintain a directory of individual facilities[\s\S]*?<\/em><\/p>/,
      `<p><em>The facility table above is generated directly from official CMS Care Compare data (released Dec 2, 2026). Because inspection reports, ownership, and ratings update monthly, always confirm current details on <a href="https://www.medicare.gov/care-compare/" target="_blank" rel="noopener noreferrer">Medicare.gov Care Compare</a>. Spot an error? <a href="/contact/">Report a correction</a>.</em></p>`
    );
  }

  if (localHelpHtml) {
    // Insert strictly BEFORE #faq so FAQ stays last
    if (/<section class="content-section" id="faq">/.test(out)) {
      out = out.replace(/(<section class="content-section" id="faq">)/, `${localHelpHtml}\n\n$1`);
    } else if (/<footer class="site-footer">/.test(out)) {
      out = out.replace(/(<footer class="site-footer">)/, `${localHelpHtml}\n\n$1`);
    }
  }

  if (addCmsScript) {
    out = out.replace(/<\/body>/, `  <script src="/assets/cms-directory.js" defer></script>\n</body>`);
  }

  return out;
}

function summarizeNh(list) {
  const rated = list.filter((f) => f.o !== null);
  const avg = rated.length ? (rated.reduce((s, f) => s + f.o, 0) / rated.length).toFixed(2) : 'N/R';
  return {
    count: list.length,
    beds: list.reduce((s, f) => s + (f.b || 0), 0),
    avgOverall: avg,
    fiveStar: list.filter((f) => f.o === 5).length,
    oneStar: list.filter((f) => f.o === 1).length,
    medicaid: list.filter((f) => f.mc === 1).length,
    abuseFlagged: list.filter((f) => f.ab === 1).length,
    totalFinesUsd: list.reduce((s, f) => s + (f.fn || 0), 0),
  };
}

function summarizeHh(list) {
  const rated = list.filter((a) => a.q !== null);
  const avg = rated.length ? (rated.reduce((s, a) => s + a.q, 0) / rated.length).toFixed(2) : 'N/R';
  return {
    count: list.length,
    avgQuality: avg,
    fiveStar: list.filter((a) => a.q === 5).length,
    fourPlus: list.filter((a) => a.q !== null && a.q >= 4).length,
    offersNursing: list.filter((a) => a.nu === 1).length,
  };
}

function processNursingHomes() {
  const baseDir = path.join(PROVIDERS_DIR, 'nursing-homes');
  let stateUpdated = 0, cityUpdated = 0;

  for (const stateSlug of fs.readdirSync(baseDir)) {
    const stateDir = path.join(baseDir, stateSlug);
    if (!fs.statSync(stateDir).isDirectory()) continue;
    const stOffice = STATE_BY_SLUG[stateSlug];
    if (!stOffice) continue;
    const cms = JSON.parse(fs.readFileSync(path.join(CMS_DIR, `nh-${stateSlug}.json`), 'utf8'));
    const s = cms.summary;

    // 1. State hub page
    const stateHtmlPath = path.join(stateDir, 'index.html');
    if (fs.existsSync(stateHtmlPath)) {
      const html = fs.readFileSync(stateHtmlPath, 'utf8');
      const newTitle = makeTitle('Nursing Homes', stOffice.state, 'CMS Ratings (2026)');
      const directAnswer = `<strong>${escHtml(stOffice.state)}</strong> has <strong>${fmtNum(s.count)}</strong> Medicare/Medicaid-certified nursing homes with <strong>${fmtNum(s.beds)}</strong> certified beds, an average overall CMS star rating of <strong>${s.avgOverall ?? 'N/R'}</strong>, <strong>${fmtNum(s.fiveStar)}</strong> 5-star facilities, and <strong>${fmtNum(s.oneStar)}</strong> 1-star facilities. Data from CMS Care Compare, released Dec 2, 2026 (processing date Nov 1, 2026).`;

      const { rows, groupedByMetro } = selectRepresentativeNhForState(cms.facilities);
      const tableCaption = groupedByMetro
        ? `Top-rated representative CMS-certified nursing homes across major ${stOffice.state} metro areas (showing ${rows.length} of ${fmtNum(s.count)} statewide; use search/filter above to browse all ${fmtNum(s.count)}). Data as of Dec 2, 2026 (CMS Care Compare).`
        : `CMS-certified nursing homes in ${stOffice.state} (${fmtNum(s.count)} facilities). Data as of Dec 2, 2026 (CMS Care Compare).`;

      const dirSection = `<!-- wave4-cms-dir-start -->
    <section class="content-section" id="cms-directory">
      <h2>CMS-Certified Nursing Homes in ${escHtml(stOffice.state)} (Dec 2, 2026 Data)</h2>
      <div class="cms-summary-grid">
        <div class="cms-stat-card"><span class="cms-stat-label">Certified Facilities</span><span class="cms-stat-value">${fmtNum(s.count)}</span></div>
        <div class="cms-stat-card"><span class="cms-stat-label">Certified Beds</span><span class="cms-stat-value">${fmtNum(s.beds)}</span></div>
        <div class="cms-stat-card"><span class="cms-stat-label">Avg. Overall Rating</span><span class="cms-stat-value">${s.avgOverall ?? 'N/R'} &#9733;</span></div>
        <div class="cms-stat-card"><span class="cms-stat-label">5-Star / 1-Star</span><span class="cms-stat-value">${fmtNum(s.fiveStar)} / ${fmtNum(s.oneStar)}</span></div>
      </div>
      <div class="cms-table-wrap">
        <table class="cms-table">
          <caption>${escHtml(stOffice.state)} Nursing Home Summary &mdash; CMS Care Compare (Released Dec 2, 2026)</caption>
          <thead><tr><th>Metric</th><th>${escHtml(stOffice.state)} Total</th><th>Notes</th></tr></thead>
          <tbody>
            <tr><td>Medicare/Medicaid-certified facilities</td><td>${fmtNum(s.count)}</td><td>${fmtNum(s.medicaidCertified)} accept Medicaid</td></tr>
            <tr><td>Total certified beds</td><td>${fmtNum(s.beds)}</td><td>Statewide licensed CMS beds</td></tr>
            <tr><td>CMS 5-star vs. 1-star overall</td><td>${fmtNum(s.fiveStar)} five-star / ${fmtNum(s.oneStar)} one-star</td><td>Average overall rating: ${s.avgOverall ?? 'N/R'}</td></tr>
            <tr><td>Abuse icon flagged / Federal fines</td><td>${fmtNum(s.abuseFlagged)} flagged / ${fmtUsd(s.totalFinesUsd)}</td><td>${fmtNum(s.withFines)} facilities with fines in cycle</td></tr>
          </tbody>
        </table>
      </div>
      <div class="cms-dir-widget" data-cms-type="nh" data-cms-src="/data/cms/nh-${stateSlug}.json" data-cms-scope="state">
        <div class="cms-filter-bar">
          <input type="search" class="cms-search-input" placeholder="Search all ${fmtNum(s.count)} ${escHtml(stOffice.state)} facilities by name, city, county, or ZIP..." aria-label="Search ${escHtml(stOffice.state)} nursing homes" />
          <select class="cms-star-select" aria-label="Minimum overall star rating">
            <option value="0">All star ratings</option>
            <option value="5">5 stars only</option>
            <option value="4">4+ stars</option>
            <option value="3">3+ stars</option>
          </select>
          <label class="cms-check"><input type="checkbox" class="cms-medicaid-check" /> Medicaid-certified</label>
        </div>
        <p class="cms-filter-status">Showing ${rows.length} of ${fmtNum(s.count)} ${escHtml(stOffice.state)} nursing homes. Type above to search or filter all ${fmtNum(s.count)} facilities.</p>
        <div class="cms-table-wrap">
          <table class="cms-table">
            <caption>${escHtml(tableCaption)}</caption>
            <thead><tr><th>Facility Name</th><th>City</th><th>Beds</th><th>Overall</th><th>Insp.</th><th>Staff</th><th>QM</th><th>Abuse</th><th>Medicaid</th><th>Cycle-1 Def.</th><th>Fines</th></tr></thead>
            <tbody>${rows.map(renderNhRow).join('')}</tbody>
          </table>
        </div>
        ${s.count > rows.length ? `<button type="button" class="cms-btn-more cms-load-all-btn">Browse more ${escHtml(stOffice.state)} facilities</button>` : ''}
      </div>
      <p class="cms-footnote">Source: CMS Care Compare Nursing Home Provider Information &amp; Health Deficiencies/Penalties (released Dec 2, 2026; processing date Nov 1, 2026). Click any facility name to view its live Medicare.gov Care Compare record. <a href="/sources-methodology/#cms-care-compare">Data methodology</a> &middot; <a href="/contact/">Report a correction</a>.</p>
    </section>
<!-- wave4-cms-dir-end -->`;

      const canonical = `https://seniorbenefitscarefinder.com/providers/nursing-homes/${stateSlug}/`;
      const jsonLd = buildJsonLd(
        `${stOffice.state} CMS-Certified Nursing Homes Dataset (Dec 2, 2026)`,
        `CMS Care Compare ratings, certified beds, staffing, deficiencies, and fines for ${s.count} nursing homes in ${stOffice.state}.`,
        canonical,
        `CMS-Certified Nursing Homes in ${stOffice.state}`,
        rows,
        'https://www.medicare.gov/care-compare/details/nursing-home/'
      );
      const localHelp = buildLocalHelpSection(stOffice, null, null);
      const updated = applyCommonTransforms(html, {
        newTitle,
        directAnswerHtml: directAnswer,
        directorySectionHtml: dirSection,
        localHelpHtml: localHelp,
        jsonLdHtml: jsonLd,
        addCmsScript: true,
        replaceNoDirText: true,
      });
      fs.writeFileSync(stateHtmlPath, updated);
      stateUpdated++;
    }

    // 2. City pages
    for (const citySlug of fs.readdirSync(stateDir)) {
      const cityDir = path.join(stateDir, citySlug);
      if (!fs.statSync(cityDir).isDirectory()) continue;
      const cityHtmlPath = path.join(cityDir, 'index.html');
      if (!fs.existsSync(cityHtmlPath)) continue;

      const html = fs.readFileSync(cityHtmlPath, 'utf8');
      const cityName = slugToTitle(citySlug);
      const cov = cityMetroMap[`${stateSlug}/${citySlug}`] || {};
      const targetNorm = normCity(cityName);

      const exactCity = cms.facilities.filter((f) => normCity(f.c) === targetNorm);
      const isMetroFallback = exactCity.length === 0;
      let displayList = exactCity;
      let scope = 'city';
      let metroLabel = cov.metro || '';
      if (isMetroFallback && cov.cbsaCode) {
        displayList = cms.facilities.filter((f) => f.cb === cov.cbsaCode);
        scope = 'metro';
      }
      if (!displayList.length) {
        displayList = cms.facilities;
        scope = 'state';
      }

      const cs = summarizeNh(displayList);
      const staticRows = displayList.slice(0, isMetroFallback ? 35 : 60);
      const newTitle = makeTitle('Nursing Homes', `${cityName}, ${stOffice.abbr}`, 'CMS Ratings (2026)');

      const directAnswer = isMetroFallback
        ? `CMS Care Compare lists <strong>0</strong> certified nursing homes within <strong>${escHtml(cityName)}</strong> city limits. The surrounding <strong>${escHtml(metroLabel || stOffice.state)} metro area</strong> has <strong>${fmtNum(cs.count)}</strong> certified nursing homes with <strong>${fmtNum(cs.beds)}</strong> certified beds (average overall rating <strong>${cs.avgOverall}</strong>, <strong>${fmtNum(cs.fiveStar)}</strong> five-star and <strong>${fmtNum(cs.oneStar)}</strong> one-star), shown below strictly as metro-area facilities. Data from CMS Care Compare, released Dec 2, 2026.`
        : `<strong>${escHtml(cityName)}, ${stOffice.abbr}</strong> has <strong>${fmtNum(cs.count)}</strong> CMS-certified nursing homes with <strong>${fmtNum(cs.beds)}</strong> certified beds, an average overall CMS star rating of <strong>${cs.avgOverall}</strong>, <strong>${fmtNum(cs.fiveStar)}</strong> 5-star facilities, and <strong>${fmtNum(cs.oneStar)}</strong> 1-star facilities. Data from CMS Care Compare, released Dec 2, 2026.`;

      const heading = isMetroFallback
        ? `Metro-Area Nursing Homes Serving ${cityName}, ${stOffice.abbr} (${metroLabel || stOffice.state} Metro)`
        : `CMS-Certified Nursing Homes in ${cityName}, ${stOffice.abbr} (Dec 2, 2026 Data)`;

      const metroBanner = isMetroFallback
        ? `<div class="cms-metro-banner"><strong>Metro-Area Listing Note:</strong> CMS Care Compare lists 0 certified nursing homes inside ${escHtml(cityName)} city limits. The table below shows certified facilities in the surrounding <strong>${escHtml(metroLabel || stOffice.state)} metro area</strong> (${fmtNum(cs.count)} facilities) rather than in-city facilities.</div>`
        : '';

      const tableCaption = isMetroFallback
        ? `Metro-area CMS-certified nursing homes in the ${metroLabel || stOffice.state} metro area serving ${cityName}, ${stOffice.abbr} (showing ${staticRows.length} of ${fmtNum(cs.count)}). Data as of Dec 2, 2026 (CMS Care Compare).`
        : `CMS-certified nursing homes in ${cityName}, ${stOffice.abbr} (showing ${staticRows.length} of ${fmtNum(cs.count)}). Data as of Dec 2, 2026 (CMS Care Compare).`;

      const dirSection = `<!-- wave4-cms-dir-start -->
    <section class="content-section" id="cms-directory">
      <h2>${escHtml(heading)}</h2>
      ${metroBanner}
      <div class="cms-summary-grid">
        <div class="cms-stat-card"><span class="cms-stat-label">${isMetroFallback ? 'Metro Facilities' : 'City Facilities'}</span><span class="cms-stat-value">${fmtNum(cs.count)}</span></div>
        <div class="cms-stat-card"><span class="cms-stat-label">Certified Beds</span><span class="cms-stat-value">${fmtNum(cs.beds)}</span></div>
        <div class="cms-stat-card"><span class="cms-stat-label">Avg. Overall Rating</span><span class="cms-stat-value">${cs.avgOverall} &#9733;</span></div>
        <div class="cms-stat-card"><span class="cms-stat-label">5-Star / 1-Star</span><span class="cms-stat-value">${fmtNum(cs.fiveStar)} / ${fmtNum(cs.oneStar)}</span></div>
      </div>
      <div class="cms-dir-widget" data-cms-type="nh" data-cms-src="/data/cms/nh-${stateSlug}.json" data-cms-scope="${scope}" data-cms-city="${escHtml(cityName)}" data-cms-cbsa="${escHtml(cov.cbsaCode || '')}">
        <div class="cms-filter-bar">
          <input type="search" class="cms-search-input" placeholder="Filter by facility name, city, or ZIP..." aria-label="Filter nursing homes near ${escHtml(cityName)}" />
          <select class="cms-star-select" aria-label="Minimum overall star rating">
            <option value="0">All star ratings</option>
            <option value="5">5 stars only</option>
            <option value="4">4+ stars</option>
            <option value="3">3+ stars</option>
          </select>
          <label class="cms-check"><input type="checkbox" class="cms-medicaid-check" /> Medicaid-certified</label>
        </div>
        <p class="cms-filter-status">Showing ${staticRows.length} of ${fmtNum(cs.count)} ${isMetroFallback ? 'metro-area' : cityName} nursing homes.</p>
        <div class="cms-table-wrap">
          <table class="cms-table">
            <caption>${escHtml(tableCaption)}</caption>
            <thead><tr><th>Facility Name</th><th>City</th><th>Beds</th><th>Overall</th><th>Insp.</th><th>Staff</th><th>QM</th><th>Abuse</th><th>Medicaid</th><th>Cycle-1 Def.</th><th>Fines</th></tr></thead>
            <tbody>${staticRows.map(renderNhRow).join('')}</tbody>
          </table>
        </div>
        ${cs.count > staticRows.length ? `<button type="button" class="cms-btn-more cms-load-all-btn">Show more facilities</button>` : ''}
      </div>
      <p class="cms-footnote">Source: CMS Care Compare (released Dec 2, 2026; processing date Nov 1, 2026). <a href="/providers/nursing-homes/${stateSlug}/">View all ${fmtNum(s.count)} ${escHtml(stOffice.state)} nursing homes</a> &middot; <a href="/sources-methodology/#cms-care-compare">Methodology</a> &middot; <a href="/contact/">Report a correction</a>.</p>
    </section>
<!-- wave4-cms-dir-end -->`;

      const canonical = `https://seniorbenefitscarefinder.com/providers/nursing-homes/${stateSlug}/${citySlug}/`;
      const jsonLd = buildJsonLd(
        `${cityName}, ${stOffice.abbr} Nursing Homes CMS Dataset (Dec 2, 2026)`,
        `CMS Care Compare ratings and inspection records for ${isMetroFallback ? (metroLabel + ' metro area serving ') : ''}${cityName}, ${stOffice.abbr}.`,
        canonical,
        heading,
        staticRows,
        'https://www.medicare.gov/care-compare/details/nursing-home/'
      );
      const localHelp = buildLocalHelpSection(stOffice, citySlug, cityName);
      const updated = applyCommonTransforms(html, {
        newTitle,
        directAnswerHtml: directAnswer,
        directorySectionHtml: dirSection,
        localHelpHtml: localHelp,
        jsonLdHtml: jsonLd,
        addCmsScript: true,
        replaceNoDirText: true,
      });
      fs.writeFileSync(cityHtmlPath, updated);
      cityUpdated++;
    }
  }
  return { stateUpdated, cityUpdated };
}

function processHomeHealth() {
  const baseDir = path.join(PROVIDERS_DIR, 'home-health-agencies');
  let stateUpdated = 0, cityUpdated = 0;

  for (const stateSlug of fs.readdirSync(baseDir)) {
    const stateDir = path.join(baseDir, stateSlug);
    if (!fs.statSync(stateDir).isDirectory()) continue;
    const stOffice = STATE_BY_SLUG[stateSlug];
    if (!stOffice) continue;
    const cms = JSON.parse(fs.readFileSync(path.join(CMS_DIR, `hh-${stateSlug}.json`), 'utf8'));
    const s = cms.summary;

    const stateHtmlPath = path.join(stateDir, 'index.html');
    if (fs.existsSync(stateHtmlPath)) {
      const html = fs.readFileSync(stateHtmlPath, 'utf8');
      const newTitle = makeTitle('Home Health Agencies', stOffice.state, 'CMS Ratings (2026)');
      const directAnswer = `<strong>${escHtml(stOffice.state)}</strong> has <strong>${fmtNum(s.count)}</strong> Medicare-certified home health agencies (average CMS quality rating <strong>${s.avgQuality ?? 'N/R'}</strong> stars; <strong>${fmtNum(s.fiveStar)}</strong> 5-star agencies; <strong>${fmtNum(s.offersNursing)}</strong> offering skilled nursing). Data from CMS Care Compare, released Dec 2, 2026.`;
      const rows = cms.agencies.slice(0, 40);
      const dirSection = `<!-- wave4-cms-dir-start -->
    <section class="content-section" id="cms-directory">
      <h2>CMS-Certified Home Health Agencies in ${escHtml(stOffice.state)} (Dec 2, 2026 Data)</h2>
      <div class="cms-summary-grid">
        <div class="cms-stat-card"><span class="cms-stat-label">Certified Agencies</span><span class="cms-stat-value">${fmtNum(s.count)}</span></div>
        <div class="cms-stat-card"><span class="cms-stat-label">Avg. Quality Rating</span><span class="cms-stat-value">${s.avgQuality ?? 'N/R'} &#9733;</span></div>
        <div class="cms-stat-card"><span class="cms-stat-label">5-Star Agencies</span><span class="cms-stat-value">${fmtNum(s.fiveStar)}</span></div>
        <div class="cms-stat-card"><span class="cms-stat-label">Skilled Nursing</span><span class="cms-stat-value">${fmtNum(s.offersNursing)}</span></div>
      </div>
      <div class="cms-dir-widget" data-cms-type="hh" data-cms-src="/data/cms/hh-${stateSlug}.json" data-cms-scope="state">
        <div class="cms-filter-bar">
          <input type="search" class="cms-search-input" placeholder="Search all ${fmtNum(s.count)} ${escHtml(stOffice.state)} home health agencies by name, city, or ZIP..." aria-label="Search ${escHtml(stOffice.state)} home health agencies" />
          <select class="cms-star-select" aria-label="Minimum quality star rating">
            <option value="0">All quality ratings</option>
            <option value="5">5 stars only</option>
            <option value="4">4+ stars</option>
            <option value="3">3+ stars</option>
          </select>
        </div>
        <p class="cms-filter-status">Showing ${rows.length} of ${fmtNum(s.count)} ${escHtml(stOffice.state)} agencies. Type above to filter all ${fmtNum(s.count)}.</p>
        <div class="cms-table-wrap">
          <table class="cms-table">
            <caption>Top-rated CMS-certified home health agencies in ${escHtml(stOffice.state)} (showing ${rows.length} of ${fmtNum(s.count)}). Data as of Dec 2, 2026 (CMS Care Compare).</caption>
            <thead><tr><th>Agency Name</th><th>City</th><th>Quality &#9733;</th><th>Services</th><th>Ownership</th><th>Phone</th></tr></thead>
            <tbody>${rows.map(renderHhRow).join('')}</tbody>
          </table>
        </div>
        ${s.count > rows.length ? `<button type="button" class="cms-btn-more cms-load-all-btn">Browse more ${escHtml(stOffice.state)} agencies</button>` : ''}
      </div>
      <p class="cms-footnote">Source: CMS Care Compare Home Health Services (released Dec 2, 2026). Click any agency to view full patient survey scores on Medicare.gov Care Compare. <a href="/sources-methodology/#cms-care-compare">Methodology</a> &middot; <a href="/contact/">Report a correction</a>.</p>
    </section>
<!-- wave4-cms-dir-end -->`;

      const canonical = `https://seniorbenefitscarefinder.com/providers/home-health-agencies/${stateSlug}/`;
      const jsonLd = buildJsonLd(
        `${stOffice.state} CMS-Certified Home Health Agencies Dataset (Dec 2, 2026)`,
        `CMS Care Compare quality ratings and skilled nursing services for ${s.count} home health agencies in ${stOffice.state}.`,
        canonical,
        `CMS-Certified Home Health Agencies in ${stOffice.state}`,
        rows,
        'https://www.medicare.gov/care-compare/details/home-health/'
      );
      const localHelp = buildLocalHelpSection(stOffice, null, null);
      fs.writeFileSync(stateHtmlPath, applyCommonTransforms(html, {
        newTitle,
        directAnswerHtml: directAnswer,
        directorySectionHtml: dirSection,
        localHelpHtml: localHelp,
        jsonLdHtml: jsonLd,
        addCmsScript: true,
        replaceNoDirText: true,
      }));
      stateUpdated++;
    }

    for (const citySlug of fs.readdirSync(stateDir)) {
      const cityDir = path.join(stateDir, citySlug);
      if (!fs.statSync(cityDir).isDirectory()) continue;
      const cityHtmlPath = path.join(cityDir, 'index.html');
      if (!fs.existsSync(cityHtmlPath)) continue;

      const html = fs.readFileSync(cityHtmlPath, 'utf8');
      const cityName = slugToTitle(citySlug);
      const exact = cms.agencies.filter((a) => normCity(a.c) === normCity(cityName));
      const isFallback = exact.length === 0;
      const list = isFallback ? cms.agencies : exact;
      const cs = summarizeHh(list);
      const rows = list.slice(0, isFallback ? 30 : 50);
      const newTitle = makeTitle('Home Health Agencies', `${cityName}, ${stOffice.abbr}`, 'CMS Ratings (2026)');

      const directAnswer = isFallback
        ? `CMS Care Compare lists <strong>0</strong> Medicare-certified home health agencies headquartered inside <strong>${escHtml(cityName)}</strong> city limits; agencies in nearby ${escHtml(stOffice.state)} cities serve the area (<strong>${fmtNum(s.count)}</strong> certified agencies statewide, average quality rating <strong>${s.avgQuality ?? 'N/R'}</strong> stars). Data from CMS Care Compare, released Dec 2, 2026.`
        : `<strong>${escHtml(cityName)}, ${stOffice.abbr}</strong> has <strong>${fmtNum(cs.count)}</strong> CMS-certified home health agencies (average quality rating <strong>${cs.avgQuality}</strong> stars; <strong>${fmtNum(cs.fiveStar)}</strong> 5-star; <strong>${fmtNum(cs.offersNursing)}</strong> offering skilled nursing). Data from CMS Care Compare, released Dec 2, 2026.`;

      const heading = isFallback
        ? `${stOffice.state} Home Health Agencies Serving the ${cityName}, ${stOffice.abbr} Area`
        : `CMS-Certified Home Health Agencies in ${cityName}, ${stOffice.abbr} (Dec 2, 2026 Data)`;

      const banner = isFallback
        ? `<div class="cms-metro-banner"><strong>Service-Area Note:</strong> Home health agencies travel to patients&rsquo; homes across county lines. CMS lists 0 agencies with a ${escHtml(cityName)} street address, so top-rated ${escHtml(stOffice.state)} agencies are shown below; confirm ZIP coverage on Medicare.gov Care Compare.</div>`
        : '';

      const dirSection = `<!-- wave4-cms-dir-start -->
    <section class="content-section" id="cms-directory">
      <h2>${escHtml(heading)}</h2>
      ${banner}
      <div class="cms-summary-grid">
        <div class="cms-stat-card"><span class="cms-stat-label">${isFallback ? stOffice.state + ' Agencies' : 'City Agencies'}</span><span class="cms-stat-value">${fmtNum(cs.count)}</span></div>
        <div class="cms-stat-card"><span class="cms-stat-label">Avg. Quality Rating</span><span class="cms-stat-value">${cs.avgQuality} &#9733;</span></div>
        <div class="cms-stat-card"><span class="cms-stat-label">5-Star Agencies</span><span class="cms-stat-value">${fmtNum(cs.fiveStar)}</span></div>
        <div class="cms-stat-card"><span class="cms-stat-label">Skilled Nursing</span><span class="cms-stat-value">${fmtNum(cs.offersNursing)}</span></div>
      </div>
      <div class="cms-dir-widget" data-cms-type="hh" data-cms-src="/data/cms/hh-${stateSlug}.json" data-cms-scope="${isFallback ? 'state' : 'city'}" data-cms-city="${escHtml(cityName)}">
        <div class="cms-filter-bar">
          <input type="search" class="cms-search-input" placeholder="Filter by agency name, city, or ZIP..." aria-label="Filter home health agencies" />
          <select class="cms-star-select" aria-label="Minimum quality star rating">
            <option value="0">All quality ratings</option>
            <option value="5">5 stars only</option>
            <option value="4">4+ stars</option>
            <option value="3">3+ stars</option>
          </select>
        </div>
        <p class="cms-filter-status">Showing ${rows.length} of ${fmtNum(cs.count)} ${isFallback ? stOffice.state : cityName} agencies.</p>
        <div class="cms-table-wrap">
          <table class="cms-table">
            <caption>${escHtml(heading)} (showing ${rows.length} of ${fmtNum(cs.count)}). Data as of Dec 2, 2026 (CMS Care Compare).</caption>
            <thead><tr><th>Agency Name</th><th>City</th><th>Quality &#9733;</th><th>Services</th><th>Ownership</th><th>Phone</th></tr></thead>
            <tbody>${rows.map(renderHhRow).join('')}</tbody>
          </table>
        </div>
        ${cs.count > rows.length ? `<button type="button" class="cms-btn-more cms-load-all-btn">Show more agencies</button>` : ''}
      </div>
      <p class="cms-footnote">Source: CMS Care Compare (released Dec 2, 2026). <a href="/providers/home-health-agencies/${stateSlug}/">View all ${fmtNum(s.count)} ${escHtml(stOffice.state)} home health agencies</a> &middot; <a href="/contact/">Report a correction</a>.</p>
    </section>
<!-- wave4-cms-dir-end -->`;

      const canonical = `https://seniorbenefitscarefinder.com/providers/home-health-agencies/${stateSlug}/${citySlug}/`;
      const jsonLd = buildJsonLd(
        `${cityName}, ${stOffice.abbr} Home Health Agencies CMS Dataset (Dec 2, 2026)`,
        `CMS Care Compare home health agencies and quality ratings for ${cityName}, ${stOffice.abbr}.`,
        canonical,
        heading,
        rows,
        'https://www.medicare.gov/care-compare/details/home-health/'
      );
      const localHelp = buildLocalHelpSection(stOffice, citySlug, cityName);
      fs.writeFileSync(cityHtmlPath, applyCommonTransforms(html, {
        newTitle,
        directAnswerHtml: directAnswer,
        directorySectionHtml: dirSection,
        localHelpHtml: localHelp,
        jsonLdHtml: jsonLd,
        addCmsScript: true,
        replaceNoDirText: true,
      }));
      cityUpdated++;
    }
  }
  return { stateUpdated, cityUpdated };
}

function processHospice() {
  const baseDir = path.join(PROVIDERS_DIR, 'hospice-providers');
  let stateUpdated = 0, cityUpdated = 0;

  for (const stateSlug of fs.readdirSync(baseDir)) {
    const stateDir = path.join(baseDir, stateSlug);
    if (!fs.statSync(stateDir).isDirectory()) continue;
    const stOffice = STATE_BY_SLUG[stateSlug];
    if (!stOffice) continue;
    const cms = JSON.parse(fs.readFileSync(path.join(CMS_DIR, `hospice-${stateSlug}.json`), 'utf8'));
    const s = cms.summary;

    const stateHtmlPath = path.join(stateDir, 'index.html');
    if (fs.existsSync(stateHtmlPath)) {
      const html = fs.readFileSync(stateHtmlPath, 'utf8');
      const newTitle = makeTitle('Hospice Providers', stOffice.state, 'CMS Directory (2026)');
      const directAnswer = `<strong>${escHtml(stOffice.state)}</strong> has <strong>${fmtNum(s.count)}</strong> Medicare-certified hospice providers (<strong>${fmtNum(s.nonProfit)}</strong> non-profit, <strong>${fmtNum(s.forProfit)}</strong> for-profit, <strong>${fmtNum(s.government)}</strong> government). Data from CMS Care Compare, released Dec 2, 2026.`;
      const rows = cms.providers.slice(0, 40);
      const dirSection = `<!-- wave4-cms-dir-start -->
    <section class="content-section" id="cms-directory">
      <h2>CMS-Certified Hospice Providers in ${escHtml(stOffice.state)} (Dec 2, 2026 Data)</h2>
      <div class="cms-summary-grid">
        <div class="cms-stat-card"><span class="cms-stat-label">Certified Hospices</span><span class="cms-stat-value">${fmtNum(s.count)}</span></div>
        <div class="cms-stat-card"><span class="cms-stat-label">Non-Profit</span><span class="cms-stat-value">${fmtNum(s.nonProfit)}</span></div>
        <div class="cms-stat-card"><span class="cms-stat-label">For-Profit</span><span class="cms-stat-value">${fmtNum(s.forProfit)}</span></div>
        <div class="cms-stat-card"><span class="cms-stat-label">Government</span><span class="cms-stat-value">${fmtNum(s.government)}</span></div>
      </div>
      <div class="cms-dir-widget" data-cms-type="hospice" data-cms-src="/data/cms/hospice-${stateSlug}.json" data-cms-scope="state">
        <div class="cms-filter-bar">
          <input type="search" class="cms-search-input" placeholder="Search all ${fmtNum(s.count)} ${escHtml(stOffice.state)} hospices by name, city, county, or ZIP..." aria-label="Search ${escHtml(stOffice.state)} hospice providers" />
        </div>
        <p class="cms-filter-status">Showing ${rows.length} of ${fmtNum(s.count)} ${escHtml(stOffice.state)} hospice providers. Type above to search all ${fmtNum(s.count)}.</p>
        <div class="cms-table-wrap">
          <table class="cms-table">
            <caption>CMS-certified hospice providers in ${escHtml(stOffice.state)} (showing ${rows.length} of ${fmtNum(s.count)}). Data as of Dec 2, 2026 (CMS Care Compare).</caption>
            <thead><tr><th>Hospice Provider</th><th>City</th><th>County</th><th>Ownership</th><th>Phone</th></tr></thead>
            <tbody>${rows.map(renderHospRow).join('')}</tbody>
          </table>
        </div>
        ${s.count > rows.length ? `<button type="button" class="cms-btn-more cms-load-all-btn">Browse more ${escHtml(stOffice.state)} hospices</button>` : ''}
      </div>
      <p class="cms-footnote">Source: CMS Care Compare Hospice General Information (released Dec 2, 2026). Click any provider to view family survey scores on Medicare.gov Care Compare. <a href="/sources-methodology/#cms-care-compare">Methodology</a> &middot; <a href="/contact/">Report a correction</a>.</p>
    </section>
<!-- wave4-cms-dir-end -->`;

      const canonical = `https://seniorbenefitscarefinder.com/providers/hospice-providers/${stateSlug}/`;
      const jsonLd = buildJsonLd(
        `${stOffice.state} CMS-Certified Hospice Providers Dataset (Dec 2, 2026)`,
        `CMS Care Compare directory of ${s.count} Medicare-certified hospice providers in ${stOffice.state}.`,
        canonical,
        `CMS-Certified Hospice Providers in ${stOffice.state}`,
        rows,
        'https://www.medicare.gov/care-compare/details/hospice/'
      );
      const localHelp = buildLocalHelpSection(stOffice, null, null);
      fs.writeFileSync(stateHtmlPath, applyCommonTransforms(html, {
        newTitle,
        directAnswerHtml: directAnswer,
        directorySectionHtml: dirSection,
        localHelpHtml: localHelp,
        jsonLdHtml: jsonLd,
        addCmsScript: true,
        replaceNoDirText: true,
      }));
      stateUpdated++;
    }

    for (const citySlug of fs.readdirSync(stateDir)) {
      const cityDir = path.join(stateDir, citySlug);
      if (!fs.statSync(cityDir).isDirectory()) continue;
      const cityHtmlPath = path.join(cityDir, 'index.html');
      if (!fs.existsSync(cityHtmlPath)) continue;

      const html = fs.readFileSync(cityHtmlPath, 'utf8');
      const cityName = slugToTitle(citySlug);
      const exact = cms.providers.filter((h) => normCity(h.c) === normCity(cityName));
      const isFallback = exact.length === 0;
      const list = isFallback ? cms.providers : exact;
      const nonProfit = list.filter((h) => h.ow === 'Non-Profit').length;
      const forProfit = list.filter((h) => h.ow === 'For-Profit').length;
      const rows = list.slice(0, isFallback ? 30 : 50);
      const newTitle = makeTitle('Hospice Providers', `${cityName}, ${stOffice.abbr}`, 'CMS Directory (2026)');

      const directAnswer = isFallback
        ? `CMS Care Compare lists <strong>0</strong> Medicare-certified hospice offices inside <strong>${escHtml(cityName)}</strong> city limits; regional hospices across ${escHtml(stOffice.state)} serve surrounding counties (<strong>${fmtNum(s.count)}</strong> certified hospices statewide). Data from CMS Care Compare, released Dec 2, 2026.`
        : `<strong>${escHtml(cityName)}, ${stOffice.abbr}</strong> has <strong>${fmtNum(list.length)}</strong> CMS-certified hospice providers (<strong>${fmtNum(nonProfit)}</strong> non-profit, <strong>${fmtNum(forProfit)}</strong> for-profit). Data from CMS Care Compare, released Dec 2, 2026.`;

      const heading = isFallback
        ? `${stOffice.state} Hospice Providers Serving the ${cityName}, ${stOffice.abbr} Area`
        : `CMS-Certified Hospice Providers in ${cityName}, ${stOffice.abbr} (Dec 2, 2026 Data)`;

      const banner = isFallback
        ? `<div class="cms-metro-banner"><strong>Service-Area Note:</strong> Hospice teams deliver care at home and in local facilities across multi-county regions. CMS lists 0 hospice offices with a ${escHtml(cityName)} street address, so ${escHtml(stOffice.state)} hospices are shown below; confirm county service area on Medicare.gov Care Compare.</div>`
        : '';

      const dirSection = `<!-- wave4-cms-dir-start -->
    <section class="content-section" id="cms-directory">
      <h2>${escHtml(heading)}</h2>
      ${banner}
      <div class="cms-summary-grid">
        <div class="cms-stat-card"><span class="cms-stat-label">${isFallback ? stOffice.state + ' Hospices' : 'City Hospices'}</span><span class="cms-stat-value">${fmtNum(list.length)}</span></div>
        <div class="cms-stat-card"><span class="cms-stat-label">Non-Profit</span><span class="cms-stat-value">${fmtNum(nonProfit)}</span></div>
        <div class="cms-stat-card"><span class="cms-stat-label">For-Profit</span><span class="cms-stat-value">${fmtNum(forProfit)}</span></div>
        <div class="cms-stat-card"><span class="cms-stat-label">Data Release</span><span class="cms-stat-value">Dec 2, 2026</span></div>
      </div>
      <div class="cms-dir-widget" data-cms-type="hospice" data-cms-src="/data/cms/hospice-${stateSlug}.json" data-cms-scope="${isFallback ? 'state' : 'city'}" data-cms-city="${escHtml(cityName)}">
        <div class="cms-filter-bar">
          <input type="search" class="cms-search-input" placeholder="Filter by hospice name, city, county, or ZIP..." aria-label="Filter hospice providers" />
        </div>
        <p class="cms-filter-status">Showing ${rows.length} of ${fmtNum(list.length)} ${isFallback ? stOffice.state : cityName} hospice providers.</p>
        <div class="cms-table-wrap">
          <table class="cms-table">
            <caption>${escHtml(heading)} (showing ${rows.length} of ${fmtNum(list.length)}). Data as of Dec 2, 2026 (CMS Care Compare).</caption>
            <thead><tr><th>Hospice Provider</th><th>City</th><th>County</th><th>Ownership</th><th>Phone</th></tr></thead>
            <tbody>${rows.map(renderHospRow).join('')}</tbody>
          </table>
        </div>
        ${list.length > rows.length ? `<button type="button" class="cms-btn-more cms-load-all-btn">Show more hospices</button>` : ''}
      </div>
      <p class="cms-footnote">Source: CMS Care Compare (released Dec 2, 2026). <a href="/providers/hospice-providers/${stateSlug}/">View all ${fmtNum(s.count)} ${escHtml(stOffice.state)} hospices</a> &middot; <a href="/contact/">Report a correction</a>.</p>
    </section>
<!-- wave4-cms-dir-end -->`;

      const canonical = `https://seniorbenefitscarefinder.com/providers/hospice-providers/${stateSlug}/${citySlug}/`;
      const jsonLd = buildJsonLd(
        `${cityName}, ${stOffice.abbr} Hospice Providers CMS Dataset (Dec 2, 2026)`,
        `CMS Care Compare hospice providers serving ${cityName}, ${stOffice.abbr}.`,
        canonical,
        heading,
        rows,
        'https://www.medicare.gov/care-compare/details/hospice/'
      );
      const localHelp = buildLocalHelpSection(stOffice, citySlug, cityName);
      fs.writeFileSync(cityHtmlPath, applyCommonTransforms(html, {
        newTitle,
        directAnswerHtml: directAnswer,
        directorySectionHtml: dirSection,
        localHelpHtml: localHelp,
        jsonLdHtml: jsonLd,
        addCmsScript: true,
        replaceNoDirText: true,
      }));
      cityUpdated++;
    }
  }
  return { stateUpdated, cityUpdated };
}

function buildStateInspectionSection(stOffice, cityName) {
  const reg = AL_REG_BY_ABBR[stOffice.abbr];
  if (!reg) return '';
  const inspUrl = reg.inspection_final_url || reg.inspection_lookup_url || '';
  const ombUrl = reg.ombudsman_final_url || reg.ombudsman_url || '';
  const placeLabel = cityName ? `${cityName}, ${stOffice.abbr}` : stOffice.state;
  return `<!-- wave4-cms-dir-start -->
    <section class="content-section" id="state-inspection-lookup">
      <h2>Official ${escHtml(stOffice.state)} Licensing &amp; Inspection Lookup + Long-Term Care Ombudsman</h2>
      <p>The federal government (CMS) does <strong>not</strong> license or publish a national inspection directory for assisted living or standalone memory care communities. In ${escHtml(placeLabel)}, licensing, complaint investigations, and deficiency reports are maintained by <strong>${escHtml(reg.licensing_agency)}</strong>.</p>
      <div class="cms-table-wrap">
        <table class="cms-table">
          <caption>Verified ${escHtml(stOffice.state)} official assisted-living &amp; memory-care oversight contacts (verified Dec 24, 2026)</caption>
          <thead><tr><th>Official Resource</th><th>Agency / Program</th><th>Phone</th><th>Official Link</th></tr></thead>
          <tbody>
            <tr>
              <td><strong>State Licensing &amp; Inspection Lookup</strong></td>
              <td>${escHtml(reg.licensing_agency)}</td>
              <td>See state portal</td>
              <td>${inspUrl ? `<a href="${escHtml(inspUrl)}" target="_blank" rel="noopener noreferrer">Search ${escHtml(stOffice.state)} inspection records &rarr;</a>` : '&mdash;'}</td>
            </tr>
            <tr>
              <td><strong>Long-Term Care Ombudsman</strong></td>
              <td>${escHtml(reg.ombudsman_program_name)}</td>
              <td>${escHtml(reg.ombudsman_phone || 'See website')}</td>
              <td>${ombUrl ? `<a href="${escHtml(ombUrl)}" target="_blank" rel="noopener noreferrer">Contact State Ombudsman &rarr;</a>` : '&mdash;'}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p class="cms-footnote">Plain official links only &mdash; no paywalls, no lead brokers, no referral fees. Before touring any community in ${escHtml(placeLabel)}, read the actual deficiency statements from the last two state inspections and keep the Ombudsman number handy for resident-rights questions.</p>
    </section>
<!-- wave4-cms-dir-end -->`;
}

function processOtherProviderTypes() {
  const types = [
    'assisted-living-facilities',
    'memory-care-facilities',
    'adult-day-care',
    'rehabilitation-centers',
  ];
  let updated = 0, alMcRegistries = 0;
  for (const type of types) {
    const baseDir = path.join(PROVIDERS_DIR, type);
    if (!fs.existsSync(baseDir)) continue;
    const isAlOrMc = type === 'assisted-living-facilities' || type === 'memory-care-facilities';
    for (const stateSlug of fs.readdirSync(baseDir)) {
      const stateDir = path.join(baseDir, stateSlug);
      if (!fs.statSync(stateDir).isDirectory()) continue;
      const stOffice = STATE_BY_SLUG[stateSlug];
      if (!stOffice) continue;

      const stateHtmlPath = path.join(stateDir, 'index.html');
      if (fs.existsSync(stateHtmlPath)) {
        const html = fs.readFileSync(stateHtmlPath, 'utf8');
        const localHelp = buildLocalHelpSection(stOffice, null, null);
        const inspHtml = isAlOrMc ? buildStateInspectionSection(stOffice, null) : '';
        fs.writeFileSync(stateHtmlPath, applyCommonTransforms(html, { directorySectionHtml: inspHtml, localHelpHtml: localHelp }));
        updated++;
        if (isAlOrMc) alMcRegistries++;
      }

      for (const citySlug of fs.readdirSync(stateDir)) {
        const cityDir = path.join(stateDir, citySlug);
        if (!fs.statSync(cityDir).isDirectory()) continue;
        const cityHtmlPath = path.join(cityDir, 'index.html');
        if (!fs.existsSync(cityHtmlPath)) continue;
        const html = fs.readFileSync(cityHtmlPath, 'utf8');
        const cityName = slugToTitle(citySlug);
        const localHelp = buildLocalHelpSection(stOffice, citySlug, cityName);
        const inspHtml = isAlOrMc ? buildStateInspectionSection(stOffice, cityName) : '';
        fs.writeFileSync(cityHtmlPath, applyCommonTransforms(html, { directorySectionHtml: inspHtml, localHelpHtml: localHelp }));
        updated++;
        if (isAlOrMc) alMcRegistries++;
      }
    }
  }
  return { updated, alMcRegistries };
}

function updateProvidersHub() {
  const hubPath = path.join(PROVIDERS_DIR, 'index.html');
  if (!fs.existsSync(hubPath)) return;
  let html = fs.readFileSync(hubPath, 'utf8');

  html = html.replace(
    /<title>[^<]*<\/title>/,
    '<title>Senior Care Provider Directory: CMS Ratings &amp; State Lookups (2026)</title>'
  );
  html = html.replace(
    /(<meta name="description" content=")[^"]*(")/,
    '$1Compare 14,681 CMS-certified nursing homes, 12,409 home health agencies, and 6,470 hospices, plus official state assisted-living inspection lookups across all 50 states and D.C.$2'
  );
  html = html.replace(
    /<h1>[^<]*<\/h1>/,
    '<h1>Senior Care Provider Directory (2026)</h1>'
  );
  html = html.replace(
    /(<div class="intro-text">)[\s\S]*?(<\/div>)/,
    `$1
        <p><strong>Direct Answer:</strong> You can compare <strong>14,681 Medicare- and Medicaid-certified nursing homes</strong>, <strong>12,409 certified home health agencies</strong>, and <strong>6,470 certified hospice providers</strong> directly in our live CMS-backed directories (Dec 2, 2026 release), and look up official state licensing and inspection records for assisted living and memory care across all <strong>50 states and Washington, D.C.</strong></p>
        <p>Choosing care for a parent or spouse usually happens under time pressure &mdash; after a hospital discharge, a fall, or a sudden change in memory. Marketing brochures all sound the same. Public inspection records do not. We built this hub around two rules: show real federal inspection data wherever CMS publishes it, and link straight to the state agency that actually walks the halls when CMS does not.</p>
      $2`
  );
  html = html.replace(/Updated: March 2026/g, 'Updated: Dec 24, 2026');

  html = html.replace(
    /<a class="cluster-card" href="\/providers\/nursing-homes\/">\s*<h3>[^<]*<\/h3>\s*<p>[^<]*<\/p>\s*<\/a>/,
    '<a class="cluster-card" href="/providers/nursing-homes/"><h3>Nursing Homes (14,681 CMS Facilities)</h3><p>Live CMS star ratings, certified beds, health inspection deficiencies &amp; federal fines by state and city</p></a>'
  );
  html = html.replace(
    /<a class="cluster-card" href="\/providers\/home-health-agencies\/">\s*<h3>[^<]*<\/h3>\s*<p>[^<]*<\/p>\s*<\/a>/,
    '<a class="cluster-card" href="/providers/home-health-agencies/"><h3>Home Health Agencies (12,409 CMS Agencies)</h3><p>Medicare-certified agencies, CMS quality of patient care stars &amp; skilled nursing services</p></a>'
  );
  html = html.replace(
    /<a class="cluster-card" href="\/providers\/hospice-providers\/">\s*<h3>[^<]*<\/h3>\s*<p>[^<]*<\/p>\s*<\/a>/,
    '<a class="cluster-card" href="/providers/hospice-providers/"><h3>Hospice Providers (6,470 CMS Hospices)</h3><p>Medicare-certified hospice providers by state, county &amp; ownership type</p></a>'
  );

  html = html.replace(/<!-- wave4-hub-note-start -->[\s\S]*?<!-- wave4-hub-note-end -->\s*/g, '');
  const hubNote = `<!-- wave4-hub-note-start -->
    <section class="content-section">
      <h2>What CMS Inspects vs. What Your State Inspects</h2>
      <p>The federal government does <strong>not</strong> license or inspect assisted living facilities or standalone memory care residences. Knowing which agency holds the inspection file saves hours of dead-end phone calls.</p>
      <div class="cms-table-wrap">
        <table class="cms-table">
          <caption>Federal CMS Care Compare directories vs. state-level inspection registries</caption>
          <thead><tr><th>Care Type</th><th>Who Regulates &amp; Inspects</th><th>What You Can Check Here</th><th>Primary Official Source</th></tr></thead>
          <tbody>
            <tr><td><strong>Nursing Homes (Skilled Nursing)</strong></td><td>Federal (CMS) + State Survey Agency</td><td>Live directory of <strong>14,681 facilities</strong>: overall 1&ndash;5 star ratings, health inspection stars, staffing stars, quality measures, certified beds, deficiencies, fines, and abuse flags</td><td><a href="https://www.medicare.gov/care-compare/" target="_blank" rel="noopener noreferrer">Medicare.gov Care Compare</a> / <a href="https://data.cms.gov/provider-data/" target="_blank" rel="noopener noreferrer">CMS Provider Data</a></td></tr>
            <tr><td><strong>Home Health Agencies</strong></td><td>Federal (CMS) + State Survey Agency</td><td>Live directory of <strong>12,409 agencies</strong>: quality of patient care stars, ownership, and skilled nursing services</td><td><a href="https://www.medicare.gov/care-compare/" target="_blank" rel="noopener noreferrer">Medicare.gov Care Compare</a></td></tr>
            <tr><td><strong>Hospice Providers</strong></td><td>Federal (CMS) + State Survey Agency</td><td>Live directory of <strong>6,470 providers</strong>: county coverage, ownership type, and direct Care Compare records</td><td><a href="https://www.medicare.gov/care-compare/" target="_blank" rel="noopener noreferrer">Medicare.gov Care Compare</a></td></tr>
            <tr><td><strong>Assisted Living &amp; Memory Care</strong></td><td><strong>State Licensing Agency Only</strong> (no federal CMS directory)</td><td>Direct links to all <strong>50 states + D.C.</strong> official <code>.gov</code> inspection lookup portals plus State Long-Term Care Ombudsman phone numbers</td><td>State Health / Human Services <code>.gov</code> portals &amp; <a href="https://eldercare.acl.gov/" target="_blank" rel="noopener noreferrer">ACL Eldercare Locator</a></td></tr>
            <tr><td><strong>Adult Day Care &amp; Rehab</strong></td><td>State Licensing Agency (plus CMS for inpatient rehab)</td><td>State-by-state evaluation checklists, payment options, and local Area Agency on Aging contacts</td><td><a href="https://eldercare.acl.gov/" target="_blank" rel="noopener noreferrer">ACL Eldercare Locator</a> (1-800-677-1116)</td></tr>
          </tbody>
        </table>
      </div>
    </section>

    <section class="content-section">
      <h2>Four Steps Before You Tour Any Facility</h2>
      <ol>
        <li><strong>Pull the last two inspection reports first.</strong> For nursing homes, check health inspection stars and Cycle 1 deficiencies before looking at the lobby. For assisted living, open your state&rsquo;s <code>.gov</code> lookup and read the actual deficiency statements, not just whether a license is &ldquo;active.&rdquo;</li>
        <li><strong>Separate Medicare coverage from long-term custodial care.</strong> Original Medicare pays for short-term skilled nursing after a qualifying hospital stay and for intermittent home health or hospice. It does <strong>not</strong> pay for ongoing room and board in assisted living or long-term nursing home custodial care.</li>
        <li><strong>Call your local Area Agency on Aging (AAA) before signing a contract.</strong> AAAs are public or nonprofit agencies funded under the Older Americans Act. They explain state Medicaid waivers, caregiver respite grants, and local options for free &mdash; call the <a href="https://eldercare.acl.gov/" target="_blank" rel="noopener noreferrer">Eldercare Locator</a> at <strong>1-800-677-1116</strong> to reach yours.</li>
        <li><strong>Keep the State Long-Term Care Ombudsman number in your phone.</strong> Every state and D.C. funds an independent Ombudsman program that investigates resident complaints, explains resident rights, and helps families resolve care or discharge disputes at no cost.</li>
      </ol>
      <p>Need free, unbiased help narrowing down local care options with <strong>zero lead resale and zero spam calls</strong>? Visit our <a href="/care-matching/">Ethical Care Matching &amp; Free Official Help</a> page, run our <a href="/tools/benefits-screener/">Benefits &amp; Local Office Screener</a>, or review our <a href="/sources-methodology/#cms-care-compare">CMS Data Methodology</a>.</p>
    </section>

    <section class="content-section">
      <h2>Primary Government Sources</h2>
      <ul>
        <li><strong>Centers for Medicare &amp; Medicaid Services (CMS) Care Compare:</strong> <a href="https://www.medicare.gov/care-compare/" target="_blank" rel="noopener noreferrer">medicare.gov/care-compare</a> and <a href="https://data.cms.gov/provider-data/" target="_blank" rel="noopener noreferrer">data.cms.gov/provider-data</a></li>
        <li><strong>Administration for Community Living (ACL) &mdash; Eldercare Locator:</strong> <a href="https://eldercare.acl.gov/" target="_blank" rel="noopener noreferrer">eldercare.acl.gov</a> | Toll-Free: <strong>1-800-677-1116</strong></li>
        <li><strong>National Long-Term Care Ombudsman Resource Center (ACL-funded):</strong> <a href="https://ltcombudsman.org/" target="_blank" rel="noopener noreferrer">ltcombudsman.org</a></li>
      </ul>
    </section>
<!-- wave4-hub-note-end -->`;

  if (/<section class="content-section" id="faq">/.test(html)) {
    html = html.replace(/(<section class="content-section" id="faq">)/, `${hubNote}\n\n$1`);
  } else if (/<section class="faq-section">/.test(html)) {
    html = html.replace(/(<section class="faq-section">)/, `${hubNote}\n\n$1`);
  } else {
    html = html.replace(/(<footer class="site-footer">)/, `${hubNote}\n\n$1`);
  }

  fs.writeFileSync(hubPath, html);
}

function main() {
  const nh = processNursingHomes();
  const hh = processHomeHealth();
  const hosp = processHospice();
  const other = processOtherProviderTypes();
  updateProvidersHub();
  console.log(`[wave4/apply-wave4-providers] Updated: NH=(${nh.stateUpdated} states, ${nh.cityUpdated} cities), HH=(${hh.stateUpdated} states, ${hh.cityUpdated} cities), Hospice=(${hosp.stateUpdated} states, ${hosp.cityUpdated} cities), Other local-help=${other.updated} (AL+MC inspection lookups=${other.alMcRegistries}), /providers/ hub=1`);
}

main();

// Normalize USDA host to fns.usda.gov on every page this script writes (verified local office rows may carry the redirect target host).
(function normalizeUsdaHost() {
  let fixed = 0;
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.name.endsWith('.html')) {
        const h = fs.readFileSync(p, 'utf8');
        if (h.includes('fna.usda.gov')) { fs.writeFileSync(p, h.replace(/fna\.usda\.gov/g, 'fns.usda.gov')); fixed++; }
      }
    }
  };
  walk(PROVIDERS_DIR);
  if (fixed) console.log('[wave4/apply-wave4-providers] Normalized fna.usda.gov -> fns.usda.gov on ' + fixed + ' provider pages');
})();
