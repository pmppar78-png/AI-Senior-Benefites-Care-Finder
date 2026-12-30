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
const localNarratives = require(path.join(__dirname, '..', '..', 'engines', 'lib', 'local-narratives.js'));

const REPO_ROOT = path.resolve(__dirname, '..', '..');
const CMS_DIR = path.join(REPO_ROOT, 'data', 'cms');
const OFFICES_PATH = path.join(REPO_ROOT, 'data', 'offices', 'state-offices.json');
const PROVIDERS_DIR = path.join(REPO_ROOT, 'providers');

const officesData = JSON.parse(fs.readFileSync(OFFICES_PATH, 'utf8'));
const localOfficesData = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'data', 'offices', 'local-offices.json'), 'utf8'));
const alRegistriesData = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'data', 'offices', 'assisted-living-registries.json'), 'utf8'));
const medicaidLocalData = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'data', 'offices', 'medicaid-local-offices.json'), 'utf8'));
const MED_AGENCY_BY_ABBR = Object.fromEntries((medicaidLocalData.state_medicaid_agencies || []).map((r) => [r.state_abbr, r]));
const MED_METRO_BY_ABBR = {};
for (const row of (medicaidLocalData.top_50_metro_medicaid_offices || [])) { (MED_METRO_BY_ABBR[row.state_abbr] = MED_METRO_BY_ABBR[row.state_abbr] || []).push(row); }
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
const hospiceCahpsData = fs.existsSync(path.join(CMS_DIR, 'hospice-cahps.json')) ? JSON.parse(fs.readFileSync(path.join(CMS_DIR, 'hospice-cahps.json'), 'utf8')) : { measures: {}, national: {}, states: {} };
const sourced2026Path = path.join(REPO_ROOT, 'engines', 'data', 'sources', 'senior-benefits-sourced-2026.json');
const sourced2026 = fs.existsSync(sourced2026Path) ? JSON.parse(fs.readFileSync(sourced2026Path, 'utf8')) : { states: {}, cities: {} };

const STATE_BY_SLUG = {};
for (const st of Object.values(officesData.states)) {
  STATE_BY_SLUG[st.slug] = st;
}

const displayPlaceName = require('../../engines/lib/place-location').formatPlaceName;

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
  if (slug === 'washington-dc') return 'Washington';
  const cleaned = String(slug || '').replace(/-(al|ak|az|ar|ca|co|ct|de|dc|fl|ga|hi|id|il|in|ia|ks|ky|la|me|md|ma|mi|mn|ms|mo|mt|ne|nv|nh|nj|nm|ny|nc|nd|oh|ok|or|pa|ri|sc|sd|tn|tx|ut|vt|va|wa|wv|wi|wy)$/i, '');
  return cleaned
    .split('-')
    .map((w, i, arr) => (w === 'st' && i < arr.length - 1 ? 'St.' : (w ? w.charAt(0).toUpperCase() + w.slice(1) : '')))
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
          ${lo.details ? `<div class="cms-card-meta" style="margin:0.35rem 0;">${escHtml(lo.details)}</div>` : ''}
          ${lo.phones ? `<div class="cms-card-meta" style="margin:0.35rem 0;"><strong>Phone:</strong> ${escHtml(lo.phones)}</div>` : ''}
          ${href ? `<div class="cms-card-meta" style="margin:0.35rem 0;"><a href="${escHtml(href)}" target="_blank" rel="noopener noreferrer">Official office page &rarr;</a></div>` : ''}
        </div>`;
  }
  if (citySlug === 'st-petersburg' && stOffice.abbr === 'FL') {
    matchedMetroAaas = [];
    localCards += `
        <div class="local-help-card">
          <h3>Area Agency on Aging of Pasco-Pinellas</h3>
          <div class="cms-card-meta" style="margin:0.35rem 0;"><strong>Service Area:</strong> Pinellas County</div>
          <div class="cms-card-meta" style="margin:0.35rem 0;"><strong>Phone:</strong> Call the Eldercare Locator at 1-800-677-1116 to find the Area Agency on Aging of Pasco-Pinellas.</div>
          <div class="cms-card-meta" style="margin:0.35rem 0;"><a href="https://eldercare.acl.gov/" target="_blank" rel="noopener noreferrer">Eldercare Locator &rarr;</a></div>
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
          ${ma.counties_or_city_covered ? `<div class="cms-card-meta" style="margin:0.35rem 0;"><strong>Service Area:</strong> ${escHtml(ma.counties_or_city_covered)}</div>` : ''}
          ${ma.phone ? `<div class="cms-card-meta" style="margin:0.35rem 0;"><strong>Phone:</strong> ${escHtml(ma.phone)}</div>` : ''}
          ${href ? `<div class="cms-card-meta" style="margin:0.35rem 0;"><a href="${escHtml(href)}" target="_blank" rel="noopener noreferrer">Official AAA website &rarr;</a></div>` : ''}
        </div>`;
  }

  // Verified local Medicaid offices (data/offices/medicaid-local-offices.json)
  const medMetros = MED_METRO_BY_ABBR[stOffice.abbr] || [];
  let medMatches = [];
  if (citySlug) {
    const cn = (cityName || '').toLowerCase();
    medMatches = medMetros.filter((m) => m.city_slug === citySlug || (cn && ((m.metro || '').toLowerCase().includes(cn) || (m.county_or_city || '').toLowerCase().includes(cn))));
  } else {
    medMatches = medMetros.slice(0, 2);
  }
  if (citySlug === 'st-petersburg' && stOffice.abbr === 'FL') {
    medMatches = [];
  }
  for (const mm of medMatches.slice(0, 2)) {
    const nm = (mm.office_name || '').trim();
    if (!nm || seenNames.has('med:' + nm.toLowerCase())) continue;
    seenNames.add('med:' + nm.toLowerCase());
    localCards += `
        <div class="local-help-card medicaid-local-office">
          <h3>${escHtml(nm)} (Medicaid Office)</h3>
          ${mm.county_or_city ? `<div class="cms-card-meta" style="margin:0.35rem 0;"><strong>Serves:</strong> ${escHtml(mm.county_or_city)}</div>` : ''}
          ${mm.phone ? `<div class="cms-card-meta" style="margin:0.35rem 0;"><strong>Phone:</strong> ${escHtml(mm.phone)}</div>` : ''}
          ${mm.website_url ? `<div class="cms-card-meta" style="margin:0.35rem 0;"><a href="${escHtml(mm.website_url)}" target="_blank" rel="noopener noreferrer">Official Medicaid office page &rarr;</a></div>` : ''}
        </div>`;
  }
  if (!citySlug || medMatches.length === 0) {
    const ag = MED_AGENCY_BY_ABBR[stOffice.abbr];
    if (ag && ag.office_locator_url) {
      const agPlace = cityName ? `${cityName}, ${stOffice.abbr}` : stOffice.state;
      localCards += `
        <div class="local-help-card medicaid-local-office">
          <h3>${escHtml(ag.agency_name || ag.program_name)} (Medicaid Office Locator)</h3>
          <div class="cms-card-meta" style="margin:0.35rem 0;"><strong>Find a local office:</strong> ${escHtml(ag.office_locator_note || 'Official office directory')} serving ${escHtml(agPlace)}</div>
          ${ag.phone ? `<div class="cms-card-meta" style="margin:0.35rem 0;"><strong>Phone:</strong> ${escHtml(ag.phone)}</div>` : ''}
          <div class="cms-card-meta" style="margin:0.35rem 0;"><a href="${escHtml(ag.office_locator_url)}" target="_blank" rel="noopener noreferrer">${escHtml(stOffice.state)} Medicaid office directory &rarr;</a>${ag.application_portal_url && ag.application_portal_url !== ag.office_locator_url ? ` &middot; <a href="${escHtml(ag.application_portal_url)}" target="_blank" rel="noopener noreferrer">Apply for Medicaid</a>` : ''}</div>
        </div>`;
    }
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
      <div class="cms-note" style="margin-bottom:0.85rem;">Official Medicaid, SNAP, and Area Agency on Aging resources for ${escHtml(placeLabel)} (free, no commercial referral fees):</div>
      <div class="local-help-grid">
        <div class="local-help-card">
          <h3>${escHtml(md.agency || stOffice.state + ' Medicaid')}</h3>
          ${md.phones ? `<div class="cms-card-meta" style="margin:0.35rem 0;"><strong>Phone:</strong> ${escHtml(md.phones)}</div>` : ''}
          ${medLinks.length ? `<div class="cms-card-meta" style="margin:0.35rem 0;">${medLinks.join(' &middot; ')}</div>` : ''}
        </div>
        ${(sn.phone || snapLinks.length) ? `<div class="local-help-card">
          <h3>${escHtml(sn.program || stOffice.state + ' SNAP')}</h3>
          ${sn.phone ? `<div class="cms-card-meta" style="margin:0.35rem 0;"><strong>Phone:</strong> ${escHtml(sn.phone)}</div>` : ''}
          ${snapLinks.length ? `<div class="cms-card-meta" style="margin:0.35rem 0;">${snapLinks.join(' &middot; ')}</div>` : ''}
        </div>` : ''}
        <div class="local-help-card">
          <h3>${escHtml(ec.name)}</h3>
          <div class="cms-card-meta" style="margin:0.35rem 0;"><strong>Toll-Free Phone:</strong> ${escHtml(ec.phone)} (Monday&ndash;Friday, 9 a.m.&ndash;8 p.m. ET)</div>
          <div class="cms-card-meta" style="margin:0.35rem 0;"><a href="${escHtml(ec.website)}" target="_blank" rel="noopener noreferrer">Find your local Area Agency on Aging (AAA) &rarr;</a></div>
        </div>
        <div class="local-help-card">
          <h3>Independent Care Guidance</h3>
          <div class="cms-card-meta" style="margin:0.35rem 0;">Compare free official options &mdash; including your State Long-Term Care Ombudsman and SHIP Medicare counselors &mdash; with zero spam or lead resale.</div>
          <div class="cms-card-meta" style="margin:0.35rem 0;"><a href="/care-matching/">See free official care-matching options &rarr;</a> &middot; <a href="/tools/benefits-screener/">Run Benefits Screener &rarr;</a></div>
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
  return `<tr><td><a href="${url}" target="_blank" rel="noopener noreferrer">${escHtml(displayPlaceName(f.n))}</a></td><td>${escHtml(displayPlaceName(f.c))}</td><td>${f.b || '&mdash;'}</td><td>${starBadge(f.o)}</td><td>${starBadge(f.hi)}</td><td>${starBadge(f.st)}</td><td>${starBadge(f.qm)}</td><td>${f.ab ? '<span class="cms-abuse-flag">Flagged</span>' : 'No'}</td><td>${f.mc ? 'Yes' : 'Medicare only'}</td><td>${f.d1 !== null && f.d1 !== undefined ? escHtml(f.d1) : '&mdash;'}</td><td>${fmtUsd(f.fn)}</td></tr>`;
}

function renderHhRow(a) {
  const url = `https://www.medicare.gov/care-compare/details/home-health/${encodeURIComponent(a.id)}`;
  return `<tr><td><a href="${url}" target="_blank" rel="noopener noreferrer">${escHtml(displayPlaceName(a.n))}</a></td><td>${escHtml(displayPlaceName(a.c))}</td><td>${starBadge(a.q)}</td><td>${a.nu ? 'Skilled Nursing' : 'See Care Compare'}</td><td>${escHtml(a.ow || '&mdash;')}</td><td>${escHtml(a.p || '&mdash;')}</td></tr>`;
}

function renderHospRow(h) {
  const url = `https://www.medicare.gov/care-compare/details/hospice/${encodeURIComponent(h.id)}`;
  return `<tr><td><a href="${url}" target="_blank" rel="noopener noreferrer">${escHtml(displayPlaceName(h.n))}</a></td><td>${escHtml(displayPlaceName(h.c))}</td><td>${escHtml(displayPlaceName(h.co) || '&mdash;')}</td><td>${escHtml(h.ow || '&mdash;')}</td><td>${escHtml(h.p || '&mdash;')}</td></tr>`;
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
      name: displayPlaceName(item.n),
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
  out = out.replace(/<!-- wave4-jsonld-start -->[\s\S]*?<!-- wave4-jsonld-end -->\s*/g, '');
  out = out.replace(/<!-- wave4-cms-dir-start -->[\s\S]*?<!-- wave4-cms-dir-end -->\s*/g, '');
  out = out.replace(/<!-- wave4-local-help-start -->[\s\S]*?<!-- wave4-local-help-end -->\s*/g, '');
  out = out.replace(/<script src="\/assets\/cms-directory\.js" defer><\/script>\s*/g, '');
  out = out.replace(/Updated:?\s*(?:May 9|November 15|Dec 24),\s*2026/g, (m) => m.includes(':') ? 'Updated: December 24, 2026' : 'Updated December 24, 2026');
  out = out.replace(/\ba assisted\b/gi, (m) => m[0] === 'A' ? 'An assisted' : 'an assisted');
  out = out.replace(/\bfacilitie\b/gi, (m) => m[0] === 'F' ? 'Facility' : 'facility');
  if (newTitle) {
    const tEsc = escHtml(newTitle);
    const shortCrumb = newTitle.replace(/:\s*CMS (?:Ratings|Directory) \(2026\)$/, '');
    const shortCrumbEsc = escHtml(shortCrumb);
    out = out.replace(/<title>[^<]*<\/title>/, () => '<title>' + tEsc + '</title>');
    out = out.replace(/(<meta property="og:title" content=")[^"]*(")/, (_, m1, m2) => m1 + tEsc + m2);
    out = out.replace(/(<meta name="twitter:title" content=")[^"]*(")/, (_, m1, m2) => m1 + tEsc + m2);
    out = out.replace(/<h1>[^<]*<\/h1>/, () => '<h1>' + tEsc + '</h1>');
    out = out.replace(/("@type":\s*"ListItem",\s*"position":\s*[45],\s*"name":\s*")How to Find [^"]+(")/g, (_, m1, m2) => m1 + shortCrumb.replace(/"/g, '\\"') + m2);
    out = out.replace(/How to Find (Nursing Homes|Home Health Agencies|Hospice Providers) in ([^<"\n]+?)(?: \(2026 Guide\))?(?=<|"|\n|$)/g, () => shortCrumbEsc);
  }
  if (directAnswerHtml) {
    out = out.replace(/(<div class="intro-text">)[\s\S]*?(<\/div>)/, (_, m1, m2) => m1 + '\n        <p>' + directAnswerHtml + '</p>\n      ' + m2);
  }
  if (jsonLdHtml) {
    out = out.replace(/<\/head>/, () => jsonLdHtml + '\n</head>');
  }
  if (directorySectionHtml) {
    const overviewRe = /(<section class="content-section" id="overview">[\s\S]*?<\/section>)/;
    if (overviewRe.test(out)) {
      out = out.replace(overviewRe, (_, m1) => m1 + '\n\n' + directorySectionHtml);
    } else if (/<section class="content-section" id="find-real">/.test(out)) {
      out = out.replace(/(<section class="content-section" id="find-real">)/, (_, m1) => directorySectionHtml + '\n\n' + m1);
    } else if (/<!-- wave4-local-help-start -->/.test(out)) {
      out = out.replace(/(<!-- wave4-local-help-start -->)/, (_, m1) => directorySectionHtml + '\n\n' + m1);
    } else if (/<\/article>/.test(out)) {
      out = out.replace(/<\/article>/, () => directorySectionHtml + '\n    </article>');
    } else if (/<\/main>/.test(out)) {
      out = out.replace(/<\/main>/, () => directorySectionHtml + '\n  </main>');
    }
  }
  if (replaceNoDirText) {
    out = out.replace(/<p><em>We do not maintain a directory of individual facilities[\s\S]*?<\/em><\/p>/, () => '<div class="cms-footnote"><em>The facility table above is generated directly from official CMS Care Compare data (released Dec 2, 2026). Confirm live inspection details on <a href="https://www.medicare.gov/care-compare/" target="_blank" rel="noopener noreferrer">Medicare.gov Care Compare</a>. <a href="/contact/">Report a correction</a>.</em></div>');
    out = out.replace(/<p>\s*Rather than listing facilities that may be inaccurate or outdated[\s\S]*?<\/p>/gi, () => '<div class="cms-footnote">Facility listings above come directly from CMS Care Compare (Dec 2, 2026 release). Filter by city, county, or ZIP, or verify live reports on <a href="https://www.medicare.gov/care-compare/" target="_blank" rel="noopener noreferrer">Medicare.gov Care Compare</a>.</div>');
  }
  if (localHelpHtml) {
    if (/<section class="content-section" id="faq">/.test(out)) {
      out = out.replace(/(<section class="content-section" id="faq">)/, (_, m1) => localHelpHtml + '\n\n' + m1);
    } else if (/<\/article>/.test(out)) {
      out = out.replace(/<\/article>/, () => localHelpHtml + '\n    </article>');
    } else if (/<\/main>/.test(out)) {
      out = out.replace(/<\/main>/, () => localHelpHtml + '\n  </main>');
    }
  }
  if (addCmsScript) {
    out = out.replace(/<\/body>/, () => '  <script src="/assets/cms-directory.js" defer></script>\n</body>');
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

  for (const directoryStateSlug of fs.readdirSync(baseDir)) {
    let stateSlug = directoryStateSlug;
    const stateDir = path.join(baseDir, stateSlug);
    if (!fs.statSync(stateDir).isDirectory()) continue;
    let stOffice = STATE_BY_SLUG[stateSlug];
    if (!stOffice) continue;
    let cms = JSON.parse(fs.readFileSync(path.join(CMS_DIR, `nh-${stateSlug}.json`), 'utf8'));
    let s = cms.summary;
    const directoryCms = cms;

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
        <div class="cms-filter-status">Showing ${rows.length} of ${fmtNum(s.count)} ${escHtml(stOffice.state)} nursing homes. Type above to search or filter all ${fmtNum(s.count)} facilities.</div>
        <div class="cms-table-wrap">
          <table class="cms-table">
            <caption>${escHtml(tableCaption)}</caption>
            <thead><tr><th>Facility Name</th><th>City</th><th>Beds</th><th>Overall</th><th>Insp.</th><th>Staff</th><th>QM</th><th>Abuse</th><th>Medicaid</th><th>Cycle-1 Def.</th><th>Fines</th></tr></thead>
            <tbody>${rows.map(renderNhRow).join('')}</tbody>
          </table>
        </div>
        ${s.count > rows.length ? `<button type="button" class="cms-btn-more cms-load-all-btn">Browse more ${escHtml(stOffice.state)} facilities</button>` : ''}
      </div>
      <div class="cms-footnote">Source: CMS Care Compare Nursing Home Provider Information &amp; Health Deficiencies/Penalties (released Dec 2, 2026; processing date Nov 1, 2026). Click any facility name to view its live Medicare.gov Care Compare record. <a href="/sources-methodology/#cms-care-compare">Data methodology</a> &middot; <a href="/contact/">Report a correction</a>.</div>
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
      stateSlug = require('../../engines/lib/place-location').jurisdictionFor(directoryStateSlug, citySlug);
      stOffice = STATE_BY_SLUG[stateSlug];
      if (stateSlug !== directoryStateSlug) cms = JSON.parse(fs.readFileSync(path.join(CMS_DIR, 'nh-' + stateSlug + '.json'), 'utf8'));
      else cms = directoryCms;
      s = cms.summary;
      const cityDir = path.join(stateDir, citySlug);
      if (!fs.statSync(cityDir).isDirectory()) continue;
      const cityHtmlPath = path.join(cityDir, 'index.html');
      if (!fs.existsSync(cityHtmlPath)) continue;

      const html = fs.readFileSync(cityHtmlPath, 'utf8');
      const cityName = slugToTitle(citySlug);
      const cov = cityMetroMap[`${directoryStateSlug}/${citySlug}`] || {};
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
        ? `CMS Care Compare lists <strong>0</strong> certified nursing homes within <strong>${escHtml(cityName)}</strong>${/\bcity$/i.test(cityName) ? ' limits' : ' city limits'}. The surrounding <strong>${escHtml(metroLabel || stOffice.state)} metro area</strong> has <strong>${fmtNum(cs.count)}</strong> certified nursing homes with <strong>${fmtNum(cs.beds)}</strong> certified beds (average overall rating <strong>${cs.avgOverall}</strong>, <strong>${fmtNum(cs.fiveStar)}</strong> five-star and <strong>${fmtNum(cs.oneStar)}</strong> one-star), shown below strictly as metro-area facilities. Data from CMS Care Compare, released Dec 2, 2026.`
        : `<strong>${escHtml(cityName)}, ${stOffice.abbr}</strong> has <strong>${fmtNum(cs.count)}</strong> CMS-certified nursing homes with <strong>${fmtNum(cs.beds)}</strong> certified beds, an average overall CMS star rating of <strong>${cs.avgOverall}</strong>, <strong>${fmtNum(cs.fiveStar)}</strong> 5-star facilities, and <strong>${fmtNum(cs.oneStar)}</strong> 1-star facilities. Data from CMS Care Compare, released Dec 2, 2026.`;

      const heading = isMetroFallback
        ? `Metro-Area Nursing Homes Serving ${cityName}, ${stOffice.abbr} (${metroLabel || stOffice.state} Metro)`
        : `CMS-Certified Nursing Homes in ${cityName}, ${stOffice.abbr} (Dec 2, 2026 Data)`;

      const metroBanner = isMetroFallback
        ? `<div class="cms-metro-banner"><strong>Metro-Area Listing Note:</strong> CMS Care Compare lists 0 certified nursing homes within ${escHtml(cityName)}${/\bcity$/i.test(cityName) ? ' limits' : ' city limits'}. The table below shows certified facilities in the surrounding <strong>${escHtml(metroLabel || stOffice.state)} metro area</strong> (${fmtNum(cs.count)} facilities) rather than in-city facilities.</div>`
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
        <div class="cms-filter-status">Showing ${staticRows.length} of ${fmtNum(cs.count)} ${isMetroFallback ? 'metro-area' : cityName} nursing homes.</div>
        <div class="cms-table-wrap">
          <table class="cms-table">
            <caption>${escHtml(tableCaption)}</caption>
            <thead><tr><th>Facility Name</th><th>City</th><th>Beds</th><th>Overall</th><th>Insp.</th><th>Staff</th><th>QM</th><th>Abuse</th><th>Medicaid</th><th>Cycle-1 Def.</th><th>Fines</th></tr></thead>
            <tbody>${staticRows.map(renderNhRow).join('')}</tbody>
          </table>
        </div>
        ${cs.count > staticRows.length ? `<button type="button" class="cms-btn-more cms-load-all-btn">Show more facilities</button>` : ''}
      </div>
      <div class="cms-footnote">Source: CMS Care Compare (released Dec 2, 2026; processing date Nov 1, 2026). <a href="/providers/nursing-homes/${stateSlug}/">View all ${fmtNum(s.count)} ${escHtml(stOffice.state)} nursing homes</a> &middot; <a href="/sources-methodology/#cms-care-compare">Methodology</a> &middot; <a href="/contact/">Report a correction</a>.</div>
    </section>
<!-- wave4-cms-dir-end -->`;

      const canonical = `https://seniorbenefitscarefinder.com/providers/nursing-homes/${directoryStateSlug}/${citySlug}/`;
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

  for (const directoryStateSlug of fs.readdirSync(baseDir)) {
    let stateSlug = directoryStateSlug;
    const stateDir = path.join(baseDir, stateSlug);
    if (!fs.statSync(stateDir).isDirectory()) continue;
    let stOffice = STATE_BY_SLUG[stateSlug];
    if (!stOffice) continue;
    let cms = JSON.parse(fs.readFileSync(path.join(CMS_DIR, `hh-${stateSlug}.json`), 'utf8'));
    let s = cms.summary;
    const directoryCms = cms;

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
        <div class="cms-filter-status">Showing ${rows.length} of ${fmtNum(s.count)} ${escHtml(stOffice.state)} agencies. Type above to filter all ${fmtNum(s.count)}.</div>
        <div class="cms-table-wrap">
          <table class="cms-table">
            <caption>Top-rated CMS-certified home health agencies in ${escHtml(stOffice.state)} (showing ${rows.length} of ${fmtNum(s.count)}). Data as of Dec 2, 2026 (CMS Care Compare).</caption>
            <thead><tr><th>Agency Name</th><th>City</th><th>Quality &#9733;</th><th>Services</th><th>Ownership</th><th>Phone</th></tr></thead>
            <tbody>${rows.map(renderHhRow).join('')}</tbody>
          </table>
        </div>
        ${s.count > rows.length ? `<button type="button" class="cms-btn-more cms-load-all-btn">Browse more ${escHtml(stOffice.state)} agencies</button>` : ''}
      </div>
      <div class="cms-footnote">Source: CMS Care Compare Home Health Services (released Dec 2, 2026). Click any agency to view full patient survey scores on Medicare.gov Care Compare. <a href="/sources-methodology/#cms-care-compare">Methodology</a> &middot; <a href="/contact/">Report a correction</a>.</div>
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
      stateSlug = require('../../engines/lib/place-location').jurisdictionFor(directoryStateSlug, citySlug);
      stOffice = STATE_BY_SLUG[stateSlug];
      if (stateSlug !== directoryStateSlug) cms = JSON.parse(fs.readFileSync(path.join(CMS_DIR, 'hh-' + stateSlug + '.json'), 'utf8'));
      else cms = directoryCms;
      s = cms.summary;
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
        ? `CMS Care Compare lists <strong>0</strong> Medicare-certified home health agencies headquartered within <strong>${escHtml(cityName)}</strong>${/\bcity$/i.test(cityName) ? ' limits' : ' city limits'}; agencies in nearby ${escHtml(stOffice.state)} cities serve the area (<strong>${fmtNum(s.count)}</strong> certified agencies statewide, average quality rating <strong>${s.avgQuality ?? 'N/R'}</strong> stars). Data from CMS Care Compare, released Dec 2, 2026.`
        : `<strong>${escHtml(cityName)}, ${stOffice.abbr}</strong> has <strong>${fmtNum(cs.count)}</strong> CMS-certified home health agencies (average quality rating <strong>${cs.avgQuality}</strong> stars; <strong>${fmtNum(cs.fiveStar)}</strong> 5-star; <strong>${fmtNum(cs.offersNursing)}</strong> offering skilled nursing). Data from CMS Care Compare, released Dec 2, 2026.`;

      const heading = isFallback
        ? `${stOffice.state} Home Health Agencies Serving the ${cityName}, ${stOffice.abbr} Area`
        : `CMS-Certified Home Health Agencies in ${cityName}, ${stOffice.abbr} (Dec 2, 2026 Data)`;

      const banner = isFallback
        ? `<div class="cms-metro-banner"><strong>Service-Area Note:</strong> Home health agencies travel to patients&rsquo; homes across county lines. CMS lists 0 agencies with ${localNarratives.aOrAn(cityName)} ${escHtml(cityName)} street address, so top-rated ${escHtml(stOffice.state)} agencies are shown below; confirm ZIP coverage on Medicare.gov Care Compare.</div>`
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
        <div class="cms-filter-status">Showing ${rows.length} of ${fmtNum(cs.count)} ${isFallback ? stOffice.state : cityName} agencies.</div>
        <div class="cms-table-wrap">
          <table class="cms-table">
            <caption>${escHtml(heading)} (showing ${rows.length} of ${fmtNum(cs.count)}). Data as of Dec 2, 2026 (CMS Care Compare).</caption>
            <thead><tr><th>Agency Name</th><th>City</th><th>Quality &#9733;</th><th>Services</th><th>Ownership</th><th>Phone</th></tr></thead>
            <tbody>${rows.map(renderHhRow).join('')}</tbody>
          </table>
        </div>
        ${cs.count > rows.length ? `<button type="button" class="cms-btn-more cms-load-all-btn">Show more agencies</button>` : ''}
      </div>
      <div class="cms-footnote">Source: CMS Care Compare (released Dec 2, 2026). <a href="/providers/home-health-agencies/${stateSlug}/">View all ${fmtNum(s.count)} ${escHtml(stOffice.state)} home health agencies</a> &middot; <a href="/contact/">Report a correction</a>.</div>
    </section>
<!-- wave4-cms-dir-end -->`;

      const canonical = `https://seniorbenefitscarefinder.com/providers/home-health-agencies/${directoryStateSlug}/${citySlug}/`;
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

function buildHospiceCahpsHtml(stOffice) {
  const nat = hospiceCahpsData.national || {};
  const st = (hospiceCahpsData.states || {})[stOffice.abbr] || null;
  const labels = {
    RECOMMEND_TBV: 'Caregivers would definitely recommend this hospice',
    RATING_TBV: 'Overall rating of hospice (9 or 10 out of 10)',
    TEAM_COMM_TBV: 'Hospice team always communicated well with family',
    TIMELY_CARE_TBV: 'Family always got timely help when needed',
    RESPECT_TBV: 'Team always treated patient with respect',
    EMO_REL_TBV: 'Team provided right amount of emotional &amp; spiritual support',
    SYMPTOMS_TBV: 'Team always gave enough help for pain &amp; symptoms',
  };
  const codes = Object.keys(labels).filter((c) => nat[c] != null);
  if (!codes.length) return '';
  const rowsHtml = codes.map((c) => {
    const stVal = st && st[c] != null ? st[c] + '%' : 'Not reported*';
    return '<tr><td>' + labels[c] + '</td><td><strong>' + stVal + '</strong></td><td>' + nat[c] + '%</td></tr>';
  }).join('');
  const note = st
    ? 'Survey period: ' + escHtml(hospiceCahpsData.surveyDateRange || '01/01/2024-12/31/2025') + '. Source: CMS Care Compare CAHPS Hospice Survey (datasets a55e-5b88 &amp; 7cv8-v37d, released Dec 2, 2026).'
    : '*CMS suppresses state-level CAHPS Hospice Survey percentages for ' + escHtml(stOffice.state) + ' due to small survey sample size; U.S. national benchmarks are shown for comparison. Source: CMS Care Compare (7cv8-v37d, released Dec 2, 2026).';
  return '<div id="hospice-cahps" style="margin-top:1.5rem;">' +
    '<h3>CMS CAHPS Hospice Family Experience &amp; Quality Measures (' + escHtml(stOffice.state) + ' vs. U.S. Average)</h3>' +
    '<div class="cms-table-wrap"><table class="cms-table">' +
    '<caption>CMS CAHPS Hospice Survey caregiver experience top-box scores</caption>' +
    '<thead><tr><th>CAHPS Quality Measure</th><th>' + escHtml(stOffice.state) + '</th><th>U.S. National Avg</th></tr></thead>' +
    '<tbody>' + rowsHtml + '</tbody></table></div>' +
    '<div class="cms-footnote">' + note + '</div></div>';
}
function processHospice() {
  const baseDir = path.join(PROVIDERS_DIR, 'hospice-providers');
  let stateUpdated = 0, cityUpdated = 0;

  for (const directoryStateSlug of fs.readdirSync(baseDir)) {
    let stateSlug = directoryStateSlug;
    const stateDir = path.join(baseDir, stateSlug);
    if (!fs.statSync(stateDir).isDirectory()) continue;
    let stOffice = STATE_BY_SLUG[stateSlug];
    if (!stOffice) continue;
    let cms = JSON.parse(fs.readFileSync(path.join(CMS_DIR, `hospice-${stateSlug}.json`), 'utf8'));
    let s = cms.summary;
    const directoryCms = cms;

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
        <div class="cms-filter-status">Showing ${rows.length} of ${fmtNum(s.count)} ${escHtml(stOffice.state)} hospice providers. Type above to search all ${fmtNum(s.count)}.</div>
        <div class="cms-table-wrap">
          <table class="cms-table">
            <caption>CMS-certified hospice providers in ${escHtml(stOffice.state)} (showing ${rows.length} of ${fmtNum(s.count)}). Data as of Dec 2, 2026 (CMS Care Compare).</caption>
            <thead><tr><th>Hospice Provider</th><th>City</th><th>County</th><th>Ownership</th><th>Phone</th></tr></thead>
            <tbody>${rows.map(renderHospRow).join('')}</tbody>
          </table>
        </div>
        ${s.count > rows.length ? `<button type="button" class="cms-btn-more cms-load-all-btn">Browse more ${escHtml(stOffice.state)} hospices</button>` : ''}
      </div>
      ${buildHospiceCahpsHtml(stOffice)}
      <div class="cms-footnote">Source: CMS Care Compare Hospice General Information (released Dec 2, 2026). Click any provider to view family survey scores on Medicare.gov Care Compare. <a href="/sources-methodology/#cms-care-compare">Methodology</a> &middot; <a href="/contact/">Report a correction</a>.</div>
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
      stateSlug = require('../../engines/lib/place-location').jurisdictionFor(directoryStateSlug, citySlug);
      stOffice = STATE_BY_SLUG[stateSlug];
      if (stateSlug !== directoryStateSlug) cms = JSON.parse(fs.readFileSync(path.join(CMS_DIR, 'hospice-' + stateSlug + '.json'), 'utf8'));
      else cms = directoryCms;
      s = cms.summary;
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
      const otherOwn = list.length - nonProfit - forProfit;
      const rows = list.slice(0, isFallback ? 30 : 50);
      const newTitle = makeTitle('Hospice Providers', `${cityName}, ${stOffice.abbr}`, 'CMS Directory (2026)');

      const directAnswer = isFallback
        ? `CMS Care Compare lists <strong>0</strong> Medicare-certified hospice offices within <strong>${escHtml(cityName)}</strong>${/\bcity$/i.test(cityName) ? ' limits' : ' city limits'}; regional hospices across ${escHtml(stOffice.state)} serve surrounding counties (<strong>${fmtNum(s.count)}</strong> certified hospices statewide). Data from CMS Care Compare, released Dec 2, 2026.`
        : `<strong>${escHtml(cityName)}, ${stOffice.abbr}</strong> has <strong>${fmtNum(list.length)}</strong> CMS-certified hospice providers (<strong>${fmtNum(nonProfit)}</strong> non-profit, <strong>${fmtNum(forProfit)}</strong> for-profit${otherOwn ? ', <strong>' + fmtNum(otherOwn) + '</strong> ownership not reported' : ''}). Data from CMS Care Compare, released Dec 2, 2026.`;

      const heading = isFallback
        ? `${stOffice.state} Hospice Providers Serving the ${cityName}, ${stOffice.abbr} Area`
        : `CMS-Certified Hospice Providers in ${cityName}, ${stOffice.abbr} (Dec 2, 2026 Data)`;

      const banner = isFallback
        ? `<div class="cms-metro-banner"><strong>Service-Area Note:</strong> Hospice teams deliver care at home and in local facilities across multi-county regions. CMS lists 0 hospice offices with ${localNarratives.aOrAn(cityName)} ${escHtml(cityName)} street address, so ${escHtml(stOffice.state)} hospices are shown below; confirm county service area on Medicare.gov Care Compare.</div>`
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
        <div class="cms-filter-status">Showing ${rows.length} of ${fmtNum(list.length)} ${isFallback ? stOffice.state : cityName} hospice providers.</div>
        <div class="cms-table-wrap">
          <table class="cms-table">
            <caption>${escHtml(heading)} (showing ${rows.length} of ${fmtNum(list.length)}). Data as of Dec 2, 2026 (CMS Care Compare).</caption>
            <thead><tr><th>Hospice Provider</th><th>City</th><th>County</th><th>Ownership</th><th>Phone</th></tr></thead>
            <tbody>${rows.map(renderHospRow).join('')}</tbody>
          </table>
        </div>
        ${list.length > rows.length ? `<button type="button" class="cms-btn-more cms-load-all-btn">Show more hospices</button>` : ''}
      </div>
      ${buildHospiceCahpsHtml(stOffice)}
      <div class="cms-footnote">Source: CMS Care Compare (released Dec 2, 2026). <a href="/providers/hospice-providers/${stateSlug}/">View all ${fmtNum(s.count)} ${escHtml(stOffice.state)} hospices</a> &middot; <a href="/contact/">Report a correction</a>.</div>
    </section>
<!-- wave4-cms-dir-end -->`;

      const canonical = `https://seniorbenefitscarefinder.com/providers/hospice-providers/${directoryStateSlug}/${citySlug}/`;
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

function buildCareScoutPricingHtml(stOffice, citySlug, cityName) {
  const stData = (sourced2026.states || {})[stOffice.abbr];
  const stCosts = stData && stData.careCosts2025;
  if (!stCosts || !stCosts.assistedLiving) return '';
  const cityKey = citySlug ? stOffice.slug + '/' + citySlug : null;
  const cityEntry = cityKey && sourced2026.cities ? sourced2026.cities[cityKey] : null;
  const cCosts = cityEntry && cityEntry.careCosts2025;
  const alMo = (cCosts && cCosts.assistedLiving) || stCosts.assistedLiving;
  const scopeLabel = (cCosts && cityEntry.careScoutArea) ? cityEntry.careScoutArea + ' Metro' : stOffice.state + ' State Median';
  const hcMo = (cCosts && cCosts.homeCareMonthly) || stCosts.homeCareMonthly;
  const nhMo = (cCosts && cCosts.nursingHomeSemiPrivate) || stCosts.nursingHomeSemiPrivate;
  return '<div id="carescout-pricing" style="margin-top:1.5rem;">' +
    '<h3>2025&ndash;2026 Median Care Pricing Benchmark (' + escHtml(scopeLabel) + ')</h3>' +
    '<div class="cms-note" style="margin-bottom:0.75rem;">State agencies do not publish individual facility rates. Regional planning medians from the <strong>CareScout 2025 Cost of Care Survey</strong> (' + escHtml(scopeLabel) + '):</div>' +
    '<div class="cms-table-wrap"><table class="cms-table">' +
    '<caption>CareScout 2025 median monthly &amp; annual care costs (' + escHtml(scopeLabel) + ')</caption>' +
    '<thead><tr><th>Care Setting</th><th>Median Monthly Cost</th><th>Median Annual Cost</th></tr></thead>' +
    '<tbody>' +
    '<tr><td><strong>Assisted Living (base monthly median)</strong></td><td>$' + fmtNum(alMo) + '/mo</td><td>$' + fmtNum(alMo * 12) + '/yr</td></tr>' +
    (hcMo ? '<tr><td>In-Home Care (44 hrs/wk benchmark)</td><td>$' + fmtNum(hcMo) + '/mo</td><td>$' + fmtNum(hcMo * 12) + '/yr</td></tr>' : '') +
    (nhMo ? '<tr><td>Nursing Home (semi-private room)</td><td>$' + fmtNum(nhMo) + '/mo</td><td>$' + fmtNum(nhMo * 12) + '/yr</td></tr>' : '') +
    '</tbody></table></div>' +
    '<div class="cms-footnote">Note: Memory care typically costs 20%&ndash;30% above base assisted living due to 24/7 secured dementia staffing. Facility-level pricing is not publicly reported by state agencies; always request a written fee schedule covering care-level add-ons before signing.</div></div>';
}

function buildRehabUpgradeSection(stOffice, cityName) {
  const nhPath = path.join(CMS_DIR, 'nh-' + stOffice.slug + '.json');
  let snfCount = 0, beds = 0, avgStar = 'N/A', fiveStar = 0;
  if (fs.existsSync(nhPath)) {
    const cms = JSON.parse(fs.readFileSync(nhPath, 'utf8'));
    const s = summarizeNh(cms.facilities || []);
    snfCount = s.count; beds = s.beds; avgStar = s.avgOverall != null ? String(s.avgOverall) : 'N/A'; fiveStar = s.fiveStar;
  }
  const place = cityName ? cityName + ', ' + stOffice.abbr : stOffice.state;
  const reg = AL_REG_BY_ABBR[stOffice.abbr];
  const inspUrl = reg ? (reg.inspection_final_url || reg.inspection_lookup_url || '') : '';
  return '<!-- wave4-cms-dir-start -->\n' +
    '    <section class="content-section" id="rehab-cms-metrics">\n' +
    '      <h2>Short-Term Skilled Nursing &amp; Rehabilitation Metrics in ' + escHtml(place) + ' (Dec 2, 2026 CMS Data)</h2>\n' +
    '      <div class="cms-note" style="margin-bottom:0.85rem;">For post-hospital physical, occupational, and speech therapy in <strong>' + escHtml(place) + '</strong>, CMS Care Compare lists <strong>' + fmtNum(snfCount) + ' certified skilled nursing &amp; rehab facilities</strong> statewide in ' + escHtml(stOffice.state) + ' (' + fmtNum(beds) + ' beds; avg rating <strong>' + escHtml(avgStar) + '</strong>; <strong>' + fmtNum(fiveStar) + ' five-star</strong>; Dec 2, 2026 release). <a href="/providers/nursing-homes/' + stOffice.slug + '/">Browse all ' + fmtNum(snfCount) + ' ' + escHtml(stOffice.state) + ' SNFs &rarr;</a></div>\n' +
    '      <div class="cms-summary-grid">\n' +
    '        <div class="cms-stat-card"><span class="cms-stat-label">' + escHtml(stOffice.abbr) + ' Certified SNFs</span><span class="cms-stat-value">' + fmtNum(snfCount) + '</span></div>\n' +
    '        <div class="cms-stat-card"><span class="cms-stat-label">Certified Beds</span><span class="cms-stat-value">' + fmtNum(beds) + '</span></div>\n' +
    '        <div class="cms-stat-card"><span class="cms-stat-label">Avg CMS Rating</span><span class="cms-stat-value">' + escHtml(avgStar) + ' &#9733;</span></div>\n' +
    '        <div class="cms-stat-card"><span class="cms-stat-label">5-Star Facilities</span><span class="cms-stat-value">' + fmtNum(fiveStar) + '</span></div>\n' +
    '      </div>\n' +
    '      <h3>2026 Medicare Part A Skilled Nursing Rehab Coverage Rules</h3>\n' +
    '      <div class="cms-note" style="margin-bottom:0.75rem;">Original Medicare Part A (2026) covers short-term SNF rehabilitation after a qualifying 3-day inpatient hospital stay (observation days do not count):</div>\n' +
    '      <div class="cms-table-wrap"><table class="cms-table">\n' +
    '        <caption>2026 Original Medicare Part A Skilled Nursing Facility (SNF) cost-sharing (CMS 2026 figures)</caption>\n' +
    '        <thead><tr><th>Benefit Period</th><th>2026 Original Medicare Out-of-Pocket Cost</th><th>Key Rule</th></tr></thead>\n' +
    '        <tbody>\n' +
    '          <tr><td><strong>Inpatient Hospital Stay</strong></td><td>$1,736 Part A deductible per benefit period</td><td>Must be admitted as inpatient (not observation) for 3+ consecutive days</td></tr>\n' +
    '          <tr><td><strong>SNF Rehab Days 1&ndash;20</strong></td><td><strong>$0 per day</strong></td><td>Covered in full at Medicare-certified rehab facilities</td></tr>\n' +
    '          <tr><td><strong>SNF Rehab Days 21&ndash;100</strong></td><td><strong>$217.00 per day</strong> coinsurance</td><td>Medigap Plans C, D, F, G, M, and N typically cover this daily coinsurance</td></tr>\n' +
    '          <tr><td><strong>Days 101 and Beyond</strong></td><td>All costs (100% out-of-pocket)</td><td>Long-term custodial care is not covered by Medicare; Medicaid or LTC insurance may apply</td></tr>\n' +
    '        </tbody></table></div>\n' +
    '      <div class="cms-footnote"><em>Medicare Advantage note:</em> Many Part C plans waive the 3-day inpatient rule but require in-network facilities and written prior authorization before transferring to a rehab center in ' + escHtml(place) + '.</div>\n' +
    '      <h3>How to Compare Rehabilitation Centers in ' + escHtml(place) + '</h3>\n' +
    '      <ul>\n' +
    '        <li><strong>Check short-stay quality on Care Compare:</strong> On <a href="https://www.medicare.gov/care-compare/?providerType=NursingHome" target="_blank" rel="noopener noreferrer">Medicare.gov Care Compare</a>, look specifically at the <em>short-stay</em> metrics: percentage of patients discharged safely back to the community and 30-day hospital re-admission rate.</li>\n' +
    '        <li><strong>Verify therapy hours and staffing:</strong> Ask how many days per week physical, occupational, and speech therapists are on-site (5 vs. 7 days) and check registered nurse hours per resident day.</li>\n' +
    '        <li><strong>Review state inspection records &amp; get free SHIP help:</strong> ' + (inspUrl ? 'Check <a href="' + escHtml(inspUrl) + '" target="_blank" rel="noopener noreferrer">' + escHtml(stOffice.state) + ' state licensing records</a> and call ' : 'Call ') + 'your free State Health Insurance Assistance Program (<a href="https://www.shiphelp.org/" target="_blank" rel="noopener noreferrer">SHIP</a>) if you have questions about Medicare Advantage rehab denials or appeals.</li>\n' +
    '        <li><strong>Plan discharge on Day 1:</strong> Ask the social worker what home health, durable medical equipment, or caregiver training will be needed so coverage transitions smoothly when Part A days end.</li>\n' +
    '      </ul>\n' +
    '    </section>\n' +
    '<!-- wave4-cms-dir-end -->';
}
function buildStateInspectionSection(stOffice, citySlug, cityName) {
  const reg = AL_REG_BY_ABBR[stOffice.abbr];
  if (!reg) return '';
  const inspUrl = reg.inspection_final_url || reg.inspection_lookup_url || '';
  const ombUrl = reg.ombudsman_final_url || reg.ombudsman_url || '';
  const placeLabel = cityName ? `${cityName}, ${stOffice.abbr}` : stOffice.state;
  return `<!-- wave4-cms-dir-start -->
    <section class="content-section" id="state-inspection-lookup">
      <h2>Official ${escHtml(stOffice.state)} Licensing &amp; Inspection Lookup + Long-Term Care Ombudsman</h2>
      <div class="cms-note" style="margin-bottom:0.85rem;">CMS does <strong>not</strong> license or inspect assisted living or standalone memory care. In ${escHtml(placeLabel)}, licensing and inspection reports are maintained by <strong>${escHtml(reg.licensing_agency)}</strong>.</div>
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
      <div class="cms-footnote">Plain official links only &mdash; no paywalls, no lead brokers, no referral fees. Before touring any community in ${escHtml(placeLabel)}, read the actual deficiency statements from the last two state inspections and keep the Ombudsman number handy for resident-rights questions.</div>
      ${buildCareScoutPricingHtml(stOffice, citySlug, cityName)}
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
    for (const directoryStateSlug of fs.readdirSync(baseDir)) {
    let stateSlug = directoryStateSlug;
      const stateDir = path.join(baseDir, stateSlug);
      if (!fs.statSync(stateDir).isDirectory()) continue;
      let stOffice = STATE_BY_SLUG[stateSlug];
      if (!stOffice) continue;

      const stateHtmlPath = path.join(stateDir, 'index.html');
      if (fs.existsSync(stateHtmlPath)) {
        const html = fs.readFileSync(stateHtmlPath, 'utf8');
        const localHelp = buildLocalHelpSection(stOffice, null, null);
        const inspHtml = isAlOrMc ? buildStateInspectionSection(stOffice, null, null) : (type === 'rehabilitation-centers' ? buildRehabUpgradeSection(stOffice, null) : '');
        fs.writeFileSync(stateHtmlPath, applyCommonTransforms(html, { directorySectionHtml: inspHtml, localHelpHtml: localHelp }));
        updated++;
        if (isAlOrMc) alMcRegistries++;
      }

      for (const citySlug of fs.readdirSync(stateDir)) {
        stateSlug = require('../../engines/lib/place-location').jurisdictionFor(directoryStateSlug, citySlug);
        stOffice = STATE_BY_SLUG[stateSlug];
        const cityDir = path.join(stateDir, citySlug);
        if (!fs.statSync(cityDir).isDirectory()) continue;
        const cityHtmlPath = path.join(cityDir, 'index.html');
        if (!fs.existsSync(cityHtmlPath)) continue;
        const html = fs.readFileSync(cityHtmlPath, 'utf8');
        const cityName = slugToTitle(citySlug);
        const localHelp = buildLocalHelpSection(stOffice, citySlug, cityName);
        const inspHtml = isAlOrMc ? buildStateInspectionSection(stOffice, citySlug, cityName) : (type === 'rehabilitation-centers' ? buildRehabUpgradeSection(stOffice, cityName) : '');
        let cityOut = applyCommonTransforms(html, { directorySectionHtml: inspHtml, localHelpHtml: localHelp });
        const rawCityLabel = String(citySlug || '').split('-').map((w) => (w ? w.charAt(0).toUpperCase() + w.slice(1) : '')).join(' ');
        if (rawCityLabel && rawCityLabel !== cityName) {
          cityOut = cityOut.split('"name": "' + rawCityLabel + '"').join('"name": "' + cityName + '"');
        }
        fs.writeFileSync(cityHtmlPath, cityOut);
        updated++;
        if (isAlOrMc) alMcRegistries++;
      }
    }
  }
  return { updated, alMcRegistries };
}

function ensureDistrictOfColumbiaPages() {
  const cats = [
    { slug: 'nursing-homes', label: 'Nursing Homes', summary: '14,671 Medicare/Medicaid-certified nursing homes across all 50 states and Washington, D.C. (CMS Care Compare, Dec 2, 2026).' },
    { slug: 'home-health-agencies', label: 'Home Health Agencies', summary: '12,360 Medicare-certified home health agencies across all 50 states and Washington, D.C. (CMS Care Compare, Dec 2, 2026).' },
    { slug: 'hospice-providers', label: 'Hospice Providers', summary: '6,422 Medicare-certified hospice providers with CMS CAHPS family experience benchmarks across all 50 states and Washington, D.C. (Dec 2, 2026).' },
    { slug: 'assisted-living-facilities', label: 'Assisted Living Facilities', summary: 'Official state licensing &amp; inspection portals, Long-Term Care Ombudsman contacts, and CareScout median pricing across all 50 states and Washington, D.C.' },
    { slug: 'memory-care-facilities', label: 'Memory Care Facilities', summary: 'Official state dementia-care licensing &amp; inspection lookups, Ombudsman contacts, and CareScout cost benchmarks across all 50 states and Washington, D.C.' },
    { slug: 'rehabilitation-centers', label: 'Rehabilitation Centers', summary: 'CMS skilled nursing &amp; short-term rehab metrics, 2026 Medicare Part A SNF coverage rules, and local help across all 50 states and Washington, D.C.' },
    { slug: 'adult-day-care', label: 'Adult Day Care Centers', summary: 'State adult day care guidance, Area Agency on Aging contacts, and verified local offices across all 50 states and Washington, D.C.' },
  ];
  let dcCreated = 0, idxUpdated = 0;
  for (const cat of cats) {
    const mdPath = path.join(PROVIDERS_DIR, cat.slug, 'maryland', 'index.html');
    const dcDir = path.join(PROVIDERS_DIR, cat.slug, 'district-of-columbia');
    const dcPath = path.join(dcDir, 'index.html');
    if (fs.existsSync(mdPath)) {
      fs.mkdirSync(dcDir, { recursive: true });
      let h = fs.readFileSync(mdPath, 'utf8');
      h = h.replace(/<!-- wave4-jsonld-start -->[\s\S]*?<!-- wave4-jsonld-end -->\s*/g, '');
      h = h.replace(/<!-- wave4-cms-dir-start -->[\s\S]*?<!-- wave4-cms-dir-end -->\s*/g, '');
      h = h.replace(/<!-- wave4-local-help-start -->[\s\S]*?<!-- wave4-local-help-end -->\s*/g, '');
      h = h.replace(/<section[^>]*id="cities"[^>]*>[\s\S]*?<\/section>/g, '');
      h = h.replace(/<section[^>]*class="[^"]*city-links[^"]*"[^>]*>[\s\S]*?<\/section>/g, '');
      h = h.replace(/<div[^>]*class="[^"]*city-grid[^"]*"[^>]*>[\s\S]*?<\/div>/g, '');
      h = h.replace(/\/maryland\//g, '/district-of-columbia/');
      h = h.replace(/\bMaryland\b/g, 'District of Columbia');
      h = h.replace(/\(MD\)/g, '(DC)');
      h = h.replace(/, MD\b/g, ', DC');
      h = h.replace(/<a[^>]*href="\/providers\/[^"]+\/district-of-columbia\/[a-z0-9-]+\/"[^>]*>[^<]*<\/a>/g, '');
      // Point non-provider cross-silo DC links to their live national hubs so there are 0 broken links
      h = h.replace(/href="\/(medicare|social-security|prescription-assistance|veterans-benefits|low-income-programs|long-term-care|senior-legal)\/district-of-columbia\/"/g, 'href="/$1/"');
      h = h.replace(/href="\/medicaid\/eligibility\/district-of-columbia\/"/g, 'href="/medicaid/"');
      h = h.replace(/href="\/assisted-living\/cost\/district-of-columbia\/"/g, 'href="/assisted-living/"');
      h = h.replace(/href="\/home-care\/cost\/district-of-columbia\/"/g, 'href="/home-care/"');
      if (/<meta\s+name=["']robots["'][^>]*>/i.test(h)) {
        h = h.replace(/<meta\s+name=["']robots["'][^>]*>/i, '<meta name="robots" content="index, follow" />');
      } else {
        h = h.replace(/<\/head>/i, () => '  <meta name="robots" content="index, follow" />\n</head>');
      }
      fs.writeFileSync(dcPath, h);
      dcCreated++;
    }
    const catIdxPath = path.join(PROVIDERS_DIR, cat.slug, 'index.html');
    if (fs.existsSync(catIdxPath)) {
      let idxHtml = fs.readFileSync(catIdxPath, 'utf8');
      idxHtml = idxHtml.replace(/<!-- wave4-cat-summary-start -->[\s\S]*?<!-- wave4-cat-summary-end -->\s*/g, '');
      idxHtml = idxHtml.replace(/Updated:?\s*(?:May 9|November 15|Dec 24),\s*2026/g, (m) => m.includes(':') ? 'Updated: December 24, 2026' : 'Updated December 24, 2026');
      idxHtml = idxHtml.replace(/Updated <time datetime="2026-(?:05-09|11-15)">(?:May 9|November 15), 2026<\/time>/g, () => 'Updated <time datetime="2026-12-24">December 24, 2026</time>');
      const dcHref = '/providers/' + cat.slug + '/district-of-columbia/';
      if (!idxHtml.includes(dcHref)) {
        const deRe = new RegExp('(<a[^>]*href="/providers/' + cat.slug + '/delaware/"[^>]*>[\\s\\S]*?<\\/a>)');
        const dcCard = '\n        <a class="affiliate-card" href="' + dcHref + '" style="border-color:var(--border-subtle);">\n          <div class="affiliate-name">District of Columbia</div>\n          <div class="affiliate-desc">Washington, D.C. directory &amp; official contacts</div>\n        </a>';
        if (deRe.test(idxHtml)) idxHtml = idxHtml.replace(deRe, (_, m1) => m1 + dcCard);
      }
      const summaryBanner = '<!-- wave4-cat-summary-start -->\n    <p class="cms-cat-summary" style="margin:0.75rem 0 1.25rem;padding:0.85rem 1rem;background:rgba(30,41,59,0.65);border-left:3px solid var(--accent-blue,#38bdf8);border-radius:0.5rem;"><strong>Live 2026 Directory Coverage:</strong> ' + cat.summary + ' <em>Updated December 24, 2026.</em></p>\n<!-- wave4-cat-summary-end -->';
      if (/<\/h1>/.test(idxHtml)) idxHtml = idxHtml.replace(/<\/h1>/, () => '</h1>\n' + summaryBanner);
      fs.writeFileSync(catIdxPath, idxHtml);
      idxUpdated++;
    }
  }
  return { dcCreated, idxUpdated };
}

function processSnapAndMedicaidLocalHelp() {
  let updated = 0;
  const roots = [
    path.join(REPO_ROOT, 'low-income-programs', 'snap'),
    path.join(REPO_ROOT, 'medicaid', 'eligibility'),
    path.join(REPO_ROOT, 'medicaid', 'application'),
    path.join(REPO_ROOT, 'medicaid', 'home-care-waivers'),
    path.join(REPO_ROOT, 'medicaid', 'spend-down'),
    path.join(REPO_ROOT, 'medicaid', 'waiver-programs'),
  ];
  const injectInto = (fp, stOffice, citySlug, cityName) => {
    let html = fs.readFileSync(fp, 'utf8');
    const localHelp = buildLocalHelpSection(stOffice, citySlug, cityName);
    html = html.replace(/<!-- wave4-local-help-start -->[\s\S]*?<!-- wave4-local-help-end -->\s*/g, '');
    if (/<section class="content-section" id="faq">/.test(html)) {
      html = html.replace(/(<section class="content-section" id="faq">)/, (_, m1) => localHelp + '\n\n' + m1);
    } else if (/<\/article>/.test(html)) {
      html = html.replace(/<\/article>/, () => localHelp + '\n    </article>');
    } else if (/<\/main>/.test(html)) {
      html = html.replace(/<\/main>/, () => localHelp + '\n  </main>');
    }
    fs.writeFileSync(fp, html);
    updated++;
  };
  for (const baseDir of roots) {
    if (!fs.existsSync(baseDir)) continue;
    for (const stateSlug of fs.readdirSync(baseDir)) {
      const stateDir = path.join(baseDir, stateSlug);
      if (!fs.statSync(stateDir).isDirectory()) continue;
      const stOffice = STATE_BY_SLUG[stateSlug];
      if (!stOffice) continue;
      const stHtml = path.join(stateDir, 'index.html');
      if (fs.existsSync(stHtml)) injectInto(stHtml, stOffice, null, null);
      for (const citySlug of fs.readdirSync(stateDir)) {
        const cityDir = path.join(stateDir, citySlug);
        if (!fs.statSync(cityDir).isDirectory()) continue;
        const cHtml = path.join(cityDir, 'index.html');
        if (fs.existsSync(cHtml)) injectInto(cHtml, STATE_BY_SLUG[require('../../engines/lib/place-location').jurisdictionFor(stateSlug, citySlug)], citySlug, slugToTitle(citySlug));
      }
    }
  }
  return updated;
}

function updateProvidersHub() {
  const hubPath = path.join(PROVIDERS_DIR, 'index.html');
  if (!fs.existsSync(hubPath)) return;
  let html = fs.readFileSync(hubPath, 'utf8');
  html = html.replace(/<title>[^<]*<\/title>/, () => '<title>Senior Care Provider Directory: CMS Ratings &amp; Lookups (2026)</title>');
  html = html.replace(/(<meta name="description" content=")[^"]*(")/, (_, m1, m2) => m1 + 'Compare 14,671 CMS-certified nursing homes, 12,360 home health agencies, and 6,422 hospices, plus official state assisted-living inspection lookups across all 50 states and D.C.' + m2);
  html = html.replace(/<h1>[^<]*<\/h1>/, () => '<h1>Senior Care Provider Directory (2026)</h1>');
  const introNew = '<p><strong>Direct Answer:</strong> You can compare <strong>14,671 Medicare- and Medicaid-certified nursing homes</strong>, <strong>12,360 certified home health agencies</strong>, and <strong>6,422 certified hospice providers</strong> directly in our live CMS-backed directories (Dec 2, 2026 release), and look up official state licensing and inspection records for assisted living and memory care across all <strong>50 states and Washington, D.C.</strong></p>\n        <p>Choosing care for a parent or spouse usually happens under time pressure &mdash; after a hospital discharge, a fall, or a sudden change in memory. Marketing brochures all sound the same. Public inspection records do not. We built this hub around two rules: show real federal inspection data wherever CMS publishes it, and link straight to the state agency that actually walks the halls when CMS does not.</p>';
  html = html.replace(/(<div class="intro-text">)[\s\S]*?(<\/div>)/, (_, m1, m2) => m1 + '\n        ' + introNew + '\n      ' + m2);
  html = html.replace(/Covers all 50 states(?! and)/g, 'Covers all 50 states and Washington, D.C.');
  html = html.replace(/Updated:?\s*(?:March|May 9|November 15|Dec 24),?\s*2026/g, 'Updated: December 24, 2026');
  html = html.replace(/"dateModified"\s*:\s*"[^"]+"/g, '"dateModified": "2026-12-24"');
  html = html.replace(/<a class="cluster-card" href="\/providers\/nursing-homes\/">\s*<h3>[^<]*<\/h3>\s*<p>[^<]*<\/p>\s*<\/a>/, () => '<a class="cluster-card" href="/providers/nursing-homes/"><h3>Nursing Homes (14,671 CMS Facilities)</h3><p>Live CMS star ratings, certified beds, health inspection deficiencies &amp; federal fines across 50 states + D.C.</p></a>');
  html = html.replace(/<a class="cluster-card" href="\/providers\/home-health-agencies\/">\s*<h3>[^<]*<\/h3>\s*<p>[^<]*<\/p>\s*<\/a>/, () => '<a class="cluster-card" href="/providers/home-health-agencies/"><h3>Home Health Agencies (12,360 CMS Agencies)</h3><p>Medicare-certified agencies, CMS quality of patient care stars &amp; skilled nursing services across 50 states + D.C.</p></a>');
  html = html.replace(/<a class="cluster-card" href="\/providers\/hospice-providers\/">\s*<h3>[^<]*<\/h3>\s*<p>[^<]*<\/p>\s*<\/a>/, () => '<a class="cluster-card" href="/providers/hospice-providers/"><h3>Hospice Providers (6,422 CMS Hospices)</h3><p>Medicare-certified hospice providers &amp; CMS CAHPS family survey scores across 50 states + D.C.</p></a>');
  html = html.replace(/<!-- wave4-hub-note-start -->[\s\S]*?<!-- wave4-hub-note-end -->\s*/g, '');
  const hubNote = [
    '<!-- wave4-hub-note-start -->',
    '    <section class="content-section" id="directory-coverage">',
    '      <h2>What Official Data Each Provider Directory Includes (Dec 2, 2026 CMS Release)</h2>',
    '      <div class="cms-table-wrap">',
    '        <table class="cms-table">',
    '          <caption>Federal CMS Care Compare directories vs. state licensing lookup portals</caption>',
    '          <thead><tr><th>Care Type</th><th>Who Regulates &amp; Inspects</th><th>What You Can Check Here</th><th>Primary Official Source</th></tr></thead>',
    '          <tbody>',
    '            <tr><td><strong>Nursing Homes (Skilled Nursing)</strong></td><td>Federal (CMS) + State Survey Agency</td><td>Live directory of <strong>14,671 facilities</strong> (50 states + D.C.): overall 1&ndash;5 star ratings, health inspection stars, staffing stars, quality measures, certified beds, deficiencies, fines, and abuse flags</td><td><a href="https://www.medicare.gov/care-compare/" target="_blank" rel="noopener noreferrer">Medicare.gov Care Compare</a> / <a href="https://data.cms.gov/provider-data/" target="_blank" rel="noopener noreferrer">CMS Provider Data</a></td></tr>',
    '            <tr><td><strong>Home Health Agencies</strong></td><td>Federal (CMS) + State Survey Agency</td><td>Live directory of <strong>12,360 agencies</strong> (50 states + D.C.): quality of patient care stars, ownership, and skilled nursing services</td><td><a href="https://www.medicare.gov/care-compare/" target="_blank" rel="noopener noreferrer">Medicare.gov Care Compare</a></td></tr>',
    '            <tr><td><strong>Hospice Providers</strong></td><td>Federal (CMS) + State Survey Agency</td><td>Live directory of <strong>6,422 providers</strong> (50 states + D.C.): county coverage, ownership type, and CMS CAHPS family experience scores</td><td><a href="https://www.medicare.gov/care-compare/" target="_blank" rel="noopener noreferrer">Medicare.gov Care Compare</a></td></tr>',
    '            <tr><td><strong>Assisted Living &amp; Memory Care</strong></td><td><strong>State Licensing Agency Only</strong> (no federal CMS directory)</td><td>CareScout median pricing benchmarks + direct links to all <strong>50 states + D.C.</strong> official <code>.gov</code> inspection portals &amp; State LTC Ombudsman phones</td><td>State Health / Human Services <code>.gov</code> portals &amp; <a href="https://eldercare.acl.gov/" target="_blank" rel="noopener noreferrer">ACL Eldercare Locator</a></td></tr>',
    '          </tbody>',
    '        </table>',
    '      </div>',
    '      <h3>Free, Unbiased Official Help Before You Call Any Facility</h3>',
    '      <ul>',
    '        <li><strong>Eldercare Locator (ACL):</strong> <a href="https://eldercare.acl.gov/" target="_blank" rel="noopener noreferrer">eldercare.acl.gov</a> or call <strong>1-800-677-1116</strong> to reach your local Area Agency on Aging.</li>',
    '        <li><strong>SHIP Medicare Counseling:</strong> <a href="https://www.shiphelp.org/" target="_blank" rel="noopener noreferrer">shiphelp.org</a> for free, non-commercial Medicare coverage guidance.</li>',
    '        <li><strong>National Long-Term Care Ombudsman Resource Center (ACL-funded):</strong> <a href="https://ltcombudsman.org/" target="_blank" rel="noopener noreferrer">ltcombudsman.org</a></li>',
    '      </ul>',
    '    </section>',
    '<!-- wave4-hub-note-end -->',
  ].join('\n');
  if (/<section class="content-section" id="faq">/.test(html)) {
    html = html.replace(/(<section class="content-section" id="faq">)/, (_, m1) => hubNote + '\n\n' + m1);
  } else if (/<section class="faq-section">/.test(html)) {
    html = html.replace(/(<section class="faq-section">)/, (_, m1) => hubNote + '\n\n' + m1);
  } else if (/<\/main>/.test(html)) {
    html = html.replace(/<\/main>/, () => hubNote + '\n</main>');
  }
  fs.writeFileSync(hubPath, html);
}
function main() {
  const dc = ensureDistrictOfColumbiaPages();
  const nh = processNursingHomes();
  const hh = processHomeHealth();
  const hosp = processHospice();
  const other = processOtherProviderTypes();
  updateProvidersHub();
  const snapMed = processSnapAndMedicaidLocalHelp();
  // Inject genuine CMS + CareScout + Licensing local analysis on provider city/DC pages that aren't generated by generator.js
  const PROV_TYPES = ['nursing-homes', 'home-health-agencies', 'hospice-providers', 'assisted-living-facilities', 'memory-care-facilities', 'rehabilitation-centers', 'adult-day-care'];
  let provNarrAdded = 0;
  for (const pt of PROV_TYPES) {
    const ptDir = path.join(PROVIDERS_DIR, pt);
    if (!fs.existsSync(ptDir)) continue;
    for (const st of fs.readdirSync(ptDir)) {
      const stDir = path.join(ptDir, st);
      if (!fs.statSync(stDir).isDirectory()) continue;
      const targets = [{ fp: path.join(stDir, 'index.html'), city: null }];
      for (const sub of fs.readdirSync(stDir)) {
        const subDir = path.join(stDir, sub);
        if (fs.statSync(subDir).isDirectory()) targets.push({ fp: path.join(subDir, 'index.html'), city: sub });
      }
      for (const t of targets) {
        if (!fs.existsSync(t.fp)) continue;
        let html = fs.readFileSync(t.fp, 'utf8');
        if (/name=["']robots["'][^>]*noindex/i.test(html)) continue;
        if (html.includes('state-local-analysis')) continue;
        const paras = localNarratives.buildProviderNarratives(pt, st, t.city);
        const ctx = localNarratives.getLocationContext(st, t.city, 'providers', pt);
        const heading = '2026 Local Care Data & Oversight for ' + ctx.geoLabel;
        const sec = [
          '<!-- wave4-provider-analysis-start -->',
          '    <section class="content-section state-local-analysis" aria-label="' + localNarratives.escHtml(heading) + '">',
          '      <h2>' + localNarratives.escHtml(heading) + '</h2>',
          ...paras.map(p => '      <p>' + localNarratives.escHtml(p) + '</p>'),
          '    </section>',
          '<!-- wave4-provider-analysis-end -->',
        ].join('\n') + '\n';
        html = html.replace(/<!-- wave4-provider-analysis-start -->[\s\S]*?<!-- wave4-provider-analysis-end -->\n?/g, '');
        if (/<section\b[^>]*id=["']faq["'][^>]*>/i.test(html)) {
          html = html.replace(/(<section\b[^>]*id=["']faq["'][^>]*>)/i, (_, m1) => sec + '\n' + m1);
        } else if (/<\/main>/i.test(html)) {
          html = html.replace(/<\/main>/i, () => sec + '\n  </main>');
        }
        // Replace generic static how-to-choose steps & FAQs on provider city pages with genuinely data-backed city-specific steps & FAQs
        html = html.replace(/<p><em>We do not maintain a directory of individual facilities[\s\S]*?<\/em><\/p>/i, '');
        const citySteps = localNarratives.buildProviderHowToChoose(pt, st, t.city);
        const stepsHtml = '<ol class="steps-list">\n' + citySteps.map(s =>
          '        <li>\n          <div class="step-content">\n            <h4>' + localNarratives.escHtml(s.title) + '</h4>\n            <p>' + localNarratives.escHtml(s.description) + '</p>\n          </div>\n        </li>'
        ).join('\n') + '\n      </ol>';
        html = html.replace(/(<section class="content-section" id="how-to-choose">[\s\S]*?)<ol class="steps-list">[\s\S]*?<\/ol>/i, (_, pre) => pre + stepsHtml);
        const ovHtml = localNarratives.buildProviderOverviewHtml(pt, st, t.city);
        html = html.replace(/(<section class="content-section" id="overview">\s*<h2[^>]*>[\s\S]*?<\/h2>\s*)<p>Finding the right[\s\S]*?<\/p>/i, (_, pre) => pre + ovHtml);
        const dirHtml = localNarratives.buildProviderDirectoriesHtml(pt, st, t.city);
        html = html.replace(/(<section class="content-section" id="find-real">\s*<h2[^>]*>[\s\S]*?<\/h2>\s*)<p>Rather than listing[\s\S]*?<\/ul>/i, (_, pre) => pre + dirHtml);
        const qgHtml = localNarratives.buildProviderQualityIntroHtml(pt, st, t.city);
        html = html.replace(/(<section class="content-section" id="quality-guide">\s*<h2[^>]*>[\s\S]*?<\/h2>\s*)[\s\S]*?(?=<\/section>)/i, (_, pre) => pre + qgHtml + '\n    ');
        const payHtml = localNarratives.buildProviderPaymentHtml(pt, st, t.city);
        html = html.replace(/(<section class="content-section" id="payment">\s*<h2[^>]*>[\s\S]*?<\/h2>\s*)[\s\S]*?(?=<\/section>)/i, (_, pre) => pre + payHtml + '\n    ');
        const qs = localNarratives.buildProviderQuestionsToAsk(pt, st, t.city);
        if (qs && qs.length > 0) {
          const qsHtml = '<ul>\n' + qs.map(q => '        <li>' + localNarratives.escHtml(q) + '</li>').join('\n') + '\n      </ul>';
          html = html.replace(/(<section class="content-section" id="questions-to-ask">[\s\S]*?)<ul>[\s\S]*?<\/ul>/i, (_, pre) => pre + qsHtml);
        }
        const faqEngine = pt === 'home-health-agencies' ? 'home-care' : (pt === 'assisted-living-facilities' ? 'providers' : 'long-term-care');
        const ptLbl = ({ 'nursing-homes': 'Nursing Homes', 'home-health-agencies': 'Home Health Agencies', 'hospice-providers': 'Hospice Providers', 'assisted-living-facilities': 'Assisted Living Facilities', 'memory-care-facilities': 'Memory Care Facilities', 'rehabilitation-centers': 'Rehabilitation Centers', 'adult-day-care': 'Adult Day Care Centers' })[pt] || pt;
        const cityFaqs = localNarratives.buildStateSpecificFaqs(faqEngine, st, t.city, ptLbl);
        if (cityFaqs && cityFaqs.length > 0 && /<div class="faq-list">/.test(html)) {
          const faqItemsHtml = '<div class="faq-list">\n' + cityFaqs.map(f =>
            '      <div class="faq-item">\n        <button class="faq-question" aria-expanded="false">' + localNarratives.escHtml(f.q) + '</button>\n        <div class="faq-answer">\n          <p>' + localNarratives.escHtml(f.a) + '</p>\n        </div>\n      </div>'
          ).join('\n') + '\n    </div>';
          html = html.replace(/<div class="faq-list">[\s\S]*?<\/div>\s*(?=<\/section>)/i, () => faqItemsHtml + '\n  ');
        }
        fs.writeFileSync(t.fp, html);
        provNarrAdded++;
      }
    }
  }
  console.log('[wave4/apply-wave4-providers] Added data-backed local analysis to ' + provNarrAdded + ' provider city/DC pages.');
  console.log(`[wave4/apply-wave4-providers] Updated: NH=(${nh.stateUpdated} states, ${nh.cityUpdated} cities), HH=(${hh.stateUpdated} states, ${hh.cityUpdated} cities), Hospice=(${hosp.stateUpdated} states, ${hosp.cityUpdated} cities), DC=${dc.dcCreated}, catIdx=${dc.idxUpdated}, snap+medicaid=${snapMed}, Other local-help=${other.updated} (AL+MC inspection lookups=${other.alMcRegistries}), /providers/ hub=1`);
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
  for (const d of ['low-income-programs/snap', 'medicaid']) { const p = path.join(REPO_ROOT, d); if (fs.existsSync(p)) walk(p); }
  if (fixed) console.log('[wave4/apply-wave4-providers] Normalized fna.usda.gov -> fns.usda.gov on ' + fixed + ' provider pages');
})();
