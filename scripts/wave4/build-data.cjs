'use strict';
/**
 * Wave 4 Data Pipeline:
 * Builds compact per-state CMS Care Compare JSON files under /data/cms/
 * (nh-<state>.json, hh-<state>.json, hospice-<state>.json, city-metro-map.json)
 * and /data/offices/state-offices.json from /workspace/edu-sites/senior-wave4-data/.
 *
 * On Netlify build servers (where external source dir does not exist),
 * this script verifies that the committed /data/cms/ and /data/offices/ files
 * are present and exits cleanly.
 */
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const REPO_ROOT = path.resolve(__dirname, '..', '..');
const SOURCE_DIR = process.env.WAVE4_DATA_DIR || '/workspace/edu-sites/senior-wave4-data';
const CMS_OUT = path.join(REPO_ROOT, 'data', 'cms');
const OFFICES_OUT = path.join(REPO_ROOT, 'data', 'offices');

const STATES = [
  ['AL', 'Alabama', 'alabama'],
  ['AK', 'Alaska', 'alaska'],
  ['AZ', 'Arizona', 'arizona'],
  ['AR', 'Arkansas', 'arkansas'],
  ['CA', 'California', 'california'],
  ['CO', 'Colorado', 'colorado'],
  ['CT', 'Connecticut', 'connecticut'],
  ['DE', 'Delaware', 'delaware'],
  ['DC', 'District of Columbia', 'district-of-columbia'],
  ['FL', 'Florida', 'florida'],
  ['GA', 'Georgia', 'georgia'],
  ['HI', 'Hawaii', 'hawaii'],
  ['ID', 'Idaho', 'idaho'],
  ['IL', 'Illinois', 'illinois'],
  ['IN', 'Indiana', 'indiana'],
  ['IA', 'Iowa', 'iowa'],
  ['KS', 'Kansas', 'kansas'],
  ['KY', 'Kentucky', 'kentucky'],
  ['LA', 'Louisiana', 'louisiana'],
  ['ME', 'Maine', 'maine'],
  ['MD', 'Maryland', 'maryland'],
  ['MA', 'Massachusetts', 'massachusetts'],
  ['MI', 'Michigan', 'michigan'],
  ['MN', 'Minnesota', 'minnesota'],
  ['MS', 'Mississippi', 'mississippi'],
  ['MO', 'Missouri', 'missouri'],
  ['MT', 'Montana', 'montana'],
  ['NE', 'Nebraska', 'nebraska'],
  ['NV', 'Nevada', 'nevada'],
  ['NH', 'New Hampshire', 'new-hampshire'],
  ['NJ', 'New Jersey', 'new-jersey'],
  ['NM', 'New Mexico', 'new-mexico'],
  ['NY', 'New York', 'new-york'],
  ['NC', 'North Carolina', 'north-carolina'],
  ['ND', 'North Dakota', 'north-dakota'],
  ['OH', 'Ohio', 'ohio'],
  ['OK', 'Oklahoma', 'oklahoma'],
  ['OR', 'Oregon', 'oregon'],
  ['PA', 'Pennsylvania', 'pennsylvania'],
  ['RI', 'Rhode Island', 'rhode-island'],
  ['SC', 'South Carolina', 'south-carolina'],
  ['SD', 'South Dakota', 'south-dakota'],
  ['TN', 'Tennessee', 'tennessee'],
  ['TX', 'Texas', 'texas'],
  ['UT', 'Utah', 'utah'],
  ['VT', 'Vermont', 'vermont'],
  ['VA', 'Virginia', 'virginia'],
  ['WA', 'Washington', 'washington'],
  ['WV', 'West Virginia', 'west-virginia'],
  ['WI', 'Wisconsin', 'wisconsin'],
  ['WY', 'Wyoming', 'wyoming'],
];

const BY_ABBR = Object.fromEntries(STATES.map(([abbr, name, slug]) => [abbr, { abbr, name, slug }]));
const BY_SLUG = Object.fromEntries(STATES.map(([abbr, name, slug]) => [slug, { abbr, name, slug }]));

function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\n') {
      row.push(field.replace(/\r$/, ''));
      if (row.length > 1 || row[0] !== '') rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  if (field.length || row.length) {
    row.push(field.replace(/\r$/, ''));
    if (row.length > 1 || row[0] !== '') rows.push(row);
  }
  if (!rows.length) return [];
  const header = rows[0].map((h) => h.trim());
  return rows.slice(1).map((r) => {
    const obj = {};
    for (let j = 0; j < header.length; j++) obj[header[j]] = (r[j] || '').trim();
    return obj;
  });
}

function titleCase(str) {
  if (!str) return '';
  if (str !== str.toUpperCase()) return str.trim();
  const small = new Set(['of', 'and', 'the', 'in', 'at', 'for', 'to', 'by', 'on', 'de', 'la']);
  return str
    .toLowerCase()
    .split(/(\s+|-|\/)/)
    .map((tok, idx) => {
      if (/^\s+$/.test(tok) || tok === '-' || tok === '/') return tok;
      if (idx > 0 && small.has(tok)) return tok;
      if (/^(llc|llp|inc|lp|pc|pa|md|rn|snf|hha|va|us)$/.test(tok)) return tok.toUpperCase();
      return tok.charAt(0).toUpperCase() + tok.slice(1);
    })
    .join('')
    .trim();
}


function sanitizeOfficeUrl(u) {
  if (typeof u !== 'string') return u;
  if (u.includes('validate.perfdrive.com')) {
    try { const ssc = new URL(u).searchParams.get('ssc'); if (ssc && ssc.startsWith('http')) return ssc; } catch {}
    return 'https://mn.gov/dhs/';
  }
  if (u.includes('docs.google.com/document/d/12-lvMvb2Tn230-FN-bC9Tt0N5RjgcaqkvSSaNc0tw84')) return 'https://dfs.wyo.gov/about/contact-us/';
  return u;
}

function intOrNull(v) {
  if (v === '' || v === '-' || v === undefined || v === null) return null;
  const n = parseInt(v, 10);
  return Number.isFinite(n) ? n : null;
}

function floatOrNull(v) {
  if (v === '' || v === '-' || v === undefined || v === null) return null;
  const n = parseFloat(v);
  return Number.isFinite(n) ? n : null;
}

function cleanOwnership(v) {
  const u = (v || '').toUpperCase();
  if (!u) return '';
  if (u.includes('NON-PROFIT') || u.includes('NONPROFIT') || u.includes('NON PROFIT')) return 'Non-Profit';
  if (u.includes('GOVERNMENT') || u.includes('LOCAL') || u.includes('STATE') || u.includes('FEDERAL')) return 'Government';
  if (u.includes('PROPRIETARY') || u.includes('FOR PROFIT') || u.includes('FOR-PROFIT')) return 'For-Profit';
  return titleCase(v);
}

function safeHttps(url) {
  if (!url) return '';
  const u = url.trim();
  if (!/^https?:\/\//i.test(u)) return '';
  return u;
}

function main() {
  const nhCsvPath = path.join(SOURCE_DIR, 'cms', 'nh_facilities_normalized.csv');
  if (!fs.existsSync(nhCsvPath)) {
    // Running on Netlify or an environment without external raw data; verify committed JSONs exist
    const required = [];
    for (const [, , slug] of STATES) {
      required.push(path.join(CMS_OUT, `nh-${slug}.json`));
      required.push(path.join(CMS_OUT, `hh-${slug}.json`));
      required.push(path.join(CMS_OUT, `hospice-${slug}.json`));
    }
    required.push(path.join(CMS_OUT, 'city-metro-map.json'), path.join(CMS_OUT, 'hospice-cahps.json'));
    for (const f of ['state-offices.json', 'local-offices.json', 'assisted-living-registries.json', 'medicaid-local-offices.json']) {
      required.push(path.join(OFFICES_OUT, f));
    }
    const missing = required.filter((f) => !fs.existsSync(f) || fs.statSync(f).size < 2);
    if (missing.length === 0) {
      console.log('[wave4/build-data] External source dir not present; using committed /data/cms/ and /data/offices/ JSONs.');
      return;
    }
    throw new Error('[wave4/build-data] External source dir not present and committed data files are missing: ' + missing.join(', '));
  }

  fs.mkdirSync(CMS_OUT, { recursive: true });
  fs.mkdirSync(OFFICES_OUT, { recursive: true });

  // 1. Nursing Homes
  const nhRows = parseCsv(fs.readFileSync(nhCsvPath, 'utf8'));
  const nhByState = {};
  for (const [abbr] of STATES) nhByState[abbr] = [];

  for (const r of nhRows) {
    if (!nhByState[r.state]) continue;
    nhByState[r.state].push({
      id: r.ccn,
      n: titleCase(r.name),
      c: titleCase(r.city),
      co: titleCase(r.county),
      z: (r.zip || '').slice(0, 5),
      p: r.phone || '',
      b: intOrNull(r.certified_beds) || 0,
      o: intOrNull(r.overall_rating),
      hi: intOrNull(r.health_inspection_rating),
      st: intOrNull(r.staffing_rating),
      qm: intOrNull(r.qm_rating),
      ab: r.abuse_icon === 'Y' ? 1 : 0,
      mc: (r.provider_type || '').toLowerCase().includes('medicaid') ? 1 : 0,
      d1: intOrNull(r.rating_cycle1_total_health_deficiencies),
      fn: Math.round(floatOrNull(r.fines_total_usd) || 0),
      fc: intOrNull(r.fines_count) || 0,
      sf: r.special_focus_status ? 1 : 0,
      cb: r.cbsa_code || '',
      ct: r.cbsa_title || '',
    });
  }

  let nhTotal = 0;
  for (const [abbr, name, slug] of STATES) {
    const list = nhByState[abbr];
    list.sort((a, b) => {
      const oa = a.o ?? -1, ob = b.o ?? -1;
      if (ob !== oa) return ob - oa;
      const ha = a.hi ?? -1, hb = b.hi ?? -1;
      if (hb !== ha) return hb - ha;
      const sa = a.st ?? -1, sb = b.st ?? -1;
      if (sb !== sa) return sb - sa;
      if (b.b !== a.b) return b.b - a.b;
      return a.n.localeCompare(b.n);
    });
    const rated = list.filter((f) => f.o !== null);
    const avgOverall = rated.length
      ? Math.round((rated.reduce((s, f) => s + f.o, 0) / rated.length) * 100) / 100
      : null;
    const summary = {
      count: list.length,
      beds: list.reduce((s, f) => s + f.b, 0),
      avgOverall,
      fiveStar: list.filter((f) => f.o === 5).length,
      oneStar: list.filter((f) => f.o === 1).length,
      medicaidCertified: list.filter((f) => f.mc === 1).length,
      abuseFlagged: list.filter((f) => f.ab === 1).length,
      specialFocus: list.filter((f) => f.sf === 1).length,
      withFines: list.filter((f) => f.fn > 0).length,
      totalFinesUsd: list.reduce((s, f) => s + f.fn, 0),
    };
    nhTotal += list.length;
    const payload = {
      state: name,
      abbr,
      slug,
      source: 'CMS Care Compare',
      released: '2026-12-02',
      processingDate: '2026-11-01',
      summary,
      facilities: list,
    };
    fs.writeFileSync(path.join(CMS_OUT, `nh-${slug}.json`), JSON.stringify(payload));
  }

  // 2. Home Health Agencies
  const hhGzPath = path.join(SOURCE_DIR, 'cms', 'home_health_agencies_normalized.csv.gz');
  const hhRows = parseCsv(zlib.gunzipSync(fs.readFileSync(hhGzPath)).toString('utf8'));
  const hhByState = {};
  for (const [abbr] of STATES) hhByState[abbr] = [];

  for (const r of hhRows) {
    if (!hhByState[r.state]) continue;
    hhByState[r.state].push({
      id: r.ccn,
      n: titleCase(r.name),
      c: titleCase(r.city),
      z: (r.zip || '').slice(0, 5),
      p: r.phone || '',
      ow: cleanOwnership(r.ownership_type),
      q: floatOrNull(r.quality_star_rating),
      nu: (r.offers_nursing || '').toLowerCase() === 'yes' ? 1 : 0,
    });
  }

  let hhTotal = 0;
  for (const [abbr, name, slug] of STATES) {
    const list = hhByState[abbr];
    list.sort((a, b) => {
      const qa = a.q ?? -1, qb = b.q ?? -1;
      if (qb !== qa) return qb - qa;
      return a.n.localeCompare(b.n);
    });
    const rated = list.filter((a) => a.q !== null);
    const avgQuality = rated.length
      ? Math.round((rated.reduce((s, a) => s + a.q, 0) / rated.length) * 100) / 100
      : null;
    const summary = {
      count: list.length,
      ratedCount: rated.length,
      avgQuality,
      fiveStar: list.filter((a) => a.q === 5).length,
      fourPlus: list.filter((a) => a.q !== null && a.q >= 4).length,
      offersNursing: list.filter((a) => a.nu === 1).length,
    };
    hhTotal += list.length;
    const payload = {
      state: name,
      abbr,
      slug,
      source: 'CMS Care Compare',
      released: '2026-12-02',
      summary,
      agencies: list,
    };
    fs.writeFileSync(path.join(CMS_OUT, `hh-${slug}.json`), JSON.stringify(payload));
  }

  // 3. Hospice Providers
  const hospGzPath = path.join(SOURCE_DIR, 'cms', 'hospice_providers_normalized.csv.gz');
  const hospRows = parseCsv(zlib.gunzipSync(fs.readFileSync(hospGzPath)).toString('utf8'));
  const hospByState = {};
  for (const [abbr] of STATES) hospByState[abbr] = [];

  for (const r of hospRows) {
    if (!hospByState[r.state]) continue;
    hospByState[r.state].push({
      id: r.ccn,
      n: titleCase(r.name),
      c: titleCase(r.city),
      co: titleCase(r.county),
      z: (r.zip || '').slice(0, 5),
      p: r.phone || '',
      ow: cleanOwnership(r.ownership_type),
    });
  }

  let hospTotal = 0;
  for (const [abbr, name, slug] of STATES) {
    const list = hospByState[abbr];
    list.sort((a, b) => a.n.localeCompare(b.n));
    const summary = {
      count: list.length,
      nonProfit: list.filter((h) => h.ow === 'Non-Profit').length,
      forProfit: list.filter((h) => h.ow === 'For-Profit').length,
      government: list.filter((h) => h.ow === 'Government').length,
    };
    hospTotal += list.length;
    const payload = {
      state: name,
      abbr,
      slug,
      source: 'CMS Care Compare',
      released: '2026-12-02',
      summary,
      providers: list,
    };
    fs.writeFileSync(path.join(CMS_OUT, `hospice-${slug}.json`), JSON.stringify(payload));
  }

  // 4. City -> Metro mapping from site_provider_city_pages_coverage.csv
  const covPath = path.join(SOURCE_DIR, 'cms', 'site_provider_city_pages_coverage.csv');
  const covRows = parseCsv(fs.readFileSync(covPath, 'utf8'));
  const cityMetroMap = {};
  for (const r of covRows) {
    if (!r.state_slug || !r.city_slug) continue;
    cityMetroMap[`${r.state_slug}/${r.city_slug}`] = {
      stateAbbr: r.state,
      metro: r.metro || '',
      cbsaCode: r.cbsa_code || '',
      nhInCity: intOrNull(r.nursing_homes_in_city) || 0,
      nhInMetro: intOrNull(r.nursing_homes_in_metro) || 0,
    };
  }
  fs.writeFileSync(path.join(CMS_OUT, 'city-metro-map.json'), JSON.stringify(cityMetroMap, null, 1));

  // 5. State Offices JSON (/data/offices/state-offices.json)
  const snapRows = JSON.parse(fs.readFileSync(path.join(SOURCE_DIR, 'offices', 'snap_state_contacts.json'), 'utf8'));
  const medRows = JSON.parse(fs.readFileSync(path.join(SOURCE_DIR, 'offices', 'medicaid_state_contacts.json'), 'utf8'));
  const localCsvRows = parseCsv(fs.readFileSync(path.join(SOURCE_DIR, 'offices', 'local_offices_from_snap_pages.csv'), 'utf8'));

  const snapBySlug = Object.fromEntries(snapRows.map((r) => [r.slug, r]));
  const medByAbbr = Object.fromEntries(medRows.map((r) => [r.state_code, r]));

  const localByState = {};
  for (const r of localCsvRows) {
    // Extract true state_slug and city_slug from page URL: /low-income-programs/snap/<state>/<city>/
    const m = (r.page || '').match(/^\/low-income-programs\/snap\/([^/]+)\/([^/]+)\/?$/);
    if (!m) continue;
    const ctSlug = m[2];
    const stSlug = require('../../engines/lib/place-location').jurisdictionFor(m[1], ctSlug);
    if (!BY_SLUG[stSlug]) continue;
    if (!localByState[stSlug]) localByState[stSlug] = [];
    localByState[stSlug].push({
      citySlug: ctSlug,
      city: require('../../engines/lib/place-location').formatPlaceName(ctSlug.split('-').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ')),
      kind: r.kind || 'Local Office',
      name: r.name || '',
      details: r.details || '',
      phone: r.phones || '',
      url: r.matched_reference_status === '200' ? safeHttps(r.matched_reference_url) : '',
    });
  }

  const stateOffices = {};
  for (const [abbr, name, slug] of STATES) {
    const sn = snapBySlug[slug] || {};
    const md = medByAbbr[abbr] || {};
    // Guard against AL having AK's state_contacts_page in upstream snapshot
    let medContacts = safeHttps(md.state_contacts_page);
    if (abbr === 'AL' && medContacts.includes('alaska.gov')) {
      medContacts = 'https://medicaid.alabama.gov/';
    }
    const snapWeb = safeHttps(sn.snap_website_final) || safeHttps(sn.snap_website);
    const snapDir = safeHttps(sn.local_office_directory_final) || safeHttps(sn.local_office_directory);
    const snapApply = safeHttps(sn.apply_online_final) || safeHttps(sn.apply_online);

    stateOffices[abbr] = {
      state: name,
      abbr,
      slug,
      snap: {
        program: sn.state_program_name || `${name} SNAP`,
        phone: sn.snap_phones || '',
        website: snapWeb,
        localOfficeDirectory: snapDir,
        applyOnline: snapApply,
      },
      medicaid: {
        agency: md.medicaid_agency || `${name} Medicaid`,
        phones: md.phones || '',
        website: safeHttps(md.medicaid_website),
        contactsPage: medContacts,
        eligibilityPage: safeHttps(md.eligibility_page),
        enrollmentPage: safeHttps(md.enrollment_page),
      },
      eldercare: {
        name: 'Eldercare Locator (U.S. Administration on Aging)',
        phone: '1-800-677-1116',
        website: 'https://eldercare.acl.gov/',
      },
      localOffices: localByState[slug] || [],
    };
  }

  const officesPayload = {
    updated: '2026-12-24',
    sources: {
      snap: 'https://www.fns.usda.gov/snap/state-directory',
      medicaid: 'https://www.medicaid.gov/about-us/where-can-people-get-help-medicaid-chip',
      eldercare: 'https://eldercare.acl.gov/',
    },
    states: stateOffices,
  };
  // Keep the committed, hand-verified state-offices.json (corrected URLs, no bot-challenge links)
  // instead of regenerating it from the raw upstream snapshot.
  const stateOfficesPath = path.join(OFFICES_OUT, 'state-offices.json');
  if (fs.existsSync(stateOfficesPath) && fs.statSync(stateOfficesPath).size > 2) {
    console.log('[wave4/build-data] Keeping committed verified data/offices/state-offices.json.');
  } else {
    fs.writeFileSync(stateOfficesPath, JSON.stringify(officesPayload, null, 1));
  }

  console.log(`[wave4/build-data] Built 51-state CMS JSONs: NH=${nhTotal}, HH=${hhTotal}, Hospice=${hospTotal}, Offices=51 states (${localCsvRows.length} local rows)`);
}

main();
