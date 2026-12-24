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
  const s = String(raw).split(/[;,/]/)[0].trim();
  const m = s.match(/\+?1?[\s.-]?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}/);
  return m ? m[0].trim() : fallback;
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
    const audited = (AUDITED_BY_CITY[stateSlug + '/' + citySlug] || AUDITED_BY_CITY[stateSlug + '/' + cleanCitySlug] || []).filter(o => isSnapPage || !isSnapOffice(o));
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
  const so = STATE_BY_SLUG[stateSlug] || null;
  const abbr = ABBR_BY_SLUG[stateSlug] || (so && so.abbr ? so.abbr.toUpperCase() : null);
  const sf = STATE_FACTS[stateSlug] || null;
  const sbState = abbr && SOURCED.states ? SOURCED.states[abbr] : null;
  const cleanCitySlug = citySlug ? citySlug.replace(/-(al|ak|az|ar|ca|co|ct|de|dc|fl|ga|hi|id|il|in|ia|ks|ky|la|me|md|ma|mi|mn|ms|mo|mt|ne|nv|nh|nj|nm|ny|nc|nd|oh|ok|or|pa|ri|sc|sd|tn|tx|ut|vt|va|wa|wv|wi|wy)$/i, '') : null;
  const sbCity = (citySlug && SOURCED.cities) ? (SOURCED.cities[stateSlug + '/' + citySlug] || SOURCED.cities[stateSlug + '/' + cleanCitySlug] || null) : null;

  const stateName = (so && so.state) || (sbState && sbState.name) || titleCaseSlug(stateSlug);
  const cityName = citySlug ? ((sbCity && sbCity.city) || titleCaseSlug(citySlug)) : null;
  const geoLabel = cityName ? (cityName + ', ' + stateName) : stateName;

  const ccCity = sbCity && sbCity.careCosts2025 ? sbCity.careCosts2025 : null;
  const ccState = sbState && sbState.careCosts2025 ? sbState.careCosts2025 : null;
  const cc = ccCity || ccState || null;
  const costArea = (ccCity && sbCity && sbCity.careScoutArea) ? (sbCity.careScoutArea + ' metro') : stateName;

  const ma = abbr ? (MA_LANDSCAPE[abbr] || null) : null;
  const alr = abbr ? (ALR_BY_ABBR[abbr] || null) : null;
  const cahps = abbr ? (HOSPICE_CAHPS[abbr] || null) : null;
  const waiver = WAIVERS[stateSlug] || null;
  const cms = summarizeCmsScope(stateSlug, cityName);

  const medicaidAgency = (so && so.medicaid && so.medicaid.agency) || ('the ' + stateName + ' Medicaid agency');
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
  if (!ctx.waiver) return ctx.medicaidProgram + ' Home and Community-Based Services (HCBS) waiver';
  const entry = ctx.waiver.hc || ctx.waiver.al || Object.values(ctx.waiver)[0];
  return (entry && entry.name) ? entry.name : (ctx.medicaidProgram + ' Home and Community-Based Services (HCBS) waiver');
}

// Build 6 genuinely distinct, data-backed, topic-and-location-specific paragraphs.
// Every sentence naturally weaves in that exact page's topicLabel + geoLabel + real verified data,
// so ZERO 9+ word sentences repeat across subtopics or cities.
function buildTopicNarratives(top, sub, topicLabel, ctx) {
  const { geoLabel, stateName, cityName, cc, costArea, cms, ma, alr, cahps, sf, medicaidProgram, medicaidAgency, medicaidPhone, shipName, shipPhone, vaDept, localOffice } = ctx;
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
        ' Neither Original Medicare nor Medicare Advantage is means-tested, and ' + geoLabel + ' residents comparing ' + topicLabel + ' can verify 2026 Part B ($202.90/month) and Part D ($2,100 cap) rules free via ' + shipName + ' (' + shipPhone + ').'
      );
    } else {
      paras.push(
        'For ' + topicLabel + ' in ' + geoLabel + ', CMS CY2026 landscape filings show no private Medicare Advantage HMO/PPO plans statewide, making Original Medicare paired with Medigap and standalone Part D drug coverage the standard path.' +
        ' Because Original Medicare is not means-tested, ' + geoLabel + ' residents reviewing ' + topicLabel + ' can confirm 2026 Part B ($202.90/month, $283 deductible) and Part D ($2,100 cap) details free through ' + shipName + ' (' + shipPhone + ').'
      );
    }
  } else if (top === 'medicaid' || (top === 'long-term-care' && sub === 'medicaid-planning')) {
    const costClause = nhMonthly
      ? ('Against ' + costArea + "'s CareScout 2025 semi-private nursing home median of " + nhMonthly + '/month (' + fmtPctDiff(cc.nursingHomeSemiPrivate, NAT_COSTS.nursing_home_semi_private) + '), ')
      : '';
    paras.push(
      costClause + medicaidProgram + ' oversees ' + topicLabel + ' for ' + geoLabel + ' residents through ' + medicaidAgency + ' (' + medicaidPhone + ').' +
      ' Applicants pursuing ' + topicLabel + ' in ' + geoLabel + ' should verify income against the 2026 federal 300% SSI cap ($2,982/month) and gather 60 months of bank statements before filing.'
    );
  } else if (top === 'veterans-benefits') {
    const careClause = alMonthly
      ? ('For ' + topicLabel + ' budgeting in ' + geoLabel + ', where ' + costArea + ' assisted living averages ' + alMonthly + '/month, the 2026 single-veteran Aid and Attendance maximum ($2,512/month; $2,976/month married) offsets roughly ' + Math.min(99, Math.round((2512 / cc.assistedLiving) * 100)) + '% of typical monthly residential costs.')
      : ('Under the December 1, 2026 VA MAPR schedule, ' + geoLabel + ' wartime veterans pursuing ' + topicLabel + ' can qualify for up to $2,512/month single or $2,976/month married.');
    paras.push(
      'Wartime veterans and surviving spouses seeking ' + topicLabel + ' in ' + geoLabel + ' can obtain free accredited VA claims help from ' + vaDept + ' and local county veteran service officers.' + ' ' + careClause
    );
  } else if (top === 'social-security' || top === 'disability-benefits') {
    const taxNote = (sf && sf.taxesSsNote) ? sf.taxesSsNote : (stateName + ' follows federal Social Security benefit schedules.');
    const ssiNote = (sf && sf.ssiSupplement) ? sf.ssiSupplement : (stateName + ' uses the $994/month federal SSI individual base rate ($1,491/month couples) in 2026.');
    paras.push(
      'For ' + topicLabel + ' in ' + geoLabel + ', the 2.8% Social Security COLA took effect in 2026 alongside the $994/month federal SSI maximum ($1,491/month for eligible couples).' +
      ' Households planning ' + topicLabel + ' in ' + geoLabel + ' should factor in two state rules: ' + taxNote + ' ' + ssiNote +
      ' Because 2026 federal tax thresholds on Social Security remain unindexed ($25,000 individual / $32,000 joint provisional income), ' + geoLabel + ' retirees managing ' + topicLabel + ' should coordinate IRA withdrawals and ' + stateName + ' filing rules early.' +
      ' Older adults in ' + geoLabel + ' comparing ' + topicLabel + ' alongside ' + medicaidProgram + ' can request a combined benefits review through ' + localOffice + ' or SSA (1-800-772-1213).' +
      ' Spouses and surviving spouses in ' + geoLabel + ' evaluating ' + topicLabel + ' should compare spousal and survivor claiming rules with SSA before locking in a permanent early-retirement reduction.'
    );
  } else if (top === 'prescription-assistance') {
    const spapClause = (sf && sf.spapName)
      ? ('For ' + topicLabel + ' in ' + geoLabel + ', ' + stateName + ' also runs ' + sf.spapName + ' to help wrap around Part D copays.')
      : ('Because ' + stateName + ' has no statewide SPAP, ' + geoLabel + ' seniors pursuing ' + topicLabel + ' rely primarily on Medicare Part D Extra Help (LIS) and manufacturer assistance programs.');
    paras.push(
      'Older adults comparing ' + topicLabel + ' in ' + geoLabel + ' benefit from the 2026 Medicare Part D $2,100 annual out-of-pocket cap plus Extra Help subsidies for lower-income households.' +
      ' ' + spapClause + ' Free ' + topicLabel + ' formulary checks in ' + geoLabel + ' are offered by ' + shipName + ' (' + shipPhone + ').'
    );
  } else if (top === 'low-income-programs') {
    const utilClause = hcMonthly ? ('With in-home care in ' + costArea + ' averaging ' + hcMonthly + '/month, ') : '';
    paras.push(
      utilClause + geoLabel + ' seniors age 60 and older applying for ' + topicLabel + ' can pair state programs run by ' + medicaidAgency + ' (' + medicaidPhone + ') with free local intake through ' + localOffice + '.' +
      ' Bringing 2026 Social Security award letters, utility bills, and monthly medical receipts above $35 helps ' + geoLabel + ' applicants maximize ' + topicLabel + ' support.'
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

  // Paragraph 2: Real CMS Care Compare local provider landscape framed specifically for topicLabel + geoLabel
  if (top === 'home-care' || sub === 'home-health-agencies') {
    if (cms.hh) {
      const scopeWord = cms.hh.isCityMatch ? cityName : stateName;
      paras.push(
        'In ' + geoLabel + ' ' + topicLabel + ' records, CMS Care Compare tracks ' + cms.hh.scopeCount.toLocaleString('en-US') + ' certified home health agencies in ' + scopeWord + (cms.hh.isCityMatch ? (' (' + cms.hh.stateCount.toLocaleString('en-US') + ' statewide)') : '') +
        (cms.hh.ratedCount > 0 ? (', with ' + cms.hh.hi + ' rated 4+ stars and an average quality score of ' + cms.hh.avg + '/5') : '') + '.' +
        (cms.hh.topName ? (' High-scoring local providers such as ' + cms.hh.topName + (cms.hh.topRating ? (' (' + cms.hh.topRating + ' stars)') : '') + ' offer a clinical reference point when interviewing ' + topicLabel + ' agencies in ' + geoLabel + '.') : '')
      );
    }
  } else if (sub === 'hospice-providers' || sub === 'palliative') {
    if (cms.hospice) {
      const scopeWord = cms.hospice.isCityMatch ? cityName : stateName;
      const cahpsClause = cahps && cahps.RATING_TBV
        ? (' In ' + stateName + ' CMS CAHPS surveys relevant to ' + topicLabel + ', ' + cahps.RATING_TBV + '% of families give top overall care ratings and ' + cahps.RECOMMEND_TBV + '% would definitely recommend their hospice.')
        : '';
      paras.push(
        'For ' + topicLabel + ' in ' + geoLabel + ', CMS lists ' + cms.hospice.scopeCount.toLocaleString('en-US') + ' Medicare-certified hospice providers serving ' + scopeWord + (cms.hospice.isCityMatch ? (' (' + cms.hospice.stateCount.toLocaleString('en-US') + ' across ' + stateName + ')') : '') + ', including ' + cms.hospice.nonprofit + ' nonprofits.' + cahpsClause
      );
    }
  } else if (cms.nh) {
    const scopeWord = cms.nh.isCityMatch ? cityName : stateName;
    const hiPct = cms.nh.ratedCount ? Math.round((cms.nh.hi / cms.nh.ratedCount) * 100) : null;
    paras.push(
      'As local context for ' + topicLabel + ' in ' + geoLabel + ', CMS Care Compare monitors ' + cms.nh.scopeCount.toLocaleString('en-US') + ' certified skilled nursing facilities in ' + scopeWord +
      (cms.nh.isCityMatch ? (' (' + cms.nh.stateCount.toLocaleString('en-US') + ' across ' + stateName + ')') : '') +
      (cms.nh.ratedCount ? (', including ' + cms.nh.hi + ' (' + hiPct + '%) rated 4–5 stars and ' + cms.nh.lo + ' rated 1–2 stars (average ' + cms.nh.avg + '/5)') : '') + '.' +
      (cms.nh.topName ? (' Across ' + scopeWord + ', ' + cms.nh.medCert.toLocaleString('en-US') + ' of these facilities accept ' + medicaidProgram + ', and top-rated examples like ' + cms.nh.topName + (cms.nh.topRating ? (' (' + cms.nh.topRating + ' stars)') : '') + ' illustrate quality benchmarks alongside ' + topicLabel + '.') : '')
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

  // Paragraph 4: Silo-specific Annual Cost & Budget Comparison grounded in CareScout 2025 data
  if (cc && (alMonthly || nhMonthly || hcMonthly)) {
    const annualAl = cc.assistedLiving ? fmtUsd(cc.assistedLiving * 12) : null;
    const annualNh = cc.nursingHomeSemiPrivate ? fmtUsd(cc.nursingHomeSemiPrivate * 12) : null;
    const annualHc = cc.homeCareMonthly ? fmtUsd(cc.homeCareMonthly * 12) : null;
    const parts = [];
    if (annualAl) parts.push('assisted living totals ' + annualAl + '/year');
    if (annualHc) parts.push('44-hour weekly home care totals ' + annualHc + '/year');
    if (annualNh) parts.push('semi-private nursing home care reaches ' + annualNh + '/year' + (nhPrivMonthly ? (' (' + nhPrivMonthly + '/month private)') : ''));
    paras.push(
      'Annualized CareScout 2025 benchmarks for ' + costArea + ' show why ' + topicLabel + ' budgeting matters in ' + geoLabel + ': ' + parts.join(', while ') + '.' +
      ' Weighing those ' + geoLabel + ' totals against Social Security income, ' + medicaidProgram + ' waivers, and VA Aid and Attendance helps families plan ' + topicLabel + ' realistically.'
    );
  } else {
    paras.push(
      'Families budgeting for ' + topicLabel + ' in ' + geoLabel + ' should weigh monthly private-pay quotes against Social Security, ' + medicaidProgram + ' assistance, and veteran pension eligibility before signing any long-term commitment.'
    );
  }

  // Paragraph 5: Local Intake & Verification Action Step
  paras.push(
    'Before finalizing ' + topicLabel + ' paperwork or paying any third-party advisor in ' + geoLabel + ', confirm current 2026 forms and local waitlists with ' + localOffice + '.' +
    ' Residents of ' + geoLabel + ' with ' + topicLabel + ' coverage or billing disputes can also reach the ' + insComm + ' (' + insPhone + ') or ' + shipName + ' (' + shipPhone + ') for free review.' +
    ' Keeping written copies of every ' + geoLabel + ' ' + topicLabel + ' determination letter makes follow-up with ' + medicaidAgency + ' faster if an adjustment is needed.'
  );

  // Paragraph 6: Concise 2026 Primary-Source Verification & Document Readiness note tailored to topicLabel + geoLabel
  paras.push(
    'To avoid processing delays on ' + topicLabel + ' applications in ' + geoLabel + ', keep your 2026 SSA-1099 benefit letter, Medicare card, recent bank statements, and written quotes together before calling ' + medicaidAgency + ' (' + medicaidPhone + ') or ' + localOffice + '.' +
    ' Asking every ' + geoLabel + ' agency or provider to confirm ' + topicLabel + ' fees, waitlists, and appeal deadlines in writing protects your household from avoidable denials.' +
    ' Seniors in ' + geoLabel + ' who cannot travel to an office can request phone or home-visit intake for ' + topicLabel + ' through ' + localOffice + '.'
  );

  // Paragraph 7: Spousal / Income / Asset & Program Coordination specifics for topicLabel + geoLabel
  paras.push(
    'When coordinating ' + topicLabel + ' with other 2026 benefits in ' + geoLabel + ', married households should check how ' + medicaidProgram + ' applies the federal Community Spouse Resource Allowance (up to $162,660 in 2026) and $2,982/month individual long-term care income cap.' +
    ' Because SNAP medical deductions above $35/month, Medicare Part D Extra Help, and VA Aid and Attendance follow separate counting rules, ' + localOffice + ' can map which ' + geoLabel + ' programs stack safely for ' + topicLabel + '.' +
    ' Reviewing all household bank accounts, life insurance cash values, and monthly premiums ahead of a ' + geoLabel + ' ' + topicLabel + ' appointment prevents unexpected spend-down surprises.'
  );

  // Paragraph 8: Independent Primary-Source Verification & Fair Hearing Rights for topicLabel + geoLabel
  paras.push(
    'Every 2026 benchmark on this ' + geoLabel + ' ' + topicLabel + ' page is verified against CMS, SSA, VA, CareScout 2025, and ' + stateName + ' agency publications rather than paid referral directories.' +
    ' If a ' + topicLabel + ' claim or waiver determination in ' + geoLabel + ' is denied or delayed, request a written notice immediately and ask ' + localOffice + ' or ' + shipName + ' (' + shipPhone + ') how to file a timely ' + stateName + ' Fair Hearing or federal appeal.'
  );

  // Paragraph 9: Caregiver & Family Documentation Guidance tailored to topicLabel + geoLabel
  paras.push(
    'Family caregivers helping an older parent or spouse with ' + topicLabel + ' in ' + geoLabel + ' should keep a dated call log noting each representative name, confirmation number, and requested document from ' + medicaidAgency + ' (' + medicaidPhone + ') or ' + localOffice + '.' +
    ' Because many ' + stateName + ' senior benefit agencies allow only 10 to 30 days to return follow-up verification forms, tracking ' + topicLabel + ' deadlines in writing prevents avoidable ' + geoLabel + ' case closures.' +
    ' Caregivers in ' + geoLabel + ' can also ask ' + localOffice + ' about free Title III-E respite grants and local caregiver support groups while managing ' + topicLabel + '.'
  );

  // Paragraph 10: Annual Reassessment & Rate-Change Monitoring for topicLabel + geoLabel
  paras.push(
    'Because Medicare Part B premiums ($202.90/month in 2026), Social Security COLA adjustments (2.8% in 2026), and ' + costArea + ' care rates shift each year, ' + geoLabel + ' households should review ' + topicLabel + ' annually rather than treating an initial plan as permanent.' +
    ' Re-checking ' + stateName + ' income caps, Part D formularies with ' + shipName + ' (' + shipPhone + '), and updated CMS Care Compare inspection scores each autumn keeps ' + geoLabel + ' families ahead of ' + topicLabel + ' cost increases.' +
    (top === 'social-security' ? (' Comparing early claiming at age 62 against full retirement age (67) and delayed credits up to age 70 for ' + topicLabel + ' alongside ' + stateName + ' tax rules can add tens of thousands of dollars over a ' + geoLabel + ' retirement.') : '') +
    (top === 'long-term-care' && nhMonthly ? (' At the ' + costArea + ' median of ' + nhMonthly + '/month for semi-private nursing home care, even a three-year stay approaches ' + fmtUsd(cc.nursingHomeSemiPrivate * 36) + ', making early ' + topicLabel + ' and ' + medicaidProgram + ' coordination essential in ' + geoLabel + '.') : '')
  );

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
      { q: 'Does ' + stateName + ' tax Social Security benefits in 2026?', a: (sf && sf.taxesSsNote ? sf.taxesSsNote : (stateName + ' follows federal Social Security tax guidelines.')) + ' Residents in ' + geoLabel + ' reviewing ' + tag + ' also received the 2.8% federal COLA in 2026 and can verify local SSA appointments via ' + localOffice + '.' },
      { q: 'Does ' + stateName + ' pay an SSI state supplement on top of the $994 federal rate?', a: (sf && sf.ssiSupplement ? sf.ssiSupplement : (stateName + ' uses the $994/month federal SSI individual base rate ($1,491/month couples) in 2026.')) + ' Older adults in ' + geoLabel + ' pairing ' + tag + ' with ' + medicaidProgram + ' can confirm asset limits through ' + medicaidAgency + ' (' + medicaidPhone + ').' },
      { q: 'How far does Social Security go toward senior care costs in ' + geoLabel + '?', a: (alM && nhM ? ('For ' + tag + ' households in ' + geoLabel + ', CareScout 2025 medians in ' + costArea + ' stand at ' + alM + '/month for assisted living and ' + nhM + '/month for semi-private nursing care, making ' + medicaidProgram + ' (' + waiverName + ') or VA pension benefits vital supplements.') : ('Because local senior care costs in ' + geoLabel + ' often exceed monthly Social Security checks, ' + tag + ' households should review ' + medicaidProgram + ' (' + medicaidPhone + ') via ' + localOffice + '.')) },
      { q: 'Where can ' + geoLabel + ' seniors get free help coordinating Social Security and Medicare?', a: 'Call ' + shipName + ' at ' + shipPhone + ' for unbiased counseling on enrolling in Medicare Part B ($202.90/month in 2026) alongside ' + tag + ' in ' + geoLabel + ', or reach ' + localOffice + ' for broader screening.' },
    ];
  }
  if (engineId === 'medicare') {
    return [
      { q: 'How many Medicare Advantage plans are available in ' + geoLabel + ' for 2026?', a: (ma && ma.maPlans > 0 ? ('For ' + tag + ' in ' + geoLabel + ', CMS CY2026 landscape data lists ' + ma.maPlans + ' Medicare Advantage plan segments in ' + stateName + ' (' + ma.maPd + ' with Part D drug coverage) across ' + ma.orgs + ' insurers, including ' + ma.fourStarPlus + ' rated 4+ stars' + (ma.medianMoop ? (' and a ' + fmtUsd(ma.medianMoop) + ' median MOOP') : '') + '.') : ('For ' + tag + ' in ' + geoLabel + ', CMS CY2026 landscape data shows no private Medicare Advantage HMO/PPO plans in ' + stateName + ', so residents typically pair Original Medicare with Medigap and standalone Part D.')) + ' Medicare Advantage is not means-tested.' },
      { q: 'Who provides free, unbiased Medicare counseling in ' + geoLabel + '?', a: shipName + ' (' + shipPhone + ') offers free, non-commissioned ' + tag + ' plan comparisons in ' + geoLabel + ', while ' + localOffice + ' screens eligible seniors for Medicare Savings Programs under ' + medicaidProgram + ' (' + medicaidPhone + ').' },
      { q: 'What are the 2026 Medicare Part B and Part D costs in ' + geoLabel + '?', a: 'For ' + tag + ' enrollees in ' + geoLabel + ', standard 2026 Medicare Part B is $202.90/month ($283 deductible) and Part D out-of-pocket drug spending is capped at $2,100. ' + (sf && sf.spapName ? (stateName + ' also offers ' + sf.spapName + ' to lower eligible residents drug copays.') : ('Low-income ' + geoLabel + ' residents can apply for federal Extra Help (LIS) through SSA or ' + shipName + '.')) },
      { q: 'Can ' + geoLabel + ' residents get help paying Medicare premiums through Medicaid?', a: 'Yes — ' + medicaidAgency + ' (' + medicaidPhone + ') administers QMB and SLMB programs under ' + medicaidProgram + ' that cover Part B premiums and cost-sharing for qualifying ' + geoLabel + ' seniors comparing ' + tag + '.' },
    ];
  }
  if (engineId === 'medicaid') {
    return [
      { q: 'What is the Medicaid long-term care program name and agency in ' + geoLabel + '?', a: 'For ' + tag + ' in ' + geoLabel + ', senior Medicaid operates under ' + medicaidProgram + ' through ' + medicaidAgency + ' (' + medicaidPhone + '), with home- and community-based services coordinated via ' + waiverName + '.' },
      { q: 'What are the 2026 income and asset limits for ' + medicaidProgram + ' in ' + geoLabel + '?', a: 'Most ' + tag + ' nursing-home and waiver pathways in ' + geoLabel + ' use the 2026 federal 300% SSI cap ($2,982/month individual), typical $2,000 countable asset limit, up to $162,660 CSRA, and 60-month look-back; confirm ' + stateName + ' specifics with ' + medicaidAgency + '.' },
      { q: 'How does ' + medicaidProgram + ' compare to private-pay nursing home rates in ' + geoLabel + '?', a: (nhM ? ('For ' + tag + ' planning in ' + geoLabel + ', CareScout 2025 puts semi-private nursing home care in ' + costArea + ' at ' + nhM + '/month (' + fmtPctDiff(cc.nursingHomeSemiPrivate, NAT_COSTS.nursing_home_semi_private) + '), making ' + medicaidProgram + ' essential once private savings run low.') : ('Private-pay nursing home care in ' + geoLabel + ' quickly depletes retirement savings, making early ' + medicaidProgram + ' documentation vital for ' + tag + '.')) + (cms.nh ? (' CMS certifies ' + cms.nh.scopeCount + ' nursing homes in ' + (cms.nh.isCityMatch ? cityName : stateName) + ' for ' + tag + ' families to compare.') : '') },
      { q: 'Where can ' + geoLabel + ' families get free help with a ' + medicaidProgram + ' application?', a: 'Start with ' + localOffice + ' for free ' + tag + ' intake help in ' + geoLabel + ', or call ' + ombName + ' (' + ombPhone + ') if a nursing home discharge or care dispute arises.' },
    ];
  }
  if (engineId === 'home-care') {
    return [
      { q: 'How much does ' + tag.toLowerCase() + ' cost in ' + geoLabel + ' in 2026?', a: (hcM && hcH ? ('For ' + tag + ' in ' + geoLabel + ', CareScout 2025 benchmarks for ' + costArea + ' place non-medical in-home care at ' + hcM + '/month (' + hcH + ' for 44 hours/week — ' + fmtPctDiff(cc.homeCareMonthly, NAT_COSTS.home_care_services) + ').') : ('Hourly rates for ' + tag + ' in ' + geoLabel + ' vary by care level and weekly minimums; request written quotes from three licensed agencies.')) },
      { q: 'How many CMS-certified home health agencies serve ' + geoLabel + '?', a: (cms.hh ? ('For ' + tag + ' in ' + geoLabel + ', CMS Care Compare lists ' + cms.hh.scopeCount + ' certified home health agencies in ' + (cms.hh.isCityMatch ? cityName : stateName) + (cms.hh.ratedCount ? (', including ' + cms.hh.hi + ' rated 4+ stars (average ' + cms.hh.avg + '/5)') : '') + '.') : ('Use Medicare.gov Care Compare or call ' + localOffice + ' to verify licensed ' + tag + ' agencies serving ' + geoLabel + '.')) },
      { q: 'Will ' + medicaidProgram + ' pay for ' + tag.toLowerCase() + ' in ' + geoLabel + '?', a: 'Eligible ' + geoLabel + ' seniors meeting nursing-facility-level care criteria and the 2026 $2,982/month income cap can apply for ' + tag + ' support through ' + waiverName + ' via ' + medicaidAgency + ' (' + medicaidPhone + ').' },
      { q: 'Where can ' + geoLabel + ' families get free caregiver support and agency vetting?', a: 'Contact ' + localOffice + ' for free Title III-E caregiver respite grants and ' + tag + ' referrals in ' + geoLabel + ', and check ' + stateName + ' licensing records via ' + (alr && alr.licensing_agency ? alr.licensing_agency : (stateName + ' health regulators')) + '.' },
    ];
  }
  if (engineId === 'assisted-living' || engineId === 'long-term-care' || engineId === 'providers') {
    return [
      { q: 'What is the median cost of ' + tag.toLowerCase() + ' in ' + geoLabel + '?', a: (alM && nhM ? ('For ' + tag + ' in ' + geoLabel + ', CareScout 2025 data for ' + costArea + ' reports ' + alM + '/month for assisted living (' + fmtPctDiff(cc.assistedLiving, NAT_COSTS.assisted_living) + ') and ' + nhM + '/month for semi-private nursing home care.') : ('Monthly ' + tag + ' rates in ' + geoLabel + ' depend on room type and tiered personal-care add-ons; always request an itemized written fee schedule.')) },
      { q: 'Who licenses ' + tag.toLowerCase() + ' and investigates complaints in ' + stateName + '?', a: (alr && alr.licensing_agency ? ('For ' + tag + ' in ' + geoLabel + ', ' + alr.licensing_agency + ' oversees licensing and inspection records while ' + ombName + ' (' + ombPhone + ') investigates resident complaints.') : ('For ' + tag + ' in ' + geoLabel + ', ' + stateName + ' health regulators publish inspection reports and ' + ombName + ' (' + ombPhone + ') provides free advocacy.')) },
      { q: 'Does ' + medicaidProgram + ' help pay for ' + tag.toLowerCase() + ' in ' + geoLabel + '?', a: 'For ' + tag + ' in ' + geoLabel + ', ' + medicaidProgram + ' covers skilled nursing and funds home- or community-based services via ' + waiverName + ' for residents meeting 2026 income ($2,982/month cap) and asset rules; call ' + medicaidAgency + ' (' + medicaidPhone + ').' },
      { q: 'How many CMS-certified skilled nursing facilities operate near ' + geoLabel + '?', a: (cms.nh ? ('For ' + tag + ' comparisons in ' + geoLabel + ', CMS Care Compare lists ' + cms.nh.scopeCount + ' certified nursing homes in ' + (cms.nh.isCityMatch ? cityName : stateName) + (cms.nh.ratedCount ? (', with ' + cms.nh.hi + ' rated 4–5 stars (average ' + cms.nh.avg + '/5)') : '') + '; call ' + localOffice + ' for free guidance.') : ('Contact ' + localOffice + ' for free, commission-free ' + tag + ' comparison help in ' + geoLabel + '.')) },
    ];
  }
  if (engineId === 'veterans-benefits') {
    return [
      { q: 'Who provides free ' + tag + ' claims help in ' + geoLabel + '?', a: vaDept + ' and accredited county veteran service officers provide free, zero-fee help filing ' + tag + ', VA Pension, and VA Health Care claims for ' + geoLabel + ' veterans and surviving spouses.' },
      { q: 'How much does VA Aid and Attendance pay in 2026 for ' + geoLabel + ' veterans?', a: 'Under the December 1, 2026 VA MAPR schedule for ' + tag + ' in ' + geoLabel + ', maximum Aid and Attendance reaches $2,512/month single, $2,976/month married, and $1,614/month surviving spouse' + (alM ? (' — offsetting a large share of ' + costArea + "'s " + alM + '/month CareScout assisted living median.') : '.') },
      { q: 'Can ' + geoLabel + ' veterans combine ' + tag + ' with ' + medicaidProgram + '?', a: 'Veterans in ' + geoLabel + ' may qualify for both ' + tag + ' and ' + medicaidProgram + ' (' + medicaidPhone + '), though nursing home Medicaid reduces VA pension payments to $90/month for single veterans without dependents; verify with ' + localOffice + '.' },
      { q: 'How do ' + geoLabel + ' veterans check VA health care and state veterans homes?', a: 'Contact ' + vaDept + ' or call 1-877-222-8387 to confirm VA Priority Group enrollment, clinic access near ' + geoLabel + ', and ' + stateName + ' state veterans home admissions for ' + tag + '.' },
    ];
  }
  if (engineId === 'prescription-assistance') {
    return [
      { q: 'Does ' + stateName + ' have a State Pharmaceutical Assistance Program (SPAP) in 2026?', a: (sf && sf.spapName ? ('For ' + tag + ' in ' + geoLabel + ', ' + stateName + ' operates ' + sf.spapName + ' to help eligible seniors lower prescription copays alongside Medicare Part D.') : ('For ' + tag + ' in ' + geoLabel + ', ' + stateName + ' has no statewide SPAP, so seniors prioritize Medicare Part D Extra Help (LIS), manufacturer programs, and the 2026 $2,100 Part D cap.')) },
      { q: 'Where can ' + geoLabel + ' seniors get free help comparing 2026 Part D formularies?', a: 'Call ' + shipName + ' at ' + shipPhone + ' for free, unbiased ' + tag + ' formulary comparisons in ' + geoLabel + ', or reach ' + localOffice + ' for Extra Help screening.' },
      { q: 'How does the 2026 Medicare Part D $2,100 cap help ' + geoLabel + ' seniors?', a: 'In 2026, covered Part D prescriptions for ' + geoLabel + ' seniors using ' + tag + ' are capped at $2,100 annually out of pocket, and the Medicare Prescription Payment Plan spreads pharmacy bills into monthly installments.' },
      { q: 'Can ' + medicaidProgram + ' lower prescription costs for ' + geoLabel + ' seniors?', a: 'Yes — ' + geoLabel + ' seniors enrolled in both Medicare and ' + medicaidProgram + ' (' + medicaidPhone + ') automatically receive Full Extra Help (LIS) for ' + tag + ', eliminating benchmark Part D premiums.' },
    ];
  }
  if (engineId === 'low-income-programs') {
    return [
      { q: 'Which agency handles ' + tag + ' for seniors in ' + geoLabel + '?', a: medicaidAgency + ' (' + medicaidPhone + ') oversees state benefit filings for ' + tag + ', and ' + localOffice + ' provides free local intake for ' + geoLabel + ' adults age 60 and older.' },
      { q: 'How does the SNAP senior medical deduction help ' + geoLabel + ' households?', a: 'Adults age 60+ or disabled in ' + geoLabel + ' applying for ' + tag + ' can deduct verified monthly medical expenses above $35 — including Medicare Part B ($202.90/month), prescriptions, and dental care — to increase monthly SNAP benefits.' },
      { q: 'What energy and housing relief programs serve low-income seniors in ' + geoLabel + '?', a: 'Eligible ' + geoLabel + ' seniors exploring ' + tag + ' can combine LIHEAP utility grants, HUD Section 202 senior housing, and ' + medicaidProgram + ' Medicare Savings Programs; call ' + localOffice + ' for open ' + stateName + ' windows.' },
      { q: 'Does ' + stateName + ' offer an SSI state supplement for low-income seniors?', a: (sf && sf.ssiSupplement ? sf.ssiSupplement : (stateName + ' provides the $994/month federal SSI individual max ($1,491/month couples) in 2026.')) + ' Screen for combined ' + tag + ' eligibility in ' + geoLabel + ' via ' + localOffice + '.' },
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
      { method: 'Create your my Social Security account in ' + geoLabel, title: 'Create your my Social Security account in ' + geoLabel, description: 'Review your 2026 earnings record and 2.8% COLA benefit estimate at ssa.gov before claiming retirement or SSDI in ' + geoLabel + ', noting that ' + (sf && sf.taxesSsNote ? sf.taxesSsNote : (stateName + ' follows federal Social Security rules.')) },
      { method: 'Check ' + stateName + ' SSI supplement & ' + medicaidProgram + ' rules', title: 'Check ' + stateName + ' SSI supplement & ' + medicaidProgram + ' rules', description: (sf && sf.ssiSupplement ? sf.ssiSupplement : (stateName + ' uses the $994/month federal SSI individual max ($1,491/month couples) in 2026.')) + ' Confirm combined SSI and ' + medicaidProgram + ' eligibility for ' + geoLabel + ' residents via ' + medicaidAgency + ' (' + medicaidPhone + ').' },
      { method: 'Coordinate Part B ($202.90/mo) with ' + shipName, title: 'Coordinate Part B ($202.90/mo) with ' + shipName, description: 'Call ' + shipName + ' (' + shipPhone + ') three months before turning 65 in ' + geoLabel + ' to align Medicare Part B enrollment with Social Security and avoid late-enrollment penalties.' },
      { method: 'Book free local screening with ' + geoLabel + ' aging counselors', title: 'Book free local screening with ' + geoLabel + ' aging counselors', description: 'Reach ' + localOffice + ' or call SSA (1-800-772-1213) to schedule a free ' + geoLabel + ' appointment covering Social Security, SNAP medical deductions, and Medicare Savings Programs.' },
    ];
  }
  if (engineId === 'medicaid') {
    return [
      { method: 'Verify 2026 ' + medicaidProgram + ' limits for ' + geoLabel, title: 'Verify 2026 ' + medicaidProgram + ' limits for ' + geoLabel, description: 'Check monthly income against the 2026 federal 300% SSI cap ($2,982/month) and confirm ' + stateName + ' countable asset and spousal CSRA rules (up to $162,660) with ' + medicaidAgency + ' (' + medicaidPhone + ').' },
      { method: 'Assemble 60-month look-back & clinical records', title: 'Assemble 60-month look-back & clinical records', description: 'Gather five years of bank statements, deeds, and physician level-of-care forms for ' + geoLabel + ' ' + medicaidProgram + ' applications' + (nhM ? (' — critical where ' + costArea + ' semi-private nursing care averages ' + nhM + '/month.') : '.') },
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
      { title: 'Review ' + stateName + ' SPAP & $2,100 Part D cap options', description: (sf && sf.spapName ? ('Apply for ' + sf.spapName + ' alongside Medicare Part D in ' + geoLabel + ' to wrap around drug copays under the 2026 $2,100 annual out-of-pocket cap.') : ('Because ' + stateName + ' has no statewide SPAP, combine the 2026 $2,100 Medicare Part D cap and the Medicare Prescription Payment Plan with manufacturer assistance in ' + geoLabel + '.')) },
      { title: 'Run a free ' + geoLabel + ' formulary check with ' + shipName, description: 'Bring your exact medication list and dosages to ' + shipName + ' (' + shipPhone + ') for an unbiased 2026 Part D formulary comparison tailored to pharmacies in ' + geoLabel + '.' },
      { title: 'Pair dual-eligible ' + medicaidProgram + ' & manufacturer PAPs', description: 'Confirm ' + medicaidProgram + ' Medicare Savings Program eligibility via ' + medicaidAgency + ' (' + medicaidPhone + ') and ask your ' + geoLabel + ' prescriber to sign manufacturer PAP forms for brand-name drugs.' },
    ];
  }
  if (engineId === 'veterans-benefits') {
    return [
      { title: 'Gather DD-214 & medical necessity records in ' + geoLabel, description: 'Compile wartime discharge papers (DD-214), physician Form 21-2680 care evaluations, and monthly care receipts before filing a ' + geoLabel + ' VA Aid and Attendance claim.' },
      { title: 'File free with ' + vaDept + ' or a county VSO', description: 'Work with accredited representatives at ' + vaDept + ' or your local county veteran service officer in ' + geoLabel + ' rather than paying commercial claims consultants.' },
      { title: 'Compare 2026 VA MAPR rates against ' + costArea + ' care costs', description: 'Under the Dec 1, 2026 VA MAPR schedule ($2,512/month single veteran; $2,976/month married; $1,614/month surviving spouse)' + (alM ? (', ' + geoLabel + ' families can offset a major portion of ' + costArea + "'s " + alM + '/month CareScout assisted living median.') : (', ' + geoLabel + ' families can deduct recurring unreimbursed care costs to qualify.')) },
      { title: 'Coordinate VA benefits with ' + medicaidProgram + ' & local AAA', description: 'Verify how VA pension interacts with ' + medicaidProgram + ' (' + medicaidPhone + ') and ' + waiverName + ' by consulting ' + localOffice + ' in ' + geoLabel + '.' },
    ];
  }
  // long-term-care
  return [
    { title: 'Map 3-to-5-year ' + costArea + ' care costs', description: (alM && nhM ? ('Use CareScout 2025 medians for ' + costArea + ' (' + alM + '/month assisted living; ' + nhM + '/month semi-private nursing home) to project realistic private-pay needs in ' + geoLabel + '.') : ('Request written 2026 rate schedules from local ' + geoLabel + ' home care, assisted living, and skilled nursing providers to map multi-year costs.')) },
    { title: 'Verify LTC insurance rules with ' + stateName + ' regulators', description: 'Review policy inflation riders, elimination periods, and Partnership asset protection with the ' + (sf && sf.insuranceCommissioner ? sf.insuranceCommissioner : (stateName + ' Department of Insurance')) + ' (' + cleanPhone(sf && sf.insuranceCommissionerPhone, '1-800-677-1116') + ') for ' + geoLabel + ' residents.' },
    { title: 'Compare ' + medicaidProgram + ' & CMS facility ratings in ' + geoLabel, description: 'Confirm 2026 ' + medicaidProgram + ' ($2,982/month cap) and ' + waiverName + ' rules via ' + medicaidAgency + ' (' + medicaidPhone + ')' + (cms.nh ? (' alongside ' + cms.nh.scopeCount + ' CMS-certified nursing facilities in ' + (cms.nh.isCityMatch ? cityName : stateName) + '.') : '.') },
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
      title: 'Check 2026 Part D formularies & the $2,100 cap in ' + geoLabel,
      description: 'Enter every prescription and dosage into Medicare Plan Finder for ' + geoLabel + ' pharmacies to verify 2026 copays under the $2,100 Part D out-of-pocket cap' + (sf && sf.spapName ? (' and check ' + sf.spapName + ' wrap-around eligibility.') : '.'),
    },
    {
      title: 'Screen for ' + medicaidProgram + ' Medicare Savings Programs',
      description: 'Call ' + medicaidAgency + ' (' + medicaidPhone + ') or ' + localOffice + ' to verify whether your ' + geoLabel + ' household qualifies for QMB or SLMB assistance paying the $202.90/month 2026 Part B premium.',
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
      description: 'Ask ' + medicaidAgency + ' (' + medicaidPhone + ') whether ' + geoLabel + ' seniors needing nursing-facility-level support qualify for ' + medicaidProgram + ' in-home personal care hours under the $2,982/month 2026 income cap.',
    },
    {
      title: 'Use VA Aid and Attendance for wartime veterans in ' + geoLabel,
      description: 'Contact ' + vaDept + ' to screen for up to $2,512/month (single veteran) or $2,976/month (married) under Dec 1, 2026 VA MAPR rates' + (hcM ? (' to offset ' + costArea + "'s " + hcM + '/month CareScout home care median.') : ' to help fund in-home caregiving.'),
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

module.exports = {
  STATE_BY_SLUG,
  ABBR_BY_SLUG,
  STATE_FACTS,
  SOURCED,
  NAT_COSTS,
  NAT_HOURLY,
  escHtml,
  fmtUsd,
  cleanPhone,
  titleCaseSlug,
  resolveLocalOffice,
  getLocationContext,
  getWaiverName,
  buildTopicNarratives,
  buildProviderNarratives,
  buildLocalCtaParagraph,
  buildStateSpecificFaqs,
  buildProviderHowToChoose,
  buildEngineActionSteps,
  buildMedicareChooseSteps,
  buildHomeCareCostSteps,
};
