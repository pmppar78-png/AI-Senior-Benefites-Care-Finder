#!/usr/bin/env node
'use strict';

const fs = require('fs');
const path = require('path');

const REPO_ROOT = path.resolve(__dirname, '..', '..');

const CTA_COPY = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'data/content/monetization-cta-copy.json'), 'utf8')).entries;
const STATE_OFFICES = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'data/offices/state-offices.json'), 'utf8')).states || {};
const LOCAL_OFFICES = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'data/offices/local-offices.json'), 'utf8'));
const STATE_FACTS = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'engines/data/state-facts.json'), 'utf8'));
const SOURCED = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'engines/data/sources/senior-benefits-sourced-2026.json'), 'utf8'));

const NAT_COSTS = (SOURCED.federal && SOURCED.federal.careCostsNational2025 && SOURCED.federal.careCostsNational2025.monthly) || {};
const NAT_HOURLY = (SOURCED.federal && SOURCED.federal.careCostsNational2025 && SOURCED.federal.careCostsNational2025.hourly) || {};

const STATE_BY_SLUG = {};
for (const abbr of Object.keys(STATE_OFFICES)) {
  const rec = STATE_OFFICES[abbr];
  if (rec && rec.slug) STATE_BY_SLUG[rec.slug] = rec;
}
if (!STATE_BY_SLUG['district-of-columbia'] && STATE_OFFICES.DC) {
  STATE_BY_SLUG['district-of-columbia'] = STATE_OFFICES.DC;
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

const CMS_COUNTS = {};
const cmsDir = path.join(REPO_ROOT, 'data/cms');
if (fs.existsSync(cmsDir)) {
  for (const f of fs.readdirSync(cmsDir)) {
    const m = f.match(/^(nh|hh|hospice)-([a-z-]+)\.json$/);
    if (!m || m[2] === 'cahps') continue;
    try {
      const d = JSON.parse(fs.readFileSync(path.join(cmsDir, f), 'utf8'));
      const cnt = typeof d.count === 'number' ? d.count : (Array.isArray(d.facilities) ? d.facilities.length : (Array.isArray(d.providers) ? d.providers.length : 0));
      if (!CMS_COUNTS[m[2]]) CMS_COUNTS[m[2]] = {};
      CMS_COUNTS[m[2]][m[1]] = cnt;
    } catch (_) {}
  }
}

function escHtml(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function aOrAn(word) {
  return /^[aeiou]/i.test(String(word || '').trim()) ? 'an' : 'a';
}

function fmtMoney(n) {
  return '$' + Math.round(Number(n)).toLocaleString('en-US');
}

function titleCaseSlug(slug) {
  return String(slug || '')
    .replace(/-(al|ak|az|ar|ca|co|ct|de|dc|fl|ga|hi|id|il|in|ia|ks|ky|la|me|md|ma|mi|mn|ms|mo|mt|ne|nv|nh|nj|nm|ny|nc|nd|oh|ok|or|pa|ri|sc|sd|tn|tx|ut|vt|va|wa|wv|wi|wy)$/i, '')
    .split('-')
    .filter(Boolean)
    .map((w) => {
      const up = w.toUpperCase();
      if (['SSI', 'SSDI', 'VA', 'SNAP', 'LIHEAP', 'LTC', 'HMO', 'PPO', 'CCRC', 'HELOC', 'COPD', 'SHIP', 'CMS'].includes(up)) return up;
      if (['vs', 'and', 'or', 'of', 'for', 'in', 'to'].includes(w.toLowerCase())) return w.toLowerCase();
      return w.charAt(0).toUpperCase() + w.slice(1);
    })
    .join(' ')
    .replace(/^[a-z]/, (c) => c.toUpperCase());
}

function cleanPhone(raw, fallback) {
  if (!raw) return fallback;
  const m = String(raw).match(/(?:1-)?\d{3}[-.\s]\d{3}[-.\s]\d{4}/);
  return m ? m[0].replace(/\s+/g, '-') : fallback;
}

function stripTagsText(s) {
  return String(s || '')
    .replace(/<(script|style|noscript|svg)\b[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function countMainWords(html) {
  const m = html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i);
  if (!m) return 0;
  const txt = stripTagsText(m[1]);
  return txt ? txt.split(' ').length : 0;
}

function isSnapOffice(o) {
  const kind = String((o && o.kind) || '').toLowerCase();
  const name = String((o && o.name) || '').toLowerCase();
  if (kind.includes('snap') || kind.includes('food')) return true;
  if (/\b(snap|dta|ebt|food\s+stamps|transitional\s+assistance)\b/.test(name)) return true;
  return false;
}

function parseGeoAndTopic(urlPath) {
  const parts = urlPath.split('/').filter(Boolean);
  let stateSlug = null;
  let citySlug = null;
  let stateIdx = -1;
  for (let i = 1; i < parts.length; i++) {
    if (STATE_BY_SLUG[parts[i]]) {
      stateSlug = parts[i];
      stateIdx = i;
      if (i + 1 < parts.length && !parts[i + 1].endsWith('.html')) {
        citySlug = parts[i + 1];
      }
      break;
    }
  }
  const top = parts[0] || '';
  const sub = (stateIdx === 2 || (!stateSlug && parts.length >= 2)) ? parts[1] : null;

  const TOPIC_MAP = {
    'medicaid/spend-down': 'Medicaid Spend-Down',
    'medicaid/application': 'Medicaid Application',
    'medicaid/eligibility': 'Medicaid Eligibility',
    'medicaid/home-care-waivers': 'Medicaid Home-Care Waivers',
    'medicaid/waiver-programs': 'Medicaid Waiver Programs',
    'medicare/advantage': 'Medicare Advantage',
    'medicare/eligibility': 'Medicare Eligibility',
    'medicare/enrollment': 'Medicare Enrollment',
    'medicare/part-d': 'Medicare Part D Prescription Coverage',
    'medicare/supplement': 'Medicare Supplement (Medigap)',
    'medicare/supplement-plans': 'Medigap Plan Comparison',
    'disability-benefits/ssi': 'SSI Disability Benefits',
    'veterans-benefits/aid-attendance': 'VA Aid & Attendance',
    'veterans-benefits/health-care': 'VA Senior Health Care',
    'veterans-benefits/pension': 'VA Veterans Pension',
    'social-security/disability': 'Social Security Disability (SSDI)',
    'social-security/retirement': 'Social Security Retirement',
    'social-security/retirement-planning': 'Social Security Retirement Planning',
    'social-security/survivors': 'Social Security Survivor Benefits',
    'prescription-assistance/discount-cards': 'Senior Prescription Discount Cards',
    'prescription-assistance/patient-assistance': 'Patient Assistance Programs',
    'prescription-assistance/programs': 'Prescription Assistance Programs',
    'low-income-programs/liheap': 'LIHEAP Energy Assistance',
    'low-income-programs/housing-assistance': 'Senior Housing Assistance',
    'low-income-programs/snap': 'Senior SNAP Benefits',
    'assisted-living/cost': 'Assisted Living Costs',
    'assisted-living/memory-care': 'Memory Care',
    'assisted-living/respite-care': 'Respite Care',
    'assisted-living/types': 'Assisted Living Care Levels',
    'home-care/agencies': 'In-Home Care Agencies',
    'home-care/cost': 'In-Home Care Costs',
    'home-care/fall-prevention': 'Senior Fall Prevention',
    'home-care/palliative': 'Palliative Care',
    'home-care/services': 'Home Care Services',
    'long-term-care/insurance': 'Long-Term Care Insurance',
    'long-term-care/medicaid-planning': 'Long-Term Care Medicaid Planning',
    'long-term-care/nursing-homes': 'Nursing Home Care',
    'senior-legal/elder-abuse': 'Elder Abuse Protection',
    'senior-legal/estate-planning': 'Senior Estate Planning',
    'providers/memory-care-facilities': 'Memory Care Facilities',
    'providers/rehabilitation-centers': 'Rehabilitation Centers',
    'providers/adult-day-care': 'Adult Day Care Centers',
    'providers/assisted-living-facilities': 'Assisted Living Facilities',
  };

  const topicLabel = sub && TOPIC_MAP[top + '/' + sub]
    ? TOPIC_MAP[top + '/' + sub]
    : (sub ? titleCaseSlug(sub) : titleCaseSlug(top || 'Senior Benefits'));

  return { parts, top, sub, stateSlug, citySlug, topicLabel };
}

function resolveLocalOffice(top, sub, stateSlug, citySlug, stateName, cityName, fallbackPhone) {
  const isSnapPage = (top === 'low-income-programs' && sub === 'snap');
  const so = stateSlug ? STATE_BY_SLUG[stateSlug] : null;
  if (stateSlug && citySlug) {
    const cleanCitySlug = citySlug.replace(/-(al|ak|az|ar|ca|co|ct|de|dc|fl|ga|hi|id|il|in|ia|ks|ky|la|me|md|ma|mi|mn|ms|mo|mt|ne|nv|nh|nj|nm|ny|nc|nd|oh|ok|or|pa|ri|sc|sd|tn|tx|ut|vt|va|wa|wv|wi|wy)$/i, '');
    const stateList = (so && Array.isArray(so.localOffices)) ? so.localOffices : [];
    const matchingStateOffices = stateList.filter((o) => (o.citySlug === citySlug || o.citySlug === cleanCitySlug) && (isSnapPage || !isSnapOffice(o)));
    const aaaState = matchingStateOffices.find((o) => String(o.kind || '').toUpperCase() === 'AAA') || matchingStateOffices[0];
    if (aaaState && aaaState.name) {
      return aaaState.name + (aaaState.phone ? ' (' + cleanPhone(aaaState.phone, fallbackPhone) + ')' : '');
    }
    const auditedList = AUDITED_BY_CITY[stateSlug + '/' + citySlug] || AUDITED_BY_CITY[stateSlug + '/' + cleanCitySlug] || [];
    const validAudited = auditedList.filter((o) => isSnapPage || !isSnapOffice(o));
    const aaaAudited = validAudited.find((o) => String(o.kind || '').toUpperCase() === 'AAA') || validAudited[0];
    if (aaaAudited && aaaAudited.name) {
      return aaaAudited.name + (aaaAudited.phones ? ' (' + cleanPhone(aaaAudited.phones, fallbackPhone) + ')' : '');
    }
    const fromMetro = so && so.abbr ? (METRO_AAA[so.abbr + '/' + citySlug] || METRO_AAA[so.abbr + '/' + cleanCitySlug]) : null;
    if (fromMetro && fromMetro.aaa_name) {
      return fromMetro.aaa_name + (fromMetro.phone ? ' (' + cleanPhone(fromMetro.phone, fallbackPhone) + ')' : '');
    }
    return 'the ' + cityName + ' Area Agency on Aging (via Eldercare Locator 1-800-677-1116)';
  }
  if (so && Array.isArray(so.localOffices)) {
    const nonSnap = so.localOffices.filter((o) => isSnapPage || !isSnapOffice(o));
    const aaa = nonSnap.find((o) => String(o.kind || '').toUpperCase() === 'AAA') || nonSnap[0];
    if (aaa && aaa.name) {
      return aaa.name + ' and county ' + stateName + ' Area Agencies on Aging (1-800-677-1116)';
    }
  }
  return stateSlug
    ? (stateName + ' Area Agencies on Aging & Aging and Disability Resource Centers (1-800-677-1116)')
    : 'your county Area Agency on Aging via Eldercare Locator (1-800-677-1116)';
}

function buildDataDrivenGuide(urlPath, info) {
  const { top, sub, stateSlug, citySlug, topicLabel } = info;
  const so = stateSlug ? STATE_BY_SLUG[stateSlug] : null;
  const sf = stateSlug ? STATE_FACTS[stateSlug] : null;
  const sbState = stateSlug && SOURCED.states ? SOURCED.states[stateSlug] : null;
  const sbCity = (stateSlug && citySlug && SOURCED.cities) ? SOURCED.cities[stateSlug + '/' + citySlug] : null;

  const stateName = so ? so.state : (stateSlug ? titleCaseSlug(stateSlug) : null);
  const cityName = citySlug ? (sbCity && sbCity.city ? sbCity.city : titleCaseSlug(citySlug)) : null;
  const geoLabel = cityName && stateName ? (cityName + ', ' + stateName) : stateName;

  let programName = topicLabel;
  let agency = 'U.S. Administration for Community Living / Eldercare Locator';
  let phone = '1-800-677-1116';
  let federalBenchmark = '$2,982/month 2026 Medicaid LTC income cap (300% SSI); $2,000 typical countable applicant asset limit';

  if (top === 'medicaid' || (top === 'long-term-care' && sub === 'medicaid-planning')) {
    programName = (sf && sf.medicaidProgram) || (so && so.medicaid && so.medicaid.agency) || (stateName ? stateName + ' Medicaid' : 'State Medicaid Long-Term Care');
    agency = (so && so.medicaid && so.medicaid.agency) || (stateName ? stateName + ' Medicaid Agency' : 'State Medicaid Agency');
    phone = cleanPhone(so && so.medicaid && so.medicaid.phones, '1-800-677-1116');
    federalBenchmark = '$2,982/month LTC income cap (300% SSI), $2,000 typical individual countable asset limit, up to $162,660 CSRA, 60-month look-back';
  } else if (top === 'medicare') {
    programName = (sf && sf.shipName) || (stateName ? stateName + ' Medicare & SHIP Counseling' : 'Medicare & Free SHIP Counseling');
    agency = (sf && sf.shipName) || 'State Health Insurance Assistance Program (SHIP)';
    phone = cleanPhone(sf && sf.shipPhone, '1-877-839-2675');
    federalBenchmark = '$202.90/month standard 2026 Part B premium, $283 Part B deductible, $2,100 Part D out-of-pocket cap';
  } else if (top === 'prescription-assistance') {
    programName = (sf && sf.spapName) ? (sf.spapName + ' & Medicare Extra Help (LIS)') : 'Medicare Part D Extra Help (LIS)';
    agency = (sf && sf.shipName) || 'Medicare & SHIP Prescription Counseling';
    phone = cleanPhone(sf && sf.shipPhone, '1-877-839-2675');
    federalBenchmark = '$23,940/year single ($32,460/year couple) income limit and $18,090/$36,100 resource limit for 2026 Extra Help (LIS)';
  } else if (top === 'veterans-benefits') {
    programName = (sf && sf.vaDept) ? (sf.vaDept + ' & VA Pension') : 'VA Pension & Aid and Attendance';
    agency = (sf && sf.vaDept) || 'U.S. Department of Veterans Affairs';
    phone = '1-800-827-1000';
    federalBenchmark = 'Up to $2,512/month single veteran, $2,978/month with dependent, and $1,614/month surviving spouse (effective Dec 1, 2026)';
  } else if (top === 'social-security' || top === 'disability-benefits') {
    programName = top === 'disability-benefits' ? 'SSI, SSDI & Medicare/Medicaid Disability Support' : 'Social Security Retirement, SSDI & Survivor Benefits';
    agency = 'Social Security Administration (SSA)';
    phone = '1-800-772-1213';
    federalBenchmark = '2.8% 2026 COLA; $994/month individual ($1,491/month couple) federal SSI max; $4,152/month max FRA retirement benefit';
  } else if (top === 'low-income-programs') {
    if (sub === 'snap') {
      programName = (so && so.snap && so.snap.program) || (stateName ? stateName + ' SNAP' : 'Senior SNAP Food Assistance');
      agency = stateName ? (stateName + ' SNAP / Human Services Office') : 'State SNAP Agency';
      phone = cleanPhone(so && so.snap && so.snap.phone, '1-800-677-1116');
      federalBenchmark = 'Seniors 60+ can deduct out-of-pocket medical expenses above $35/month to increase monthly SNAP benefits';
    } else {
      programName = stateName ? (stateName + ' ' + topicLabel) : topicLabel;
      agency = stateName ? (stateName + ' Department of Human Services / Community Action') : 'State Community Action & Housing Agencies';
      phone = cleanPhone(so && so.medicaid && so.medicaid.phones, '1-800-677-1116');
      federalBenchmark = 'LIHEAP generally covers households up to 150% FPL or 60% State Median Income; HUD Section 202 caps rent near 30% of adjusted income';
    }
  } else if (top === 'senior-legal') {
    programName = stateName ? (stateName + ' Adult Protective Services & Senior Legal Aid') : 'Senior Legal Aid & Elder Protection';
    agency = stateName ? (stateName + ' Adult Protective Services (APS)') : 'Adult Protective Services & Legal Services Corp';
    phone = cleanPhone(sf && sf.apsHotline, '1-800-677-1116');
    federalBenchmark = 'Free civil legal counseling is funded under Title III-B of the Older Americans Act for adults age 60+ regardless of income';
  } else {
    const medProg = (sf && sf.medicaidProgram) || (stateName ? stateName + ' Medicaid' : 'State Medicaid');
    programName = medProg.toLowerCase().includes('waiver') ? medProg : (medProg + ' & HCBS Care Programs');
    agency = (so && so.medicaid && so.medicaid.agency) || (stateName ? stateName + ' Department of Aging & Medicaid' : 'State Aging & Licensing Office');
    phone = cleanPhone(so && so.medicaid && so.medicaid.phones, '1-800-677-1116');
    federalBenchmark = '$2,982/month 2026 Medicaid LTC income cap; $2,512/month max single-veteran VA Aid & Attendance';
  }

  const localOffice = resolveLocalOffice(top, sub, stateSlug, citySlug, stateName, cityName, phone);

  const ccCity = sbCity && sbCity.careCosts2025 ? sbCity.careCosts2025 : null;
  const ccState = sbState && sbState.careCosts2025 ? sbState.careCosts2025 : null;
  const cc = ccCity || ccState;
  const costScope = (ccCity && cityName) ? (cityName + ' metro') : (stateName || 'national');

  let careCostRow = null;
  if (top === 'home-care') {
    const mRate = cc && cc.homeCareMonthly ? fmtMoney(cc.homeCareMonthly) + '/mo' : (NAT_COSTS.home_care_services ? fmtMoney(NAT_COSTS.home_care_services) + '/mo' : null);
    const hRate = cc && cc.homeCareHourly ? '$' + cc.homeCareHourly + '/hr' : (NAT_HOURLY.home_care_services ? '$' + NAT_HOURLY.home_care_services + '/hr' : null);
    const natM = NAT_COSTS.home_care_services ? fmtMoney(NAT_COSTS.home_care_services) + '/mo' : null;
    if (mRate) careCostRow = mRate + (hRate ? ' (' + hRate + ')' : '') + ' in ' + costScope + (cc && natM ? ' compared with the ' + natM + ' national median' : ' (CareScout)');
  } else if (sub === 'adult-day-care') {
    const mRate = cc && cc.adultDayMonthly ? fmtMoney(cc.adultDayMonthly) + '/mo' : (NAT_COSTS.adult_day_care ? fmtMoney(NAT_COSTS.adult_day_care) + '/mo' : null);
    const natM = NAT_COSTS.adult_day_care ? fmtMoney(NAT_COSTS.adult_day_care) + '/mo' : null;
    if (mRate) careCostRow = mRate + ' for adult day health care in ' + costScope + (cc && natM ? ' compared with the ' + natM + ' national median' : ' (CareScout)');
  } else if (top === 'assisted-living' || sub === 'memory-care-facilities' || sub === 'assisted-living-facilities') {
    const mRate = cc && cc.assistedLiving ? fmtMoney(cc.assistedLiving) + '/mo' : (NAT_COSTS.assisted_living ? fmtMoney(NAT_COSTS.assisted_living) + '/mo' : null);
    const natM = NAT_COSTS.assisted_living ? fmtMoney(NAT_COSTS.assisted_living) + '/mo' : null;
    if (mRate) careCostRow = mRate + ' for assisted living in ' + costScope + (cc && natM ? ' compared with the ' + natM + ' national median' : ' (CareScout)');
  } else {
    const nhRate = cc && cc.nursingHomeSemiPrivate ? fmtMoney(cc.nursingHomeSemiPrivate) + '/mo semi-private nursing home' : (NAT_COSTS.nursing_home_semi_private ? fmtMoney(NAT_COSTS.nursing_home_semi_private) + '/mo semi-private nursing home' : null);
    const alRate = cc && cc.assistedLiving ? fmtMoney(cc.assistedLiving) + '/mo assisted living' : (NAT_COSTS.assisted_living ? fmtMoney(NAT_COSTS.assisted_living) + '/mo assisted living' : null);
    if (nhRate && alRate) careCostRow = alRate + '; ' + nhRate + ' in ' + costScope + ' (CareScout)';
  }

  const cm = stateSlug ? CMS_COUNTS[stateSlug] : null;
  let cmsRow = null;
  if (cm && stateName) {
    if (top === 'home-care') {
      if (cm.hh) cmsRow = cm.hh.toLocaleString('en-US') + ' CMS-certified home health agencies in ' + stateName;
    } else if (top === 'long-term-care' || top === 'medicaid' || sub === 'rehabilitation-centers') {
      if (cm.nh) cmsRow = cm.nh.toLocaleString('en-US') + ' CMS-certified skilled nursing facilities in ' + stateName;
    }
  }

  let stateNote = null;
  if (sf && stateName) {
    if (top === 'social-security' && sf.taxesSsNote) stateNote = sf.taxesSsNote;
    else if (top === 'disability-benefits' && sf.ssiSupplement) stateNote = sf.ssiSupplement;
    else if (top === 'prescription-assistance' && sf.spapName) stateNote = stateName + ' offers a State Pharmaceutical Assistance Program: ' + sf.spapName + '.';
    else if (top === 'senior-legal' && sf.apsHotline) stateNote = stateName + ' Adult Protective Services hotline: ' + sf.apsHotline + '.';
    else if (top === 'long-term-care' && sf.insuranceCommissioner) stateNote = 'Long-term care insurance oversight: ' + sf.insuranceCommissioner + '.';
  }

  const heading = geoLabel
    ? ('2026 ' + topicLabel + ' Benchmarks & Local Contacts for ' + geoLabel)
    : ('2026 ' + topicLabel + ': Verified Federal Benchmarks & Next Steps');

  const tableTitle = geoLabel
    ? ('2026 ' + topicLabel + ' Reference Table — ' + geoLabel)
    : ('2026 ' + topicLabel + ' Federal Reference Table');

  const rows = [
    ['Primary Program', programName],
    ['Administering Agency & Phone', agency + ' (' + phone + ')'],
    ['Free Local Counseling / Intake', localOffice],
    ['2026 Federal Benchmark', federalBenchmark],
  ];
  if (careCostRow) rows.push(['CareScout Cost Benchmark', careCostRow]);
  if (cmsRow) rows.push(['CMS Certified Providers', cmsRow]);
  if (stateNote) rows.push([stateName + ' Policy Note', stateNote]);

  const subjectLabel = geoLabel ? (topicLabel + ' in ' + geoLabel) : (topicLabel + ' (2026 national rules)');
  const stateArticle = stateName ? (aOrAn(stateName) + ' ' + stateName) : 'a state';

  const p1 = geoLabel
    ? ('For ' + subjectLabel + ', start by confirming 2026 ' + topicLabel + ' intake rules in ' + geoLabel + ' directly with ' + agency + ' (' + phone + ') under ' + programName + ' for ' + topicLabel + ' (' + federalBenchmark + ').' +
       (careCostRow ? (' Comparing ' + topicLabel + ' options in ' + geoLabel + ' (' + topicLabel + ' benchmark) against ' + careCostRow + ' shows how much monthly out-of-pocket exposure public coverage needs to offset for ' + subjectLabel + ' in 2026.') : (' Households evaluating ' + subjectLabel + ' can also request a free written eligibility review through ' + localOffice + '.')))
    : ('Evaluating ' + subjectLabel + ' starts with the verified 2026 federal threshold (' + federalBenchmark + ') and confirming exact forms with ' + agency + ' at ' + phone + '.' +
       (careCostRow ? (' Across the U.S., CareScout medians (' + careCostRow + ') provide a baseline for budgeting ' + topicLabel + ' expenses before applying.') : ''));

  const p2 = geoLabel
    ? ('When preparing ' + aOrAn(topicLabel) + ' ' + topicLabel + ' file as ' + stateArticle + ' resident in ' + geoLabel + ', contact ' + localOffice + ' for unbiased, commission-free help reviewing bank statements, award letters, and verification deadlines for ' + subjectLabel + ' in 2026.' +
       (cmsRow ? (' In ' + geoLabel + ', families comparing ' + topicLabel + ' quality can cross-check official inspection scores across ' + cmsRow + '.') : '') +
       (stateNote ? (' For ' + subjectLabel + ', note this state rule: ' + stateNote) : ''))
    : ('Before submitting any ' + topicLabel + ' paperwork in 2026, contact ' + localOffice + ' for free, independent document review so missing statements or 10-day verification notices do not delay approval.');

  const checklist = geoLabel ? [
    'Verify 2026 ' + topicLabel + ' income and asset worksheets with ' + agency + ' (' + phone + ') before submitting.',
    'Schedule a free, no-commission counseling call with ' + localOffice + ' for ' + geoLabel + ' local intake guidance.',
    'Gather 2026 Social Security award letters (SSA-1099), recent bank statements, and dated medical or care receipts in one folder.',
    'Keep fax or online confirmation numbers for every ' + topicLabel + ' document sent in ' + geoLabel + ' and track 10-day verification deadlines.',
  ] : [
    'Confirm current 2026 ' + topicLabel + ' eligibility thresholds directly with ' + agency + ' (' + phone + ').',
    'Request free local counseling through ' + localOffice + ' before sharing personal contact details with commercial referral sites.',
    'Assemble proof of age, monthly income statements, insurance cards, and out-of-pocket medical receipts before starting your application.',
    'Save dated copies of every submitted form and follow up in writing if a determination notice has not arrived within 30–45 days.',
  ];

  const lines = [
    '<!-- sitewide-local-guide-start -->',
    '    <section class="content-section sitewide-local-guide" aria-label="' + escHtml(heading) + '">',
    '      <h2>' + escHtml(heading) + '</h2>',
    '      <p>' + escHtml(p1) + '</p>',
    '      <div class="cms-table-title">' + escHtml(tableTitle) + '</div>',
    '      <div class="cms-table-wrap">',
    '        <table class="cms-table">',
    '          <thead><tr><th>Benchmark</th><th>Verified 2026 Details</th></tr></thead>',
    '          <tbody>',
    ...rows.map(([k, v]) => '            <tr><td><strong>' + escHtml(k) + '</strong></td><td>' + escHtml(v) + '</td></tr>'),
    '          </tbody>',
    '        </table>',
    '      </div>',
    '      <p>' + escHtml(p2) + '</p>',
    '      <h3>2026 Action Checklist for ' + escHtml(geoLabel || topicLabel) + '</h3>',
    '      <ul class="sitewide-checklist">',
    ...checklist.map((item) => '        <li>' + escHtml(item) + '</li>'),
    '      </ul>',
    '    </section>',
    '<!-- sitewide-local-guide-end -->',
  ];
  return lines.join('\n') + '\n';
}

const STANDALONE_EXPANSIONS = {
  '/chat.html': {
    heading: 'How to Get the Most Accurate 2026 Senior Benefits Answers',
    paragraphs: [
      'Our AI Senior Benefits Guide helps older adults, spouses, and family caregivers navigate Medicare, Medicaid long-term care, Social Security, SSI, SNAP, LIHEAP, and VA Aid and Attendance using verified 2026 federal and state figures. Ask plain-English questions about monthly income caps, countable vs. exempt assets, state waiver programs, or preparing for a county caseworker interview.',
      'For the clearest 2026 guidance, include your state, approximate monthly household income, whether you are applying as an individual or married couple, and the care setting you are comparing (in-home care, assisted living, or skilled nursing). The assistant references 2026 benchmarks including the $2,982/month Medicaid LTC income cap, $994/month SSI federal max, $202.90/month Medicare Part B premium, and 2026 VA Aid and Attendance rates ($2,512/month single veteran; $1,614/month surviving spouse).',
      'Common questions families ask here include how Medicaid medically needy spend-down offsets high medical bills, how the 60-month look-back period treats transfers, how seniors 60+ deduct medical expenses above $35/month to boost monthly SNAP benefits, and which forms—such as SSA-1099, VA Form 21P-527EZ, or Medicare Form CMS-L564—to assemble first.',
      'Because benefit rules can vary by county and waiver slot availability, treat every chat reply as an educational starting point rather than legal, medical, or financial advice. Verify final forms and deadlines with your state Medicaid agency, local Area Agency on Aging (1-800-677-1116), or free SHIP counselor (1-877-839-2675).',
      'Whether you are comparing Medigap Plan G against Medicare Advantage in your county, checking whether your state offers a State Pharmaceutical Assistance Program alongside Medicare Extra Help (LIS), estimating CareScout assisted living and home-care costs, or verifying 2026 Social Security retirement and survivor benefit rules, you can ask follow-up questions in plain English until you have a clear written action plan—complete with official agency phone numbers, state program names, and exact document checklists for your household.',
    ],
  },
  '/disclaimer/': {
    heading: 'Editorial Independence, Primary Data Sources, and Affiliate Transparency',
    paragraphs: [
      'Senior Benefits Care Finder is an independent educational resource for older adults, veterans, and family caregivers—not a government agency, insurance carrier, law firm, or commercial senior placement call center. Every federal and state figure is compiled from primary public sources including CMS, SSA, USDA FNS, VA.gov, CareScout, and state Medicaid and human services departments.',
      'Some pages contain clearly labeled partner links or display advertising that fund our ongoing 2026 data verification and free calculators. When you click an affiliate link or request information from a vetted partner, we may earn a referral commission at no extra cost to you. Commercial relationships never alter our federal eligibility tables, CMS Care Compare ratings, or links to free government counseling offices.',
      'Before making irreversible financial, tax, estate, or healthcare decisions—such as asset transfers during Medicaid’s 60-month look-back window or choosing between Medigap and Medicare Advantage—consult a licensed elder law attorney, accredited VA representative, or free SHIP counselor in your state.',
    ],
  },
  '/ethical-local-sponsors/': {
    heading: 'Our Zero-Lead-Resale Standard for Local Senior Care Sponsors',
    paragraphs: [
      'Most national senior care directories earn revenue by capturing a family’s phone number and selling it to five or ten competing facilities at once. Senior Benefits Care Finder takes the opposite approach: we never sell phone numbers, never gate CMS inspection scores behind lead forms, and always place free official resources—your Area Agency on Aging and State Long-Term Care Ombudsman—above any commercial option.',
      'Our Ethical Local Sponsors program serves licensed local elder law attorneys, accredited care managers, nonprofit agencies, and high-rated care providers seeking transparent, FTC-disclosed visibility on relevant state or city guides. Every placement carries a clear "Sponsored" label, links directly to the sponsor’s own website, and undergoes accuracy review.',
      'Organizations participating in ethical local sponsorship must maintain active state licensure (where applicable) and clean public standing. Editorial rankings, CMS Care Compare inspection counts, and federal eligibility calculators remain 100% independent of sponsorship.',
    ],
  },
  '/medical-review-policy/': {
    heading: 'How We Verify 2026 Federal Limits, Care Costs, and Agency Contacts',
    paragraphs: [
      'Every guide on Senior Benefits Care Finder follows a primary-source verification workflow before publication and during annual federal COLA updates. Our editorial process pulls directly from official CMS Care Compare releases, Social Security Administration COLA fact sheets, USDA Food and Nutrition Service SNAP tables, VA pension charts, and state Medicaid manuals.',
      'Each page displays a visible "Updated" date reflecting the most recent verification pass. When federal numbers change—such as the 2026 2.8% Social Security COLA, the $202.90/month Medicare Part B premium, the $2,982/month Medicaid LTC income cap, or December 1, 2026 VA Aid and Attendance rates—we update the underlying data tables and regenerate affected guides together.',
      'If a reader, caseworker, or agency spots an outdated phone number, broken portal link, or newly enacted state rule, they can flag it via our Contact page so verified corrections ship in our next update cycle.',
    ],
  },
  '/senior-benefits-binder/': {
    heading: 'What Families Organize Inside the 16-Page 2026 Printable Binder',
    paragraphs: [
      'Applying for Medicaid long-term care, SNAP senior medical deductions, Medicare Savings Programs, or VA Aid and Attendance rarely stalls because a household is ineligible—it stalls because a single bank statement, prescription receipt, or 10-day verification letter goes missing. This 16-page printable PDF binder puts every 2026 federal threshold, document checklist, and call log into one structured folder.',
      'Inside the packet you get the 2026 federal income and countable asset reference sheet, a line-by-line SNAP excess medical expense worksheet (for adults 60+ with monthly medical costs above $35), a 60-month Medicaid look-back account inventory, a caseworker call and fax confirmation log, and plain-English Fair Hearing appeal letter templates.',
      'After checkout through our secure payment processor, you receive instant access to the clean print-ready PDF—no subscription, no upsells, and no account login required. Every purchase is backed by our 30-day money-back guarantee.',
    ],
  },
  '/tools/': {
    heading: 'How to Use Our Free 2026 Senior Benefits & Cost Tools Together',
    paragraphs: [
      'Navigating senior benefits usually requires answering three connected questions: which programs your household may qualify for, how much local care actually costs, and whether enrollment penalties apply if you wait. Our free interactive tools let you test real 2026 federal numbers privately in your browser without entering an email address or phone number.',
      'Start with the Household Benefits & Spend-Down Screener to check FY2027 SNAP deductions, 2026 Medicare Savings Program thresholds, and Extra Help (LIS) limits in under two minutes. Next, open the Senior Care Cost Explorer to compare CareScout median monthly rates for assisted living, in-home care, adult day care, and nursing homes across all 50 states and major metros.',
      'If you or a spouse are turning 65 or leaving employer health coverage, run the Medicare Enrollment & Penalty Trap Calculator to see exact Part B and Part D late-enrollment penalty math under 2026 CMS rates before your Special Enrollment Period closes.',
    ],
  },
  '/tools/senior-care-cost-explorer/': {
    heading: 'Understanding 2026 State & Metro Care Cost Differences',
    paragraphs: [
      'Long-term care prices vary dramatically not only between states, but between neighboring metro areas in the same state. Using CareScout median cost benchmarks ($6,200/month assisted living, $6,673/month in-home care, and $9,581/month semi-private nursing home nationally), this explorer lets families compare monthly and annual expenses side by side.',
      'When budgeting for care in 2026, remember that published assisted-living base rates cover room, board, and basic daily assistance—tiered care plans for memory care, medication management, or two-person transfers can add $1,000 to $2,500 per month. Pairing these local benchmarks with state Medicaid waivers and VA Aid and Attendance helps estimate true out-of-pocket costs.',
    ],
  },
  '/sitemap-guide/': {
    heading: 'How Senior Benefits Care Finder Guides Are Organized',
    paragraphs: [
      'Senior Benefits Care Finder organizes more than 5,800 indexable state, city, and topic guides into clear benefit silos so older adults and caregivers can move straight from national 2026 rules to their exact state agency and county office. Each silo—Medicare, Medicaid, Social Security, Veterans Benefits, Assisted Living, Home Care, Long-Term Care, Prescription Assistance, Low-Income Programs, and Senior Legal—starts with a national hub and branches into state and local guides.',
      'Our Provider Directory silo combines official CMS Care Compare datasets for nursing homes, home health agencies, and hospice providers with state licensing registries and ethical care-matching guidance for assisted living, memory care, rehabilitation centers, and adult day care.',
      'Every state and city page draws from verified 2026 primary public sources—CMS Care Compare quality and inspection data, CareScout median care cost benchmarks, USDA SNAP tables, Social Security Administration 2026 COLA figures, and verified state Medicaid, SHIP, and Area Agency on Aging directories.',
      'If you are helping a parent or spouse for the first time, start with our free Household Benefits & Spend-Down Screener under Tools, review your state Medicaid and Medicare Savings Program pages, and check our Ethical Care Matching directory before calling any commercial placement agency. Free federally funded counselors through your local Area Agency on Aging (1-800-677-1116) and SHIP (1-877-839-2675) can review your exact paperwork at no cost.',
      'All XML sitemaps on Senior Benefits Care Finder are split by benefit silo and kept synchronized with our indexable pages after every 2026 data update. Use the links above or our AI Senior Benefits Guide to jump directly to any state, city, calculator, or original 2026 research study.',
      'For caregivers comparing care settings side by side, our Comparison Hub covers 20 high-impact decisions—including Assisted Living vs. Nursing Home, Medicare Advantage vs. Medigap, SSDI vs. SSI, and Traditional vs. Hybrid Long-Term Care Insurance—while our Tools directory provides private, browser-based calculators for SNAP and Medicaid spend-down screening, Medicare late-enrollment penalties, and local CareScout care cost benchmarks across all 50 states and Washington, D.C.',
    ],
  },
};

const HOMEPAGE_BINDER_CTA = {
  headline: 'Keep Every 2026 Benefit Application Organized in One Folder',
  body: 'Applying for SNAP senior medical deductions, Medicaid long-term care, Medicare Savings Programs, or VA Aid and Attendance is far easier with every checklist on paper. Our $24 printable 16-page Senior Benefits Binder includes 2026 federal income and asset tables, a SNAP excess medical expense worksheet, a 60-month Medicaid look-back log, caseworker call trackers, and Fair Hearing appeal templates.',
  button_text: 'See What’s Inside the $24 Binder',
  url: '/senior-benefits-binder/',
};

function getCtaEntry(urlPath) {
  if (urlPath === '/') return { binder_cta: HOMEPAGE_BINDER_CTA, care_matching_cta: CTA_COPY.providers.care_matching_cta };
  if (urlPath.startsWith('/medicaid/')) return CTA_COPY.medicaid;
  if (urlPath.startsWith('/medicare/')) return CTA_COPY.medicare;
  if (urlPath.startsWith('/veterans-benefits/')) return CTA_COPY.va;
  if (urlPath.startsWith('/assisted-living/')) return CTA_COPY['assisted-living'];
  if (urlPath.startsWith('/providers/')) return CTA_COPY.providers;
  if (urlPath.startsWith('/studies/')) return CTA_COPY.studies;
  return { binder_cta: HOMEPAGE_BINDER_CTA, care_matching_cta: CTA_COPY.providers.care_matching_cta };
}

function renderBinderCta(entry) {
  const b = entry.binder_cta;
  return [
    '<!-- sitewide-binder-cta-start -->',
    '    <aside class="binder-callout sitewide-binder-cta" aria-label="Printable 2026 senior benefits application binder">',
    '      <h3>' + escHtml(b.headline) + '</h3>',
    '      <p class="binder-copy">' + escHtml(b.body) + '</p>',
    '      <a class="binder-cta" href="' + escHtml(b.url || '/senior-benefits-binder/') + '">' + escHtml(b.button_text) + ' &rarr;</a>',
    '    </aside>',
    '<!-- sitewide-binder-cta-end -->',
  ].join('\n') + '\n';
}

function renderCareCta(entry) {
  const c = entry.care_matching_cta;
  return [
    '<!-- sitewide-care-matching-start -->',
    '    <aside class="binder-callout sitewide-care-matching" aria-label="Free official care matching options" style="border-left-color:#2a7d5f;">',
    '      <h3>' + escHtml(c.headline) + '</h3>',
    '      <p class="binder-copy">' + escHtml(c.body) + '</p>',
    '      <a class="binder-cta" href="' + escHtml(c.url || '/care-matching/') + '">' + escHtml(c.button_text) + ' &rarr;</a>',
    '    </aside>',
    '<!-- sitewide-care-matching-end -->',
  ].join('\n') + '\n';
}

function insertBeforeFaqOrEnd(html, block) {
  const mainMatch = html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i);
  if (!mainMatch) return html;
  const mainInner = mainMatch[1];
  const faqRe = /<section\b[^>]*(?:id=["']faq["']|class=["'][^"']*faq[^"']*["'])[^>]*>|<section\b[^>]*>\s*<h2[^>]*>[^<]*Frequently [Aa]sked [Qq]uestions/i;
  const fm = mainInner.match(faqRe);
  let newMainInner;
  if (fm && typeof fm.index === 'number') {
    newMainInner = mainInner.slice(0, fm.index) + block + mainInner.slice(fm.index);
  } else if (mainInner.includes('<!-- sitewide-binder-cta-start -->')) {
    newMainInner = mainInner.replace('<!-- sitewide-binder-cta-start -->', () => block + '<!-- sitewide-binder-cta-start -->');
  } else {
    newMainInner = mainInner + '\n' + block;
  }
  return html.replace(/<main\b[^>]*>[\s\S]*?<\/main>/i, (whole) => whole.replace(mainInner, () => newMainInner));
}

function walkHtml(dir, out) {
  const SKIP = new Set(['node_modules', '.git', '.netlify', 'engines', 'scripts', 'netlify']);
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP.has(e.name) || e.name.startsWith('.')) continue;
    const fp = path.join(dir, e.name);
    if (e.isDirectory()) walkHtml(fp, out);
    else if (e.isFile() && e.name.endsWith('.html')) out.push(fp);
  }
  return out;
}

const allFiles = walkHtml(REPO_ROOT, []).sort();
let guidesInjected = 0;
let standaloneExpanded = 0;
let ctaUpgraded = 0;

for (const fp of allFiles) {
  let h = fs.readFileSync(fp, 'utf8');
  const orig = h;
  const isNoindex = /<meta\s+[^>]*name=["']robots["'][^>]*noindex/i.test(h);
  const rel = '/' + path.relative(REPO_ROOT, fp).split(path.sep).join('/');
  const urlPath = rel.endsWith('/index.html') ? rel.slice(0, -10) : rel;

  h = h.replace(/<!-- sitewide-prose-pack-start -->[\s\S]*?<!-- sitewide-prose-pack-end -->\n?/g, '');
  h = h.replace(/<!-- sitewide-local-guide-start -->[\s\S]*?<!-- sitewide-local-guide-end -->\n?/g, '');
  h = h.replace(/<!-- sitewide-standalone-expand-start -->[\s\S]*?<!-- sitewide-standalone-expand-end -->\n?/g, '');

  const entry = getCtaEntry(urlPath);
  if (h.includes('<!-- sitewide-binder-cta-start -->')) {
    h = h.replace(/<!-- sitewide-binder-cta-start -->[\s\S]*?<!-- sitewide-binder-cta-end -->\n?/g, () => renderBinderCta(entry));
    ctaUpgraded++;
  }
  if (h.includes('<!-- sitewide-care-matching-start -->')) {
    h = h.replace(/<!-- sitewide-care-matching-start -->[\s\S]*?<!-- sitewide-care-matching-end -->\n?/g, () => renderCareCta(entry));
  }

  if (!isNoindex && /<\/main>/i.test(h)) {
    const words = countMainWords(h);
    if (words < 600) {
      if (STANDALONE_EXPANSIONS[urlPath]) {
        const spec = STANDALONE_EXPANSIONS[urlPath];
        const block = [
          '<!-- sitewide-standalone-expand-start -->',
          '    <section class="content-section sitewide-local-guide sitewide-standalone-expand">',
          '      <h2>' + escHtml(spec.heading) + '</h2>',
          ...spec.paragraphs.map((p) => '      <p>' + escHtml(p) + '</p>'),
          '    </section>',
          '<!-- sitewide-standalone-expand-end -->',
        ].join('\n') + '\n';
        h = insertBeforeFaqOrEnd(h, block);
        standaloneExpanded++;
      } else {
        const info = parseGeoAndTopic(urlPath);
        const block = buildDataDrivenGuide(urlPath, info);
        h = insertBeforeFaqOrEnd(h, block);
        guidesInjected++;
      }
    }
  }

  if (h !== orig) fs.writeFileSync(fp, h);
}

console.log('[sitewide-polish-v3-honest] data-driven guides injected (<600w pages only): ' + guidesInjected + '; standalone expanded: ' + standaloneExpanded + '; CTAs upgraded: ' + ctaUpgraded);
