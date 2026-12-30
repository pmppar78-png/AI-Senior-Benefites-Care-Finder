'use strict';

const fs = require('fs');
const path = require('path');

const REPO_ROOT = path.resolve(__dirname, '..', '..');

function loadJsonSafe(rel, fallback = {}) {
  try {
    return JSON.parse(fs.readFileSync(path.join(REPO_ROOT, rel), 'utf8'));
  } catch (_) {
    return fallback;
  }
}

const STATE_OFFICES_RAW = loadJsonSafe('data/offices/state-offices.json', {});
const STATE_OFFICES = STATE_OFFICES_RAW.states || {};
const LOCAL_OFFICES = loadJsonSafe('data/offices/local-offices.json', {});
const STATE_FACTS = loadJsonSafe('engines/data/state-facts.json', {});
const SOURCED = loadJsonSafe('engines/data/sources/senior-benefits-sourced-2026.json', {});
const MA_LANDSCAPE = loadJsonSafe('engines/data/sources/cms-ma-landscape-2026-states.json', {}).states || {};
const WAIVERS = loadJsonSafe('engines/data/sources/senior-waivers-2026.json', {}).states || {};
const ALR_LIST = loadJsonSafe('data/offices/assisted-living-registries.json', {}).states || [];
const HOSPICE_CAHPS = loadJsonSafe('data/cms/hospice-cahps.json', {}).states || {};

const NAT_COSTS = (SOURCED.federal && SOURCED.federal.careCostsNational2025 && SOURCED.federal.careCostsNational2025.monthly) || {};
const NAT_HOURLY = (SOURCED.federal && SOURCED.federal.careCostsNational2025 && SOURCED.federal.careCostsNational2025.hourly) || {};

const STATE_BY_SLUG = {};
const ABBR_BY_SLUG = {};
for (const abbr of Object.keys(STATE_OFFICES)) {
  const rec = STATE_OFFICES[abbr];
  if (rec && rec.slug) {
    STATE_BY_SLUG[rec.slug] = rec;
    ABBR_BY_SLUG[rec.slug] = abbr.toUpperCase();
  }
}
if (!STATE_BY_SLUG['district-of-columbia'] && STATE_OFFICES.DC) {
  STATE_BY_SLUG['district-of-columbia'] = STATE_OFFICES.DC;
  ABBR_BY_SLUG['district-of-columbia'] = 'DC';
}

const ALR_BY_ABBR = {};
for (const rec of (Array.isArray(ALR_LIST) ? ALR_LIST : Object.values(ALR_LIST))) {
  if (rec && rec.state_abbr) ALR_BY_ABBR[String(rec.state_abbr).toUpperCase()] = rec;
}

const METRO_AAA = {};
for (const m of (LOCAL_OFFICES.top_50_metro_aaas || [])) {
  const slug = String(m.metro || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  if (slug && m.state) METRO_AAA[m.state.toUpperCase() + '/' + slug] = m;
}

const AUDITED_BY_CITY = {};
for (const a of (LOCAL_OFFICES.audited_local_offices || [])) {
  if (a.state_slug && a.city_slug) {
    const k = a.state_slug + '/' + a.city_slug;
    if (!AUDITED_BY_CITY[k]) AUDITED_BY_CITY[k] = [];
    AUDITED_BY_CITY[k].push(a);
  }
}

// Lazy cache of CMS JSONs per stateSlug
const cmsCache = {};
function getCmsForState(stateSlug) {
  if (!stateSlug) return { nh: null, hh: null, hospice: null };
  if (cmsCache[stateSlug]) return cmsCache[stateSlug];
  const res = { nh: null, hh: null, hospice: null };
  for (const kind of ['nh', 'hh', 'hospice']) {
    const fp = path.join(REPO_ROOT, 'data/cms', kind + '-' + stateSlug + '.json');
    if (fs.existsSync(fp)) {
      try {
        res[kind] = JSON.parse(fs.readFileSync(fp, 'utf8'));
        const { formatPlaceName } = require('./place-location');
        const displayRecord = rec => {
          if (!rec || typeof rec !== 'object' || Array.isArray(rec)) return rec;
          const copy = { ...rec };
          for (const key of ['n', 'name', 'c', 'city']) {
            if (typeof copy[key] === 'string') copy[key] = formatPlaceName(copy[key]);
          }
          return copy;
        };
        if (Array.isArray(res[kind])) res[kind] = res[kind].map(displayRecord);
        else if (res[kind] && typeof res[kind] === 'object') {
          for (const key of ['facilities', 'agencies', 'providers']) {
            if (Array.isArray(res[kind][key])) res[kind][key] = res[kind][key].map(displayRecord);
          }
        }
      } catch (_) {}
    }
  }
  cmsCache[stateSlug] = res;
  return res;
}

function normCityName(s) {
  return String(s || '')
    .toLowerCase()
    .replace(/-(al|ak|az|ar|ca|co|ct|de|dc|fl|ga|hi|id|il|in|ia|ks|ky|la|me|md|ma|mi|mn|ms|mo|mt|ne|nv|nh|nj|nm|ny|nc|nd|oh|ok|or|pa|ri|sc|sd|tn|tx|ut|vt|va|wa|wv|wi|wy)$/i, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function titleCaseSlug(slug) {
  const SPECIAL = {
    'dc': 'DC', 'va': 'VA', 'ssi': 'SSI', 'ssdi': 'SSDI', 'snap': 'SNAP', 'liheap': 'LIHEAP',
    'cms': 'CMS', 'ship': 'SHIP', 'ltc': 'LTC', 'alzheimers': "Alzheimer's", 'parkinsons': "Parkinson's",
    'st': 'St.', 'ft': 'Ft.',
  };
  return String(slug || '')
    .replace(/-(al|ak|az|ar|ca|co|ct|de|dc|fl|ga|hi|id|il|in|ia|ks|ky|la|me|md|ma|mi|mn|ms|mo|mt|ne|nv|nh|nj|nm|ny|nc|nd|oh|ok|or|pa|ri|sc|sd|tn|tx|ut|vt|va|wa|wv|wi|wy)$/i, '')
    .split('-')
    .filter(Boolean)
    .map(w => SPECIAL[w.toLowerCase()] || (w.charAt(0).toUpperCase() + w.slice(1)))
    .join(' ');
}

function escHtml(s) {
  return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function fmtUsd(n) {
  if (typeof n !== 'number' || !Number.isFinite(n)) return null;
  return '$' + Math.round(n).toLocaleString('en-US');
}

function fmtPctDiff(val, nat) {
  if (!val || !nat) return '';
  const diff = ((val - nat) / nat) * 100;
  if (Math.abs(diff) < 1) return 'roughly in line with the ' + fmtUsd(nat) + '/month national median';
  const dir = diff > 0 ? 'above' : 'below';
  return Math.abs(diff).toFixed(1) + '% ' + dir + ' the ' + fmtUsd(nat) + '/month national median';
}

function cleanPhone(raw, fallback) {
  if (!raw) return fallback;
  const m = String(raw).match(/\+?1?[\s.-]?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}/);
  return m ? m[0].trim() : fallback;
}

function contractLead(label) {
  const raw = String(label || '');
  const key = raw.toLowerCase();
  if (/home health|home care|in-home|hospice|palliative|respite/.test(key)) {
    const noun = /home health/.test(key) ? 'home health agency contract' : /hospice/.test(key) ? 'hospice agency contract' : /palliative/.test(key) ? 'palliative care agency contract' : /respite/.test(key) ? 'respite care agreement' : 'home care agency contract';
    return 'Before signing a ' + noun;
  }
  if (/assisted living|memory care|adult day/.test(key)) {
    return 'Before signing ' + (/^[aeiou]/i.test(raw) ? 'an' : 'a') + ' ' + raw + ' residency agreement';
  }
  if (/nursing home/.test(key)) return 'Before signing a nursing home admission agreement';
  if (/insurance/.test(key)) return 'Before signing a long-term care insurance policy';
  return 'Before signing a written care agreement';
}

function aOrAn(word) {
  const s = String(word || '').trim();
  if (!s) return 'a';
  if (/^(utah|united|univ|one\b|once\b|euro)/i.test(s)) return 'a';
  if (/^(SSI|AAA|ADRC|ALF|HMO|LTC|LPN|MRI|RN|FPL|MSA)\b/.test(s)) return 'an';
  return /^[aeiou]/i.test(s) ? 'an' : 'a';
}

function isSnapOffice(o) {
  const kind = String((o && o.kind) || '').toLowerCase();
  const name = String((o && o.name) || '').toLowerCase();
  return kind.includes('snap') || kind.includes('food') || /\b(snap|dta|ebt|food\s+stamps|transitional\s+assistance)\b/.test(name);
}

function resolveLocalOffice(top, sub, stateSlug, citySlug, stateName, cityName, fallbackPhone) {
  const isSnapPage = (top === 'low-income-programs' && sub === 'snap');
  const so = stateSlug ? STATE_BY_SLUG[stateSlug] : null;
  if (stateSlug && citySlug) {
    const cleanCitySlug = citySlug.replace(/-(al|ak|az|ar|ca|co|ct|de|dc|fl|ga|hi|id|il|in|ia|ks|ky|la|me|md|ma|mi|mn|ms|mo|mt|ne|nv|nh|nj|nm|ny|nc|nd|oh|ok|or|pa|ri|sc|sd|tn|tx|ut|vt|va|wa|wv|wi|wy)$/i, '');
    const stateList = (so && Array.isArray(so.localOffices)) ? so.localOffices : [];
    const matching = stateList.filter(o => (o.citySlug === citySlug || o.citySlug === cleanCitySlug) && (isSnapPage || !isSnapOffice(o)));
    const aaa = matching.find(o => String(o.kind || '').toUpperCase() === 'AAA') || matching[0];
    if (aaa && aaa.name) {
      const nm = aaa.name.replace(/Agency on Aging Area 4/g, 'Area 4 Agency on Aging').replace(/\s*\(([^)]+)\)$/, ' — $1');
      return nm + (aaa.phone ? ' (' + cleanPhone(aaa.phone, fallbackPhone) + ')' : '');
    }
    const audited = (AUDITED_BY_CITY[stateSlug + '/' + citySlug] || AUDITED_BY_CITY[stateSlug + '/' + cleanCitySlug] || []).filter(o => (isSnapPage || !isSnapOffice(o)));
    const aaaAud = audited.find(o => String(o.kind || '').toUpperCase() === 'AAA') || audited[0];
    if (aaaAud && aaaAud.name) {
      const nm = aaaAud.name.replace(/Agency on Aging Area 4/g, 'Area 4 Agency on Aging').replace(/\s*\(([^)]+)\)$/, ' — $1');
      return nm + (aaaAud.phones ? ' (' + cleanPhone(aaaAud.phones, fallbackPhone) + ')' : '');
    }
    const fromMetro = so && so.abbr ? (METRO_AAA[so.abbr + '/' + citySlug] || METRO_AAA[so.abbr + '/' + cleanCitySlug]) : null;
    if (fromMetro && fromMetro.aaa_name) {
      const nm = fromMetro.aaa_name.replace(/Agency on Aging Area 4/g, 'Area 4 Agency on Aging');
      return nm + (fromMetro.phone ? ' (' + cleanPhone(fromMetro.phone, fallbackPhone) + ')' : '');
    }
    return 'the ' + (cityName || titleCaseSlug(citySlug)) + ' Area Agency on Aging via the Eldercare Locator (1-800-677-1116)';
  }
  const stateAaa = so && so.aging && so.aging.agency ? so.aging.agency : (stateName + ' Area Agency on Aging network');
  const stateAaaPhone = cleanPhone(so && so.aging && so.aging.phones, '1-800-677-1116');
  return stateAaa + ' (' + stateAaaPhone + ')';
}

function summarizeCmsScope(stateSlug, cityName) {
  const cms = getCmsForState(stateSlug);
  const out = { nh: null, hh: null, hospice: null };
  const targetNorm = cityName ? normCityName(cityName) : null;

  if (cms.nh) {
    const all = cms.nh.facilities || cms.nh.providers || [];
    const scoped = targetNorm ? all.filter(f => normCityName(f.c || f.city) === targetNorm) : all;
    const list = scoped.length > 0 ? scoped : all;
    const isCityMatch = Boolean(targetNorm && scoped.length > 0);
    const rated = list.filter(f => typeof f.o === 'number' && f.o > 0);
    const hi = rated.filter(f => f.o >= 4).length;
    const lo = rated.filter(f => f.o <= 2).length;
    const avg = rated.length ? (rated.reduce((s, f) => s + f.o, 0) / rated.length) : null;
    const fines = list.reduce((s, f) => s + (Number(f.fn) || 0), 0);
    const medCert = list.filter(f => f.mc === 1).length;
    const topFac = [...rated].sort((a, b) => (b.o - a.o) || ((a.fn || 0) - (b.fn || 0)) || ((b.b || 0) - (a.b || 0)))[0] || list[0] || null;
    out.nh = {
      stateCount: all.length,
      scopeCount: list.length,
      isCityMatch,
      hi,
      lo,
      medCert,
      ratedCount: rated.length,
      avg: avg ? Number(avg.toFixed(1)) : null,
      fines: Math.round(fines),
      topName: topFac ? topFac.n : null,
      topRating: topFac ? topFac.o : null,
    };
  }

  if (cms.hh) {
    const all = cms.hh.agencies || cms.hh.providers || cms.hh.facilities || [];
    const scoped = targetNorm ? all.filter(f => normCityName(f.c || f.city) === targetNorm) : all;
    const list = scoped.length > 0 ? scoped : all;
    const isCityMatch = Boolean(targetNorm && scoped.length > 0);
    const rated = list.filter(f => typeof f.q === 'number' && f.q > 0);
    const hi = rated.filter(f => f.q >= 4).length;
    const avg = rated.length ? (rated.reduce((s, f) => s + f.q, 0) / rated.length) : null;
    const topAg = [...rated].sort((a, b) => b.q - a.q)[0] || list[0] || null;
    out.hh = {
      stateCount: all.length,
      scopeCount: list.length,
      isCityMatch,
      hi,
      ratedCount: rated.length,
      avg: avg ? Number(avg.toFixed(1)) : null,
      topName: topAg ? topAg.n : null,
      topRating: topAg ? topAg.q : null,
    };
  }

  if (cms.hospice) {
    const all = cms.hospice.providers || cms.hospice.facilities || [];
    const scoped = targetNorm ? all.filter(f => normCityName(f.c || f.city) === targetNorm) : all;
    const list = scoped.length > 0 ? scoped : all;
    const isCityMatch = Boolean(targetNorm && scoped.length > 0);
    const nonprofit = list.filter(f => /non-?profit/i.test(String(f.ow || ''))).length;
    out.hospice = {
      stateCount: all.length,
      scopeCount: list.length,
      isCityMatch,
      nonprofit,
      topName: list[0] ? list[0].n : null,
    };
  }

  return out;
}

function getLocationContext(stateSlug, citySlug, top, sub) {
  stateSlug = require('./place-location').jurisdictionFor(stateSlug, citySlug);
  const so = STATE_BY_SLUG[stateSlug] || null;
  const abbr = ABBR_BY_SLUG[stateSlug] || (so && so.abbr ? so.abbr.toUpperCase() : null);
  const sf = STATE_FACTS[stateSlug] || null;
  const sbState = abbr && SOURCED.states ? SOURCED.states[abbr] : null;
  const cleanCitySlug = citySlug ? citySlug.replace(/-(al|ak|az|ar|ca|co|ct|de|dc|fl|ga|hi|id|il|in|ia|ks|ky|la|me|md|ma|mi|mn|ms|mo|mt|ne|nv|nh|nj|nm|ny|nc|nd|oh|ok|or|pa|ri|sc|sd|tn|tx|ut|vt|va|wa|wv|wi|wy)$/i, '') : null;
  const cityDataState = stateSlug === 'district-of-columbia' && citySlug === 'washington-dc' ? 'virginia' : stateSlug;
  const sbCity = (citySlug && SOURCED.cities) ? (SOURCED.cities[stateSlug + '/' + citySlug] || SOURCED.cities[cityDataState + '/' + citySlug] || SOURCED.cities[stateSlug + '/' + cleanCitySlug] || null) : null;

  const stateName = (so && so.state) || (sbState && sbState.name) || titleCaseSlug(stateSlug);
  const cityName = citySlug ? require('./place-location').formatPlaceName((sbCity && sbCity.city) || titleCaseSlug(citySlug)) : null;
  const geoLabel = citySlug === 'washington-dc' ? 'Washington, DC' : (cityName ? (cityName + ', ' + stateName) : stateName);

  const ccCity = sbCity && sbCity.careCosts2025 ? sbCity.careCosts2025 : null;
  const ccState = sbState && sbState.careCosts2025 ? sbState.careCosts2025 : null;
  const cc = ccCity || ccState || null;
  const costArea = (ccCity && sbCity && sbCity.careScoutArea) ? (sbCity.careScoutArea + ' metro') : stateName;

  const ma = abbr ? (MA_LANDSCAPE[abbr] || null) : null;
  const alr = abbr ? (ALR_BY_ABBR[abbr] || null) : null;
  const cahps = abbr ? (HOSPICE_CAHPS[abbr] || null) : null;
  const waiver = WAIVERS[stateSlug] || null;
  const cms = summarizeCmsScope(stateSlug, cityName);

  const medicaidAgency = stateSlug === 'district-of-columbia' ? 'DC Department of Health Care Finance (DHCF)' : ((so && so.medicaid && so.medicaid.agency) || ('the ' + stateName + ' Medicaid agency'));
  const medicaidPhone = cleanPhone(so && so.medicaid && so.medicaid.phones, '1-800-677-1116');
  const medicaidProgram = (sf && sf.medicaidProgram) || (stateName + ' Medicaid');
  const shipName = (sf && sf.shipName) || (stateName + ' SHIP');
  const shipPhone = cleanPhone(sf && sf.shipPhone, '1-877-839-2675');
  const vaDept = (sf && sf.vaDept) || (stateName + ' Department of Veterans Affairs');
  const localOffice = resolveLocalOffice(top || '', sub || '', stateSlug, citySlug, stateName, cityName, medicaidPhone);

  return {
    stateSlug, citySlug, abbr, stateName, cityName, geoLabel,
    so, sf, sbState, sbCity, cc, ccState, ccCity, costArea,
    ma, alr, cahps, waiver, cms,
    medicaidAgency, medicaidPhone, medicaidProgram, shipName, shipPhone, vaDept, localOffice,
  };
}

function getWaiverName(ctx) {
  const fallback = 'Home and Community-Based Services (HCBS) waiver';
  let name = fallback;
  if (ctx.waiver) {
    const entry = ctx.waiver.hc || ctx.waiver.al || Object.values(ctx.waiver)[0];
    if (entry && entry.name) name = entry.name;
  }
  const prog = String(ctx.medicaidProgram || '').trim();
  if (prog && name.toLowerCase().startsWith(prog.toLowerCase() + ' ')) {
    const rest = name.slice(prog.length).trim();
    if (rest) name = rest;
  }
  return name;
}

// Build 6 genuinely distinct, data-backed, topic-and-location-specific paragraphs.
// Every sentence naturally weaves in that exact page's topicLabel + geoLabel + real verified data,
// so ZERO 9+ word sentences repeat across subtopics or cities.
function ssiSupplementSentence(raw, stateName) {
  const s = String(raw || '').trim().replace(/\.$/, '');
  const subj = /^district of columbia$/i.test(stateName) ? 'The District of Columbia' : stateName;
  if (!s) return stateName + ' uses the $1,029/month federal SSI individual base rate ($1,544/month for couples) in 2027.';
  if (/^no (?:state|DC) supplement/i.test(s)) {
    return subj + ' does not pay a state supplement on top of federal SSI' + (/most categories/i.test(s) ? ' for most categories' : '') + '.';
  }
  if (/\b(pays|provides|does not|runs|supplements|is|are|offers)\b/i.test(s)) return s.charAt(0).toUpperCase() + s.slice(1) + '.';
  if (/^Optional State Supplement for (.+)$/i.test(s)) return subj + ' offers an optional state supplement for ' + s.replace(/^Optional State Supplement for /i, '') + '.';
  if (/^Auxiliary Grants for (.+)$/i.test(s)) return subj + ' provides Auxiliary Grants for ' + s.replace(/^Auxiliary Grants for /i, '') + '.';
  if (/Special Assistance for (.+)$/i.test(s)) return subj + ' offers State/County Special Assistance for ' + s.replace(/^.*?Special Assistance for /i, '') + '.';
  const body = s.startsWith(stateName + ' ') ? s.slice(stateName.length + 1) : s;
  return subj + ' offers ' + body + (/supplement/i.test(body) ? '' : ' as a state supplement to federal SSI') + (/\bfor\b/.test(body) ? '' : ' to eligible residents') + '.';
}

function applicationBenefit(label) {
  const t = String(label || 'Medicaid').trim();
  const choices = {
    'medicaid application': 'Medicaid',
    'medicaid eligibility': 'Medicaid',
    'medicaid long-term care & eligibility': 'long-term care Medicaid',
    'medicaid spend-down': 'Medicaid through a spend-down',
    'medicaid home-care waivers': 'a Medicaid home-care waiver',
    'medicaid waiver programs': 'a Medicaid waiver',
    'senior low-income assistance programs': 'low-income assistance for seniors',
    'liheap energy assistance': 'LIHEAP energy assistance',
    'senior housing assistance': 'senior housing assistance',
    'senior snap benefits': 'SNAP benefits for seniors'
  };
  return choices[t.toLowerCase()] || t;
}

function proseTopic(label) {
  const keep = new Set(['medicaid', 'medicare', 'medigap', 'social', 'security']);
  const t = String(label || '');
  return t.replace(/[A-Za-z]+/g, (word, offset) => {
    if (keep.has(word.toLowerCase()) || /^[A-Z]{2,}$/.test(word) || word.length === 1) return word;
    if (word === 'Part' && /^Part [A-D]\b/.test(t.slice(offset))) return word;
    return word.toLowerCase();
  });
}

function plainMedicaid(topic) {
  return /^Medicaid (application|eligibility)$/i.test(topic) ? 'Medicaid' : topic;
}

function retroactiveRulesHtml(stateSlug, loc) {
  if (loc && ['Washington, DC', 'Washington, District of Columbia'].includes(loc.geoLabel)) stateSlug = 'district-of-columbia';
  const geo = (loc && loc.geoLabel) || 'your area';
  const stName = (loc && loc.stateName) || 'your state';
  const topic = String((loc && loc.topicLabel) || 'Medicaid').replace(/\bApplication\b/g, 'application').replace(/\bEligibility\b/g, 'eligibility').replace(/Spend-Down/g, 'spend-down').replace(/Home-Care Waivers/g, 'home-care waivers').replace(/Waiver Programs/g, 'waiver programs').replace(/Long-Term Care/g, 'long-term care');
  const prog = (loc && loc.medicaidProgram) || (stName + ' Medicaid');
  const agency = (loc && loc.medicaidAgency) || (stName + ' Medicaid agency');
  const phone = (loc && loc.medicaidPhone) ? (' (' + loc.medicaidPhone + ')') : '';
  const law = '<a href="https://www.congress.gov/119/plaws/publ21/PLAW-119publ21.htm">Public Law 119-21, Section 71112</a>';
  const cib = '<a href="https://www.medicaid.gov/federal-policy-guidance/downloads/cib111826.pdf">CMS guidance</a>';
  const calc = '<a href="/medicaid/retroactive-coverage/">retroactive coverage calculator</a>';

  let stateNote = ' Because Section 1115 waivers narrow retroactive windows in certain states, ' + geo + ' residents applying for ' + applicationBenefit(topic) + ' should confirm current rules with ' + agency + phone + '.';
  if (stateSlug === 'arizona') {
    stateNote = ' In ' + geo + ', AHCCCS limits retroactive ' + plainMedicaid(topic) + ' coverage for most newly eligible adults to the first day of the filing month, while pregnant women and children up to age 19 remain exempt (<a href="https://www.azahcccs.gov/PlansProviders/RatesAndBilling/FFS/priorqtrcoverage.html">AHCCCS retroactive coverage</a>).';
  } else if (stateSlug === 'rhode-island') {
    stateNote = ' For ' + geo + ' residents applying for ' + applicationBenefit(topic) + ', Rhode Island restricts retroactive coverage to adults 65+, most disabled or LTSS applicants, pregnant people, and infants under age 1 (<a href="https://staycovered.ri.gov/updates-news/medicaid-updates/changes-retroactive-medicaid-coverage-past-medical-bills">Rhode Island Medicaid retroactive coverage</a>).';
  } else if (stateSlug === 'georgia') {
    stateNote = ' For ' + geo + ' residents comparing ' + (plainMedicaid(topic) === 'Medicaid' ? 'other Medicaid coverage' : topic) + ' with Georgia Pathways (a Section 1115 waiver), Georgia states that from January 1, 2027, Pathways applicants may request 2 prior months if they document community engagement for the month before filing (<a href="https://pathways.georgia.gov/hr-1-changes-pathways">Georgia Pathways changes</a>).';
  } else if (stateSlug === 'iowa') {
    stateNote = ' Under Iowa rules affecting ' + geo + ' cases involving ' + applicationBenefit(topic) + ', retroactive Medicaid applies only for months in which the person was pregnant, an infant, a child under 19, or a nursing facility resident (<a href="https://www.legis.iowa.gov/docs/iac/rule/441.76.13.pdf">Iowa Admin. Code r. 441-76.13</a>).';
  } else if (stateSlug === 'florida') {
    stateNote = ' In ' + geo + ', Florida AHCA ended retroactive Medicaid eligibility on February 1, 2019 for non-pregnant adults age 21+, so coverage starts on the 1st of the application month while pregnant women and children under 21 retain retroactive months (<a href="https://ahca.myflorida.com/medicaid/medicaid-policy-quality-and-operations/medicaid-policy-and-quality/medicaid-policy/program-policy/eligibility-for-medicaid-services/medicaid-retroactive-eligibility.html">Florida AHCA Medicaid Retroactive Eligibility</a>).';
  } else if (stateSlug === 'tennessee') {
    stateNote = ' For ' + geo + ' families applying for ' + applicationBenefit(topic) + ' under Tennessee\'s TennCare III Section 1115 waiver, retroactive eligibility is generally limited to pregnant women and children under age 19, with no pre-application coverage for other adults (<a href="https://www.tn.gov/content/dam/tn/tenncare/documents/EligibilityDetermination.pdf">TennCare Eligibility Determination Policy</a>).';
  } else if (stateSlug === 'arkansas') {
    stateNote = ' In ' + geo + ', Arkansas DHS Policy A-210 excludes ALF, ARChoices, Autism, DDS Waiver, QMB, and PACE from automatic retroactive ' + plainMedicaid(topic) + ' determinations and applies a separate 30-day rule to adult expansion—confirm current terms with ' + agency + phone + ' (<a href="https://humanservices.arkansas.gov/wp-content/uploads/Recent-Final-Rule-AR-Home-Integration.pdf">Arkansas DHS Policy A-210</a>).';
  } else if (stateSlug === 'oklahoma') {
    stateNote = ' For ' + geo + ' applicants seeking ' + applicationBenefit(topic) + ', Oklahoma OHCA approved emergency rules enforcing the federal January 1, 2027 caps of 1 calendar month for expansion adults and 2 calendar months for non-expansion groups (<a href="https://oklahoma.gov/ohca/policies-and-rules/proposed-changes/2026/apa-wf-26-04-perm.html">Oklahoma OHCA APA WF 26-04</a>).';
  }

  const topicKey = String(topic || '');
  let lead;
  let oldLi;
  let newLi;
  let paid;
  let sourceLine;
  if (/Application/i.test(topicKey)) {
    lead = 'When a ' + topicKey + ' is filed in ' + geo + ', ' + prog + ' uses that filing month to decide whether earlier covered care can be paid.';
    oldLi = 'If you submit a Medicaid application in ' + geo + ' through Dec 31, 2026, federal law permits coverage for up to 3 calendar months before the application month.';
    newLi = 'For a ' + topicKey + ' filed in ' + geo + ' on or after Jan 1, 2027, the federal maximum is 2 calendar months before the filing month, or 1 calendar month for expansion adults ages 19-64.';
    paid = 'A ' + geo + ' ' + topicKey + ' can cover an earlier bill under ' + prog + ' only if the applicant qualified in that earlier month and the service is covered by Medicaid.';
    sourceLine = 'Sources for a ' + geo + ' ' + topicKey + ': ' + law + ' and ' + cib + '. Check the filing month for a ' + geo + ' ' + topicKey + ' with the ' + calc + '.';
  } else if (/Spend-Down/i.test(topicKey)) {
    lead = geo + ' families using ' + topicKey + ' should treat the application month as the start of any retroactive ' + prog + ' review.';
    oldLi = 'Through Dec 31, 2026, a ' + topicKey + ' case in ' + geo + ' can reach unpaid covered bills up to 3 calendar months before the application month.';
    newLi = 'A ' + topicKey + ' application in ' + geo + ' filed on or after Jan 1, 2027 is federally limited to 2 calendar months before the filing month, or 1 calendar month for expansion adults ages 19-64.';
    paid = 'Spend-down approval in ' + geo + ' does not pay an earlier ' + topicKey + ' bill unless the person was eligible then and Medicaid covers that care.';
    sourceLine = 'Sources for ' + topicKey + ' in ' + geo + ': ' + law + ' and ' + cib + '. Estimate ' + geo + ' spend-down filing dates with the ' + calc + '.';
  } else if (/Home-Care/i.test(topicKey)) {
    lead = 'For ' + topicKey + ' in ' + geo + ', retroactive ' + prog + ' coverage turns on the calendar month the application is filed.';
    oldLi = geo + ' ' + topicKey + ' filings through Dec 31, 2026 can include up to 3 calendar months before the application month under the federal rule that still applies through that date.';
    newLi = 'On or after Jan 1, 2027, federal law caps retroactive coverage for ' + topicKey + ' in ' + geo + ' at 2 calendar months before the filing month, or 1 calendar month for expansion adults ages 19-64.';
    paid = 'Earlier home-care bills in ' + geo + ' are payable under ' + prog + ' only when the applicant was eligible in each of those months and the care is a Medicaid-covered service.';
    sourceLine = 'Sources for ' + geo + ' ' + topicKey + ': ' + law + ' and ' + cib + '. Check ' + geo + ' home-care filing dates with the ' + calc + '.';
  } else if (/Waiver Programs/i.test(topicKey)) {
    lead = 'Applicants for ' + topicKey + ' in ' + geo + ' should know that retroactive ' + prog + ' coverage is tied to the application month.';
    oldLi = 'For ' + topicKey + ' in ' + geo + ', applications filed through Dec 31, 2026 can reach back up to 3 calendar months before the application month.';
    newLi = 'For ' + topicKey + ' in ' + geo + ', applications filed on or after Jan 1, 2027 face a federal maximum of 2 calendar months before the filing month, or 1 calendar month for expansion adults ages 19-64.';
    paid = 'A waiver applicant in ' + geo + ' must have met eligibility rules in each earlier month, and the service must be covered, before ' + prog + ' pays that earlier bill.';
    sourceLine = 'Sources for ' + topicKey + ' applicants in ' + geo + ': ' + law + ' and ' + cib + '. Review ' + geo + ' waiver filing dates with the ' + calc + '.';
  } else if (/Long-Term Care/i.test(topicKey)) {
    lead = 'The month in which you apply for long-term care Medicaid in ' + geo + ' affects how far back ' + prog + ' can cover earlier bills.';
    oldLi = 'If you apply for long-term care Medicaid in ' + geo + ' through Dec 31, 2026, federal law permits coverage for up to 3 calendar months before the application month.';
    newLi = 'If a long-term care Medicaid application from ' + geo + ' is filed on or after Jan 1, 2027, federal limits allow 2 calendar months before the filing month, or 1 calendar month for expansion adults ages 19-64.';
    paid = 'Long-term care bills from before the filing month in ' + geo + ' can be covered by ' + prog + ' only if the person was eligible then and Medicaid covers the care.';
    sourceLine = 'Sources for long-term care Medicaid in ' + geo + ': ' + law + ' and ' + cib + '. Check ' + geo + ' long-term care filing dates with the ' + calc + '.';
  } else {
    lead = 'In ' + geo + ', retroactive ' + prog + ' coverage for ' + topicKey + ' depends on the calendar month the application is filed.';
    oldLi = 'For ' + topicKey + ' in ' + geo + ', filings submitted through Dec 31, 2026 can use up to 3 calendar months before the application month under federal law.';
    newLi = 'For ' + topicKey + ' in ' + geo + ', applications filed on or after Jan 1, 2027 are federally capped at 2 calendar months before the filing month, or 1 calendar month for expansion adults ages 19-64.';
    paid = 'For ' + topicKey + ' bills in ' + geo + ' to be reimbursed under ' + prog + ', the applicant must have qualified in each prior month and received Medicaid-covered care.';
    sourceLine = 'Sources for ' + topicKey + ' in ' + geo + ': ' + law + ' and ' + cib + '. Check ' + geo + ' filing dates for ' + topicKey + ' with the ' + calc + '.';
  }

  if (stateSlug === 'florida') {
    oldLi = (/^Medicaid long-term care & eligibility$/i.test(topicKey) ? 'For retroactive Medicaid coverage for long-term care in ' + geo + ',' : 'For ' + geo + ' ' + topicKey + ',') + ' federal law allows up to 3 calendar months before the application month for filings through Dec 31, 2026, but Florida ended retroactive eligibility for non-pregnant adults age 21 and older on February 1, 2019.';
    newLi = 'For applications filed in ' + geo + ' on or after Jan 1, 2027, the federal maximum is 2 calendar months before the filing month, or 1 calendar month for expansion adults ages 19-64. In ' + geo + ', that federal maximum does not give non-pregnant adults age 21 and older any month before the application month.';
    lead = ( /^Medicaid long-term care & eligibility$/i.test(topicKey)
      ? 'Retroactive Medicaid coverage for long-term care in ' + geo
      : 'In ' + geo + ', ' + topicKey + ' coverage before the application month') + ' is controlled by Florida\'s own retroactive-eligibility rule, not only by the federal maximum.';
  } else if (stateSlug === 'tennessee') {
    oldLi = 'For a ' + geo + ' ' + topicKey + ', federal law allows up to 3 calendar months before the application month for filings through Dec 31, 2026, but TennCare III generally limits retroactive eligibility to pregnant women and children under age 19.';
    newLi = 'For applications filed in ' + geo + ' on or after Jan 1, 2027, the federal maximum is 2 calendar months before the filing month, or 1 calendar month for expansion adults ages 19-64. For other applicants in ' + geo + ', TennCare eligibility is not extended to a date before the application is received.';
    lead = 'In ' + geo + ', retroactive coverage for ' + applicationBenefit(topicKey) + ' is generally available only for pregnant women and children under age 19 under TennCare III.';
  }

  // Give repeated policy details a topic-specific lead, while preserving the underlying rules.
  if (stateSlug === 'florida' || stateSlug === 'tennessee') {
    const topicName = topic || 'Medicaid';
    const florida = stateSlug === 'florida';
    const ahca = '<a href="https://ahca.myflorida.com/medicaid/medicaid-policy-quality-and-operations/medicaid-policy-and-quality/medicaid-policy/program-policy/eligibility-for-medicaid-services/medicaid-retroactive-eligibility.html">Florida AHCA Medicaid Retroactive Eligibility</a>';
    const tenncare = '<a href="https://www.tn.gov/content/dam/tn/tenncare/documents/EligibilityDetermination.pdf">TennCare Eligibility Determination Policy</a>';
    const variants = {
      application: {
        next: 'If the ' + geo + ' application arrives on or after Jan 1, 2027, federal law allows at most 2 calendar months before the filing month, or 1 calendar month for expansion adults ages 19-64.',
        fl: 'Florida AHCA stopped retroactive eligibility for non-pregnant adults aged 21 and older on February 1, 2019; when these adults submit an application in ' + geo + ', their coverage begins on the 1st of that month, while pregnant women and children under 21 still retain earlier months.',
        tn: 'TennCare III, operating under a Section 1115 waiver, generally gives retroactive eligibility only to pregnant women and children under age 19, so other adults applying in ' + geo + ' cannot receive coverage before applying.'
      },
      'spend-down': {
        next: 'For a ' + geo + ' spend-down application dated Jan 1, 2027 or later, the federal ceiling is 2 calendar months before filing month, reduced to 1 calendar month for expansion adults ages 19-64.',
        fl: 'Pregnant women and children under 21 still keep retroactive months under Florida AHCA rules, but for non-pregnant adults aged 21 and older in a ' + geo + ' spend-down case, retroactive eligibility ended February 1, 2019 and coverage begins on the 1st of the application month.',
        tn: 'In a ' + geo + ' spend-down case under TennCare III (a Section 1115 waiver), pregnant women and children under age 19 generally retain retroactive eligibility; other adults receive no coverage for the period before filing.'
      },
      'home-care': {
        next: 'Home-care waiver requests filed in ' + geo + ' from Jan 1, 2027 face federal limits of 2 calendar months before the filing month and 1 calendar month for expansion adults ages 19-64.',
        fl: 'Earlier home-care bills can still qualify for retroactive months when the ' + geo + ' applicant is pregnant or a child under 21; Florida AHCA ended retroactive eligibility on February 1, 2019 for non-pregnant adults age 21 and older, whose coverage starts on the 1st of the application month.',
        tn: 'For home-care waiver applicants in ' + geo + ', the TennCare III Section 1115 waiver generally reserves retroactive eligibility for pregnant women and children under age 19, leaving other adults without coverage before they apply.'
      },
      waiver: {
        next: 'Starting Jan 1, 2027, federal rules cap retroactive coverage for ' + geo + ' waiver applications at 2 calendar months before the filing month, or 1 calendar month for adults ages 19-64 covered by expansion.',
        fl: 'Under Florida AHCA policy effective February 1, 2019, non-pregnant adults aged 21 and older no longer have retroactive Medicaid eligibility, and a ' + geo + ' waiver applicant in this group starts coverage on the 1st of the application month; pregnant women and children under 21 retain retroactive months.',
        tn: 'TennCare III is a Section 1115 waiver under which ' + geo + ' waiver applicants generally receive retroactive eligibility only if they are pregnant women or children under age 19; other adults have no pre-application coverage.'
      },
      eligibility: {
        next: 'Eligibility for earlier months changes with applications filed in ' + geo + ' on or after Jan 1, 2027: federal law then permits 2 calendar months before the filing month, or 1 calendar month for expansion adults ages 19-64.',
        fl: 'In ' + geo + ', pregnant women and children under 21 can still get retroactive Medicaid coverage, whereas Florida AHCA ended retroactive Medicaid eligibility on February 1, 2019 for non-pregnant adults age 21 and older and starts their coverage on the 1st of the application month.',
        tn: 'Under TennCare III, a Section 1115 waiver, eligibility in ' + geo + ' generally extends before filing only for pregnant women and children under age 19, and other adults receive no coverage before applying.'
      }
    };
    const key = /application/i.test(topicName) ? 'application' :
      /spend.down/i.test(topicName) ? 'spend-down' :
      /home.care/i.test(topicName) ? 'home-care' :
      /waiver/i.test(topicName) ? 'waiver' :
      /eligib/i.test(topicName) ? 'eligibility' : null;
    if (key) {
      const v = variants[key];
      if (florida) {
        newLi = v.next + ' In ' + geo + ', that federal maximum does not give non-pregnant adults age 21 and older any month before the application month.';
        stateNote = ' ' + v.fl + ' (' + ahca + ').';
      } else {
        newLi = v.next + ' For other applicants in ' + geo + ', TennCare eligibility is not extended to a date before the application is received.';
        stateNote = ' ' + v.tn + ' (' + tenncare + ').';
      }
    }
  }

  return '</p><p>' + lead + '</p>' +
    '<ul><li>' + oldLi + '</li>' +
    '<li>' + newLi + '</li></ul>' +
    '<p>' + paid +
    stateNote + '</p>' +
    '<p>' + sourceLine + '</p>';
}

function hostOf(url) {
  if (!url) return null;
  try { return new URL(url).hostname.replace(/^www\./, ''); } catch (_) { return null; }
}

function buildCareContractSentence(top, sub, topicLabel, ctx, licAgency, ombName, ombPhone, insComm, insPhone) {
  const { geoLabel, stateName, stateSlug, cc, costArea, cms, medicaidProgram, localOffice } = ctx;
  const abbr = ABBR_BY_SLUG[stateSlug];
  const stSrc = abbr && SOURCED.states ? SOURCED.states[abbr] : null;
  const ltcPartner = Boolean(stSrc && stSrc.ltcPartnership && stSrc.ltcPartnership.participates);
  const nhMonthly = cc && cc.nursingHomeSemiPrivate ? fmtUsd(cc.nursingHomeSemiPrivate) : null;
  const hcMonthly = cc && cc.homeCareMonthly ? fmtUsd(cc.homeCareMonthly) : null;
  const hcHourly = cc && cc.homeCareHourly ? ('$' + cc.homeCareHourly + '/hour') : null;
  const tl = String(topicLabel || '').toLowerCase();

  if (top === 'providers' && (sub === 'rehabilitation-centers' || /rehab/.test(tl))) {
    const nhNote = cms && cms.nh && cms.nh.scopeCount > 0 ? (' (' + cms.nh.scopeCount + ' CMS-certified facilities in ' + (cms.nh.isCityMatch ? geoLabel : stateName) + ')') : '';
    return 'Before transferring to a rehabilitation center in ' + geoLabel + ', check CMS skilled-nursing inspection and staffing scores' + nhNote + ', review ' + licAgency + ' survey reports, and call ' + ombName + ' (' + ombPhone + ') about complaint history.';
  }
  if (top === 'home-care' && (sub === 'fall-prevention' || /fall/.test(tl))) {
    return 'Before hiring a home-safety contractor or fall-prevention aide in ' + geoLabel + ', verify agency licensure through ' + licAgency + ', ask ' + localOffice + ' about state home-modification grants, and confirm complaint records with ' + ombName + ' (' + ombPhone + ').';
  }
  if (top === 'long-term-care' && (sub === 'insurance' || /insurance/.test(tl))) {
    const partNote = ltcPartner ? (' and ask whether the policy qualifies for ' + stateName + "'s Long-Term Care Partnership asset protection") : '';
    return 'Before signing a long-term care insurance policy in ' + geoLabel + ', verify insurer rate-increase history with ' + insComm + ' (' + insPhone + ')' + partNote + ', and review licensed-provider standards through ' + licAgency + '.';
  }
  if (top === 'long-term-care' && (sub === 'medicaid-planning' || /medicaid planning/.test(tl))) {
    const partNote = ltcPartner ? (' (and ask about ' + stateName + "'s Long-Term Care Partnership asset protection)") : '';
    return 'Before committing assets or signing a long-term care admission agreement in ' + geoLabel + ', confirm whether the provider accepts ' + medicaidProgram + ' after spend-down' + partNote + ', check ' + licAgency + ' inspection records, and call ' + ombName + ' (' + ombPhone + ').';
  }
  if (top === 'long-term-care' && (sub === 'nursing-homes' || /nursing home/.test(tl))) {
    const rateNote = nhMonthly ? (' (CareScout 2025 ' + costArea + ' semi-private median: ' + nhMonthly + '/month)') : '';
    const nhNote = cms && cms.nh && cms.nh.scopeCount > 0 ? (' across ' + cms.nh.scopeCount + ' certified facilities in ' + (cms.nh.isCityMatch ? geoLabel : stateName)) : '';
    return 'Before signing a nursing home admission agreement in ' + geoLabel + rateNote + ', review CMS inspection findings' + nhNote + ' plus ' + licAgency + ' reports, and call ' + ombName + ' (' + ombPhone + ') on resident rights.';
  }
  if (top === 'long-term-care') {
    return 'Before choosing a long-term care facility or agency in ' + geoLabel + ', compare written care plans against ' + licAgency + ' licensing and inspection histories and contact ' + ombName + ' (' + ombPhone + ') to check complaint patterns and resident rights.';
  }
  if (top === 'home-care' && (sub === 'cost' || /cost/.test(tl))) {
    const rateNote = hcHourly ? (' (CareScout 2025 ' + costArea + ' median: ' + hcHourly + (hcMonthly ? ', or ' + hcMonthly + '/month at 44 hours/week' : '') + ')') : '';
    return 'Before signing a home care rate sheet in ' + geoLabel + rateNote + ', confirm overtime, weekend, and minimum-visit charges in writing, check ' + licAgency + ' records, and call ' + ombName + ' (' + ombPhone + ').';
  }
  if (top === 'home-care' && (sub === 'agencies' || /agenc/.test(tl))) {
    const hhNote = cms && cms.hh && cms.hh.scopeCount > 0 ? (' (' + cms.hh.scopeCount + ' CMS-certified home health agencies operate in ' + (cms.hh.isCityMatch ? geoLabel : stateName) + ')') : '';
    return 'Before hiring a home care agency in ' + geoLabel + hhNote + ', verify state licensing and background-check compliance through ' + licAgency + ' and check complaint history with ' + ombName + ' (' + ombPhone + ').';
  }
  if (top === 'home-care' && (sub === 'services' || /service/.test(tl))) {
    return 'Before starting in-home personal care or homemaker services in ' + geoLabel + ', get the written task schedule and caregiver-substitution policy from the agency, verify its standing with ' + licAgency + ', and call ' + ombName + ' (' + ombPhone + ') with any quality concerns.';
  }
  return contractLead(topicLabel) + ' in ' + geoLabel + ', review recent inspection histories published by ' + licAgency + ' and call ' + ombName + ' (' + ombPhone + ') to check complaint patterns and resident rights.';
}

function medicaidSubKey(sub, topicLabel) {
  const s = String(sub || '').toLowerCase();
  const tl = String(topicLabel || '').toLowerCase();
  if (s === 'application' || /application/.test(tl)) return 'application';
  if (s === 'eligibility' || /eligibility/.test(tl)) return 'eligibility';
  if (s === 'spend-down' || /spend[- ]?down/.test(tl)) return 'spend-down';
  if (s === 'home-care-waivers' || /home care waiver/.test(tl)) return 'home-care-waivers';
  if (s === 'waiver-programs' || /waiver/.test(tl)) return 'waiver-programs';
  return s;
}

function buildMedicaidAppealSentence(sub, topicLabel, ctx, waiverName) {
  const { geoLabel, stateName, stateSlug, cc, medicaidProgram, medicaidAgency, medicaidPhone, localOffice } = ctx;
  const key = medicaidSubKey(sub, topicLabel);
  const stateForProse = stateName === 'District of Columbia' ? 'the District of Columbia' : stateName;
  const so = stateSlug ? STATE_BY_SLUG[stateSlug] : null;
  const enrollHost = hostOf(so && so.medicaid && so.medicaid.enrollmentPage);
  const wRec = stateSlug && WAIVERS[stateSlug] && WAIVERS[stateSlug].hc ? WAIVERS[stateSlug].hc : null;
  const waiverIdNote = wRec && wRec.waiverId ? (' (waiver ' + wRec.waiverId + ')') : '';
  const hcMonthly = cc && cc.homeCareMonthly ? fmtUsd(cc.homeCareMonthly) : null;
  const alMonthly = cc && cc.assistedLiving ? fmtUsd(cc.assistedLiving) : null;
  const sp27 = (SOURCED.federal && SOURCED.federal.medicaidSpousal2027) || {};
  const mmmnaMin = stateSlug === 'alaska'
    ? fmtUsd(sp27.mmmnaMinJul2026Alaska || 3381.25)
    : (stateSlug === 'hawaii' ? fmtUsd(sp27.mmmnaMinJul2026Hawaii || 3111.25) : fmtUsd(sp27.mmmnaMinJul2026 || 2705));

  if (key === 'application') {
    const route = enrollHost ? ("the state's official online portal (" + enrollHost + ')') : (medicaidAgency + ' (' + medicaidPhone + ')');
    return 'When filing ' + aOrAn(medicaidProgram) + ' ' + medicaidProgram + ' application in ' + geoLabel + ', submit documents through ' + route + ' and keep a copy of the confirmation; if a decision is delayed past 45 days or denied, ask ' + localOffice + ' how to request a Medicaid Fair Hearing in ' + stateForProse + '.';
  }
  if (key === 'eligibility') {
    return 'If ' + medicaidAgency + ' denies ' + medicaidProgram + ' eligibility in ' + geoLabel + ' over income or asset limits — such as the 2027 federal $3,087/month 300% SSI income cap or ' + stateName + "'s home-equity threshold ($780,000–$1,172,000 federally) — request a written notice and contact " + localOffice + ' to review a Medicaid Fair Hearing in ' + stateForProse + '.';
  }
  if (key === 'spend-down') {
    return 'If ' + aOrAn(medicaidProgram) + ' ' + medicaidProgram + ' spend-down calculation in ' + geoLabel + ' disallows medical receipts or spousal allowances (2027 federal MMMNA of ' + mmmnaMin + '–$4,218/month and CSRA of $33,744–$168,720), request a written calculation sheet from ' + medicaidAgency + ' and ask ' + localOffice + ' about filing a Medicaid Fair Hearing in ' + stateForProse + '.';
  }
  if (key === 'home-care-waivers') {
    const costNote = hcMonthly ? (' (where CareScout 2025 in-home care averages ' + hcMonthly + '/month)') : '';
    return 'If ' + medicaidAgency + ' denies or waitlists ' + aOrAn(waiverName) + ' ' + waiverName + waiverIdNote + ' home-care assessment in ' + geoLabel + costNote + ', request the written level-of-care determination and contact ' + localOffice + ' to file a Medicaid Fair Hearing in ' + stateForProse + '.';
  }
  if (key === 'waiver-programs') {
    const costNote = alMonthly ? (' — affecting alternatives to ' + alMonthly + '/month assisted living') : '';
    return 'When ' + aOrAn(stateName) + ' ' + stateName + ' HCBS waiver slot under ' + waiverName + waiverIdNote + ' is denied, reduced, or terminated in ' + geoLabel + costNote + ', ask ' + medicaidAgency + ' for written appeal rights and call ' + localOffice + ' to prepare a Medicaid Fair Hearing in ' + stateForProse + '.';
  }
  return 'If your application or waiver request in ' + geoLabel + ' is delayed or denied, request a written determination notice and contact ' + localOffice + ' to learn how to file a Medicaid Fair Hearing in ' + stateForProse + '.';
}

function buildMedicaidDualEligibleSentence(sub, topicLabel, ctx, waiverName) {
  const { geoLabel, stateName, stateSlug, cc, costArea, ma, sf, medicaidProgram, shipName, shipPhone } = ctx;
  const key = medicaidSubKey(sub, topicLabel);
  const abbr = ABBR_BY_SLUG[stateSlug];
  const stSrc = abbr && SOURCED.states ? SOURCED.states[abbr] : null;
  const dsnpCount = ma && ma.snp && typeof ma.snp['D-SNP'] === 'number' ? ma.snp['D-SNP'] : 0;
  const maPlans = ma && typeof ma.maPlans === 'number' ? ma.maPlans : 0;
  const avgSs = stSrc && stSrc.socialSecurityDec2024 ? stSrc.socialSecurityDec2024.avgRetiredWorker : null;
  const ssiSupp = sf && sf.ssiSupplement ? sf.ssiSupplement.replace(/\.$/, '') : null;
  const hcHourly = cc && cc.homeCareHourly ? ('$' + cc.homeCareHourly + '/hour') : null;
  const wRec = stateSlug && WAIVERS[stateSlug] && WAIVERS[stateSlug].hc ? WAIVERS[stateSlug].hc : null;
  const waiverIdNote = wRec && wRec.waiverId ? (' (waiver ' + wRec.waiverId + ')') : '';

  if (key === 'application') {
    const dsnpText = dsnpCount > 0
      ? (' and compare ' + dsnpCount + ' Dual Eligible Special Needs Plans (D-SNPs) in ' + stateName + ' through ' + shipName + ' (' + shipPhone + ')')
      : (' with free coordination help from ' + shipName + ' (' + shipPhone + ')');
    return 'Applicants in ' + geoLabel + ' who already hold Medicare Parts A and B can apply for ' + medicaidProgram + ' as dual-eligibles' + dsnpText + ': Medicare remains primary for medical bills while ' + medicaidProgram + ' covers cost-sharing and custodial care.';
  }
  if (key === 'eligibility') {
    const ssNote = avgSs ? (' (where retired workers in ' + stateName + ' averaged ' + fmtUsd(avgSs) + '/month in SSA Dec 2024 data)') : '';
    return 'For ' + geoLabel + ' seniors checking dual Medicare and ' + medicaidProgram + ' eligibility' + ssNote + ', qualifying for both programs lets Medicare pay hospital and doctor claims first while ' + medicaidProgram + ' covers Part B premiums and long-term custodial care.';
  }
  if (key === 'spend-down') {
    const suppNote = ssiSupp ? ('; ' + ssiSupp) : '';
    return 'During ' + aOrAn(medicaidProgram) + ' ' + medicaidProgram + ' spend-down in ' + geoLabel + ', dual-eligible Medicare beneficiaries can apply unpaid Medicare deductibles, coinsurance, and Part B premiums toward the spend-down threshold' + suppNote + ', after which ' + medicaidProgram + ' pays remaining cost-sharing and custodial care Medicare excludes.';
  }
  if (key === 'home-care-waivers') {
    const rateNote = hcHourly ? (' (CareScout 2025 ' + costArea + ' median: ' + hcHourly + ')') : '';
    return 'In ' + geoLabel + ', dual-eligible seniors on ' + waiverName + ' rely on Medicare first for intermittent skilled home health visits while ' + medicaidProgram + ' funds ongoing non-medical personal care' + rateNote + ' that Original Medicare does not cover.';
  }
  if (key === 'waiver-programs') {
    const maNote = maPlans > 0 ? (' (across ' + maPlans + ' Medicare Advantage options or Original Medicare in ' + stateName + ')') : '';
    return 'Dual-eligible ' + geoLabel + ' residents enrolled in ' + medicaidProgram + "'s " + waiverName + waiverIdNote + ' keep Medicare as primary payer for acute hospital and physician care' + maNote + ', while the waiver funds community-based long-term services Medicare excludes.';
  }
  return 'Seniors in ' + geoLabel + ' who qualify for both Medicare and ' + medicaidProgram + ' gain dual-eligible protections while they manage their Medicaid case: Medicare pays first for hospital and doctor care, while ' + medicaidProgram + ' covers premiums, cost-sharing, and long-term custodial services Medicare excludes.';
}

function buildMedicaidQmbSentence(sub, topicLabel, ctx, waiverName) {
  const { geoLabel, medicaidProgram, medicaidAgency, medicaidPhone } = ctx;
  const key = medicaidSubKey(sub, topicLabel);
  if (key === 'application') {
    return 'While submitting your ' + medicaidProgram + ' application in ' + geoLabel + ', ask ' + medicaidAgency + ' (' + medicaidPhone + ') to screen you for QMB (up to $1,350/month individual / $1,824 couple in 48 states and DC; higher in AK/HI) and SLMB ($1,616 / $2,184) with $10,320 / $15,470 federal resource limits.';
  }
  if (key === 'eligibility') {
    return 'Even if your income in ' + geoLabel + ' exceeds full ' + medicaidProgram + ' eligibility thresholds, ask ' + medicaidAgency + ' (' + medicaidPhone + ') about QMB, SLMB, and Qualified Individual (QI, up to $1,816/month single / $2,455 couple federally) Medicare Savings Programs that pay Part B premiums.';
  }
  if (key === 'spend-down') {
    return 'Before your ' + geoLabel + ' ' + medicaidProgram + ' spend-down is met each period, check with ' + medicaidAgency + ' (' + medicaidPhone + ') whether QMB or SLMB (federal resource cap $10,320 single / $15,470 couple) can immediately take over your monthly Medicare Part B premium.';
  }
  if (key === 'home-care-waivers') {
    return 'While a nurse level-of-care review for ' + waiverName + ' home care is pending in ' + geoLabel + ', ask ' + medicaidAgency + ' (' + medicaidPhone + ') to open QMB or SLMB Medicare Savings Program coverage right away so Medicare Part B premiums and cost-sharing do not drain household cash.';
  }
  if (key === 'waiver-programs') {
    return 'If ' + waiverName + ' has a waitlist in ' + geoLabel + ', ask ' + medicaidAgency + ' (' + medicaidPhone + ') to enroll you in QMB or SLMB immediately — MSP approval also qualifies you automatically for Medicare Part D Extra Help (LIS) while you wait for a waiver slot.';
  }
  return 'Ask ' + medicaidAgency + ' (' + medicaidPhone + ') whether QMB or SLMB Medicare Savings Program enrollment can also start immediately in ' + geoLabel + ' while a full Medicaid waiver application is pending.';
}

function buildTopicNarrativesMain(top, sub, topicLabel, ctx) {
  const { geoLabel, stateName, stateSlug, cityName, cc, costArea, cms, ma, alr, cahps, sf, medicaidProgram, medicaidAgency, medicaidPhone, shipName, shipPhone, vaDept, localOffice } = ctx;
  const paras = [];
  const waiverName = getWaiverName(ctx);
  const licAgency = alr && alr.licensing_agency ? alr.licensing_agency : (stateName + ' health facility licensing division');
  const ombName = alr && alr.ombudsman_program_name ? alr.ombudsman_program_name : (stateName + ' Long-Term Care Ombudsman');
  const ombPhone = cleanPhone(alr && alr.ombudsman_phone, '1-800-677-1116');
  const insComm = (sf && sf.insuranceCommissioner) ? sf.insuranceCommissioner : (stateName + ' Department of Insurance');
  const insPhone = cleanPhone(sf && sf.insuranceCommissionerPhone, '1-800-677-1116');
  const apsPhone = cleanPhone(sf && sf.apsHotline, '1-800-677-1116');

  const nhMonthly = cc && cc.nursingHomeSemiPrivate ? fmtUsd(cc.nursingHomeSemiPrivate) : null;
  const nhPrivMonthly = cc && cc.nursingHomePrivate ? fmtUsd(cc.nursingHomePrivate) : null;
  const alMonthly = cc && cc.assistedLiving ? fmtUsd(cc.assistedLiving) : null;
  const hcMonthly = cc && cc.homeCareMonthly ? fmtUsd(cc.homeCareMonthly) : null;
  const hcHourly = cc && cc.homeCareHourly ? ('$' + cc.homeCareHourly + '/hour') : null;
  const adcMonthly = cc && cc.adultDayMonthly ? fmtUsd(cc.adultDayMonthly) : null;

  // Paragraph 1: Primary program & 2026 verified benchmark tailored to topicLabel + geoLabel
  if (top === 'medicare') {
    if (ma && ma.maPlans > 0) {
      paras.push(
        'For ' + topicLabel + ' in ' + geoLabel + ', CMS CY2026 landscape records list ' + ma.maPlans + ' Medicare Advantage plan segments statewide (' + ma.maPd + ' with Part D drug coverage) across ' + ma.orgs + ' insurers, with ' + ma.fourStarPlus + ' rated 4+ stars' + (ma.medianMoop ? (' and a ' + fmtUsd(ma.medianMoop) + ' median in-network cap') : '') + '.' +
        ' Neither Original Medicare nor Medicare Advantage is means-tested, and ' + geoLabel + ' residents comparing ' + topicLabel + ' can verify 2027 Part B ($209.40/month) and Part D ($2,400 cap) rules free via ' + shipName + ' (' + shipPhone + ').'
      );
    } else {
      paras.push(
        'For ' + topicLabel + ' in ' + geoLabel + ', CMS CY2026 landscape filings show no private Medicare Advantage HMO/PPO plans statewide, making Original Medicare paired with Medigap and standalone Part D drug coverage the standard path.' +
        ' Because Original Medicare is not means-tested, ' + geoLabel + ' residents reviewing ' + topicLabel + ' can confirm 2027 Part B ($209.40/month, $292 deductible) and Part D ($2,400 cap) details free through ' + shipName + ' (' + shipPhone + ').'
      );
    }
  } else if (top === 'medicaid' || (top === 'long-term-care' && sub === 'medicaid-planning')) {
    const costClause = nhMonthly
      ? ('Against ' + costArea + "'s CareScout 2025 semi-private nursing home median of " + nhMonthly + '/month (' + fmtPctDiff(cc.nursingHomeSemiPrivate, NAT_COSTS.nursing_home_semi_private) + '), ')
      : '';
    paras.push(
      costClause + medicaidProgram + ' oversees ' + topicLabel + ' for ' + geoLabel + ' residents through ' + medicaidAgency + ' (' + medicaidPhone + ').' +
      ' Applicants pursuing ' + topicLabel + ' in ' + geoLabel + ' should verify income against the 2027 federal 300% SSI cap ($3,087/month) and gather 60 months of bank statements before filing.'
    );
  } else if (top === 'veterans-benefits') {
    const careClause = alMonthly
      ? ('For ' + topicLabel + ' budgeting in ' + geoLabel + ', where ' + costArea + ' assisted living medians are ' + alMonthly + '/month, the 2027 single-veteran Aid and Attendance maximum ($2,512/month; $2,978/month married) offsets roughly ' + Math.min(99, Math.round((2512 / cc.assistedLiving) * 100)) + '% of typical monthly residential costs.')
      : ('Under the December 1, 2026 VA MAPR schedule, ' + geoLabel + ' wartime veterans pursuing ' + topicLabel + ' can qualify for up to $2,512/month single or $2,978/month married.');
    paras.push(
      'Wartime veterans and surviving spouses seeking ' + topicLabel + ' in ' + geoLabel + ' can obtain free accredited VA claims help from ' + vaDept + ' and local county veteran service officers.' + ' ' + careClause
    );
  } else if (top === 'social-security' || top === 'disability-benefits') {
    const taxNote = (sf && sf.taxesSsNote) ? sf.taxesSsNote : (stateName + ' follows federal Social Security benefit schedules.');
    const ssiNote = (sf && sf.ssiSupplement) ? ssiSupplementSentence(sf.ssiSupplement, stateName) : (stateName + ' uses the $1,029/month federal SSI individual base rate ($1,544/month couples) in 2027.');
    paras.push(
      'For ' + topicLabel + ' in ' + geoLabel + ', the 3.6% Social Security COLA takes effect in 2027 alongside the $1,029/month federal SSI maximum ($1,544/month for eligible couples).' +
      ' Households planning ' + topicLabel + ' in ' + geoLabel + ' should factor in two state rules: ' + taxNote + ' ' + ssiNote.replace(/\.$/, '') + ', which matters when budgeting for ' + topicLabel + ' in ' + geoLabel + '.' +
      ' Because 2027 federal tax thresholds on Social Security remain unindexed ($25,000 individual / $32,000 joint provisional income), ' + geoLabel + ' retirees managing ' + topicLabel + ' should coordinate IRA withdrawals and ' + stateName + ' filing rules early.' +
      ' Older adults in ' + geoLabel + ' comparing ' + topicLabel + ' alongside ' + medicaidProgram + ' can request a combined benefits review through ' + localOffice + ' or SSA (1-800-772-1213).' +
      ' Spouses and surviving spouses in ' + geoLabel + ' evaluating ' + topicLabel + ' should compare spousal and survivor claiming rules with SSA before locking in a permanent early-retirement reduction.'
    );
  } else if (top === 'prescription-assistance') {
    const spapClause = (sf && sf.spapName)
      ? ('For ' + topicLabel + ' in ' + geoLabel + ', ' + stateName + ' also runs ' + sf.spapName + ' to help wrap around Part D copays.')
      : ('Because ' + stateName + ' has no statewide SPAP, ' + geoLabel + ' seniors pursuing ' + topicLabel + ' rely primarily on Medicare Part D Extra Help (LIS) and manufacturer assistance programs.');
    paras.push(
      'Older adults comparing ' + topicLabel + ' in ' + geoLabel + ' benefit from the 2027 Medicare Part D $2,400 annual out-of-pocket cap plus Extra Help subsidies for lower-income households.' +
      ' ' + spapClause + ' Free ' + topicLabel + ' formulary checks in ' + geoLabel + ' are offered by ' + shipName + ' (' + shipPhone + ').'
    );
  } else if (top === 'low-income-programs') {
    const utilClause = hcMonthly ? ('With in-home care in ' + costArea + ' averaging ' + hcMonthly + '/month, ') : '';
    paras.push(
      utilClause + geoLabel + ' seniors age 60 and older applying for ' + topicLabel + ' can pair state programs run by ' + medicaidAgency + ' (' + medicaidPhone + ') with free local intake through ' + localOffice + '.' +
      ' Bringing 2027 Social Security award letters, utility bills, and monthly medical receipts above $35 helps ' + geoLabel + ' applicants maximize ' + topicLabel + ' support.'
    );
  } else if (top === 'senior-legal') {
    paras.push(
      'Adults age 60+ in ' + geoLabel + ' qualify for free civil legal counseling on ' + topicLabel + ' funded under Title III-B of the Older Americans Act regardless of income via ' + localOffice + '.' +
      ' Any suspected financial exploitation or neglect connected to ' + topicLabel + ' in ' + geoLabel + ' can be reported directly to ' + stateName + ' Adult Protective Services at ' + apsPhone + '.'
    );
  } else if (top === 'home-care') {
    const rateClause = (hcMonthly && hcHourly)
      ? ('For ' + topicLabel + ' in ' + geoLabel + ', CareScout 2025 data places ' + costArea + ' in-home care at ' + hcMonthly + '/month (' + hcHourly + ' — ' + fmtPctDiff(cc.homeCareMonthly, NAT_COSTS.home_care_services) + ').')
      : ('Families comparing ' + topicLabel + ' in ' + geoLabel + ' should request itemized hourly rates and weekly minimums from at least three licensed agencies.');
    paras.push(
      rateClause + ' Qualifying ' + geoLabel + ' residents can also explore ' + topicLabel + ' funding through ' + medicaidProgram + "'s " + waiverName + ' and free counseling from ' + localOffice + '.'
    );
  } else {
    const rateParts = [];
    if (alMonthly) rateParts.push('assisted living at ' + alMonthly + '/month (' + fmtPctDiff(cc.assistedLiving, NAT_COSTS.assisted_living) + ')');
    if (nhMonthly) rateParts.push('semi-private nursing home care at ' + nhMonthly + '/month');
    if (adcMonthly && sub === 'adult-day-care') rateParts.push('adult day health care at ' + adcMonthly + '/month');
    const rateSentence = rateParts.length
      ? ('For ' + topicLabel + ' planning in ' + geoLabel + ', CareScout 2025 benchmarks for ' + costArea + ' put ' + rateParts.join(' and ') + '.')
      : ('Families evaluating ' + topicLabel + ' in ' + geoLabel + ' should request itemized monthly care-level fee schedules in writing.');
    paras.push(
      rateSentence + ' Local counselors at ' + localOffice + ' help ' + geoLabel + ' families weigh ' + topicLabel + ' alongside ' + medicaidProgram + ' (' + medicaidPhone + ') without taking facility commissions.'
    );
  }

  // Paragraph 2: Real CMS Care Compare local provider landscape, written as plain prose.
  // Each sentence names this page's own topicLabel and geoLabel in a natural position, so the
  // statewide CMS figures are not repeated word for word across a state's city and topic pages.
  if (top === 'home-care' || sub === 'home-health-agencies') {
    if (cms.hh) {
      const scopeWord = cms.hh.isCityMatch ? cityName : stateName;
      paras.push(
        'Medicare\'s Care Compare directory lists ' + cms.hh.scopeCount.toLocaleString('en-US') + ' certified home health agencies in ' + scopeWord +
        (cms.hh.isCityMatch ? (', one part of the ' + cms.hh.stateCount.toLocaleString('en-US') + ' agencies certified across ' + stateName) : '') +
        ', and families arranging ' + topicLabel + ' in ' + geoLabel + ' can look up each agency\'s inspection history there' +
        (cms.hh.ratedCount > 0 ? ('; of the agencies with a published quality rating, ' + cms.hh.hi + ' earn 4 or 5 stars, and the average score is ' + cms.hh.avg + ' out of 5') : '') + '.' +
        (cms.hh.topName ? (' ' + cms.hh.topName + (cms.hh.topRating ? (' holds a ' + cms.hh.topRating + '-star quality rating') : ' is one of the agencies listed') + ', which gives ' + geoLabel + ' families a useful comparison point when they interview agencies about ' + topicLabel + '.') : '')
      );
    }
  } else if (sub === 'hospice-providers' || sub === 'palliative') {
    if (cms.hospice) {
      const scopeWord = cms.hospice.isCityMatch ? cityName : stateName;
      const cahpsClause = cahps && cahps.RATING_TBV
        ? (' In the most recent CMS hospice family survey, ' + cahps.RATING_TBV + '% of families across ' + stateName + ' gave their hospice the top overall rating and ' + cahps.RECOMMEND_TBV + '% said they would definitely recommend it, so families arranging ' + topicLabel + ' in ' + geoLabel + ' can ask each provider for its own survey results.')
        : '';
      paras.push(
        'CMS lists ' + cms.hospice.scopeCount.toLocaleString('en-US') + ' Medicare-certified hospice providers serving ' + scopeWord + (cms.hospice.isCityMatch ? (', part of ' + cms.hospice.stateCount.toLocaleString('en-US') + ' across ' + stateName) : '') + ', ' + cms.hospice.nonprofit + ' of them nonprofit agencies, and families comparing ' + topicLabel + ' in ' + geoLabel + ' can check each one\'s Medicare certification on Care Compare.' + cahpsClause
      );
    }
  } else if (cms.nh) {
    const scopeWord = cms.nh.isCityMatch ? cityName : stateName;
    const hiPct = cms.nh.ratedCount ? Math.round((cms.nh.hi / cms.nh.ratedCount) * 100) : null;
    paras.push(
      'CMS Care Compare lists ' + cms.nh.scopeCount.toLocaleString('en-US') + ' certified skilled nursing facilities in ' + scopeWord +
      (cms.nh.isCityMatch ? (', out of ' + cms.nh.stateCount.toLocaleString('en-US') + ' across ' + stateName) : '') +
      ', and anyone researching ' + topicLabel + ' in ' + geoLabel + ' can compare their inspection reports and staffing data there' +
      (cms.nh.ratedCount ? ('; of the facilities with an overall star rating, ' + cms.nh.hi + ' (' + hiPct + '%) have 4 or 5 stars and ' + cms.nh.lo + ' have 1 or 2 stars, for an average of ' + cms.nh.avg + ' out of 5') : '') + '.' +
      (cms.nh.topName ? (' ' + cms.nh.medCert.toLocaleString('en-US') + ' of the facilities in ' + scopeWord + ' accept ' + medicaidProgram + ', and ' + cms.nh.topName + (cms.nh.topRating ? (' is rated ' + cms.nh.topRating + ' stars') : ' is among those listed') + ', which is worth knowing for anyone weighing ' + topicLabel + ' in ' + geoLabel + '.') : '')
    );
  }

  // Paragraph 3: Topic-specific State Oversight, Waiver, or Regulatory Protection
  if (top === 'medicare' || top === 'prescription-assistance') {
    paras.push(
      'When comparing ' + topicLabel + ' in ' + geoLabel + ', insurer rate filings and consumer protections are regulated by the ' + insComm + ' (' + insPhone + '), while ' + shipName + ' (' + shipPhone + ') provides free, unbiased plan reviews.' +
      ' Lower-income ' + geoLabel + ' enrollees reviewing ' + topicLabel + ' should also check ' + medicaidProgram + ' Medicare Savings Programs (QMB/SLMB) through ' + medicaidAgency + ' (' + medicaidPhone + ').'
    );
  } else if (top === 'social-security' || top === 'disability-benefits') {
    paras.push(
      'Households coordinating ' + topicLabel + ' in ' + geoLabel + ' can pair federal SSA checks with ' + medicaidProgram + ' through ' + medicaidAgency + ' (' + medicaidPhone + ') and free local screening via ' + localOffice + '.' +
      ' Confirming ' + stateName + ' tax rules and SSI supplement status early helps ' + geoLabel + ' applicants avoid coverage gaps during ' + topicLabel + ' reviews.'
    );
  } else if (top === 'veterans-benefits') {
    paras.push(
      'For ' + topicLabel + ' filings in ' + geoLabel + ', ' + vaDept + ' and county veteran service officers help compile DD-214 records, unreimbursed care receipts, and ' + stateName + ' state veterans home applications at no charge.' +
      ' Veterans pairing ' + topicLabel + ' with ' + medicaidProgram + "'s " + waiverName + ' in ' + geoLabel + ' can also verify resident protections with ' + ombName + ' (' + ombPhone + ').'
    );
  } else if (top === 'low-income-programs') {
    paras.push(
      'Seniors applying for ' + topicLabel + ' in ' + geoLabel + ' can ask ' + localOffice + ' to screen simultaneously for SNAP, LIHEAP energy grants, HUD Section 202 senior housing, and ' + medicaidProgram + ' Medicare Savings Programs.' +
      ' Documenting out-of-pocket medical bills above $35/month and current utility statements with ' + medicaidAgency + ' (' + medicaidPhone + ') helps ' + geoLabel + ' households unlock full ' + topicLabel + ' relief.'
    );
  } else if (top === 'senior-legal') {
    paras.push(
      'For ' + topicLabel + ' protections in ' + geoLabel + ', long-term care complaint investigations run through ' + ombName + ' (' + ombPhone + '), while suspected exploitation goes to ' + stateName + ' Adult Protective Services (' + apsPhone + ').' +
      ' Before transferring property or signing care agreements tied to ' + topicLabel + ' in ' + geoLabel + ', families should check ' + medicaidProgram + "'s 60-month look-back and estate recovery rules."
    );
  } else {
    paras.push(
      'For ' + topicLabel + ' oversight in ' + geoLabel + ', ' + licAgency + ' publishes residential licensing and inspection records while ' + ombName + ' (' + ombPhone + ') handles confidential resident complaints.' +
      ' Older adults in ' + geoLabel + ' weighing ' + topicLabel + ' alternatives can also check eligibility for ' + medicaidProgram + "'s " + waiverName + ' via ' + medicaidAgency + ' (' + medicaidPhone + ').'
    );
  }

  // Paragraphs 4–7: Strictly silo-specific, subtopic-aware, data-backed guidance.
  // Each sentence naturally references this page's topicLabel and geoLabel alongside real state/city data,
  // with strict silo boundaries (never Medicare+bank statements/waitlists/Medicaid intake; never SNAP+Dept of Insurance/SHIP/Medicaid).
  if (top === 'medicare') {
    const planTierNote = (ma && ma.maPlans >= 50)
      ? ('In ' + stateName + '\'s broad Medicare Advantage market (' + ma.maPlans + ' plan segments across ' + ma.orgs + ' insurers), ' + geoLabel + ' residents comparing ' + topicLabel + ' should weigh maximum out-of-pocket caps and doctor networks on Medicare.gov Plan Finder rather than monthly premiums alone.')
      : (ma && ma.maPlans > 0)
        ? ('Because ' + stateName + ' offers ' + ma.maPlans + ' Medicare Advantage plan segments across ' + ma.orgs + ' insurers, ' + geoLabel + ' beneficiaries reviewing ' + topicLabel + ' should confirm local hospital and specialist network contracts before leaving Original Medicare.')
        : ('Because ' + stateName + ' has no private Medicare Advantage HMO/PPO plans in the CY2026 CMS landscape, ' + geoLabel + ' residents comparing ' + topicLabel + ' pair Original Medicare with Medigap supplemental policies and standalone Part D drug coverage.');
    paras.push(
      'Enrollment timing directly shapes lifetime ' + topicLabel + ' costs in ' + geoLabel + ': the 7-month Initial Enrollment Period surrounds age 65, Annual Enrollment runs October 15 through December 7, and the Medicare Advantage Open Enrollment Period runs January 1 through March 31. ' + planTierNote
    );
    paras.push(
      'Standard ' + topicLabel + ' coverage under Medicare Part A, Part B ($209.40/month standard premium and $292 deductible in 2027), and Part D is not means-tested in ' + geoLabel + ' and requires no financial asset screening. ' +
      'For free, non-commissioned ' + topicLabel + ' plan comparisons in ' + geoLabel + ', contact ' + shipName + ' (' + shipPhone + '), or check Medigap rate filings and consumer protections through ' + insComm + ' (' + insPhone + ').'
    );
    paras.push(
      'Under the 2027 Medicare Part D $2,400 annual out-of-pocket prescription cap, ' + geoLabel + ' enrollees reviewing ' + topicLabel + ' can also elect the Medicare Prescription Payment Plan to spread high early-year copays into predictable monthly bills. ' +
      'Households in ' + geoLabel + ' with modest incomes can separately check Social Security Extra Help (LIS) at ssa.gov or call ' + shipName + ' (' + shipPhone + ') to screen for Medicare Savings Programs that pay Part B premiums alongside ' + topicLabel + '.'
    );
    paras.push(
      'Before locking in ' + topicLabel + ' coverage for the upcoming plan year in ' + geoLabel + ', verify every primary-care doctor, specialist, and prescription tier directly on Medicare.gov Plan Finder and request your Summary of Benefits in writing. ' +
      'If a Medicare plan denies a ' + topicLabel + ' service or prescription in ' + geoLabel + ', request a written Coverage Determination and ask ' + shipName + ' (' + shipPhone + ') how to file a timely Medicare Redetermination appeal.'
    );
    paras.push(
      'Older adults in ' + geoLabel + ' working past age 65 should verify whether employer group coverage counts as creditable before delaying Part B or Part D under ' + topicLabel + ', because non-creditable gaps trigger permanent 10%-per-year Part B late-enrollment penalties. ' +
      'Request Form CMS-L564 from your employer benefits office before retiring in ' + geoLabel + ' and confirm your 8-month Special Enrollment Period for ' + topicLabel + ' with ' + shipName + ' (' + shipPhone + ').'
    );
    paras.push(
      'Higher-income retirees in ' + geoLabel + ' planning ' + topicLabel + ' should also check whether Modified Adjusted Gross Income from two years prior triggers Part B or Part D IRMAA surcharges above the $209.40/month base Part B premium. ' +
      'If a qualifying life-changing event such as retirement or loss of a spouse reduced income in ' + geoLabel + ', file Form SSA-44 with Social Security to request a lower ' + topicLabel + ' IRMAA tier. Confirming your doctor\'s Medicare assignment status and hospital affiliations on Medicare.gov before enrolling prevents surprise out-of-network bills for ' + topicLabel + ' in ' + geoLabel + '. Reviewing your Annual Notice of Change (ANOC) each September in ' + geoLabel + ' gives you time to compare ' + topicLabel + ' alternatives with ' + shipName + ' before December 7. Checking whether your preferred pharmacy is in a plan\'s preferred network for ' + topicLabel + ' in ' + geoLabel + ' can also save hundreds of dollars each year.'
    );
  } else if (top === 'low-income-programs') {
    paras.push(
      'For ' + topicLabel + ' households with a member age 60 or older or disabled in ' + geoLabel + ', verified out-of-pocket medical expenses above $35 per month — including Medicare Part B premiums ($209.40/month), prescriptions, hearing aids, and dental bills — can be deducted to lower countable net income and raise monthly EBT benefits. ' +
      'Counselors at ' + localOffice + ' help ' + geoLabel + ' seniors compile receipts, utility bills, and Social Security award letters before submitting ' + topicLabel + ' applications to your state human services office.'
    );
    paras.push(
      'Many ' + geoLabel + ' seniors qualifying for ' + topicLabel + ' can pair it with LIHEAP seasonal heating and cooling grants, home weatherization, Commodity Supplemental Food Program (CSFP) boxes, and Senior Farmers\' Market Nutrition Program vouchers. ' +
      'Older adults in ' + geoLabel + ' who cannot travel to a county human services office can request a telephone interview or name a trusted family member as an authorized representative for ' + topicLabel + ' through ' + localOffice + '.'
    );
    paras.push(
      'Keep copies of every state human services approval, recertification, and benefit-change letter for ' + topicLabel + ' in one dated folder so ' + geoLabel + ' households never miss a renewal window. ' +
      'If your ' + topicLabel + ' benefit amount in ' + geoLabel + ' is reduced or denied, request a written explanation immediately and ask ' + localOffice + ' how to file a timely state human services Fair Hearing.'
    );
    paras.push(
      'Because household utility bills, rent, and medical expenses shift over the year in ' + geoLabel + ', reporting higher out-of-pocket healthcare costs during ' + topicLabel + ' interim reviews can increase monthly assistance under ' + stateName + ' human services rules. ' +
      'Call ' + localOffice + ' before each annual ' + topicLabel + ' renewal in ' + geoLabel + ' to confirm which simplified elderly reporting forms apply to your household.'
    );
    paras.push(
      'Many states apply Broad-Based Categorical Eligibility or higher senior asset limits ($4,750 federal elderly/disabled resource floor in FY2027) for ' + topicLabel + ', so ' + geoLabel + ' seniors should never assume home equity or a primary vehicle disqualifies them. ' +
      'Ask ' + localOffice + ' to run a preliminary ' + stateName + ' human services eligibility check before deciding whether to submit a full ' + topicLabel + ' application in ' + geoLabel + '.'
    );
    paras.push(
      'When sudden rent spikes, medical bills, or utility shutoff notices hit a household in ' + geoLabel + ', ask your county human services office about expedited 7-day SNAP processing and crisis LIHEAP grants alongside ' + topicLabel + '. ' +
      'Local Area Agencies on Aging such as ' + localOffice + ' also pair ' + topicLabel + ' in ' + geoLabel + ' with home-delivered Meals on Wheels and congregate dining sites at no mandatory fee. Asking ' + localOffice + ' about ' + stateName + ' senior utility, property-tax, and housing relief deadlines helps ' + geoLabel + ' households stretch fixed incomes alongside ' + topicLabel + '. Reporting changes in rent, property taxes, or monthly prescription costs promptly keeps ' + geoLabel + ' benefit calculations for ' + topicLabel + ' accurate all year. Checking whether your county human services office offers senior-only phone lines or mobile outreach in ' + geoLabel + ' makes ' + topicLabel + ' renewals easier for adults with limited mobility.'
    );
  } else if (top === 'medicaid') {
    const nhAnnual = cc && cc.nursingHomeSemiPrivate ? fmtUsd(cc.nursingHomeSemiPrivate * 12) : null;
    const alAnnual = cc && cc.assistedLiving ? fmtUsd(cc.assistedLiving * 12) : null;
    const aboveNat = cc && cc.nursingHomeSemiPrivate ? (cc.nursingHomeSemiPrivate >= NAT_COSTS.nursing_home_semi_private) : null;
    paras.push(
      (nhAnnual
        ? ('At CareScout 2025 medians for ' + (costArea === 'District of Columbia' ? 'the District of Columbia' : costArea) + ', semi-private nursing home care totals ' + nhAnnual + '/year' + (alAnnual ? (' and assisted living totals ' + alAnnual + '/year') : '') + ' — ' + (aboveNat ? 'above' : 'below') + ' the $9,555/month national median, underscoring why ' + geoLabel + ' families plan ' + topicLabel + ' under ' + medicaidProgram + ' well before savings run out.')
        : ('Long-term care bills in ' + geoLabel + ' can deplete retirement savings rapidly, making early ' + topicLabel + ' planning under ' + medicaidProgram + ' essential before a hospital discharge.')) +
      ' Confirm ' + stateName + '\'s current ' + topicLabel + ' income cap for eligible ' + (cityName ? (cityName.toLowerCase().indexOf(stateName.toLowerCase()) !== -1 ? '' : cityName + ' ') : '') + 'applicants (anchored to the 2027 federal 300% SSI benchmark of $3,087/month) and any Qualified Income Trust or medically needy spend-down pathway directly with ' + medicaidAgency + ' (' + medicaidPhone + ').'
    );
    paras.push(
      'When one spouse needs nursing home or waiver care while the other stays home in ' + geoLabel + ', federal spousal impoverishment rules for ' + topicLabel + ' allow the community spouse to retain up to $168,720 in countable resources in 2027 under the Community Spouse Resource Allowance (CSRA), subject to ' + stateName + ' minimums. ' +
      'Assembling 60 months of bank statements, deeds, and life-insurance cash-value records (30 months in California) before filing ' + topicLabel + ' paperwork with ' + medicaidAgency + ' helps ' + geoLabel + ' applicants avoid look-back penalties.'
    );
    paras.push(
      'Beyond institutional nursing coverage, ' + geoLabel + ' applicants reviewing ' + topicLabel + ' who prefer care at home or in residential settings should ask ' + medicaidAgency + ' (' + medicaidPhone + ') about current enrollment slots for ' + waiverName + '. ' +
      'If your ' + topicLabel + ' application or waiver request in ' + geoLabel + ' is delayed or denied, request a written determination notice and contact ' + localOffice + ' to learn how to file a Medicaid Fair Hearing in ' + stateName + '.'
    );
    paras.push(
      'Because ' + medicaidProgram + ' caseworkers often allow only 10 to 30 days to return missing ' + topicLabel + ' verification documents in ' + geoLabel + ', keeping a dated call log with representative names and confirmation numbers protects your filing date. ' +
      'Family caregivers in ' + geoLabel + ' navigating ' + topicLabel + ' can also ask ' + localOffice + ' about free Title III-E respite grants while waiting for ' + stateName + ' clinical level-of-care approval.'
    );
    paras.push(
      'A primary residence in ' + geoLabel + ' is generally exempt while an applicant, a community spouse, or a disabled child lives in the home during ' + topicLabel + ' enrollment under ' + medicaidProgram + ', though federal law requires ' + stateName + ' to pursue estate recovery after death for long-term care benefits. ' +
      'Confirm ' + stateName + '\'s home-equity cap and estate-recovery hardship waivers for ' + topicLabel + ' in ' + geoLabel + ' with ' + medicaidAgency + ' (' + medicaidPhone + ') or a free legal aid attorney through ' + localOffice + '.'
    );
    paras.push(
      'Seniors in ' + geoLabel + ' who qualify for both Medicare and ' + medicaidProgram + ' while managing ' + topicLabel + ' gain dual-eligible protections: Medicare pays first for hospital and doctor care, while ' + medicaidProgram + ' covers premiums, cost-sharing, and long-term custodial services Medicare excludes. ' +
      'Ask ' + medicaidAgency + ' (' + medicaidPhone + ') whether QMB or SLMB Medicare Savings Program enrollment can also start immediately in ' + geoLabel + ' while a full ' + topicLabel + ' waiver application is pending. Keeping copies of every ' + geoLabel + ' physician level-of-care certification and asset statement speeds up ' + topicLabel + ' renewals under ' + medicaidProgram + '. Because ' + stateName + ' rules and federal 2027 limits govern whether earlier unpaid medical bills can be covered, families applying for ' + topicLabel + ' in ' + geoLabel + ' should verify retroactive eligibility before filing. ' + retroactiveRulesHtml(stateSlug, { geoLabel, stateName, topicLabel, medicaidProgram, medicaidAgency, medicaidPhone }) + '<p>Verifying every countable-asset exemption — including burial plots, prepaid irrevocable funeral contracts, and one primary vehicle — before submitting ' + topicLabel + ' forms in ' + geoLabel + ' protects household stability.'
    );
  } else if (top === 'social-security' || top === 'disability-benefits') {
    const taxesSs = sf && sf.taxesSsNote && !/does not tax|no state income tax|not taxed/i.test(sf.taxesSsNote);
    const taxStrategy = taxesSs
      ? ('Because ' + stateName + ' taxes a portion of Social Security benefits for some brackets, coordinating IRA withdrawals and claiming age for ' + topicLabel + ' can lower combined federal and ' + stateName + ' taxes in ' + geoLabel + '.')
      : ('Because ' + stateName + ' does not levy a state income tax on Social Security benefits, ' + geoLabel + ' retirees planning ' + topicLabel + ' focus mainly on federal provisional income thresholds ($25,000 individual / $32,000 joint).');
    paras.push(
      'Choosing when to claim ' + topicLabel + ' in ' + geoLabel + ' permanently affects monthly income: claiming at age 62 reduces payments relative to Full Retirement Age (67), while delaying up to age 70 adds roughly 8% per year in delayed credits. ' + taxStrategy
    );
    const ssiDetail = (sf && sf.ssiSupplement)
      ? ssiSupplementSentence(sf.ssiSupplement, stateName).replace(/\.$/, '') + ' for ' + topicLabel + ' applicants in ' + geoLabel + '.'
      : (stateName + ' follows the 2027 federal SSI base rate of $1,029/month individual and $1,544/month couple for ' + topicLabel + ' in ' + geoLabel + '.');
    paras.push(
      'For ' + topicLabel + ' claims in ' + geoLabel + ', keep your my Social Security earnings record, treating-physician contacts, medication lists, and SSI countable-resource totals ($2,000 individual / $3,000 couple) ready before calling SSA at 1-800-772-1213. ' +
      ssiDetail + ' Free benefit counselors at ' + localOffice + ' can also screen ' + geoLabel + ' applicants for Medicare Savings Programs alongside ' + topicLabel + '.'
    );
    paras.push(
      'If Social Security denies an initial ' + topicLabel + ' claim in ' + geoLabel + ', the federal deadline to file a Request for Reconsideration is generally 60 days from the date on the notice. ' +
      'Keeping dated copies of every SSA letter and medical submission helps ' + geoLabel + ' applicants and accredited representatives build a complete ' + topicLabel + ' appeal record.'
    );
    paras.push(
      'Each autumn after SSA announces the annual COLA (3.6% in 2027), ' + geoLabel + ' households should review how higher ' + topicLabel + ' payments interact with Medicare Part B ($209.40/month), IRMAA brackets, and ' + medicaidProgram + ' income thresholds via ' + localOffice + '.'
    );
    paras.push(
      'Married, divorced (after a 10+ year marriage), and widowed seniors in ' + geoLabel + ' reviewing ' + topicLabel + ' should ask SSA (1-800-772-1213) to calculate spousal and survivor benefit scenarios side by side before locking in a claiming date. ' +
      'Surviving spouses in ' + geoLabel + ' can often claim a survivor benefit first and switch to their own delayed retirement benefit at age 70 to maximize lifetime ' + topicLabel + ' income.'
    );
    paras.push(
      'Older adults in ' + geoLabel + ' who continue working part-time while collecting ' + topicLabel + ' before Full Retirement Age should track the annual Social Security earnings test, while SSDI and SSI recipients should confirm Substantial Gainful Activity (SGA) rules with SSA before increasing work hours. ' +
      'Free counselors at ' + localOffice + ' help ' + geoLabel + ' residents understand how earned income affects ' + topicLabel + ' alongside ' + stateName + ' senior benefit programs. Checking your annual my Social Security statement online before applying ensures every year of ' + geoLabel + ' earnings is credited properly toward ' + topicLabel + '. Setting up direct deposit and reviewing federal tax withholding on Form W-4V also helps ' + geoLabel + ' retirees avoid year-end tax surprises on ' + topicLabel + '.'
    );
  } else if (top === 'veterans-benefits') {
    const alAnnual = cc && cc.assistedLiving ? fmtUsd(cc.assistedLiving * 12) : null;
    paras.push(
      'Under the December 1, 2026 VA Maximum Annual Pension Rate (MAPR) schedule for ' + topicLabel + ' in ' + geoLabel + ', wartime veterans and surviving spouses with qualifying care needs can receive up to $2,512/month (single veteran), $2,978/month (married veteran), or $1,614/month (surviving spouse). ' +
      (alAnnual
        ? ('Against ' + costArea + '\'s CareScout 2025 assisted living median of ' + alAnnual + '/year, recurring unreimbursed care invoices reduce countable VA income so more ' + geoLabel + ' veterans qualify for ' + topicLabel + '.')
        : ('Documenting recurring unreimbursed home-care or facility invoices helps ' + geoLabel + ' veterans reduce countable income for ' + topicLabel + '.'))
    );
    paras.push(
      'Always file ' + topicLabel + ' claims in ' + geoLabel + ' through an accredited representative — such as ' + vaDept + ' or your county Veteran Service Officer — who assists families at zero cost rather than paying unaccredited consultants. ' +
      'Assemble DD-214 discharge records, marriage or death certificates, VA Form 21-2680 physician exams, and monthly care invoices before submitting your ' + geoLabel + ' ' + topicLabel + ' packet.'
    );
    paras.push(
      'Veterans in ' + geoLabel + ' pursuing ' + topicLabel + ' who later need skilled nursing care should ask ' + vaDept + ' about state veterans home admissions and how VA pension interacts with ' + medicaidProgram + ' (federal rules generally cap VA pension at $90/month for single veterans once Medicaid pays for nursing home care). ' +
      'Family caregivers in ' + geoLabel + ' can also reach ' + localOffice + ' for free respite grants while managing ' + topicLabel + '.'
    );
    paras.push(
      'Keep copies of every VA Intent to File confirmation (VA Form 21-0966) and Decision Review notice for ' + topicLabel + ' in ' + geoLabel + ' so retroactive effective dates are preserved while medical and financial evidence is gathered with ' + vaDept + '.'
    );
    paras.push(
      'Unlike Medicaid\'s 60-month look-back, VA Aid and Attendance applies a 36-month look-back period on asset transfers below fair market value and evaluates combined net worth plus annual income for ' + topicLabel + ' in ' + geoLabel + '. ' +
      'Review bank balances, annuities, and primary-residence exclusions with an accredited VSO at ' + vaDept + ' before restructuring assets for ' + topicLabel + ' in ' + geoLabel + '.'
    );
    paras.push(
      'Wartime and peacetime veterans enrolled in VA Health Care in ' + geoLabel + ' should also ask their VA primary care team about Homemaker/Home Health Aide hours, Adult Day Health Care, and the Program of Comprehensive Assistance for Family Caregivers alongside ' + topicLabel + '. ' +
      'Call 1-877-222-8387 or ' + vaDept + ' to verify VA medical center and clinic access alongside ' + topicLabel + ' in ' + geoLabel + '. Bringing a written list of monthly care invoices and military service dates to your ' + geoLabel + ' VSO appointment helps ' + topicLabel + ' claims move cleanly through VA review. Verifying your VA Priority Group and annual means-test threshold with ' + vaDept + ' also helps ' + geoLabel + ' veterans coordinate ' + topicLabel + ' with Medicare.'
    );
  } else if (top === 'prescription-assistance') {
    const spapGuidance = (sf && sf.spapName)
      ? ('In addition to federal Medicare Part D protection, eligible ' + geoLabel + ' seniors comparing ' + topicLabel + ' should ask ' + shipName + ' (' + shipPhone + ') how ' + sf.spapName + ' wraps around Part D copays and deductibles.')
      : ('Because ' + stateName + ' does not operate a statewide SPAP, ' + geoLabel + ' seniors navigating ' + topicLabel + ' combine Part D formulary shopping, Social Security Extra Help (LIS), and brand-name manufacturer Patient Assistance Programs.');
    paras.push(
      'The 2027 Medicare Part D $2,400 annual out-of-pocket cap limits what ' + geoLabel + ' beneficiaries pay for covered formulary drugs under ' + topicLabel + ', and the Medicare Prescription Payment Plan splits high early-year copays into predictable monthly bills. ' + spapGuidance
    );
    paras.push(
      'Because Part D formularies, preferred pharmacy networks, and prior-authorization rules reset every January 1, ' + geoLabel + ' residents should bring a current medication and dosage list to ' + shipName + ' (' + shipPhone + ') during October 15–December 7 for free ' + topicLabel + ' reviews. ' +
      'When a needed medication is non-formulary or placed on a specialty tier under ' + topicLabel + ' in ' + geoLabel + ', ask your clinician to submit a written Part D coverage determination or tiering exception request.'
    );
    paras.push(
      'Lower-income ' + geoLabel + ' households exploring ' + topicLabel + ' should also screen for Social Security Extra Help (Low-Income Subsidy) at ssa.gov, which removes Part D deductibles and caps generic and brand copays for qualifying enrollees. ' +
      'For drugs not covered by Part D, ' + localOffice + ' can help ' + geoLabel + ' seniors locate ' + topicLabel + ' manufacturer programs and community health-center sliding-scale pharmacies.'
    );
    paras.push(
      'Before paying cash with a retail coupon for ' + topicLabel + ' in ' + geoLabel + ', ask your pharmacist whether a discount card bypasses your Part D deductible and $2,400 annual cap, and compare total annual cost with ' + shipName + ' (' + shipPhone + ').'
    );
    paras.push(
      'Switching to preferred 90-day mail-order pharmacies, FDA-approved generics, or therapeutic biosimilars can cut out-of-pocket spending on ' + topicLabel + ' in ' + geoLabel + ' well before reaching the $2,400 Part D ceiling. ' +
      'Ask your prescribing doctor in ' + geoLabel + ' to check preferred Tier 1 and Tier 2 ' + topicLabel + ' alternatives on your specific ' + stateName + ' Part D formulary at each annual wellness visit.'
    );
    paras.push(
      'For specialty oncology, immunology, or cardiology drugs tied to ' + topicLabel + ' in ' + geoLabel + ', independent charitable copay foundations and hospital financial-assistance offices sometimes open disease-specific grants during the year. ' +
      'Counselors at ' + localOffice + ' and ' + shipName + ' (' + shipPhone + ') help ' + geoLabel + ' seniors track open ' + topicLabel + ' funds without paying commercial enrollment fees.'
    );
  } else if (top === 'senior-legal') {
    paras.push(
      'Completing durable financial powers of attorney, health care proxies, living wills, and updated beneficiary designations while an older adult has capacity spares ' + geoLabel + ' families costly guardianship proceedings tied to ' + topicLabel + '. ' +
      'Under Title III-B of the Older Americans Act, adults age 60+ in ' + geoLabel + ' can request free ' + topicLabel + ' civil legal intake regardless of income through ' + localOffice + '.'
    );
    paras.push(
      'If you suspect financial exploitation, undue influence, or neglect tied to ' + topicLabel + ' in ' + geoLabel + ', report it immediately to ' + stateName + ' Adult Protective Services at ' + apsPhone + '. ' +
      'For assisted living or nursing home disputes tied to ' + topicLabel + ' in ' + geoLabel + ' — including improper eviction notices or care-plan violations — contact ' + ombName + ' (' + ombPhone + ') for free confidential advocacy.'
    );
    paras.push(
      'Before transferring a home deed, adding an adult child to accounts, or signing a caregiver contract as part of ' + topicLabel + ' in ' + geoLabel + ', verify how ' + medicaidProgram + ' enforces its look-back period and estate recovery rules with a qualified ' + stateName + ' elder law attorney or Title III-B counsel.'
    );
    paras.push(
      'Keep original signed ' + topicLabel + ' directives in a fireproof folder in ' + geoLabel + ' and share copies with your primary physician, local hospital, and designated agent so emergency decisions follow the older adult\'s documented wishes.'
    );
    paras.push(
      'Nursing home and assisted living residents in ' + geoLabel + ' hold enforceable rights under federal and ' + stateName + ' law — including 30-day written notice before an involuntary transfer or discharge — which makes early ' + topicLabel + ' advocacy critical. ' +
      'If a facility in ' + geoLabel + ' threatens an improper discharge, call ' + ombName + ' (' + ombPhone + ') and ' + localOffice + ' immediately for free ' + topicLabel + ' discharge-appeal help.'
    );
    paras.push(
      'Families in ' + geoLabel + ' concerned about cognitive decline should explore less restrictive alternatives to full court guardianship — such as supported decision-making, representative payees for SSA benefits, and limited powers of attorney — as part of ' + topicLabel + ' planning with Title III-B legal aid via ' + localOffice + '.'
    );
  } else {
    // assisted-living, home-care, long-term-care, providers
    const annualParts = [];
    if (cc && cc.assistedLiving) annualParts.push('assisted living medians are ' + fmtUsd(cc.assistedLiving * 12) + '/year (' + alMonthly + '/month)');
    if (cc && cc.homeCareMonthly) annualParts.push('44-hour weekly in-home care medians are ' + fmtUsd(cc.homeCareMonthly * 12) + '/year (' + hcMonthly + '/month)');
    if (cc && cc.nursingHomeSemiPrivate) annualParts.push('semi-private nursing home care medians are ' + fmtUsd(cc.nursingHomeSemiPrivate * 12) + '/year (' + nhMonthly + '/month)');
    paras.push(
      (annualParts.length
        ? ('Annualized CareScout 2025 benchmarks for ' + costArea + ' put ' + topicLabel + ' budgeting in ' + geoLabel + ' into perspective: ' + annualParts.join('; ') + '.')
        : ('Rates for ' + topicLabel + ' in ' + geoLabel + ' vary widely by staffing ratio, apartment size, and personal-care tier, so families should compare written all-in monthly quotes from three licensed providers.')) +
      ' Weighing those ' + geoLabel + ' totals against Social Security, long-term care insurance, ' + medicaidProgram + ', and VA Aid and Attendance ($2,512/month single veteran; $2,978/month married) helps families plan ' + topicLabel + ' sustainably.'
    );
    paras.push(
      buildCareContractSentence(top, sub, topicLabel, ctx, licAgency, ombName, ombPhone, insComm, insPhone) + ' ' +
      'Ask every ' + geoLabel + ' provider for written base rates, level-of-care add-ons, medication-management fees, and discharge notice rules for ' + topicLabel + ' before placing a deposit.'
    );
    paras.push(
      'For commission-free local guidance on ' + topicLabel + ' transitions in ' + geoLabel + ', contact ' + localOffice + ' to screen for ' + medicaidProgram + '\'s ' + waiverName + ' (' + medicaidAgency + ', ' + medicaidPhone + '), caregiver respite grants, and local aging services. ' +
      'If your ' + topicLabel + ' care-plan or Medicaid waiver decision in ' + geoLabel + ' is delayed or denied, ask for a written notice and verify ' + stateName + ' appeal timelines right away.'
    );
    paras.push(
      'Re-evaluating ' + topicLabel + ' care plans and monthly fee schedules each autumn in ' + geoLabel + ' — alongside updated CareScout regional medians, ' + stateName + ' inspection reports, and ' + medicaidProgram + ' eligibility rules — helps families catch rate increases early and adjust support before a crisis.'
    );
    paras.push(
      'When a hospital discharge planner in ' + geoLabel + ' hands families a short list of ' + topicLabel + ' options under time pressure, remember that Medicare law protects your right to choose any participating provider with an available opening. ' +
      'Verify inspection scores on Care Compare or via ' + licAgency + ' and call ' + localOffice + ' before committing to ' + topicLabel + ' care in ' + geoLabel + '.'
    );
    paras.push(
      'Unpaid family caregivers coordinating ' + topicLabel + ' in ' + geoLabel + ' should ask ' + localOffice + ' about Older Americans Act Title III-E respite vouchers, caregiver training workshops, and ' + medicaidProgram + ' consumer-directed care options in ' + stateName + ' that can pay eligible family helpers. ' +
      'Documenting daily care hours, medication schedules, and safety needs in writing makes ' + geoLabel + ' clinical assessments for ' + topicLabel + ' faster and more accurate. Comparing written staffing ratios, emergency transfer protocols, and annual rate-increase caps across at least three ' + geoLabel + ' providers protects families budgeting for ' + topicLabel + ' over multiple years. Asking each ' + geoLabel + ' provider how care-plan reassessments work after a hospitalization also prevents unexpected level-of-care surcharges under ' + topicLabel + '. Confirming written bed-hold policies during short hospital stays and verifying whether respite trial stays are available in ' + geoLabel + ' gives families a low-risk way to evaluate ' + topicLabel + ' before signing a long-term agreement. Keeping a shared folder with physician orders, medication lists, and power-of-attorney documents also makes ' + topicLabel + ' admissions smoother across ' + geoLabel + '. Asking ' + localOffice + ' to review both private-pay contracts and ' + medicaidProgram + ' eligibility timelines before move-in helps ' + geoLabel + ' families avoid rushed ' + topicLabel + ' placements. Confirming written cancellation, refund, and roommate-transfer terms in advance protects ' + geoLabel + ' residents comparing ' + topicLabel + ' communities.' + (top === 'long-term-care' ? (' Reviewing long-term care insurance elimination periods, daily benefit caps, and inflation riders alongside ' + medicaidProgram + ' look-back rules helps ' + geoLabel + ' households coordinate private coverage with state safety nets for ' + topicLabel + '. Comparing both nursing-home and home-and-community-based care trajectories with ' + localOffice + ' gives ' + geoLabel + ' families a realistic multi-year ' + topicLabel + ' roadmap.') : '')
    );
  }

  return paras;
}


function buildTopicNarratives(top, sub, topicLabel, ctx) {
  if (top !== 'medicaid') return buildTopicNarrativesMain(top, sub, topicLabel, ctx);
  return buildTopicNarrativesCurrent(top, sub, topicLabel, ctx);
}

function buildTopicNarrativesCurrent(top, sub, topicLabel, ctx) {
  const { geoLabel, stateName, stateSlug, cityName, cc, costArea, cms, ma, alr, cahps, sf, medicaidProgram, medicaidAgency, medicaidPhone, shipName, shipPhone, vaDept, localOffice } = ctx;
  const paras = [];
  const waiverName = getWaiverName(ctx);
  const licAgency = alr && alr.licensing_agency ? alr.licensing_agency : (stateName + ' health facility licensing division');
  const ombName = alr && alr.ombudsman_program_name ? alr.ombudsman_program_name : (stateName + ' Long-Term Care Ombudsman');
  const ombPhone = cleanPhone(alr && alr.ombudsman_phone, '1-800-677-1116');
  const insComm = (sf && sf.insuranceCommissioner) ? sf.insuranceCommissioner : (stateName + ' Department of Insurance');
  const insPhone = cleanPhone(sf && sf.insuranceCommissionerPhone, '1-800-677-1116');
  const apsPhone = cleanPhone(sf && sf.apsHotline, '1-800-677-1116');

  const nhMonthly = cc && cc.nursingHomeSemiPrivate ? fmtUsd(cc.nursingHomeSemiPrivate) : null;
  const nhPrivMonthly = cc && cc.nursingHomePrivate ? fmtUsd(cc.nursingHomePrivate) : null;
  const alMonthly = cc && cc.assistedLiving ? fmtUsd(cc.assistedLiving) : null;
  const hcMonthly = cc && cc.homeCareMonthly ? fmtUsd(cc.homeCareMonthly) : null;
  const hcHourly = cc && cc.homeCareHourly ? ('$' + cc.homeCareHourly + '/hour') : null;
  const adcMonthly = cc && cc.adultDayMonthly ? fmtUsd(cc.adultDayMonthly) : null;

  const phraseChoices = {
    'medicaid application': ['people applying for Medicaid', 'applying for Medicaid', 'a Medicaid application', 'If you are applying for Medicaid'],
    'medicaid eligibility': ['people checking their Medicaid eligibility', 'checking their Medicaid eligibility', 'an application to establish Medicaid eligibility', 'If you are checking your eligibility for Medicaid'],
    'medicaid spend-down': ['people using a Medicaid spend-down', 'using a Medicaid spend-down', 'a Medicaid spend-down application', 'If you are spending down to qualify for Medicaid'],
    'medicaid home-care waivers': ['families seeking Medicaid home-care waivers', 'seeking Medicaid home-care waivers', 'a Medicaid home-care waiver application', 'If you are seeking a Medicaid home-care waiver'],
    'medicaid waiver programs': ['people seeking a Medicaid waiver', 'seeking a Medicaid waiver', 'a Medicaid waiver application', 'If you are seeking a Medicaid waiver'],
    'medicaid long-term care & eligibility': ['families planning long-term care with Medicaid', 'planning long-term care with Medicaid', 'an application for long-term care Medicaid', 'If you are planning long-term care with Medicaid'],
    'long-term care medicaid planning': ['families planning Medicaid coverage for long-term care', 'planning Medicaid coverage for long-term care', 'an application for long-term care coverage', 'If you are considering Medicaid for long-term care']
  };
  const phrase = phraseChoices[String(topicLabel).replace(/&amp;/g,'&').toLowerCase()] ||
    ['families looking for help with ' + proseTopic(topicLabel), 'looking for help with ' + proseTopic(topicLabel), 'an application for ' + applicationBenefit(topicLabel), 'If you need help with ' + proseTopic(topicLabel)];
  const [people, action, filing, ifStart] = phrase;
  const ifGeo = ifStart + ' in ' + geoLabel;
  const topicInProse = proseTopic(topicLabel);

  // Paragraph 1: Primary program & 2026 verified benchmark tailored to topicLabel + geoLabel
  if (top === 'medicare') {
    if (ma && ma.maPlans > 0) {
      paras.push(
        'For ' + topicInProse + ' in ' + geoLabel + ', CMS CY2026 landscape records list ' + ma.maPlans + ' Medicare Advantage plan segments statewide (' + ma.maPd + ' with Part D drug coverage) across ' + ma.orgs + ' insurers, with ' + ma.fourStarPlus + ' rated 4+ stars' + (ma.medianMoop ? (' and a ' + fmtUsd(ma.medianMoop) + ' median in-network cap') : '') + '.' +
        ' Neither Original Medicare nor Medicare Advantage is means-tested, and ' + geoLabel + ' residents comparing ' + topicInProse + ' can verify 2027 Part B ($209.40/month) and Part D ($2,400 cap) rules free via ' + shipName + ' (' + shipPhone + ').'
      );
    } else {
      paras.push(
        'For ' + topicInProse + ' in ' + geoLabel + ', CMS CY2026 landscape filings show no private Medicare Advantage HMO/PPO plans statewide, making Original Medicare paired with Medigap and standalone Part D drug coverage the standard path.' +
        ' Because Original Medicare is not means-tested, ' + geoLabel + ' residents reviewing ' + topicInProse + ' can confirm 2027 Part B ($209.40/month, $292 deductible) and Part D ($2,400 cap) details free through ' + shipName + ' (' + shipPhone + ').'
      );
    }
  } else if (top === 'medicaid' || (top === 'long-term-care' && sub === 'medicaid-planning')) {
    const costClause = nhMonthly
      ? ('According to CareScout 2025, a semi-private nursing home room in ' + (costArea === 'District of Columbia' ? 'the District of Columbia' : / metro$/.test(costArea) ? 'the ' + costArea + ' area' : costArea) + ' costs a median of ' + nhMonthly + '/month, ' + fmtPctDiff(cc.nursingHomeSemiPrivate, NAT_COSTS.nursing_home_semi_private) + '. ')
      : '';
    paras.push(
      costClause + medicaidAgency + ' (' + medicaidPhone + ') handles questions about ' + medicaidProgram + ' from ' + people + ' in ' + geoLabel + '.' +
      ' Before submitting ' + filing + ' in ' + geoLabel + ', verify income against the 2027 federal 300% SSI cap ($3,087/month) and gather 60 months of bank statements.'
    );
  } else if (top === 'veterans-benefits') {
    const careClause = alMonthly
      ? ('For ' + topicLabel + ' budgeting in ' + geoLabel + ', where ' + costArea + ' assisted living medians are ' + alMonthly + '/month, the 2027 single-veteran Aid and Attendance maximum ($2,512/month; $2,978/month married) offsets roughly ' + Math.min(99, Math.round((2512 / cc.assistedLiving) * 100)) + '% of typical monthly residential costs.')
      : ('Under the December 1, 2026 VA MAPR schedule, ' + geoLabel + ' wartime veterans pursuing ' + topicLabel + ' can qualify for up to $2,512/month single or $2,978/month married.');
    paras.push(
      'Wartime veterans and surviving spouses seeking ' + topicLabel + ' in ' + geoLabel + ' can obtain free accredited VA claims help from ' + vaDept + ' and local county veteran service officers.' + ' ' + careClause
    );
  } else if (top === 'social-security' || top === 'disability-benefits') {
    const taxNote = (sf && sf.taxesSsNote) ? sf.taxesSsNote : (stateName + ' follows federal Social Security benefit schedules.');
    const ssiNote = (sf && sf.ssiSupplement) ? ssiSupplementSentence(sf.ssiSupplement, stateName) : (stateName + ' uses the $1,029/month federal SSI individual base rate ($1,544/month couples) in 2027.');
    paras.push(
      'For ' + topicLabel + ' in ' + geoLabel + ', the 3.6% Social Security COLA takes effect in 2027 alongside the $1,029/month federal SSI maximum ($1,544/month for eligible couples).' +
      ' Households planning ' + topicLabel + ' in ' + geoLabel + ' should factor in two state rules: ' + taxNote + ' ' + ssiNote.replace(/\.$/, '') + ', which matters when budgeting for ' + topicLabel + ' in ' + geoLabel + '.' +
      ' Because 2027 federal tax thresholds on Social Security remain unindexed ($25,000 individual / $32,000 joint provisional income), ' + geoLabel + ' retirees managing ' + topicLabel + ' should coordinate IRA withdrawals and ' + stateName + ' filing rules early.' +
      ' Older adults in ' + geoLabel + ' comparing ' + topicLabel + ' alongside ' + medicaidProgram + ' can request a combined benefits review through ' + localOffice + ' or SSA (1-800-772-1213).' +
      ' Spouses and surviving spouses in ' + geoLabel + ' evaluating ' + topicLabel + ' should compare spousal and survivor claiming rules with SSA before locking in a permanent early-retirement reduction.'
    );
  } else if (top === 'prescription-assistance') {
    const spapClause = (sf && sf.spapName)
      ? ('For ' + topicLabel + ' in ' + geoLabel + ', ' + stateName + ' also runs ' + sf.spapName + ' to help wrap around Part D copays.')
      : ('Because ' + stateName + ' has no statewide SPAP, ' + geoLabel + ' seniors pursuing ' + topicInProse + ' rely primarily on Medicare Part D Extra Help (LIS) and manufacturer assistance programs.');
    paras.push(
      'Older adults comparing ' + topicInProse + ' in ' + geoLabel + ' benefit from the 2027 Medicare Part D $2,400 annual out-of-pocket cap plus Extra Help subsidies for lower-income households.' +
      ' ' + spapClause + ' Free ' + topicLabel + ' formulary checks in ' + geoLabel + ' are offered by ' + shipName + ' (' + shipPhone + ').'
    );
  } else if (top === 'low-income-programs') {
    const utilClause = hcMonthly ? ('With in-home care in ' + costArea + ' averaging ' + hcMonthly + '/month, ') : '';
    paras.push(
      utilClause + geoLabel + ' seniors age 60 and older applying for ' + applicationBenefit(topicLabel) + ' can pair state programs run by ' + medicaidAgency + ' (' + medicaidPhone + ') with free local intake through ' + localOffice + '.' +
      ' Bringing 2027 Social Security award letters, utility bills, and monthly medical receipts above $35 helps ' + geoLabel + ' applicants maximize ' + topicLabel + ' support.'
    );
  } else if (top === 'senior-legal') {
    paras.push(
      'Adults age 60+ in ' + geoLabel + ' qualify for free civil legal counseling on ' + topicLabel + ' funded under Title III-B of the Older Americans Act regardless of income via ' + localOffice + '.' +
      ' Any suspected financial exploitation or neglect connected to ' + topicLabel + ' in ' + geoLabel + ' can be reported directly to ' + stateName + ' Adult Protective Services at ' + apsPhone + '.'
    );
  } else if (top === 'home-care') {
    const rateClause = (hcMonthly && hcHourly)
      ? ('For ' + topicLabel + ' in ' + geoLabel + ', CareScout 2025 data places ' + costArea + ' in-home care at ' + hcMonthly + '/month (' + hcHourly + ' — ' + fmtPctDiff(cc.homeCareMonthly, NAT_COSTS.home_care_services) + ').')
      : ('Families comparing ' + topicLabel + ' in ' + geoLabel + ' should request itemized hourly rates and weekly minimums from at least three licensed agencies.');
    paras.push(
      rateClause + ' Qualifying ' + geoLabel + ' residents can also explore ' + topicLabel + ' funding through ' + medicaidProgram + "'s " + waiverName + ' and free counseling from ' + localOffice + '.'
    );
  } else {
    const rateParts = [];
    if (alMonthly) rateParts.push('assisted living at ' + alMonthly + '/month (' + fmtPctDiff(cc.assistedLiving, NAT_COSTS.assisted_living) + ')');
    if (nhMonthly) rateParts.push('semi-private nursing home care at ' + nhMonthly + '/month');
    if (adcMonthly && sub === 'adult-day-care') rateParts.push('adult day health care at ' + adcMonthly + '/month');
    const rateSentence = rateParts.length
      ? ('For planning in ' + geoLabel + ', CareScout 2025 benchmarks for ' + costArea + ' put ' + rateParts.join(' and ') + '.')
      : ('Families evaluating ' + topicLabel + ' in ' + geoLabel + ' should request itemized monthly care-level fee schedules in writing.');
    paras.push(
      rateSentence + ' Local counselors at ' + localOffice + ' help ' + geoLabel + ' families compare options for ' + (topicLabel === 'Long-Term Care Planning' ? 'long-term care' : proseTopic(topicLabel)) + ' and learn about ' + medicaidProgram + ' (' + medicaidPhone + ') without taking facility commissions.'
    );
  }

  // Paragraph 2: Real CMS Care Compare local provider landscape, written as plain prose.
  // Each sentence names this page's own topicLabel and geoLabel in a natural position, so the
  // statewide CMS figures are not repeated word for word across a state's city and topic pages.
  if (top === 'home-care' || sub === 'home-health-agencies') {
    if (cms.hh) {
      const scopeWord = cms.hh.isCityMatch ? cityName : stateName;
      paras.push(
        'Medicare\'s Care Compare directory lists ' + cms.hh.scopeCount.toLocaleString('en-US') + ' certified home health agencies in ' + scopeWord +
        (cms.hh.isCityMatch ? (', one part of the ' + cms.hh.stateCount.toLocaleString('en-US') + ' agencies certified across ' + stateName) : '') +
        ', and families arranging ' + topicLabel + ' in ' + geoLabel + ' can look up each agency\'s inspection history there' +
        (cms.hh.ratedCount > 0 ? ('; of the agencies with a published quality rating, ' + cms.hh.hi + ' earn 4 or 5 stars, and the average score is ' + cms.hh.avg + ' out of 5') : '') + '.' +
        (cms.hh.topName ? (' ' + cms.hh.topName + (cms.hh.topRating ? (' holds a ' + cms.hh.topRating + '-star quality rating') : ' is one of the agencies listed') + ', which gives ' + geoLabel + ' families a useful comparison point when they interview agencies about ' + topicLabel + '.') : '')
      );
    }
  } else if (sub === 'hospice-providers' || sub === 'palliative') {
    if (cms.hospice) {
      const scopeWord = cms.hospice.isCityMatch ? cityName : stateName;
      const cahpsClause = cahps && cahps.RATING_TBV
        ? (' In the most recent CMS hospice family survey, ' + cahps.RATING_TBV + '% of families across ' + stateName + ' gave their hospice the top overall rating and ' + cahps.RECOMMEND_TBV + '% said they would definitely recommend it, so families arranging ' + topicLabel + ' in ' + geoLabel + ' can ask each provider for its own survey results.')
        : '';
      paras.push(
        'CMS lists ' + cms.hospice.scopeCount.toLocaleString('en-US') + ' Medicare-certified hospice providers serving ' + scopeWord + (cms.hospice.isCityMatch ? (', part of ' + cms.hospice.stateCount.toLocaleString('en-US') + ' across ' + stateName) : '') + ', ' + cms.hospice.nonprofit + ' of them nonprofit agencies, and families comparing ' + topicLabel + ' in ' + geoLabel + ' can check each one\'s Medicare certification on Care Compare.' + cahpsClause
      );
    }
  } else if (cms.nh) {
    const scopeWord = cms.nh.isCityMatch ? cityName : stateName;
    const hiPct = cms.nh.ratedCount ? Math.round((cms.nh.hi / cms.nh.ratedCount) * 100) : null;
    paras.push(
      'CMS Care Compare lists ' + cms.nh.scopeCount.toLocaleString('en-US') + ' certified skilled nursing facilities in ' + scopeWord +
      (cms.nh.isCityMatch ? (', out of ' + cms.nh.stateCount.toLocaleString('en-US') + ' across ' + stateName) : '') +
      ', and ' + people + ' in ' + geoLabel + ' can compare inspection reports and staffing data there' +
      (cms.nh.ratedCount ? ('; of the facilities with an overall star rating, ' + cms.nh.hi + ' (' + hiPct + '%) have 4 or 5 stars and ' + cms.nh.lo + (Number(cms.nh.lo) === 1 ? ' has' : ' have') + ' 1 or 2 stars, for an average of ' + cms.nh.avg + ' out of 5') : '') + '.' +
      (cms.nh.topName ? (' ' + cms.nh.medCert.toLocaleString('en-US') + ' of the facilities in ' + scopeWord + ' accept ' + medicaidProgram + ', and ' + cms.nh.topName + (cms.nh.topRating ? (' is rated ' + cms.nh.topRating + ' stars') : ' is among those listed') + '; ' + people + ' in ' + geoLabel + ' can use these details when choosing a facility.') : '')
    );
  }

  // Paragraph 3: Topic-specific State Oversight, Waiver, or Regulatory Protection
  if (top === 'medicare' || top === 'prescription-assistance') {
    paras.push(
      'When comparing ' + topicInProse + ' in ' + geoLabel + ', insurer rate filings and consumer protections are regulated by the ' + insComm + ' (' + insPhone + '), while ' + shipName + ' (' + shipPhone + ') provides free, unbiased plan reviews.' +
      ' Lower-income ' + geoLabel + ' enrollees reviewing ' + topicInProse + ' should also check ' + medicaidProgram + ' Medicare Savings Programs (QMB/SLMB) through ' + medicaidAgency + ' (' + medicaidPhone + ').'
    );
  } else if (top === 'social-security' || top === 'disability-benefits') {
    paras.push(
      'Households coordinating ' + topicLabel + ' in ' + geoLabel + ' can pair federal SSA checks with ' + medicaidProgram + ' through ' + medicaidAgency + ' (' + medicaidPhone + ') and free local screening via ' + localOffice + '.' +
      ' Confirming ' + stateName + ' tax rules and SSI supplement status early helps ' + geoLabel + ' applicants avoid coverage gaps during ' + topicLabel + ' reviews.'
    );
  } else if (top === 'veterans-benefits') {
    paras.push(
      'For ' + topicLabel + ' filings in ' + geoLabel + ', ' + vaDept + ' and county veteran service officers help compile DD-214 records, unreimbursed care receipts, and ' + stateName + ' state veterans home applications at no charge.' +
      ' Veterans pairing ' + topicLabel + ' with ' + medicaidProgram + "'s " + waiverName + ' in ' + geoLabel + ' can also verify resident protections with ' + ombName + ' (' + ombPhone + ').'
    );
  } else if (top === 'low-income-programs') {
    paras.push(
      'Seniors applying for ' + applicationBenefit(topicLabel) + ' in ' + geoLabel + ' can ask ' + localOffice + ' to screen simultaneously for SNAP, LIHEAP energy grants, HUD Section 202 senior housing, and ' + medicaidProgram + ' Medicare Savings Programs.' +
      ' Documenting out-of-pocket medical bills above $35/month and current utility statements with ' + medicaidAgency + ' (' + medicaidPhone + ') helps ' + geoLabel + ' households unlock full ' + topicLabel + ' relief.'
    );
  } else if (top === 'senior-legal') {
    paras.push(
      'For ' + topicLabel + ' protections in ' + geoLabel + ', long-term care complaint investigations run through ' + ombName + ' (' + ombPhone + '), while suspected exploitation goes to ' + stateName + ' Adult Protective Services (' + apsPhone + ').' +
      ' Before transferring property or signing care agreements tied to ' + topicLabel + ' in ' + geoLabel + ', families should check ' + medicaidProgram + "'s 60-month look-back and estate recovery rules."
    );
  } else {
    paras.push(
      licAgency + ' publishes residential licensing and inspection records that can help ' + people + ' in ' + geoLabel + ', while ' + ombName + ' (' + ombPhone + ') handles confidential resident complaints.' +
      ' Older adults in ' + geoLabel + ' who are ' + action + ' can also check eligibility for ' + medicaidProgram + "'s " + waiverName + ' via ' + medicaidAgency + ' (' + medicaidPhone + ').'
    );
  }

  // Paragraphs 4–7: Strictly silo-specific, subtopic-aware, data-backed guidance.
  // Each sentence naturally references this page's topicLabel and geoLabel alongside real state/city data,
  // with strict silo boundaries (never Medicare+bank statements/waitlists/Medicaid intake; never SNAP+Dept of Insurance/SHIP/Medicaid).
  if (top === 'medicare') {
    const planTierNote = (ma && ma.maPlans >= 50)
      ? ('In ' + stateName + '\'s broad Medicare Advantage market (' + ma.maPlans + ' plan segments across ' + ma.orgs + ' insurers), ' + geoLabel + ' residents comparing ' + topicInProse + ' should weigh maximum out-of-pocket caps and doctor networks on Medicare.gov Plan Finder rather than monthly premiums alone.')
      : (ma && ma.maPlans > 0)
        ? ('Because ' + stateName + ' offers ' + ma.maPlans + ' Medicare Advantage plan segments across ' + ma.orgs + ' insurers, ' + geoLabel + ' beneficiaries reviewing ' + topicInProse + ' should confirm local hospital and specialist network contracts before leaving Original Medicare.')
        : ('Because ' + stateName + ' has no private Medicare Advantage HMO/PPO plans in the CY2026 CMS landscape, ' + geoLabel + ' residents comparing ' + topicInProse + ' pair Original Medicare with Medigap supplemental policies and standalone Part D drug coverage.');
    paras.push(
      'For residents of ' + geoLabel + ' considering ' + topicInProse + ', enrollment timing affects Medicare costs: the 7-month Initial Enrollment Period surrounds age 65, Annual Enrollment runs October 15 through December 7, and the Medicare Advantage Open Enrollment Period runs January 1 through March 31. ' + planTierNote
    );
    paras.push(
      'Standard coverage under Medicare Part A, Part B ($209.40/month standard premium and $292 deductible in 2027), and Part D is not means-tested in ' + geoLabel + ' and requires no financial asset screening. ' +
      'For free, non-commissioned counseling about ' + topicInProse + ' in ' + geoLabel + ', contact ' + shipName + ' (' + shipPhone + '), or check Medigap rate filings and consumer protections through ' + insComm + ' (' + insPhone + ').'
    );
    paras.push(
      'Under the 2027 Medicare Part D $2,400 annual out-of-pocket prescription cap, ' + geoLabel + ' enrollees reviewing ' + topicInProse + ' can also elect the Medicare Prescription Payment Plan to spread high early-year copays into predictable monthly bills. ' +
      'Households in ' + geoLabel + ' with modest incomes can separately check Social Security Extra Help (LIS) at ssa.gov or call ' + shipName + ' (' + shipPhone + ') to screen for Medicare Savings Programs that pay Part B premiums for households considering ' + topicInProse + '.'
    );
    paras.push(
      'Before locking in coverage for the upcoming plan year in ' + geoLabel + ', verify every primary-care doctor, specialist, and prescription tier directly on Medicare.gov Plan Finder and request your Summary of Benefits in writing. ' +
      'If a Medicare plan denies a service or prescription when you are reviewing ' + topicInProse + ' in ' + geoLabel + ', request a written Coverage Determination and ask ' + shipName + ' (' + shipPhone + ') how to file a timely Medicare Redetermination appeal.'
    );
    paras.push(
      'Older adults in ' + geoLabel + ' working past age 65 should verify whether employer group coverage counts as creditable before delaying Part B or Part D under ' + topicLabel + ', because non-creditable gaps trigger permanent 10%-per-year Part B late-enrollment penalties. ' +
      'Request Form CMS-L564 from your employer benefits office before retiring in ' + geoLabel + ' and confirm your 8-month Special Enrollment Period for ' + topicLabel + ' with ' + shipName + ' (' + shipPhone + ').'
    );
    paras.push(
      'Higher-income retirees in ' + geoLabel + ' planning ' + topicLabel + ' should also check whether Modified Adjusted Gross Income from two years prior triggers Part B or Part D IRMAA surcharges above the $209.40/month base Part B premium. ' +
      'If a qualifying life-changing event such as retirement or loss of a spouse reduced income in ' + geoLabel + ', file Form SSA-44 with Social Security to request a lower ' + topicLabel + ' IRMAA tier. Confirming your doctor\'s Medicare assignment status and hospital affiliations on Medicare.gov before enrolling prevents surprise out-of-network bills for ' + topicLabel + ' in ' + geoLabel + '. Reviewing your Annual Notice of Change (ANOC) each September in ' + geoLabel + ' gives you time to compare ' + topicLabel + ' alternatives with ' + shipName + ' before December 7. Checking whether your preferred pharmacy is in a plan\'s preferred network for ' + topicLabel + ' in ' + geoLabel + ' can also save hundreds of dollars each year.'
    );
  } else if (top === 'low-income-programs') {
    paras.push(
      'For ' + topicLabel + ' households with a member age 60 or older or disabled in ' + geoLabel + ', verified out-of-pocket medical expenses above $35 per month — including Medicare Part B premiums ($209.40/month), prescriptions, hearing aids, and dental bills — can be deducted to lower countable net income and raise monthly EBT benefits. ' +
      'Counselors at ' + localOffice + ' help ' + geoLabel + ' seniors compile receipts, utility bills, and Social Security award letters before submitting ' + topicLabel + ' applications to your state human services office.'
    );
    paras.push(
      'Many ' + geoLabel + ' seniors qualifying for ' + topicLabel + ' can pair it with LIHEAP seasonal heating and cooling grants, home weatherization, Commodity Supplemental Food Program (CSFP) boxes, and Senior Farmers\' Market Nutrition Program vouchers. ' +
      'Older adults in ' + geoLabel + ' who cannot travel to a county human services office can request a telephone interview or name a trusted family member as an authorized representative for ' + topicLabel + ' through ' + localOffice + '.'
    );
    paras.push(
      'Keep copies of every state human services approval, recertification, and benefit-change letter for ' + topicLabel + ' in one dated folder so ' + geoLabel + ' households never miss a renewal window. ' +
      'If your ' + topicLabel + ' benefit amount in ' + geoLabel + ' is reduced or denied, request a written explanation immediately and ask ' + localOffice + ' how to file a timely state human services Fair Hearing.'
    );
    paras.push(
      'Because household utility bills, rent, and medical expenses shift over the year in ' + geoLabel + ', reporting higher out-of-pocket healthcare costs during ' + topicLabel + ' interim reviews can increase monthly assistance under ' + stateName + ' human services rules. ' +
      'Call ' + localOffice + ' before each annual ' + topicLabel + ' renewal in ' + geoLabel + ' to confirm which simplified elderly reporting forms apply to your household.'
    );
    paras.push(
      'Many states apply Broad-Based Categorical Eligibility or higher senior asset limits ($4,750 federal elderly/disabled resource floor in FY2027) for ' + topicLabel + ', so ' + geoLabel + ' seniors should never assume home equity or a primary vehicle disqualifies them. ' +
      'Ask ' + localOffice + ' to run a preliminary ' + stateName + ' human services eligibility check before deciding whether to submit a full ' + topicLabel + ' application in ' + geoLabel + '.'
    );
    paras.push(
      'When sudden rent spikes, medical bills, or utility shutoff notices hit a household in ' + geoLabel + ', ask your county human services office about expedited 7-day SNAP processing and crisis LIHEAP grants alongside ' + topicLabel + '. ' +
      'Local Area Agencies on Aging such as ' + localOffice + ' also pair ' + topicLabel + ' in ' + geoLabel + ' with home-delivered Meals on Wheels and congregate dining sites at no mandatory fee. Asking ' + localOffice + ' about ' + stateName + ' senior utility, property-tax, and housing relief deadlines helps ' + geoLabel + ' households stretch fixed incomes alongside ' + topicLabel + '. Reporting changes in rent, property taxes, or monthly prescription costs promptly keeps ' + geoLabel + ' benefit calculations for ' + topicLabel + ' accurate all year. Checking whether your county human services office offers senior-only phone lines or mobile outreach in ' + geoLabel + ' makes ' + topicLabel + ' renewals easier for adults with limited mobility.'
    );
  } else if (top === 'medicaid') {
    const nhAnnual = cc && cc.nursingHomeSemiPrivate ? fmtUsd(cc.nursingHomeSemiPrivate * 12) : null;
    const alAnnual = cc && cc.assistedLiving ? fmtUsd(cc.assistedLiving * 12) : null;
    const aboveNat = cc && cc.nursingHomeSemiPrivate ? (cc.nursingHomeSemiPrivate >= NAT_COSTS.nursing_home_semi_private) : null;
    paras.push(
      (nhAnnual
        ? ('At CareScout 2025 medians for ' + (costArea === 'District of Columbia' ? 'the District of Columbia' : costArea) + ', semi-private nursing home care totals ' + nhAnnual + '/year' + (alAnnual ? (' and assisted living totals ' + alAnnual + '/year') : '') + '; the monthly nursing home median of ' + nhMonthly + ' is ' + (aboveNat ? 'above' : 'below') + ' the ' + fmtUsd(NAT_COSTS.nursing_home_semi_private) + '/month national median used for this comparison, so ' + people + ' in ' + geoLabel + ' should plan for ' + medicaidProgram + ' well before savings run out.')
        : ('Long-term care bills in ' + geoLabel + ' can deplete retirement savings rapidly, making early planning under ' + medicaidProgram + ' essential before a hospital discharge.')) +
      ' ' + ifGeo + ', confirm ' + stateName + "'s current Medicaid income limit with " + medicaidAgency + ' (' + medicaidPhone + '); the 2027 federal 300% SSI benchmark is $3,087/month, and the agency can explain any Qualified Income Trust or medically needy spend-down pathway.'
    );
    paras.push(
      'When one spouse needs nursing home or waiver care while the other stays home in ' + geoLabel + ', ' + people + ' should know that federal spousal impoverishment rules allow the community spouse to retain up to $168,720 in countable resources in 2027 under the Community Spouse Resource Allowance (CSRA), subject to ' + stateName + ' minimums. ' +
      'Assembling 60 months of bank statements, deeds, and life-insurance cash-value records (30 months in California) before submitting ' + filing + ' to ' + medicaidAgency + ' helps ' + geoLabel + ' applicants avoid look-back penalties.'
    );
    paras.push(
      'Beyond institutional nursing coverage, ' + geoLabel + ' residents who are ' + action + ' and prefer care at home or in residential settings should ask ' + medicaidAgency + ' (' + medicaidPhone + ') about current enrollment slots for' + (waiverName === 'CHOICES' ? ' ' : ' the ') + waiverName + '. ' +
      buildMedicaidAppealSentence(sub, topicLabel, ctx, waiverName)
    );
    paras.push(
      'Because ' + medicaidProgram + ' caseworkers often allow only 10 to 30 days to send requested verification documents when you are ' + action.replace('their','your') + ' in ' + geoLabel + ', keeping a dated call log with representative names and confirmation numbers protects your filing date. ' +
      'Family caregivers in ' + geoLabel + ' who are supporting relatives ' + action + ' can also ask ' + localOffice + ' about free Title III-E respite grants while waiting for ' + stateName + ' clinical level-of-care approval.'
    );
    paras.push(
      'For ' + people + ' in ' + geoLabel + ', a primary residence is generally exempt while an applicant, a community spouse, or a disabled child lives in the home and the applicant is enrolled in ' + medicaidProgram + ', though federal law requires ' + (stateName === 'District of Columbia' ? 'the District of Columbia' : stateName) + ' to pursue estate recovery after death for long-term care benefits. ' +
      ' ' + ifGeo + ', you can ask ' + medicaidAgency + ' (' + medicaidPhone + ') or a free legal aid attorney through ' + localOffice + ' about the ' + stateName + ' home-equity cap and estate-recovery hardship waivers.'
    );
    paras.push(
      buildMedicaidDualEligibleSentence(sub, topicLabel, ctx, waiverName) + ' ' +
      buildMedicaidQmbSentence(sub, topicLabel, ctx, waiverName) + ' Keeping copies of physician level-of-care certifications and asset statements speeds up renewals under ' + medicaidProgram + ' for ' + people + ' in ' + geoLabel + '. ' + require('./medicaid-local-leads').leadIn(stateSlug, geoLabel, stateName, topicLabel) + ' ' + retroactiveRulesHtml(stateSlug, { geoLabel, stateName, topicLabel, medicaidProgram, medicaidAgency, medicaidPhone }) + '<p>Before submitting ' + filing + ' in ' + geoLabel + ', verify every countable-asset exemption — including burial plots, prepaid irrevocable funeral contracts, and one primary vehicle — to protect household stability.'
    );
  } else if (top === 'social-security' || top === 'disability-benefits') {
    const taxesSs = sf && sf.taxesSsNote && !/does not tax|no state income tax|not taxed/i.test(sf.taxesSsNote);
    const taxStrategy = taxesSs
      ? ('Because ' + stateName + ' taxes a portion of Social Security benefits for some brackets, coordinating IRA withdrawals and claiming age for ' + topicLabel + ' can lower combined federal and ' + stateName + ' taxes in ' + geoLabel + '.')
      : ('Because ' + stateName + ' does not levy a state income tax on Social Security benefits, ' + geoLabel + ' retirees planning ' + topicLabel + ' focus mainly on federal provisional income thresholds ($25,000 individual / $32,000 joint).');
    paras.push(
      'Choosing when to claim ' + topicLabel + ' in ' + geoLabel + ' permanently affects monthly income: claiming at age 62 reduces payments relative to Full Retirement Age (67), while delaying up to age 70 adds roughly 8% per year in delayed credits. ' + taxStrategy
    );
    const ssiDetail = (sf && sf.ssiSupplement)
      ? ssiSupplementSentence(sf.ssiSupplement, stateName).replace(/\.$/, '') + ' for ' + topicLabel + ' applicants in ' + geoLabel + '.'
      : (stateName + ' follows the 2027 federal SSI base rate of $1,029/month individual and $1,544/month couple for ' + topicLabel + ' in ' + geoLabel + '.');
    paras.push(
      'For ' + topicLabel + ' claims in ' + geoLabel + ', keep your my Social Security earnings record, treating-physician contacts, medication lists, and SSI countable-resource totals ($2,000 individual / $3,000 couple) ready before calling SSA at 1-800-772-1213. ' +
      ssiDetail + ' Free benefit counselors at ' + localOffice + ' can also screen ' + geoLabel + ' applicants for Medicare Savings Programs alongside ' + topicLabel + '.'
    );
    paras.push(
      'If Social Security denies an initial ' + topicLabel + ' claim in ' + geoLabel + ', the federal deadline to file a Request for Reconsideration is generally 60 days from the date on the notice. ' +
      'Keeping dated copies of every SSA letter and medical submission helps ' + geoLabel + ' applicants and accredited representatives build a complete ' + topicLabel + ' appeal record.'
    );
    paras.push(
      'Each autumn after SSA announces the annual COLA (3.6% in 2027), ' + geoLabel + ' households should review how higher ' + topicLabel + ' payments interact with Medicare Part B ($209.40/month), IRMAA brackets, and ' + medicaidProgram + ' income thresholds via ' + localOffice + '.'
    );
    paras.push(
      'Married, divorced (after a 10+ year marriage), and widowed seniors in ' + geoLabel + ' reviewing ' + topicLabel + ' should ask SSA (1-800-772-1213) to calculate spousal and survivor benefit scenarios side by side before locking in a claiming date. ' +
      'Surviving spouses in ' + geoLabel + ' can often claim a survivor benefit first and switch to their own delayed retirement benefit at age 70 to maximize lifetime ' + topicLabel + ' income.'
    );
    paras.push(
      'Older adults in ' + geoLabel + ' who continue working part-time while collecting ' + topicLabel + ' before Full Retirement Age should track the annual Social Security earnings test, while SSDI and SSI recipients should confirm Substantial Gainful Activity (SGA) rules with SSA before increasing work hours. ' +
      'Free counselors at ' + localOffice + ' help ' + geoLabel + ' residents understand how earned income affects ' + topicLabel + ' alongside ' + stateName + ' senior benefit programs. Checking your annual my Social Security statement online before applying ensures every year of ' + geoLabel + ' earnings is credited properly toward ' + topicLabel + '. Setting up direct deposit and reviewing federal tax withholding on Form W-4V also helps ' + geoLabel + ' retirees avoid year-end tax surprises on ' + topicLabel + '.'
    );
  } else if (top === 'veterans-benefits') {
    const alAnnual = cc && cc.assistedLiving ? fmtUsd(cc.assistedLiving * 12) : null;
    paras.push(
      'Under the December 1, 2026 VA Maximum Annual Pension Rate (MAPR) schedule for ' + topicLabel + ' in ' + geoLabel + ', wartime veterans and surviving spouses with qualifying care needs can receive up to $2,512/month (single veteran), $2,978/month (married veteran), or $1,614/month (surviving spouse). ' +
      (alAnnual
        ? ('Against ' + costArea + '\'s CareScout 2025 assisted living median of ' + alAnnual + '/year, recurring unreimbursed care invoices reduce countable VA income so more ' + geoLabel + ' veterans qualify for ' + topicLabel + '.')
        : ('Documenting recurring unreimbursed home-care or facility invoices helps ' + geoLabel + ' veterans reduce countable income for ' + topicLabel + '.'))
    );
    paras.push(
      'Always file ' + topicLabel + ' claims in ' + geoLabel + ' through an accredited representative — such as ' + vaDept + ' or your county Veteran Service Officer — who assists families at zero cost rather than paying unaccredited consultants. ' +
      'Assemble DD-214 discharge records, marriage or death certificates, VA Form 21-2680 physician exams, and monthly care invoices before submitting your ' + geoLabel + ' ' + topicLabel + ' packet.'
    );
    paras.push(
      'Veterans in ' + geoLabel + ' pursuing ' + topicLabel + ' who later need skilled nursing care should ask ' + vaDept + ' about state veterans home admissions and how VA pension interacts with ' + medicaidProgram + ' (federal rules generally cap VA pension at $90/month for single veterans once Medicaid pays for nursing home care). ' +
      'Family caregivers in ' + geoLabel + ' can also reach ' + localOffice + ' for free respite grants while managing ' + topicLabel + '.'
    );
    paras.push(
      'Keep copies of every VA Intent to File confirmation (VA Form 21-0966) and Decision Review notice for ' + topicLabel + ' in ' + geoLabel + ' so retroactive effective dates are preserved while medical and financial evidence is gathered with ' + vaDept + '.'
    );
    paras.push(
      'Unlike Medicaid\'s 60-month look-back, VA Aid and Attendance applies a 36-month look-back period on asset transfers below fair market value and evaluates combined net worth plus annual income for ' + topicLabel + ' in ' + geoLabel + '. ' +
      'Review bank balances, annuities, and primary-residence exclusions with an accredited VSO at ' + vaDept + ' before restructuring assets for ' + topicLabel + ' in ' + geoLabel + '.'
    );
    paras.push(
      'Wartime and peacetime veterans enrolled in VA Health Care in ' + geoLabel + ' should also ask their VA primary care team about Homemaker/Home Health Aide hours, Adult Day Health Care, and the Program of Comprehensive Assistance for Family Caregivers alongside ' + topicLabel + '. ' +
      'Call 1-877-222-8387 or ' + vaDept + ' to verify VA medical center and clinic access alongside ' + topicLabel + ' in ' + geoLabel + '. Bringing a written list of monthly care invoices and military service dates to your ' + geoLabel + ' VSO appointment helps ' + topicLabel + ' claims move cleanly through VA review. Verifying your VA Priority Group and annual means-test threshold with ' + vaDept + ' also helps ' + geoLabel + ' veterans coordinate ' + topicLabel + ' with Medicare.'
    );
  } else if (top === 'prescription-assistance') {
    const spapGuidance = (sf && sf.spapName)
      ? ('In addition to federal Medicare Part D protection, eligible ' + geoLabel + ' seniors comparing ' + topicInProse + ' should ask ' + shipName + ' (' + shipPhone + ') how ' + sf.spapName + ' wraps around Part D copays and deductibles.')
      : ('Because ' + stateName + ' does not operate a statewide SPAP, ' + geoLabel + ' seniors navigating ' + topicInProse + ' combine Part D formulary shopping, Social Security Extra Help (LIS), and brand-name manufacturer Patient Assistance Programs.');
    paras.push(
      'The 2027 Medicare Part D $2,400 annual out-of-pocket cap limits what ' + geoLabel + ' beneficiaries pay for covered prescription drugs for people seeking ' + topicInProse + ', and the Medicare Prescription Payment Plan splits high early-year copays into predictable monthly bills. ' + spapGuidance
    );
    paras.push(
      'Because Part D formularies, preferred pharmacy networks, and prior-authorization rules reset every January 1, ' + geoLabel + ' residents should bring a current medication and dosage list to ' + shipName + ' (' + shipPhone + ') during October 15–December 7 for a free medication review and advice about ' + topicInProse + '. ' +
      'When a needed medication is non-formulary or placed on a specialty tier while you are seeking ' + topicInProse + ' in ' + geoLabel + ', ask your clinician to submit a written Part D coverage determination or tiering exception request.'
    );
    paras.push(
      'Lower-income ' + geoLabel + ' households exploring ' + topicInProse + ' should also screen for Social Security Extra Help (Low-Income Subsidy) at ssa.gov, which removes Part D deductibles and caps generic and brand copays for qualifying enrollees. ' +
      'For drugs not covered by Part D, ' + localOffice + ' can help ' + geoLabel + ' seniors locate manufacturer assistance programs and community health-center sliding-scale pharmacies.'
    );
    paras.push(
      'Before using a retail coupon to pay cash instead of seeking ' + topicInProse + ' in ' + geoLabel + ', ask your pharmacist whether a discount card bypasses your Part D deductible and $2,400 annual cap, and compare total annual cost with ' + shipName + ' (' + shipPhone + ').'
    );
    paras.push(
      'Switching to preferred 90-day mail-order pharmacies, FDA-approved generics, or therapeutic biosimilars can cut out-of-pocket prescription spending for ' + geoLabel + ' residents seeking ' + topicInProse + ' well before reaching the $2,400 Part D ceiling. ' +
      'Ask your prescribing doctor in ' + geoLabel + ' to check preferred Tier 1 and Tier 2 alternatives on your specific ' + stateName + ' Part D formulary at each annual wellness visit.'
    );
    paras.push(
      'For specialty oncology, immunology, or cardiology drugs tied to ' + topicInProse + ' in ' + geoLabel + ', independent charitable copay foundations and hospital financial-assistance offices sometimes open disease-specific grants during the year. ' +
      'Counselors at ' + localOffice + ' and ' + shipName + ' (' + shipPhone + ') help ' + geoLabel + ' seniors track open ' + topicInProse + ' funds without paying commercial enrollment fees.'
    );
  } else if (top === 'senior-legal') {
    paras.push(
      'Completing durable financial powers of attorney, health care proxies, living wills, and updated beneficiary designations while an older adult has capacity spares ' + geoLabel + ' families costly guardianship proceedings tied to ' + topicLabel + '. ' +
      'Under Title III-B of the Older Americans Act, adults age 60+ in ' + geoLabel + ' can request free ' + topicLabel + ' civil legal intake regardless of income through ' + localOffice + '.'
    );
    paras.push(
      'If you suspect financial exploitation, undue influence, or neglect tied to ' + topicLabel + ' in ' + geoLabel + ', report it immediately to ' + stateName + ' Adult Protective Services at ' + apsPhone + '. ' +
      'For assisted living or nursing home disputes tied to ' + topicLabel + ' in ' + geoLabel + ' — including improper eviction notices or care-plan violations — contact ' + ombName + ' (' + ombPhone + ') for free confidential advocacy.'
    );
    paras.push(
      'Before transferring a home deed, adding an adult child to accounts, or signing a caregiver contract as part of ' + topicLabel + ' in ' + geoLabel + ', verify how ' + medicaidProgram + ' enforces its look-back period and estate recovery rules with a qualified ' + stateName + ' elder law attorney or Title III-B counsel.'
    );
    paras.push(
      'Keep original signed ' + topicLabel + ' directives in a fireproof folder in ' + geoLabel + ' and share copies with your primary physician, local hospital, and designated agent so emergency decisions follow the older adult\'s documented wishes.'
    );
    paras.push(
      'Nursing home and assisted living residents in ' + geoLabel + ' hold enforceable rights under federal and ' + stateName + ' law — including 30-day written notice before an involuntary transfer or discharge — which makes early ' + topicLabel + ' advocacy critical. ' +
      'If a facility in ' + geoLabel + ' threatens an improper discharge, call ' + ombName + ' (' + ombPhone + ') and ' + localOffice + ' immediately for free ' + topicLabel + ' discharge-appeal help.'
    );
    paras.push(
      'Families in ' + geoLabel + ' concerned about cognitive decline should explore less restrictive alternatives to full court guardianship — such as supported decision-making, representative payees for SSA benefits, and limited powers of attorney — as part of planning with Title III-B legal aid via ' + localOffice + '.'
    );
  } else {
    // assisted-living, home-care, long-term-care, providers
    const careNouns = {
      'Long-Term Care Planning': 'long-term care',
      'Long-Term Care Medicaid Planning': 'long-term care',
      'Long-Term Care Insurance': 'long-term care',
      'Nursing Home Care': 'nursing home',
      'Assisted Living Costs': 'assisted living',
      'Assisted Living Costs & Options': 'assisted living',
      'Assisted Living Care Levels': 'assisted living',
      'In-Home Care Costs': 'in-home care',
      'In-Home Senior Care': 'in-home care',
      'Home Care Services': 'home care',
      'In-Home Care Agencies': 'in-home care'
    };
    Object.assign(careNouns, {
      'Memory Care Facilities': 'memory care',
      'Rehabilitation Centers': 'rehabilitation care',
      'Adult Day Care Centers': 'adult day care',
      'Assisted Living Facilities': 'assisted living',
      'Home Health Agencies': 'home health care',
      'Hospice Providers': 'hospice care',
      'Nursing Homes': 'nursing home',
      'Senior Fall Prevention': 'fall prevention'
    });
    const careNoun = careNouns[topicLabel] || proseTopic(topicLabel);
    const annualParts = [];
    if (cc && cc.assistedLiving) annualParts.push('assisted living medians are ' + fmtUsd(cc.assistedLiving * 12) + '/year (' + alMonthly + '/month)');
    if (cc && cc.homeCareMonthly) annualParts.push('44-hour weekly in-home care medians are ' + fmtUsd(cc.homeCareMonthly * 12) + '/year (' + hcMonthly + '/month)');
    if (cc && cc.nursingHomeSemiPrivate) annualParts.push('semi-private nursing home care medians are ' + fmtUsd(cc.nursingHomeSemiPrivate * 12) + '/year (' + nhMonthly + '/month)');
    paras.push(
      (annualParts.length
        ? ('CareScout 2025 annual cost estimates for ' + (costArea === 'District of Columbia' ? 'the District of Columbia' : costArea) + ' can help families plan ' + careNoun + ' expenses in ' + geoLabel + ': ' + annualParts.join('; ') + '.')
        : ('Rates for ' + careNoun + ' in ' + geoLabel + ' vary widely by staffing ratio, apartment size, and personal-care tier, so families should compare written all-in monthly quotes from three licensed providers.')) +
      ' Weighing those ' + geoLabel + ' totals against Social Security, long-term care insurance, ' + medicaidProgram + ', and VA Aid and Attendance ($2,512/month single veteran; $2,978/month married) helps families make a sustainable budget for ' + careNoun + '.'
    );
    paras.push(
      contractLead(careNoun) + ' in ' + geoLabel + ', review recent inspection histories published by ' + licAgency + ' and call ' + ombName + ' (' + ombPhone + ') to check complaint patterns and resident rights. ' +
      'Ask every ' + geoLabel + ' provider for written base rates, level-of-care add-ons, medication-management fees, and discharge notice rules for ' + careNoun + ' before placing a deposit.'
    );
    paras.push(
      'For commission-free local guidance on ' + careNoun + ' transitions in ' + geoLabel + ', contact ' + localOffice + ' to screen for ' + medicaidProgram + '\'s ' + waiverName + ' (' + medicaidAgency + ', ' + medicaidPhone + '), caregiver respite grants, and local aging services. ' +
      'If your care plan or Medicaid waiver decision in ' + geoLabel + ' is delayed or denied, ask for a written notice and verify ' + stateName + ' appeal timelines right away.'
    );
    paras.push(
      'Re-evaluating care plans and monthly fee schedules each autumn in ' + geoLabel + ' — alongside updated CareScout regional medians, ' + stateName + ' inspection reports, and ' + medicaidProgram + ' eligibility rules — helps families catch rate increases early and adjust support before a crisis.'
    );
    paras.push(
      'When a hospital discharge planner in ' + geoLabel + ' hands families a short list of options under time pressure, remember that Medicare law protects your right to choose any participating provider with an available opening. ' +
      'Verify inspection scores on Care Compare or via ' + licAgency + ' and call ' + localOffice + ' before committing to care in ' + geoLabel + '.'
    );
    paras.push(
      'Unpaid family caregivers coordinating ' + careNoun + ' in ' + geoLabel + ' should ask ' + localOffice + ' about Older Americans Act Title III-E respite vouchers, caregiver training workshops, and ' + medicaidProgram + ' consumer-directed care options in ' + stateName + ' that can pay eligible family helpers. ' +
      'Documenting daily care hours, medication schedules, and safety needs in writing makes ' + geoLabel + ' clinical assessments for ' + careNoun + ' faster and more accurate. Comparing written staffing ratios, emergency transfer protocols, and annual rate-increase caps across at least three ' + geoLabel + ' providers protects families budgeting for ' + careNoun + ' over multiple years. Asking each ' + geoLabel + ' provider how care-plan reassessments work after a hospitalization also prevents unexpected level-of-care surcharges under ' + careNoun + '. Confirming written bed-hold policies during short hospital stays and verifying whether respite trial stays are available in ' + geoLabel + ' gives families a low-risk way to evaluate ' + careNoun + ' before signing a long-term agreement. Keeping a shared folder with physician orders, medication lists, and power-of-attorney documents also makes ' + careNoun + ' admissions smoother across ' + geoLabel + '. Asking ' + localOffice + ' to review both private-pay contracts and ' + medicaidProgram + ' eligibility timelines before move-in helps ' + geoLabel + ' families avoid rushed ' + careNoun + ' placements. Confirming written cancellation, refund, and roommate-transfer terms in advance protects ' + geoLabel + ' residents comparing ' + careNoun + ' communities.' + (top === 'long-term-care' ? (' Reviewing long-term care insurance elimination periods, daily benefit caps, and inflation riders alongside ' + medicaidProgram + ' look-back rules helps ' + geoLabel + ' households coordinate private coverage with state safety nets for ' + careNoun + '. Comparing both nursing-home and home-and-community-based care trajectories with ' + localOffice + ' gives ' + geoLabel + ' families a realistic multi-year ' + careNoun + ' roadmap.') : '')
    );
  }

  return paras;
}

function buildProviderNarratives(providerType, stateSlug, citySlug) {
  const TYPE_LABELS = {
    'nursing-homes': 'Nursing Homes',
    'home-health-agencies': 'Home Health Agencies',
    'hospice-providers': 'Hospice Providers',
    'assisted-living-facilities': 'Assisted Living Facilities',
    'memory-care-facilities': 'Memory Care Facilities',
    'rehabilitation-centers': 'Rehabilitation Centers',
    'adult-day-care': 'Adult Day Care Centers',
  };
  const label = TYPE_LABELS[providerType] || titleCaseSlug(providerType);
  const ctx = getLocationContext(stateSlug, citySlug, 'providers', providerType);
  return buildTopicNarratives('providers', providerType, label, ctx);
}

function buildLocalCtaParagraph(top, sub, topicLabel, stateSlug, citySlug) {
  const ctx = getLocationContext(stateSlug, citySlug, top, sub);
  return 'Need help comparing ' + topicLabel + ' in ' + ctx.geoLabel + '? Contact ' + ctx.localOffice + ' for free local caseworker guidance, or ask our Senior Benefits AI assistant to walk through 2026 ' + ctx.stateName + ' eligibility limits for ' + topicLabel + '.';
}

function formatLocalCtaParagraph(top, topicLabel, ctx) {
  return 'Need help comparing ' + topicLabel + ' in ' + ctx.geoLabel + '? Contact ' + ctx.localOffice + ' for free local caseworker guidance, or ask our Senior Benefits AI assistant to walk through 2026 ' + ctx.stateName + ' eligibility limits for ' + topicLabel + '.';
}

function buildStateSpecificFaqs(engineId, stateSlug, citySlug, subLabel) {
  const ctx = getLocationContext(stateSlug, citySlug, engineId, null);
  const { geoLabel, stateName, cityName, cc, costArea, cms, ma, alr, sf, medicaidProgram, medicaidAgency, medicaidPhone, shipName, shipPhone, vaDept, localOffice } = ctx;
  const waiverName = getWaiverName(ctx);
  const alM = cc && cc.assistedLiving ? fmtUsd(cc.assistedLiving) : null;
  const nhM = cc && cc.nursingHomeSemiPrivate ? fmtUsd(cc.nursingHomeSemiPrivate) : null;
  const hcM = cc && cc.homeCareMonthly ? fmtUsd(cc.homeCareMonthly) : null;
  const hcH = cc && cc.homeCareHourly ? ('$' + cc.homeCareHourly + '/hour') : null;
  const ombName = alr && alr.ombudsman_program_name ? alr.ombudsman_program_name : (stateName + ' Long-Term Care Ombudsman');
  const ombPhone = cleanPhone(alr && alr.ombudsman_phone, '1-800-677-1116');
  const tag = subLabel || titleCaseSlug(engineId);

  if (engineId === 'social-security') {
    return [
      { q: 'Does ' + stateName + ' tax Social Security benefits in 2026?', a: (sf && sf.taxesSsNote ? sf.taxesSsNote : (stateName + ' follows federal Social Security tax guidelines.')) + ' Residents in ' + geoLabel + ' reviewing ' + tag + ' also received the 3.6% federal COLA in 2027 and can verify local SSA appointments via ' + localOffice + '.' },
      { q: 'Does ' + stateName + ' pay an SSI state supplement on top of the $1,029 federal rate?', a: (sf && sf.ssiSupplement ? ssiSupplementSentence(sf.ssiSupplement, stateName).replace(/\.$/, '') + ', which older adults in ' + geoLabel + ' should know when reviewing ' + tag + '.' : (stateName + ' uses the $1,029/month federal SSI individual base rate ($1,544/month couples) in 2027.')) + ' Older adults in ' + geoLabel + ' pairing ' + tag + ' with ' + medicaidProgram + ' can confirm asset limits through ' + medicaidAgency + ' (' + medicaidPhone + ').' },
      { q: 'How far does Social Security go toward senior care costs in ' + geoLabel + '?', a: (alM && nhM ? ('For ' + tag + ' households in ' + geoLabel + ', CareScout 2025 medians in ' + costArea + ' stand at ' + alM + '/month for assisted living and ' + nhM + '/month for semi-private nursing care, making ' + medicaidProgram + ' (' + waiverName + ') or VA pension benefits vital supplements.') : ('Because local senior care costs in ' + geoLabel + ' often exceed monthly Social Security checks, ' + tag + ' households should review ' + medicaidProgram + ' (' + medicaidPhone + ') via ' + localOffice + '.')) },
      { q: 'Where can ' + geoLabel + ' seniors get free help coordinating Social Security and Medicare?', a: 'Call ' + shipName + ' at ' + shipPhone + ' for unbiased counseling on enrolling in Medicare Part B ($209.40/month in 2027) alongside ' + tag + ' in ' + geoLabel + ', or reach ' + localOffice + ' for broader screening.' },
    ];
  }
  if (engineId === 'medicare') {
    return [
      { q: 'How many Medicare Advantage plans are available in ' + geoLabel + ' for 2026?', a: (ma && ma.maPlans > 0 ? ('For ' + tag + ' in ' + geoLabel + ', CMS CY2026 landscape data lists ' + ma.maPlans + ' Medicare Advantage plan segments in ' + stateName + ' (' + ma.maPd + ' with Part D drug coverage) across ' + ma.orgs + ' insurers, including ' + ma.fourStarPlus + ' rated 4+ stars' + (ma.medianMoop ? (' and a ' + fmtUsd(ma.medianMoop) + ' median MOOP') : '') + '.') : ('For ' + tag + ' in ' + geoLabel + ', CMS CY2026 landscape data shows no private Medicare Advantage HMO/PPO plans in ' + stateName + ', so residents typically pair Original Medicare with Medigap and standalone Part D.')) + ' Medicare Advantage is not means-tested.' },
      { q: 'Who provides free, unbiased Medicare counseling in ' + geoLabel + '?', a: shipName + ' (' + shipPhone + ') offers free, non-commissioned ' + tag + ' plan comparisons in ' + geoLabel + ', while ' + localOffice + ' screens eligible seniors for Medicare Savings Programs under ' + medicaidProgram + ' (' + medicaidPhone + ').' },
      { q: 'What are the 2027 Medicare Part B and Part D costs in ' + geoLabel + '?', a: 'For ' + tag + ' enrollees in ' + geoLabel + ', standard 2027 Medicare Part B is $209.40/month ($292 deductible) and Part D out-of-pocket drug spending is capped at $2,400. ' + (sf && sf.spapName ? (stateName + ' also offers ' + sf.spapName + ' to lower eligible residents\' drug copays.') : ('Low-income ' + geoLabel + ' residents can apply for federal Extra Help (LIS) through SSA or ' + shipName + '.')) },
      { q: 'Can ' + geoLabel + ' residents get help paying Medicare premiums through Medicaid?', a: 'Yes — ' + medicaidAgency + ' (' + medicaidPhone + ') administers QMB and SLMB programs under ' + medicaidProgram + ' that cover Part B premiums and cost-sharing for qualifying ' + geoLabel + ' seniors comparing ' + tag + '.' },
    ];
  }
  if (engineId === 'medicaid') {
    return [
      { q: 'What is the Medicaid long-term care program name and agency in ' + geoLabel + '?', a: 'For seniors in ' + geoLabel + ', Medicaid coverage is provided through ' + medicaidProgram + '. Contact ' + medicaidAgency + ' (' + medicaidPhone + ') with questions about coverage or about home- and community-based services (' + waiverName + ').' },
      { q: 'What are the 2027 income and asset limits for ' + medicaidProgram + ' in ' + geoLabel + '?', a: 'Most Medicaid nursing-home and waiver programs in ' + geoLabel + ' use the 2027 federal 300% SSI cap ($3,087/month individual), a typical $2,000 countable asset limit, up to $168,720 in spousal resource protection (CSRA), and a 60-month look-back; confirm the rules where you live with ' + medicaidAgency + '.' },
      { q: 'How does ' + medicaidProgram + ' compare to private-pay nursing home rates in ' + geoLabel + '?', a: (nhM ? ('CareScout 2025 puts private-pay semi-private nursing home care in ' + (costArea === 'District of Columbia' ? 'the District of Columbia' : (/ metro$/.test(costArea) ? 'the ' + costArea + ' area' : costArea)) + ' at ' + nhM + '/month (' + fmtPctDiff(cc.nursingHomeSemiPrivate, NAT_COSTS.nursing_home_semi_private) + '), making ' + medicaidProgram + ' essential for many ' + geoLabel + ' families once private savings run low.') : ('Private-pay nursing home care in ' + geoLabel + ' quickly depletes retirement savings, making early preparation of ' + medicaidProgram + ' documents vital.')) + (cms.nh ? (' CMS certifies ' + cms.nh.scopeCount.toLocaleString('en-US') + ' nursing homes in ' + (cms.nh.isCityMatch ? (cityName === 'Washington' && stateName === 'District of Columbia' ? 'Washington, DC' : cityName) : (stateName === 'District of Columbia' ? 'the District of Columbia' : stateName)) + ' that families can compare.') : '') },
      { q: 'Where can ' + geoLabel + ' families get free help applying for ' + medicaidProgram + '?', a: 'Start with ' + localOffice + ' for free help applying for Medicaid in ' + geoLabel + ', or call ' + ombName + ' (' + ombPhone + ') if a nursing home discharge or care dispute arises.' },
    ];
  }
  if (engineId === 'home-care') {
    return [
      { q: 'How much does ' + tag.toLowerCase() + ' cost in ' + geoLabel + ' in 2026?', a: (hcM && hcH ? ('For ' + tag + ' in ' + geoLabel + ', CareScout 2025 benchmarks for ' + costArea + ' place non-medical in-home care at ' + hcM + '/month (' + hcH + ' for 44 hours/week — ' + fmtPctDiff(cc.homeCareMonthly, NAT_COSTS.home_care_services) + ').') : ('Hourly rates for ' + tag + ' in ' + geoLabel + ' vary by care level and weekly minimums; request written quotes from three licensed agencies.')) },
      { q: 'How many CMS-certified home health agencies serve ' + geoLabel + '?', a: (cms.hh ? ('For ' + tag + ' in ' + geoLabel + ', CMS Care Compare lists ' + cms.hh.scopeCount.toLocaleString('en-US') + ' certified home health agencies in ' + (cms.hh.isCityMatch ? cityName : stateName) + (cms.hh.ratedCount ? (', including ' + cms.hh.hi + ' rated 4+ stars (average ' + cms.hh.avg + '/5)') : '') + '.') : ('Use Medicare.gov Care Compare or call ' + localOffice + ' to verify licensed ' + tag + ' agencies serving ' + geoLabel + '.')) },
      { q: 'Will ' + medicaidProgram + ' pay for ' + tag.toLowerCase() + ' in ' + geoLabel + '?', a: 'Eligible ' + geoLabel + ' seniors meeting nursing-facility-level care criteria and the 2027 $3,087/month income cap can apply for ' + tag + ' support through ' + waiverName + ' via ' + medicaidAgency + ' (' + medicaidPhone + ').' },
      { q: 'Where can ' + geoLabel + ' families get free caregiver support and agency vetting?', a: 'Contact ' + localOffice + ' for free Title III-E caregiver respite grants and ' + tag + ' referrals in ' + geoLabel + ', and check ' + stateName + ' licensing records via ' + (alr && alr.licensing_agency ? alr.licensing_agency : (stateName + ' health regulators')) + '.' },
    ];
  }
  if (engineId === 'assisted-living' || engineId === 'long-term-care' || engineId === 'providers') {
    const isProvFaq = (engineId === 'providers');
    const careNoun = /memory care/i.test(tag) ? 'memory care'
      : (/respite/i.test(tag) ? 'respite care'
      : (/assisted living/i.test(tag) ? 'assisted living'
      : (/nursing home/i.test(tag) ? 'nursing home care'
      : (/hospice/i.test(tag) ? 'hospice care'
      : (/adult day/i.test(tag) ? 'adult day care'
      : (/rehab/i.test(tag) ? 'senior rehabilitation'
      : (/home health/i.test(tag) ? 'home health care' : 'long-term care')))))));
    const careFacilityNoun = /memory care/i.test(tag) ? 'memory care facilities'
      : (/respite/i.test(tag) ? 'respite care providers'
      : (/assisted living/i.test(tag) ? 'assisted living facilities'
      : (/nursing home/i.test(tag) ? 'nursing homes'
      : (/hospice/i.test(tag) ? 'hospice providers'
      : (/adult day/i.test(tag) ? 'adult day care centers'
      : (/rehab/i.test(tag) ? 'rehabilitation centers'
      : (/home health/i.test(tag) ? 'home health agencies' : 'long-term care facilities')))))));
    if (isProvFaq && /assisted living/i.test(tag)) {
      return [
        { q: 'What monthly price should families budget when comparing assisted living facilities in ' + geoLabel + '?', a: (alM ? ('Use the CareScout 2025 assisted living median of ' + alM + '/month in ' + costArea + ' as a starting budget, then ask each assisted living facility in ' + geoLabel + ' for an itemized schedule of base rent, care-level fees, and medication charges.') : ('Ask each assisted living facility in ' + geoLabel + ' for an itemized written fee schedule before comparing communities.')) },
        { q: 'Where can families check inspection records for assisted living facilities in ' + stateName + '?', a: (alr && alr.licensing_agency ? ('Look up survey and licensing records for assisted living facilities in ' + geoLabel + ' through ' + alr.licensing_agency + ', and contact ' + ombName + ' (' + ombPhone + ') if a resident complaint needs independent review.') : ('Check ' + stateName + ' licensing records for assisted living facilities in ' + geoLabel + ', and contact ' + ombName + ' (' + ombPhone + ') for free advocacy.')) },
        { q: 'Can ' + medicaidProgram + ' help cover care inside assisted living facilities in ' + geoLabel + '?', a: 'Assisted living facilities in ' + geoLabel + ' usually bill room and board privately, while ' + medicaidProgram + ' may pay for personal-care services through ' + waiverName + ' when a resident meets the 2027 income cap of $3,087/month and the care-need rules; confirm with ' + medicaidAgency + ' (' + medicaidPhone + ').' },
        { q: 'How can families use CMS Care Compare while reviewing assisted living facilities near ' + geoLabel + '?', a: (cms.nh ? ('Assisted living itself is licensed by ' + stateName + ', but CMS Care Compare lists ' + cms.nh.scopeCount.toLocaleString('en-US') + ' certified nursing homes in ' + (cms.nh.isCityMatch ? cityName : stateName) + (cms.nh.ratedCount ? (' (' + cms.nh.hi + ' rated 4-5 stars, average ' + cms.nh.avg + '/5)') : '') + ', which helps ' + geoLabel + ' families compare nearby skilled nursing options if care needs increase. Call ' + localOffice + ' for free local referrals.') : ('Assisted living licensing is handled by ' + stateName + '. Call ' + localOffice + ' for free help comparing assisted living facilities near ' + geoLabel + '.')) },
      ];
    }
    return [
      { q: 'What is the median cost of ' + careNoun + ' in ' + geoLabel + '?', a: (alM && nhM ? ('CareScout 2025 data for ' + costArea + ' reports ' + alM + '/month for assisted living (' + fmtPctDiff(cc.assistedLiving, NAT_COSTS.assisted_living) + ') and ' + nhM + '/month for semi-private nursing home care when comparing ' + (isProvFaq ? careFacilityNoun : careNoun) + ' in ' + geoLabel + '.') : ('Monthly ' + careNoun + ' rates in ' + geoLabel + ' depend on room type and tiered personal-care add-ons; always request an itemized written fee schedule.')) },
      { q: 'Who licenses ' + careFacilityNoun + ' and investigates complaints in ' + stateName + '?', a: (alr && alr.licensing_agency ? (alr.licensing_agency + ' oversees ' + (isProvFaq ? 'provider ' : '') + 'licensing and inspection records for ' + careFacilityNoun + ' serving ' + geoLabel + ', while ' + ombName + ' (' + ombPhone + ') investigates resident complaints.') : (stateName + ' health regulators publish inspection reports for ' + careFacilityNoun + ' in ' + geoLabel + ', and ' + ombName + ' (' + ombPhone + ') provides free advocacy.')) },
      { q: 'Does ' + medicaidProgram + ' help pay for ' + careNoun + ' in ' + geoLabel + '?', a: 'In ' + geoLabel + ', ' + medicaidProgram + ' covers skilled nursing and funds home- or community-based services via ' + waiverName + ' for residents meeting 2027 income ($3,087/month cap) and asset rules; call ' + medicaidAgency + ' (' + medicaidPhone + ') to confirm coverage for ' + (isProvFaq ? careFacilityNoun : careNoun) + '.' },
      { q: 'How many CMS-certified skilled nursing facilities operate near ' + geoLabel + '?', a: (cms.nh ? ('For ' + careNoun + ' comparisons in ' + geoLabel + ', CMS Care Compare lists ' + cms.nh.scopeCount.toLocaleString('en-US') + ' certified nursing homes in ' + (cms.nh.isCityMatch ? cityName : stateName) + (cms.nh.ratedCount ? (', with ' + cms.nh.hi + ' rated 4–5 stars (average ' + cms.nh.avg + '/5)') : '') + '; call ' + localOffice + ' for free guidance.') : ('Contact ' + localOffice + ' for free, commission-free ' + careNoun + ' comparison help in ' + geoLabel + '.')) },
    ];
  }
  if (engineId === 'veterans-benefits') {
    return [
      { q: 'Who provides free ' + tag + ' claims help in ' + geoLabel + '?', a: vaDept + ' and accredited county veteran service officers provide free, zero-fee help filing ' + tag + ', VA Pension, and VA Health Care claims for ' + geoLabel + ' veterans and surviving spouses.' },
      { q: 'How much does VA Aid and Attendance pay in 2026 for ' + geoLabel + ' veterans?', a: 'Under the December 1, 2026 VA MAPR schedule for ' + tag + ' in ' + geoLabel + ', maximum Aid and Attendance reaches $2,512/month single, $2,978/month married, and $1,614/month surviving spouse' + (alM ? (' — offsetting a large share of ' + costArea + "'s " + alM + '/month CareScout assisted living median.') : '.') },
      { q: 'Can ' + geoLabel + ' veterans combine ' + tag + ' with ' + medicaidProgram + '?', a: 'Veterans in ' + geoLabel + ' may qualify for both ' + tag + ' and ' + medicaidProgram + ' (' + medicaidPhone + '), though nursing home Medicaid reduces VA pension payments to $90/month for single veterans without dependents; verify with ' + localOffice + '.' },
      { q: 'How do ' + geoLabel + ' veterans check VA health care and state veterans homes?', a: 'Contact ' + vaDept + ' or call 1-877-222-8387 to confirm VA Priority Group enrollment, clinic access near ' + geoLabel + ', and ' + stateName + ' state veterans home admissions for ' + tag + '.' },
    ];
  }
  if (engineId === 'prescription-assistance') {
    return [
      { q: 'Does ' + stateName + ' have a State Pharmaceutical Assistance Program (SPAP) in 2026?', a: (sf && sf.spapName ? ('For ' + tag + ' in ' + geoLabel + ', ' + stateName + ' operates ' + sf.spapName + ' to help eligible seniors lower prescription copays alongside Medicare Part D.') : ('For ' + tag + ' in ' + geoLabel + ', ' + stateName + ' has no statewide SPAP, so seniors prioritize Medicare Part D Extra Help (LIS), manufacturer programs, and the 2027 $2,400 Part D cap.')) },
      { q: 'Where can ' + geoLabel + ' seniors get free help comparing 2026 Part D formularies?', a: 'Call ' + shipName + ' at ' + shipPhone + ' for free, unbiased ' + tag + ' formulary comparisons in ' + geoLabel + ', or reach ' + localOffice + ' for Extra Help screening.' },
      { q: 'How does the 2027 Medicare Part D $2,400 cap help ' + geoLabel + ' seniors?', a: 'In 2027, covered Part D prescriptions for ' + geoLabel + ' seniors using ' + tag + ' are capped at $2,400 annually out of pocket, and the Medicare Prescription Payment Plan spreads pharmacy bills into monthly installments.' },
      { q: 'Can ' + medicaidProgram + ' lower prescription costs for ' + geoLabel + ' seniors?', a: 'Yes — ' + geoLabel + ' seniors enrolled in both Medicare and ' + medicaidProgram + ' (' + medicaidPhone + ') automatically receive Full Extra Help (LIS) for ' + tag + ', eliminating benchmark Part D premiums.' },
    ];
  }
  if (engineId === 'low-income-programs') {
    return [
      { q: 'Which agency handles ' + tag + ' for seniors in ' + geoLabel + '?', a: medicaidAgency + ' (' + medicaidPhone + ') oversees state benefit filings for ' + tag + ', and ' + localOffice + ' provides free local intake for ' + geoLabel + ' adults age 60 and older.' },
      { q: 'How does the SNAP senior medical deduction help ' + geoLabel + ' households?', a: 'Adults age 60+ or disabled in ' + geoLabel + ' applying for ' + tag + ' can deduct verified monthly medical expenses above $35 — including Medicare Part B ($209.40/month), prescriptions, and dental care — to increase monthly SNAP benefits.' },
      { q: 'What energy and housing relief programs serve low-income seniors in ' + geoLabel + '?', a: 'Eligible ' + geoLabel + ' seniors exploring ' + tag + ' can combine LIHEAP utility grants, HUD Section 202 senior housing, and ' + medicaidProgram + ' Medicare Savings Programs; call ' + localOffice + ' for open ' + stateName + ' windows.' },
      { q: 'Does ' + stateName + ' offer an SSI state supplement for low-income seniors?', a: (sf && sf.ssiSupplement ? ssiSupplementSentence(sf.ssiSupplement, stateName).replace(/\.$/, '') + ', which matters for low-income seniors applying for ' + tag + ' in ' + geoLabel + '.' : (stateName + ' provides the $1,029/month federal SSI individual max ($1,544/month couples) in 2027.')) + ' Screen for combined ' + tag + ' eligibility in ' + geoLabel + ' via ' + localOffice + '.' },
    ];
  }
  // senior-legal default
  const apsPhone = cleanPhone(sf && sf.apsHotline, '1-800-677-1116');
  return [
    { q: 'Where can ' + geoLabel + ' seniors get free civil legal aid in 2026?', a: 'Older Americans Act Title III-B funds free ' + tag + ' civil legal counseling for adults age 60+ in ' + geoLabel + ' regardless of income; contact ' + localOffice + ' for your local legal aid provider.' },
    { q: 'How do I report suspected elder abuse or financial exploitation in ' + geoLabel + '?', a: 'Call ' + stateName + ' Adult Protective Services at ' + apsPhone + ' to report suspected abuse or exploitation in ' + geoLabel + '; for facility-related ' + tag + ' concerns, also reach ' + ombName + ' (' + ombPhone + ').' },
    { q: 'What estate planning documents should ' + geoLabel + ' seniors put in place early?', a: 'For ' + tag + ' in ' + geoLabel + ', ' + stateName + ' elder law attorneys typically recommend a durable financial power of attorney, healthcare proxy, living will, and beneficiary review ahead of any ' + medicaidProgram + ' 60-month look-back.' },
    { q: 'Who regulates long-term care insurance and senior financial disputes in ' + stateName + '?', a: 'Contact the ' + (sf && sf.insuranceCommissioner ? sf.insuranceCommissioner : (stateName + ' Department of Insurance')) + ' (' + cleanPhone(sf && sf.insuranceCommissionerPhone, '1-800-677-1116') + ') for ' + tag + ' policy disputes in ' + geoLabel + ', or ' + shipName + ' (' + shipPhone + ') for Medicare appeals.' },
  ];
}


function buildProviderHowToChoose(providerType, stateSlug, citySlug) {
  const TYPE_LABELS = {
    'nursing-homes': 'Nursing Homes',
    'home-health-agencies': 'Home Health Agencies',
    'hospice-providers': 'Hospice Providers',
    'assisted-living-facilities': 'Assisted Living Facilities',
    'memory-care-facilities': 'Memory Care Facilities',
    'rehabilitation-centers': 'Rehabilitation Centers',
    'adult-day-care': 'Adult Day Care Centers',
  };
  const label = TYPE_LABELS[providerType] || titleCaseSlug(providerType);
  const ctx = getLocationContext(stateSlug, citySlug, 'providers', providerType);
  const { geoLabel, stateName, cityName, cc, costArea, cms, alr, medicaidProgram, medicaidAgency, medicaidPhone, localOffice } = ctx;
  const waiverName = getWaiverName(ctx);
  const licAgency = alr && alr.licensing_agency ? alr.licensing_agency : (stateName + ' health licensing regulators');
  const ombName = alr && alr.ombudsman_program_name ? alr.ombudsman_program_name : (stateName + ' Long-Term Care Ombudsman');
  const ombPhone = cleanPhone(alr && alr.ombudsman_phone, '1-800-677-1116');
  const alM = cc && cc.assistedLiving ? fmtUsd(cc.assistedLiving) : null;
  const nhM = cc && cc.nursingHomeSemiPrivate ? fmtUsd(cc.nursingHomeSemiPrivate) : null;
  const hcM = cc && cc.homeCareMonthly ? fmtUsd(cc.homeCareMonthly) : null;

  let step1Desc;
  if (providerType === 'home-health-agencies' && cms.hh) {
    step1Desc = 'Compare the ' + cms.hh.scopeCount.toLocaleString('en-US') + ' CMS-certified home health agencies serving ' + (cms.hh.isCityMatch ? cityName : stateName) + (cms.hh.ratedCount ? (' (' + cms.hh.hi + ' rated 4+ stars, average ' + cms.hh.avg + '/5)') : '') + ' for ' + label + ' quality in ' + geoLabel + '.';
  } else if (providerType === 'hospice-providers' && cms.hospice) {
    step1Desc = 'Review the ' + cms.hospice.scopeCount.toLocaleString('en-US') + ' Medicare-certified hospice providers serving ' + (cms.hospice.isCityMatch ? cityName : stateName) + ' (' + cms.hospice.nonprofit + ' nonprofits) alongside ' + stateName + ' CAHPS family-survey scores for ' + label + ' in ' + geoLabel + '.';
  } else if (providerType === 'assisted-living-facilities' || providerType === 'adult-day-care' || providerType === 'memory-care-facilities') {
    step1Desc = 'Check licensing and inspection records from ' + licAgency + ' for ' + label + ' in ' + geoLabel + '.';
  } else if (cms.nh) {
    step1Desc = 'Check inspection histories across ' + cms.nh.scopeCount.toLocaleString('en-US') + ' CMS-certified facilities in ' + (cms.nh.isCityMatch ? cityName : stateName) + (cms.nh.ratedCount ? (' (' + cms.nh.hi + ' rated 4–5 stars)') : '') + ' and ' + licAgency + ' records for ' + label + ' in ' + geoLabel + '.';
  } else {
    step1Desc = 'Review ' + licAgency + ' inspection filings and Medicare.gov Care Compare ratings for ' + label + ' serving ' + geoLabel + '.';
  }

  let step2Desc;
  if (providerType === 'home-health-agencies' && hcM) {
    step2Desc = 'Request written hourly rates and weekly minimums for ' + label + ' in ' + geoLabel + ' and compare them against ' + costArea + "'s CareScout 2025 median of " + hcM + '/month.';
  } else if ((providerType === 'assisted-living-facilities' || providerType === 'memory-care-facilities') && alM) {
    step2Desc = 'Ask each ' + geoLabel + ' community for an itemized base-plus-care-tier fee sheet and compare it to ' + costArea + "'s CareScout 2025 assisted living median of " + alM + '/month for ' + label + '.';
  } else if (nhM) {
    step2Desc = 'Request itemized daily and monthly rate sheets for ' + label + ' in ' + geoLabel + ' and benchmark them against ' + costArea + "'s CareScout 2025 semi-private nursing home median of " + nhM + '/month.';
  } else {
    step2Desc = 'Request itemized base rates, care-level add-ons, and written discharge policies from at least three ' + label + ' serving ' + geoLabel + '.';
  }

  const step3Desc = 'Contact ' + ombName + ' (' + ombPhone + ') to check recent resident complaint trends and ask ' + localOffice + ' for free, commission-free guidance on ' + label + ' in ' + geoLabel + '.';
  const step4Desc = 'Confirm whether each provider accepts ' + medicaidProgram + ' (' + medicaidPhone + ') or ' + waiverName + ' before admission so ' + geoLabel + ' families comparing ' + label + ' avoid unexpected private-pay gaps.';

  return [
    { step: 1, title: 'Verify ' + geoLabel + ' ratings & state inspection records', description: step1Desc },
    { step: 2, title: 'Benchmark written quotes against ' + costArea + ' 2025 medians', description: step2Desc },
    { step: 3, title: 'Check complaint histories with ' + stateName + ' Ombudsman & local AAA', description: step3Desc },
    { step: 4, title: 'Confirm ' + medicaidProgram + ' & waiver acceptance in writing', description: step4Desc },
  ];
}


function buildEngineActionSteps(engineId, stateSlug, citySlug) {
  const ctx = getLocationContext(stateSlug, citySlug, engineId, null);
  const { geoLabel, stateName, cityName, cc, costArea, cms, ma, alr, sf, medicaidProgram, medicaidAgency, medicaidPhone, shipName, shipPhone, vaDept, localOffice } = ctx;
  const waiverName = getWaiverName(ctx);
  const licAgency = alr && alr.licensing_agency ? alr.licensing_agency : (stateName + ' health licensing regulators');
  const ombName = alr && alr.ombudsman_program_name ? alr.ombudsman_program_name : (stateName + ' Long-Term Care Ombudsman');
  const ombPhone = cleanPhone(alr && alr.ombudsman_phone, '1-800-677-1116');
  const alM = cc && cc.assistedLiving ? fmtUsd(cc.assistedLiving) : null;
  const nhM = cc && cc.nursingHomeSemiPrivate ? fmtUsd(cc.nursingHomeSemiPrivate) : null;
  const hcM = cc && cc.homeCareMonthly ? fmtUsd(cc.homeCareMonthly) : null;
  const hcH = cc && cc.homeCareHourly ? ('$' + cc.homeCareHourly + '/hour') : null;

  if (engineId === 'social-security') {
    return [
      { method: 'Create your my Social Security account in ' + geoLabel, title: 'Create your my Social Security account in ' + geoLabel, description: 'Review your 2026 earnings record and 3.6% COLA benefit estimate at ssa.gov before claiming retirement or SSDI in ' + geoLabel + ', noting that ' + (sf && sf.taxesSsNote ? sf.taxesSsNote : (stateName + ' follows federal Social Security rules.')) },
      { method: 'Check ' + stateName + ' SSI supplement & ' + medicaidProgram + ' rules', title: 'Check ' + stateName + ' SSI supplement & ' + medicaidProgram + ' rules', description: (sf && sf.ssiSupplement ? ssiSupplementSentence(sf.ssiSupplement, stateName).replace(/\.$/, '') + ', which affects SSI applicants in ' + geoLabel + '.' : (stateName + ' uses the $1,029/month federal SSI individual max ($1,544/month couples) in 2027.')) + ' Confirm combined SSI and ' + medicaidProgram + ' eligibility for ' + geoLabel + ' residents via ' + medicaidAgency + ' (' + medicaidPhone + ').' },
      { method: 'Coordinate Part B ($209.40/mo) with ' + shipName, title: 'Coordinate Part B ($209.40/mo) with ' + shipName, description: 'Call ' + shipName + ' (' + shipPhone + ') three months before turning 65 in ' + geoLabel + ' to align Medicare Part B enrollment with Social Security and avoid late-enrollment penalties.' },
      { method: 'Book free local screening with ' + geoLabel + ' aging counselors', title: 'Book free local screening with ' + geoLabel + ' aging counselors', description: 'Reach ' + localOffice + ' or call SSA (1-800-772-1213) to schedule a free ' + geoLabel + ' appointment covering Social Security, SNAP medical deductions, and Medicare Savings Programs.' },
    ];
  }
  if (engineId === 'medicaid') {
    return [
      { method: 'Verify 2027 ' + medicaidProgram + ' limits for ' + geoLabel, title: 'Verify 2027 ' + medicaidProgram + ' limits for ' + geoLabel, description: 'Check monthly income against the 2027 federal 300% SSI cap ($3,087/month) and confirm ' + stateName + ' countable asset and spousal CSRA rules (up to $168,720) with ' + medicaidAgency + ' (' + medicaidPhone + ').' },
      { method: 'Assemble 60-month look-back & clinical records', title: 'Assemble 60-month look-back & clinical records', description: (stateName === 'District of Columbia'
      ? 'Gather five years of bank statements, deeds, and physician level-of-care forms for your application to ' + medicaidProgram + ' in Washington, DC'
      : 'Gather five years of bank statements, deeds, and physician level-of-care forms for ' + (stateName === 'Tennessee' ? (cityName ? cityName + ' TennCare applications' : 'TennCare applications') : geoLabel + ' ' + (String(medicaidProgram).toLowerCase().startsWith(String(stateName).toLowerCase() + ' ') || String(medicaidProgram).toLowerCase() === String(stateName).toLowerCase() ? String(medicaidProgram).slice(String(stateName).length).trim() : medicaidProgram) + ' applications')) + (nhM ? (' — important preparation because semi-private nursing care in ' + (costArea === 'District of Columbia' ? 'the District of Columbia' : / metro$/.test(costArea) ? 'the ' + costArea + ' area' : costArea) + ' averages ' + nhM + '/month.') : '.') },
      { method: 'Screen for ' + waiverName, title: 'Screen for ' + waiverName, description: 'Ask ' + medicaidAgency + ' (' + medicaidPhone + ') about current intake steps and any waitlist for ' + waiverName + ' so eligible ' + geoLabel + ' seniors can receive care at home or in assisted living.' },
      { method: 'Get free local intake help in ' + geoLabel, title: 'Get free local intake help in ' + geoLabel, description: 'Contact ' + localOffice + ' for no-cost ' + medicaidProgram + ' application assistance in ' + geoLabel + ', or call ' + ombName + ' (' + ombPhone + ') if a facility billing or discharge issue arises.' },
    ];
  }
  if (engineId === 'home-care') {
    return [
      { title: 'Benchmark ' + geoLabel + ' agency quotes against CareScout 2025', description: (hcM && hcH ? ('Request itemized hourly rates and weekly minimums from three ' + geoLabel + ' agencies and compare them to ' + costArea + "'s CareScout 2025 median of " + hcM + '/month (' + hcH + ').') : ('Request itemized hourly rates, holiday surcharges, and weekly minimums from three licensed home care agencies serving ' + geoLabel + '.')) },
      { title: 'Verify CMS ratings & ' + stateName + ' licensure', description: (cms.hh ? ('Check the ' + cms.hh.scopeCount + ' CMS-certified home health agencies in ' + (cms.hh.isCityMatch ? cityName : stateName) + (cms.hh.ratedCount ? (' (' + cms.hh.hi + ' rated 4+ stars, average ' + cms.hh.avg + '/5)') : '') + ' alongside ' + licAgency + ' records for ' + geoLabel + '.') : ('Confirm agency licensure through ' + licAgency + ' and Medicare.gov Care Compare before hiring in-home caregivers in ' + geoLabel + '.')) },
      { title: 'Screen for ' + medicaidProgram + ' & VA home care funding', description: 'Check whether ' + geoLabel + ' seniors qualify for in-home personal care through ' + waiverName + ' (' + medicaidPhone + ') or VA Aid and Attendance ($2,512/month single veteran max in 2026).' },
      { title: 'Use free ' + geoLabel + ' AAA caregiver support', description: 'Call ' + localOffice + ' for Title III-E caregiver respite grants, background-check checklists, and commission-free home care referrals in ' + geoLabel + '.' },
    ];
  }
  if (engineId === 'prescription-assistance') {
    return [
      { title: 'Check 2026 Medicare Part D Extra Help (LIS) in ' + geoLabel, description: 'Screen through SSA (1-800-772-1213) or ' + localOffice + ' to see if your ' + geoLabel + ' household qualifies for Full Extra Help, which eliminates benchmark Part D premiums and caps copays.' },
      { title: 'Review ' + stateName + ' SPAP & $2,400 Part D cap options', description: (sf && sf.spapName ? ('Apply for ' + sf.spapName + ' alongside Medicare Part D in ' + geoLabel + ' to wrap around drug copays under the 2027 $2,400 annual out-of-pocket cap.') : ('Because ' + stateName + ' has no statewide SPAP, combine the 2027 $2,400 Medicare Part D cap and the Medicare Prescription Payment Plan with manufacturer assistance in ' + geoLabel + '.')) },
      { title: 'Run a free ' + geoLabel + ' formulary check with ' + shipName, description: 'Bring your exact medication list and dosages to ' + shipName + ' (' + shipPhone + ') for an unbiased 2026 Part D formulary comparison tailored to pharmacies in ' + geoLabel + '.' },
      { title: 'Pair dual-eligible ' + medicaidProgram + ' & manufacturer PAPs', description: 'Confirm ' + medicaidProgram + ' Medicare Savings Program eligibility via ' + medicaidAgency + ' (' + medicaidPhone + ') and ask your ' + geoLabel + ' prescriber to sign manufacturer PAP forms for brand-name drugs.' },
    ];
  }
  if (engineId === 'veterans-benefits') {
    return [
      { title: 'Gather DD-214 & medical necessity records in ' + geoLabel, description: 'Compile wartime discharge papers (DD-214), physician Form 21-2680 care evaluations, and monthly care receipts before filing a VA Aid and Attendance claim in ' + geoLabel + '.' },
      { title: 'File free with ' + vaDept + ' or a county VSO', description: 'Work with accredited representatives at ' + vaDept + ' or your local county veteran service officer in ' + geoLabel + ' rather than paying commercial claims consultants.' },
      { title: 'Compare 2026 VA MAPR rates against ' + costArea + ' care costs', description: 'Under the Dec 1, 2026 VA MAPR schedule ($2,512/month single veteran; $2,978/month married; $1,614/month surviving spouse)' + (alM ? (', ' + geoLabel + ' families can offset a major portion of ' + costArea + "'s " + alM + '/month CareScout assisted living median.') : (', ' + geoLabel + ' families can deduct recurring unreimbursed care costs to qualify.')) },
      { title: 'Coordinate VA benefits with ' + medicaidProgram + ' & local AAA', description: 'Verify how VA pension interacts with ' + medicaidProgram + ' (' + medicaidPhone + ') and ' + waiverName + ' by consulting ' + localOffice + ' in ' + geoLabel + '.' },
    ];
  }
  // long-term-care
  return [
    { title: 'Map 3-to-5-year ' + costArea + ' care costs', description: (alM && nhM ? ('Use CareScout 2025 medians for ' + costArea + ' (' + alM + '/month assisted living; ' + nhM + '/month semi-private nursing home) to project realistic private-pay needs in ' + geoLabel + '.') : ('Request written 2026 rate schedules from local ' + geoLabel + ' home care, assisted living, and skilled nursing providers to map multi-year costs.')) },
    { title: 'Verify LTC insurance rules with ' + stateName + ' regulators', description: 'Review policy inflation riders, elimination periods, and Partnership asset protection with the ' + (sf && sf.insuranceCommissioner ? sf.insuranceCommissioner : (stateName + ' Department of Insurance')) + ' (' + cleanPhone(sf && sf.insuranceCommissionerPhone, '1-800-677-1116') + ') for ' + geoLabel + ' residents.' },
    { title: 'Compare ' + medicaidProgram + ' & CMS facility ratings in ' + geoLabel, description: 'Confirm 2027 ' + medicaidProgram + ' ($3,087/month cap) and ' + waiverName + ' rules via ' + medicaidAgency + ' (' + medicaidPhone + ')' + (cms.nh ? (' alongside ' + cms.nh.scopeCount + ' CMS-certified nursing facilities in ' + (cms.nh.isCityMatch ? cityName : stateName) + '.') : '.') },
    { title: 'Consult ' + geoLabel + ' Ombudsman & local AAA before signing', description: 'Contact ' + localOffice + ' for free long-term care options counseling and ' + ombName + ' (' + ombPhone + ') to check facility complaint histories in ' + geoLabel + '.' },
  ];
}


function buildMedicareChooseSteps(stateSlug, citySlug) {
  const ctx = getLocationContext(stateSlug, citySlug, 'medicare', null);
  const { geoLabel, stateName, ma, sf, shipName, shipPhone, medicaidProgram, medicaidAgency, medicaidPhone, localOffice } = ctx;
  return [
    {
      title: 'Compare 2026 ' + stateName + ' Medicare Advantage vs Original Medicare',
      description: (ma && ma.maPlans > 0
        ? ('CMS CY2026 data lists ' + ma.maPlans + ' Medicare Advantage segments in ' + stateName + ' (' + ma.fourStarPlus + ' rated 4+ stars' + (ma.medianMoop ? (', ' + fmtUsd(ma.medianMoop) + ' median MOOP') : '') + '); compare provider networks in ' + geoLabel + ' against Original Medicare plus Medigap.')
        : ('Because CMS CY2026 filings list no private Medicare Advantage HMO/PPO plans in ' + stateName + ', ' + geoLabel + ' residents focus on Original Medicare, Medigap supplement pricing, and standalone Part D drug plans.')),
    },
    {
      title: 'Check 2026 Part D formularies & the $2,400 cap in ' + geoLabel,
      description: 'Enter every prescription and dosage into Medicare Plan Finder for ' + geoLabel + ' pharmacies to verify 2026 copays under the $2,400 Part D out-of-pocket cap' + (sf && sf.spapName ? (' and check ' + sf.spapName + ' wrap-around eligibility.') : '.'),
    },
    {
      title: 'Screen for ' + medicaidProgram + ' Medicare Savings Programs',
      description: 'Call ' + medicaidAgency + ' (' + medicaidPhone + ') or ' + localOffice + ' to verify whether your ' + geoLabel + ' household qualifies for QMB or SLMB assistance paying the $209.40/month 2027 Part B premium.',
    },
    {
      title: 'Schedule a free unbiased review with ' + shipName,
      description: 'Contact ' + shipName + ' at ' + shipPhone + ' before enrolling in any plan in ' + geoLabel + ' — SHIP counselors never earn insurance commissions and verify doctor networks and drug tiers objectively.',
    },
  ];
}

function buildHomeCareCostSteps(stateSlug, citySlug) {
  const ctx = getLocationContext(stateSlug, citySlug, 'home-care', null);
  const { geoLabel, stateName, cc, costArea, medicaidProgram, medicaidAgency, medicaidPhone, vaDept, localOffice } = ctx;
  const waiverName = getWaiverName(ctx);
  const hcM = cc && cc.homeCareMonthly ? fmtUsd(cc.homeCareMonthly) : null;
  const alM = cc && cc.assistedLiving ? fmtUsd(cc.assistedLiving) : null;
  return [
    {
      title: 'Apply for ' + waiverName + ' in ' + geoLabel,
      description: 'Ask ' + medicaidAgency + ' (' + medicaidPhone + ') whether ' + geoLabel + ' seniors needing nursing-facility-level support qualify for ' + medicaidProgram + ' in-home personal care hours under the $3,087/month 2027 income cap.',
    },
    {
      title: 'Use VA Aid and Attendance for wartime veterans in ' + geoLabel,
      description: 'Contact ' + vaDept + ' to screen ' + geoLabel + ' veterans for up to $2,512/month (single veteran) or $2,978/month (married) under Dec 1, 2026 VA MAPR rates' + (hcM ? (' to offset ' + costArea + "'s " + hcM + '/month CareScout home care median.') : ' to help fund in-home caregiving.'),
    },
    {
      title: 'Blend part-time paid hours with ' + geoLabel + ' AAA respite grants',
      description: 'Starting with 15–20 paid hours/week alongside free Title III-E caregiver respite and home-delivered meal programs from ' + localOffice + ' keeps monthly ' + geoLabel + ' home care spending manageable.',
    },
    {
      title: 'Compare full-time ' + costArea + ' home care vs assisted living',
      description: (hcM && alM
        ? ('In ' + costArea + ', CareScout 2025 medians put 44-hour/week home care at ' + hcM + '/month versus ' + alM + '/month for assisted living — comparing all-in household expenses helps ' + geoLabel + ' families choose the right care level.')
        : ('When weekly care exceeds 40 hours in ' + geoLabel + ', compare total in-home wages and household bills against local assisted living rates before committing.')),
    },
  ];
}


function buildProviderOverviewHtml(providerType, stateSlug, citySlug) {
  const ctx = getLocationContext(stateSlug, citySlug, 'providers', providerType);
  const { geoLabel, stateName, cityName, cc, costArea, cms, alr, cahps, medicaidProgram, localOffice } = ctx;
  const licAgency = alr && alr.licensing_agency ? alr.licensing_agency : (stateName + ' health facility licensing regulators');
  const nhM = cc && cc.nursingHomeSemiPrivate ? fmtUsd(cc.nursingHomeSemiPrivate) : null;
  const alM = cc && cc.assistedLiving ? fmtUsd(cc.assistedLiving) : null;
  const hcM = cc && cc.homeCareMonthly ? fmtUsd(cc.homeCareMonthly) : null;
  const adcM = cc && cc.adultDayMonthly ? fmtUsd(cc.adultDayMonthly) : null;

  if (providerType === 'nursing-homes') {
    const scopeWord = cms.nh && cms.nh.isCityMatch ? cityName : stateName;
    const countPart = cms.nh
      ? ('For ' + geoLabel + ' families, CMS Care Compare lists ' + cms.nh.scopeCount.toLocaleString('en-US') + ' certified skilled nursing facilities in ' + scopeWord + (cms.nh.ratedCount ? (', including ' + cms.nh.hi + ' rated 4 or 5 stars and ' + cms.nh.medCert.toLocaleString('en-US') + ' accepting ' + medicaidProgram) : '') + '.')
      : ('Skilled nursing facilities serving ' + geoLabel + ' are inspected and rated under federal CMS Care Compare standards.');
    return '<p>' + escHtml(countPart + (nhM ? (' For ' + geoLabel + ' families, CareScout 2025 data for ' + costArea + ' puts a semi-private nursing home room at ' + nhM + '/month.') : '') + ' Use this ' + geoLabel + ' guide to review certified ratings, staffing metrics, and ' + stateName + ' oversight contacts before scheduling tours.') + '</p>';
  }
  if (providerType === 'home-health-agencies') {
    const scopeWord = cms.hh && cms.hh.isCityMatch ? cityName : stateName;
    const countPart = cms.hh
      ? ('For ' + geoLabel + ' households, Medicare\'s Care Compare directory tracks ' + cms.hh.scopeCount.toLocaleString('en-US') + ' certified home health agencies serving ' + scopeWord + (cms.hh.ratedCount ? (', with ' + cms.hh.hi + ' earning 4 or 5 quality stars (average ' + cms.hh.avg + '/5)') : '') + '.')
      : ('Certified home health agencies serving ' + geoLabel + ' deliver intermittent skilled nursing and therapy in the home under physician orders.');
    return '<p>' + escHtml(countPart + (hcM ? (' For ' + geoLabel + ' households, CareScout 2025 data for ' + costArea + ' places 44-hour weekly non-medical home care at ' + hcM + '/month.') : '') + ' Compare ' + geoLabel + ' clinical quality scores alongside ' + localOffice + ' referrals before choosing an agency.') + '</p>';
  }
  if (providerType === 'hospice-providers') {
    const scopeWord = cms.hospice && cms.hospice.isCityMatch ? cityName : stateName;
    const countPart = cms.hospice
      ? ('For ' + geoLabel + ' families, CMS lists ' + cms.hospice.scopeCount.toLocaleString('en-US') + ' Medicare-certified hospice providers serving ' + scopeWord + ' (' + cms.hospice.nonprofit + ' nonprofit).')
      : ('Medicare-certified hospice providers serving ' + geoLabel + ' deliver comfort-focused nursing, symptom control, and family bereavement support.');
    const cahpsPart = cahps && cahps.RATING_TBV
      ? (' As context for ' + geoLabel + ' families, ' + cahps.RATING_TBV + '% of surveyed ' + stateName + ' families gave their hospice the highest overall rating in CMS CAHPS surveys.')
      : '';
    return '<p>' + escHtml(countPart + cahpsPart + ' Because Medicare Part A covers hospice care with minimal copays, ' + geoLabel + ' families can focus on on-call response times and caregiver support.') + '</p>';
  }
  if (providerType === 'assisted-living-facilities') {
    return '<p>' + escHtml('Assisted living communities in ' + geoLabel + ' are licensed at the state level by ' + licAgency + ' rather than rated by federal CMS star systems' + (alM ? (', and CareScout 2025 benchmarks for ' + costArea + ' place assisted living at ' + alM + '/month') : '') + '. Review ' + geoLabel + ' state inspection records, written care-tier schedules, and ' + medicaidProgram + ' waiver acceptance before paying a community fee.') + '</p>';
  }
  if (providerType === 'adult-day-care') {
    return '<p>' + escHtml('Adult day care and adult day health centers in ' + geoLabel + ' provide structured daytime supervision, meals, and social or clinical activities while family caregivers work or rest' + (adcM ? (', with CareScout 2025 data for ' + costArea + ' placing adult day health care at ' + adcM + '/month') : '') + '. Check ' + geoLabel + ' licensing via ' + licAgency + ' and ask ' + localOffice + ' about sliding-scale slots and transportation.') + '</p>';
  }
  if (providerType === 'memory-care-facilities') {
    return '<p>' + escHtml('Memory care communities in ' + geoLabel + ' provide secured environments, dementia-trained staff, and structured daily routines regulated by ' + licAgency + '.' + (alM ? (' Base assisted living in ' + costArea + ' averages ' + alM + '/month (CareScout 2025), with specialized memory care typically priced above base residential tiers.') : '') + ' Compare staff-to-resident ratios and elopement safeguards in writing.') + '</p>';
  }
  return '<p>' + escHtml('Inpatient and short-term senior rehabilitation centers serving ' + geoLabel + ' deliver physical, occupational, and speech therapy following hospitalization, regulated under Medicare Part A rules and ' + licAgency + '.' + (nhM ? (' For longer custodial stays beyond Medicare\'s 100-day skilled-nursing benefit, CareScout 2025 semi-private nursing rates in ' + costArea + ' average ' + nhM + '/month.') : '')) + '</p>';
}

function buildProviderDirectoriesHtml(providerType, stateSlug, citySlug) {
  const ctx = getLocationContext(stateSlug, citySlug, 'providers', providerType);
  const { geoLabel, stateName, alr, medicaidProgram, medicaidAgency, medicaidPhone, localOffice } = ctx;
  const licAgency = alr && alr.licensing_agency ? alr.licensing_agency : (stateName + ' Department of Health licensing division');
  const ombName = alr && alr.ombudsman_program_name ? alr.ombudsman_program_name : (stateName + ' Long-Term Care Ombudsman');
  const ombPhone = cleanPhone(alr && alr.ombudsman_phone, '1-800-677-1116');
  const items = [];

  if (providerType === 'nursing-homes' || providerType === 'rehabilitation-centers') {
    items.push('<li><strong><a href="https://www.medicare.gov/care-compare/?providerType=NursingHome" target="_blank" rel="noopener noreferrer">Medicare.gov Nursing Home Compare (' + escHtml(geoLabel) + ')</a></strong> &mdash; Official CMS star ratings, state health inspection deficiencies, RN staffing hours per resident day, and federal penalty records for certified ' + escHtml(stateName) + ' facilities.</li>');
  } else if (providerType === 'home-health-agencies') {
    items.push('<li><strong><a href="https://www.medicare.gov/care-compare/?providerType=HomeHealth" target="_blank" rel="noopener noreferrer">Medicare.gov Home Health Compare (' + escHtml(geoLabel) + ')</a></strong> &mdash; Official CMS quality-of-patient-care star ratings, timely initiation of care scores, and patient survey results for agencies serving ' + escHtml(geoLabel) + '.</li>');
  } else if (providerType === 'hospice-providers') {
    items.push('<li><strong><a href="https://www.medicare.gov/care-compare/?providerType=Hospice" target="_blank" rel="noopener noreferrer">Medicare.gov Hospice Compare (' + escHtml(geoLabel) + ')</a></strong> &mdash; Official CMS certification records, CAHPS family caregiver survey scores, and Hospice Care Index measures for providers serving ' + escHtml(geoLabel) + '.</li>');
  } else {
    items.push('<li><strong>' + escHtml(licAgency) + '</strong> &mdash; Official ' + escHtml(stateName) + ' registry for checking active facility licenses, capacity limits, and recent state inspection reports in ' + escHtml(geoLabel) + '.</li>');
  }
  items.push('<li><strong><a href="https://ltcombudsman.org/" target="_blank" rel="noopener noreferrer">' + escHtml(ombName) + ' (' + escHtml(ombPhone) + ')</a></strong> &mdash; Free, confidential ' + escHtml(stateName) + ' resident advocacy office for checking complaint histories and resident rights in ' + escHtml(geoLabel) + '.</li>');
  items.push('<li><strong>' + escHtml(localOffice) + '</strong> &mdash; Commission-free local Area Agency on Aging intake for ' + escHtml(geoLabel) + ' care referrals, caregiver respite grants, and benefit screening.</li>');
  items.push('<li><strong>' + escHtml(medicaidAgency) + ' (' + escHtml(medicaidPhone) + ')</strong> &mdash; Official ' + escHtml(stateName) + ' agency for verifying ' + escHtml(medicaidProgram) + ' provider participation and long-term care waiver coverage in ' + escHtml(geoLabel) + '.</li>');

  const PT_LOWER = { 'nursing-homes': 'nursing homes', 'home-health-agencies': 'home health agencies', 'hospice-providers': 'hospice providers', 'assisted-living-facilities': 'assisted living communities', 'memory-care-facilities': 'memory care communities', 'rehabilitation-centers': 'rehabilitation centers', 'adult-day-care': 'adult day care centers' }[providerType] || 'senior care providers';
  return '<p>Verify active licensing, inspection reports, and ' + escHtml(medicaidProgram) + ' participation for ' + escHtml(PT_LOWER) + ' in ' + escHtml(geoLabel) + ' using these official, non-commissioned public sources:</p>\n      <ul class="resource-list">\n        ' + items.join('\n        ') + '\n      </ul>';
}

function buildProviderQualityIntroHtml(providerType, stateSlug, citySlug) {
  const ctx = getLocationContext(stateSlug, citySlug, 'providers', providerType);
  const { geoLabel, stateName, cms, cahps, alr } = ctx;
  const licAgency = alr && alr.licensing_agency ? alr.licensing_agency : (stateName + ' health licensing regulators');
  if (providerType === 'home-health-agencies') {
    const stat = cms.hh && cms.hh.ratedCount ? (' Across ' + (cms.hh.isCityMatch ? ctx.cityName : stateName) + ', ' + cms.hh.hi + ' of ' + cms.hh.ratedCount + ' rated home health agencies serving ' + geoLabel + ' hold 4 or 5 stars (average ' + cms.hh.avg + '/5).') : '';
    return '<p>' + escHtml('When evaluating home health agencies in ' + geoLabel + ', look past headline stars to timely care initiation, hospital readmission rates, and caregiver continuity.' + stat + ' Ask each ' + geoLabel + ' agency how quickly a nurse or therapist starts visits after hospital discharge and who covers weekend or sick-day gaps.') + '</p>';
  }
  if (providerType === 'hospice-providers') {
    const stat = cahps && cahps.RATING_TBV ? (' In CMS CAHPS surveys relevant for ' + geoLabel + ' families, ' + cahps.RATING_TBV + '% of ' + stateName + ' respondents gave top overall ratings and ' + cahps.RECOMMEND_TBV + '% would definitely recommend their hospice.') : '';
    return '<p>' + escHtml('Hospice quality in ' + geoLabel + ' hinges on 24/7 on-call nurse response times, pain and symptom management, and caregiver communication.' + stat + ' Ask every Medicare-certified hospice serving ' + geoLabel + ' for its own CMS CAHPS family survey breakdown and average after-hours arrival time.') + '</p>';
  }
  if (providerType === 'nursing-homes' || providerType === 'rehabilitation-centers') {
    const stat = cms.nh && cms.nh.ratedCount ? (' In ' + (cms.nh.isCityMatch ? ctx.cityName : stateName) + ', ' + cms.nh.hi + ' of ' + cms.nh.ratedCount + ' rated facilities serving ' + geoLabel + ' earn 4 or 5 stars (average ' + cms.nh.avg + '/5).') : '';
    return '<p>' + escHtml('For skilled nursing and rehabilitation facilities in ' + geoLabel + ', inspect the three separate CMS Care Compare pillars — health inspections, nurse staffing hours, and clinical quality — rather than relying on the overall star alone.' + stat + ' Unannounced tours of ' + geoLabel + ' facilities during shift changes and mealtimes reveal daily staffing reality.') + '</p>';
  }
  const PT_LOWER = { 'nursing-homes': 'nursing homes', 'home-health-agencies': 'home health agencies', 'hospice-providers': 'hospice providers', 'assisted-living-facilities': 'assisted living communities', 'memory-care-facilities': 'memory care communities', 'rehabilitation-centers': 'rehabilitation centers', 'adult-day-care': 'adult day care centers' }[providerType] || 'senior care providers';
  return '<p>' + escHtml('Because ' + stateName + ' licenses ' + PT_LOWER + ' through ' + licAgency + ' rather than federal CMS star ratings, ' + geoLabel + ' families should review state survey deficiencies, staff training hours, and written emergency protocols directly during tours.') + '</p>';
}

function buildProviderQuestionsToAsk(providerType, stateSlug, citySlug) {
  const ctx = getLocationContext(stateSlug, citySlug, 'providers', providerType);
  const { geoLabel, stateName, medicaidProgram, alr } = ctx;
  const waiverName = getWaiverName(ctx);
  const licAgency = alr && alr.licensing_agency ? alr.licensing_agency : (stateName + ' licensing regulators');
  if (providerType === 'home-health-agencies') {
    return [
      'Are you Medicare-certified to provide skilled home health visits in ' + geoLabel + ', and what is your current CMS quality star rating?',
      'How quickly after a hospital discharge in ' + geoLabel + ' can an RN or physical therapist complete the initial in-home assessment?',
      'Will the same aide or nurse serve our ' + geoLabel + ' home consistently, and how do you send backups when a caregiver calls out?',
      'Which services are covered under Medicare Part A/B versus billed privately by the hour, and what are your weekly hour minimums in ' + geoLabel + '?',
      'Do you accept ' + medicaidProgram + ' (' + waiverName + ') or VA Homemaker/Home Health Aide authorizations in ' + stateName + '?',
      'How do your ' + geoLabel + ' nurses coordinate medication changes and clinical updates with our primary physician and family caregivers?',
    ];
  }
  if (providerType === 'hospice-providers') {
    return [
      'What is your average on-call nurse response time for urgent nighttime or weekend symptoms in ' + geoLabel + '?',
      'How do your agency\'s CMS CAHPS family-satisfaction scores compare with the ' + (stateName === 'District of Columbia' ? 'District of Columbia hospice average' : stateName + ' statewide hospice average') + '?',
      'How many routine RN, aide, social worker, and chaplain visits per week are included in our ' + geoLabel + ' care plan?',
      'Which local hospitals or inpatient units in ' + geoLabel + ' do you contract with for short-term General Inpatient (GIP) symptom control or 5-day caregiver respite?',
      'Are comfort medications, hospital beds, oxygen, and supplies delivered to ' + geoLabel + ' homes at zero additional charge under the Medicare Hospice Benefit?',
      'What grief and bereavement counseling services do you provide to ' + geoLabel + ' family members after a loss?',
    ];
  }
  if (providerType === 'nursing-homes') {
    return [
      'What are your latest CMS health-inspection deficiencies, RN staffing hours per resident day, and annual nurse-turnover rate in ' + geoLabel + '?',
      'Do you have certified ' + medicaidProgram + ' beds available if a resident transitions from Medicare rehab or private pay to long-term Medicaid coverage in ' + stateName + '?',
      'How are care plans updated after a fall or hospital transfer in ' + geoLabel + ', and can family members join care conferences by phone or video?',
      'What is the overnight nurse-to-resident ratio at your ' + geoLabel + ' facility on the unit where our family member would live?',
      'Which services (laundry, therapy, incontinence supplies, transport) are included in your ' + geoLabel + ' daily rate versus billed separately?',
      'How do you coordinate resident rights and complaint resolution with ' + stateName + '\'s Long-Term Care Ombudsman?',
    ];
  }
  if (providerType === 'assisted-living-facilities') {
    return [
      'Where can we review your most recent ' + licAgency + ' inspection report and any corrective action plans for ' + geoLabel + '?',
      'What exact services are included in your ' + geoLabel + ' monthly base rent, and what triggers a move to a higher personal-care fee tier?',
      'How much advance written notice do you give before raising monthly rates or requiring a discharge to skilled nursing care in ' + stateName + '?',
      'Do you accept ' + medicaidProgram + ' (' + waiverName + ') after a private-pay period in ' + stateName + ', and what are the room-and-board rules?',
      'What overnight staffing and emergency-response coverage is on site in ' + geoLabel + ' when a resident needs help at 2 a.m.?',
      'How are resident medications stored, administered, and audited each month at your ' + geoLabel + ' community?',
    ];
  }
  if (providerType === 'adult-day-care') {
    return [
      'Are you licensed by ' + licAgency + ' as a social adult day program or a medical adult day health center serving ' + geoLabel + '?',
      'What are your daily or hourly rates, operating hours, and door-to-door wheelchair transportation options in ' + geoLabel + '?',
      'Do you accept ' + medicaidProgram + ' (' + waiverName + '), VA Adult Day Health Care authorizations, or sliding-scale grants in ' + stateName + '?',
      'Can your ' + geoLabel + ' staff accommodate dementia wandering safeguards, diabetes monitoring, or assistance with toileting and meals?',
      'What is your staff-to-participant ratio during peak midday hours in ' + geoLabel + ', and is a licensed nurse on site?',
      'How do you communicate daily meals, mood, and health observations back to family caregivers in ' + geoLabel + '?',
    ];
  }
  if (providerType === 'memory-care-facilities') {
    return [
      'What specific dementia-care training hours are required for every caregiver before working solo in your ' + geoLabel + ' memory care unit?',
      'What physical security features prevent wandering at your ' + geoLabel + ' community while still allowing safe outdoor courtyard access?',
      'How is memory care pricing structured in ' + geoLabel + ' — all-inclusive or tiered — and how does it compare with standard assisted living in ' + stateName + '?',
      'How do your ' + geoLabel + ' staff manage sundowning, agitation, or behavioral changes without relying on unnecessary antipsychotic medications?',
      'Do you accept ' + medicaidProgram + ' (' + waiverName + ') or VA Aid and Attendance paperwork assistance in ' + geoLabel + '?',
      'Where can we inspect your latest ' + licAgency + ' state survey results for ' + geoLabel + '?',
    ];
  }
  return [
    'How many hours of physical, occupational, and speech therapy per day do Medicare Part A rehab patients receive in ' + geoLabel + '?',
    'What is your ' + geoLabel + ' facility\'s successful discharge-to-home rate and 30-day hospital readmission rate on CMS Care Compare?',
    'Are you in-network with our specific Medicare Advantage plan or Original Medicare + Medigap coverage in ' + stateName + '?',
    'When does Medicare\'s 20-day full coverage end and daily coinsurance begin at your ' + geoLabel + ' center, and how far in advance do you issue discharge notices?',
    'Does your ' + geoLabel + ' discharge planner coordinate home health agencies, durable medical equipment, and caregiver training before going home?',
    'If a stay extends into long-term custodial care in ' + geoLabel + ', do you accept ' + medicaidProgram + '?',
  ];
}

function buildProviderPaymentHtml(providerType, stateSlug, citySlug) {
  const ctx = getLocationContext(stateSlug, citySlug, 'providers', providerType);
  const { geoLabel, stateName, cc, costArea, medicaidProgram, medicaidAgency, medicaidPhone, vaDept } = ctx;
  const waiverName = getWaiverName(ctx);
  const nhM = cc && cc.nursingHomeSemiPrivate ? fmtUsd(cc.nursingHomeSemiPrivate) : null;
  const alM = cc && cc.assistedLiving ? fmtUsd(cc.assistedLiving) : null;
  const hcM = cc && cc.homeCareMonthly ? fmtUsd(cc.homeCareMonthly) : null;
  const adcM = cc && cc.adultDayMonthly ? fmtUsd(cc.adultDayMonthly) : null;
  const items = [];

  if (providerType === 'home-health-agencies') {
    items.push('<li><strong>Medicare Part A &amp; Part B (' + escHtml(geoLabel) + '):</strong> Covers 100% of medically necessary, intermittent skilled nursing and therapy from Medicare-certified agencies when ordered by a physician for homebound patients.</li>');
    items.push('<li><strong>' + escHtml(medicaidProgram) + ' (' + escHtml(medicaidPhone) + '):</strong> Funds ongoing non-medical personal care and homemaker hours for income-eligible ' + escHtml(geoLabel) + ' seniors through ' + escHtml(waiverName) + '.</li>');
    items.push('<li><strong>VA Homemaker &amp; Aid and Attendance:</strong> Contact ' + escHtml(vaDept) + ' to screen for VA home-care hours or up to $2,512/month (single) / $2,978/month (married) under Dec 1, 2026 MAPR rates.</li>');
    items.push('<li><strong>Private Pay &amp; Long-Term Care Insurance:</strong> Non-medical home care in ' + escHtml(costArea) + (hcM ? (' averages ' + escHtml(hcM) + '/month (CareScout 2025)') : ' is billed hourly with weekly minimums') + '; confirm whether an existing LTC policy covers home-care aides.</li>');
  } else if (providerType === 'hospice-providers') {
    items.push('<li><strong>Medicare Part A Hospice Benefit (' + escHtml(geoLabel) + '):</strong> Covers comfort-focused nursing, physician oversight, medical equipment, and hospice medications with $0 deductible and minimal copays for eligible beneficiaries.</li>');
    items.push('<li><strong>' + escHtml(medicaidProgram) + ' (' + escHtml(medicaidPhone) + '):</strong> Covers hospice services for eligible ' + escHtml(stateName) + ' beneficiaries and can help pay nursing-facility room and board alongside hospice care.</li>');
    items.push('<li><strong>VA Hospice &amp; Palliative Care:</strong> Enrolled wartime veterans in ' + escHtml(geoLabel) + ' can receive hospice coverage through VA health care; contact ' + escHtml(vaDept) + ' for local contracting providers.</li>');
    items.push('<li><strong>Private Insurance &amp; Nonprofit Charity Care:</strong> Commercial retiree plans in ' + escHtml(stateName) + ' generally mirror the Medicare Hospice Benefit, and nonprofit hospices offer sliding-scale support.</li>');
  } else if (providerType === 'assisted-living-facilities' || providerType === 'memory-care-facilities' || providerType === 'adult-day-care') {
    const rateNote = providerType === 'adult-day-care'
      ? (adcM ? ('CareScout 2025 adult day health care averages ' + adcM + '/month in ' + costArea) : ('daily and hourly rates vary across ' + geoLabel))
      : (alM ? ('CareScout 2025 assisted living medians are ' + alM + '/month in ' + costArea) : ('monthly base and care-tier fees vary across ' + geoLabel));
    items.push('<li><strong>Private Pay &amp; Long-Term Care Insurance (' + escHtml(geoLabel) + '):</strong> Most families start with retirement income, savings, or LTC insurance; ' + escHtml(rateNote) + '.</li>');
    items.push('<li><strong>' + escHtml(medicaidProgram) + ' (' + escHtml(waiverName) + '):</strong> Does not pay standard room and board, but can fund personal-care services for eligible ' + escHtml(stateName) + ' seniors; verify slots with ' + escHtml(medicaidAgency) + ' (' + escHtml(medicaidPhone) + ').</li>');
    items.push('<li><strong>VA Aid &amp; Attendance Pension:</strong> Eligible wartime veterans and surviving spouses in ' + escHtml(geoLabel) + ' can receive up to $2,512/month (single), $2,978/month (married), or $1,614/month (surviving spouse) via ' + escHtml(vaDept) + '.</li>');
    items.push('<li><strong>Medicare Limitation:</strong> Original Medicare does not pay for custodial residential care or social adult day programs in ' + escHtml(stateName) + ', though Part B still covers outside doctor visits and therapy.</li>');
  } else {
    // nursing-homes, rehabilitation-centers
    items.push('<li><strong>Medicare Part A Short-Term Rehab (' + escHtml(geoLabel) + '):</strong> Covers up to 100 days of skilled nursing or rehab per benefit period after a qualifying inpatient stay (days 1–20 covered in full; daily coinsurance applies days 21–100).</li>');
    items.push('<li><strong>' + escHtml(medicaidProgram) + ' (' + escHtml(medicaidPhone) + '):</strong> Primary payer for long-term custodial nursing home stays for income- and asset-eligible ' + escHtml(stateName) + ' seniors (2027 federal 300% SSI cap: $3,087/month).</li>');
    items.push('<li><strong>VA Nursing Home &amp; Aid and Attendance:</strong> Contact ' + escHtml(vaDept) + ' regarding ' + escHtml(stateName) + ' state veterans homes, VA Community Nursing Homes, and up to $2,512/$2,978/month Aid and Attendance.</li>');
    items.push('<li><strong>Private Pay &amp; LTC Insurance:</strong> Semi-private nursing home care in ' + escHtml(costArea) + (nhM ? (' averages ' + escHtml(nhM) + '/month (CareScout 2025)') : ' requires written daily rate verification') + '; review LTC policy elimination periods early.</li>');
  }

  const PT_LOWER = { 'nursing-homes': 'nursing homes', 'home-health-agencies': 'home health agencies', 'hospice-providers': 'hospice providers', 'assisted-living-facilities': 'assisted living communities', 'memory-care-facilities': 'memory care communities', 'rehabilitation-centers': 'rehabilitation centers', 'adult-day-care': 'adult day care centers' }[providerType] || 'senior care providers';
  return '<p>How families pay for ' + escHtml(PT_LOWER) + ' in ' + escHtml(geoLabel) + ' depends on whether services are short-term skilled medical care or ongoing custodial support:</p>\n      <ul>\n        ' + items.join('\n        ') + '\n      </ul>';
}

module.exports = {
  ssiSupplementSentence,
  STATE_BY_SLUG,
  ABBR_BY_SLUG,
  STATE_FACTS,
  SOURCED,
  NAT_COSTS,
  NAT_HOURLY,
  escHtml,
  fmtUsd,
  cleanPhone,
  aOrAn,
  titleCaseSlug,
  resolveLocalOffice,
  getLocationContext,
  getWaiverName,
  buildTopicNarratives,
  buildProviderNarratives,
  buildLocalCtaParagraph,
  formatLocalCtaParagraph,
  buildStateSpecificFaqs,
  buildProviderHowToChoose,
  buildProviderOverviewHtml,
  buildProviderDirectoriesHtml,
  buildProviderQualityIntroHtml,
  buildProviderQuestionsToAsk,
  buildProviderPaymentHtml,
  buildEngineActionSteps,
  buildMedicareChooseSteps,
  buildHomeCareCostSteps,
};
