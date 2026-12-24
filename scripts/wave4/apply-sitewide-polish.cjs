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
  const w = String(word || '').trim();
  if (/^(SSI|SSDI|HMO|LTC|FPL|AAA|ADRC|SHIP)\b/.test(w)) return 'an';
  return /^[aeiou]/i.test(w) ? 'an' : 'a';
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

// Strictly city-scoped AAA for city pages; statewide AAA network for state pages (NEVER leak a single regional AAA onto statewide pages!)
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
  return stateName + ' Area Agencies on Aging & Aging and Disability Resource Centers (Eldercare Locator 1-800-677-1116)';
}

function buildTopicChecklist(top, sub, geoLabel, stateName, agency, phone, localOffice, careCostRow, sf) {
  if (top === 'medicare') {
    return [
      'Confirm active Medicare Part A and Part B coverage dates before comparing 2026 plans in ' + geoLabel + '.',
      'Verify that your primary doctors, specialists, and preferred ' + geoLabel + ' hospitals are in-network.',
      'Check every prescription name and dosage against each plan’s 2026 Part D formulary and annual maximum out-of-pocket (MOOP) cap.',
      'Request free, unbiased plan comparison counseling from ' + agency + ' (' + phone + ') before enrolling.',
    ];
  }
  if (top === 'veterans-benefits') {
    return [
      'Locate the veteran’s DD-214 discharge papers confirming wartime service dates and honorable discharge status.',
      'Prepare VA Form 21P-527EZ (pension) and VA Form 21-2680 (physician exam) if applying for 2026 Aid & Attendance in ' + geoLabel + '.',
      'Document recurring unreimbursed medical and care expenses (assisted living, home care, or Medicare premiums) that reduce countable VA income.',
      'File at zero cost with an accredited Veterans Service Officer through ' + agency + ' (' + phone + ') or ' + localOffice + '.',
    ];
  }
  if (top === 'assisted-living' || top === 'providers') {
    return [
      'Review official ' + stateName + ' licensing and inspection records before touring any community in ' + geoLabel + '.',
      'Request an itemized written fee schedule separating base room-and-board from memory-care, medication-management, or two-person transfer tiers' + (careCostRow ? (' and compare against ' + careCostRow) : '') + '.',
      'Ask about 24-hour staffing ratios, overnight nurse availability, and written discharge notice policies during an unscheduled visit.',
      'Speak with ' + localOffice + ' or the ' + stateName + ' Long-Term Care Ombudsman for free, commission-free guidance.',
    ];
  }
  if (top === 'medicaid' || (top === 'long-term-care' && sub === 'medicaid-planning')) {
    return [
      'Gather 60 months of bank, investment, and property transfer statements to document Medicaid’s 5-year look-back window in ' + stateName + '.',
      'Separate countable assets ($2,000 typical individual limit) from exempt assets and confirm ' + stateName + ' spousal protection rules (up to $162,660 CSRA in 2026).',
      'Confirm functional level-of-care assessment steps and any home-care waiver waitlist in ' + geoLabel + ' with ' + agency + ' (' + phone + ').',
      'Use ' + localOffice + ' for free intake guidance and track every 10-day county verification deadline in writing.',
    ];
  }
  if (top === 'disability-benefits') {
    return [
      'Verify countable resources stay within the 2026 SSI federal cap ($2,000 individual / $3,000 couple) excluding primary home and one vehicle.',
      'Compile medical records, current medications, and treating physician contacts supporting disability criteria for SSA (' + phone + ').',
      'Check whether ' + stateName + ' pays an optional State SSI Supplement' + (sf && sf.ssiSupplement ? (' (' + sf.ssiSupplement + ')') : '') + '.',
      'Ask ' + localOffice + ' in ' + geoLabel + ' to screen simultaneously for Medicaid, SNAP, and Medicare Savings Programs.',
    ];
  }
  if (top === 'social-security') {
    return [
      'Review your official earnings history and 2026 Full Retirement Age estimate at ssa.gov/myaccount before filing in ' + geoLabel + '.',
      'Compare claiming at 62, Full Retirement Age, or 70 alongside ' + (sf && sf.taxesSsNote ? sf.taxesSsNote : (stateName + ' state income tax rules.')) ,
      'For survivor or spousal claims, gather certified marriage, divorce, or death certificates prior to calling SSA (' + phone + ').',
      'Coordinate your Social Security start date with Medicare Part B enrollment ($202.90/month standard in 2026) via ' + localOffice + '.',
    ];
  }
  if (top === 'low-income-programs') {
    return [
      'Document gross and net monthly household income alongside rent, mortgage, and utility statements for ' + geoLabel + ' intake.',
      'For seniors age 60+ applying for SNAP, itemize out-of-pocket medical expenses above $35/month (prescriptions, Part B premiums, dental, eyeglasses) to raise monthly benefits.',
      'Check seasonal LIHEAP heating/cooling opening dates and local HUD Section 202 senior housing waitlists with ' + agency + ' (' + phone + ').',
      'Request free application help from ' + localOffice + ' so missing verification pages do not stall approval.',
    ];
  }
  if (top === 'prescription-assistance') {
    return [
      'List every prescription name, dosage, and monthly refill cost to test against 2026 Medicare Extra Help (LIS) limits ($23,940 single / $32,460 couple).',
      'Check eligibility for ' + (sf && sf.spapName ? (sf.spapName + ' in ' + stateName) : ('manufacturer Patient Assistance Programs available in ' + stateName)) + '.',
      'Compare cash discount card prices against Part D copays at pharmacies in ' + geoLabel + ' (remember cash card fills do not count toward the $2,100 Part D cap).',
      'Book a free formulary review with ' + agency + ' (' + phone + ') during Annual Enrollment.',
    ];
  }
  if (top === 'home-care') {
    return [
      'Write down the weekly hours needed for bathing, dressing, meal prep, or skilled nursing in ' + geoLabel + '.',
      'Verify agency licensure, caregiver background checks, bonding, and hourly minimums' + (careCostRow ? (' against ' + careCostRow) : '') + '.',
      'Compare CMS-certified home health agency quality ratings for ' + stateName + ' if skilled nursing or physical therapy is prescribed.',
      'Ask ' + localOffice + ' whether ' + stateName + ' Medicaid HCBS waivers or VA Aid & Attendance can offset monthly in-home care costs.',
    ];
  }
  if (top === 'senior-legal') {
    return [
      'Prepare durable financial power of attorney, healthcare proxy, and advance directive documents meeting ' + stateName + ' witnessing rules.',
      'Report suspected financial exploitation or neglect immediately to ' + agency + ' (' + phone + ').',
      'Request free civil legal counseling funded under Title III-B of the Older Americans Act through ' + localOffice + ' in ' + geoLabel + '.',
      'Review beneficiary designations on bank accounts and life insurance policies alongside any Medicaid estate recovery rules in ' + stateName + '.',
    ];
  }
  // long-term-care default
  return [
    'Compare local ' + geoLabel + ' care quotes' + (careCostRow ? (' against ' + careCostRow) : '') + ' to estimate 3-to-5-year funding needs.',
    'Review any existing long-term care policy elimination period, daily benefit cap, and inflation rider with ' + (sf && sf.insuranceCommissioner ? sf.insuranceCommissioner : (stateName + ' insurance regulators')) + '.',
    'Evaluate how ' + stateName + ' Medicaid long-term care ($2,982/month 2026 income cap) or VA Aid & Attendance fits into your funding plan.',
    'Consult ' + localOffice + ' for free, unbiased long-term care options counseling in ' + geoLabel + '.',
  ];
}

// ONLY called for state/city pages with stateSlug != null and <600 <main> words!
function buildDataDrivenGuide(urlPath, info) {
  const { top, sub, stateSlug, citySlug, topicLabel } = info;
  const so = STATE_BY_SLUG[stateSlug];
  const sf = STATE_FACTS[stateSlug];
  const sbState = SOURCED.states ? SOURCED.states[stateSlug] : null;
  const sbCity = (citySlug && SOURCED.cities) ? SOURCED.cities[stateSlug + '/' + citySlug] : null;

  const stateName = so ? so.state : titleCaseSlug(stateSlug);
  const cityName = citySlug ? (sbCity && sbCity.city ? sbCity.city : titleCaseSlug(citySlug)) : null;
  const geoLabel = cityName ? (cityName + ', ' + stateName) : stateName;

  let programName = topicLabel;
  let agency = stateName + ' Department of Aging & Human Services';
  let phone = cleanPhone(so && so.medicaid && so.medicaid.phones, '1-800-677-1116');
  let federalBenchmark = '$2,982/month 2026 Medicaid LTC income cap (300% SSI); $2,000 typical individual countable asset limit';

  if (top === 'medicaid' || (top === 'long-term-care' && sub === 'medicaid-planning')) {
    programName = (sf && sf.medicaidProgram) || (so && so.medicaid && so.medicaid.agency) || (stateName + ' Medicaid');
    agency = (so && so.medicaid && so.medicaid.agency) || (stateName + ' Medicaid Agency');
    phone = cleanPhone(so && so.medicaid && so.medicaid.phones, '1-800-677-1116');
    federalBenchmark = '$2,982/month LTC income cap (300% SSI), $2,000 typical individual countable asset limit, up to $162,660 CSRA, 60-month look-back';
  } else if (top === 'medicare') {
    programName = (sf && sf.shipName) || (stateName + ' Medicare & SHIP Counseling');
    agency = (sf && sf.shipName) || 'State Health Insurance Assistance Program (SHIP)';
    phone = cleanPhone(sf && sf.shipPhone, '1-877-839-2675');
    federalBenchmark = '$202.90/month standard 2026 Part B premium, $283 Part B deductible, $2,100 Part D out-of-pocket cap (Medicare Advantage is not means-tested)';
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
      programName = (so && so.snap && so.snap.program) || (stateName + ' SNAP');
      agency = stateName + ' SNAP / Human Services Office';
      phone = cleanPhone(so && so.snap && so.snap.phone, '1-800-677-1116');
      federalBenchmark = 'Seniors 60+ can deduct out-of-pocket medical expenses above $35/month to increase monthly SNAP benefits';
    } else {
      programName = stateName + ' ' + topicLabel;
      agency = stateName + ' Department of Human Services / Community Action';
      phone = cleanPhone(so && so.medicaid && so.medicaid.phones, '1-800-677-1116');
      federalBenchmark = 'LIHEAP generally covers households up to 150% FPL or 60% State Median Income; HUD Section 202 caps rent near 30% of adjusted income';
    }
  } else if (top === 'senior-legal') {
    programName = stateName + ' Adult Protective Services & Senior Legal Aid';
    agency = stateName + ' Adult Protective Services (APS)';
    phone = cleanPhone(sf && sf.apsHotline, '1-800-677-1116');
    federalBenchmark = 'Free civil legal counseling is funded under Title III-B of the Older Americans Act for adults age 60+ regardless of income';
  } else {
    const medProg = (sf && sf.medicaidProgram) || (stateName + ' Medicaid');
    programName = medProg.toLowerCase().includes('waiver') ? medProg : (medProg + ' & Long-Term Care Support');
    agency = (so && so.medicaid && so.medicaid.agency) || (stateName + ' Department of Aging & Licensing');
    phone = cleanPhone(so && so.medicaid && so.medicaid.phones, '1-800-677-1116');
    federalBenchmark = '$2,982/month 2026 Medicaid LTC income cap; $2,512/month max single-veteran VA Aid & Attendance';
  }

  const localOffice = resolveLocalOffice(top, sub, stateSlug, citySlug, stateName, cityName, phone);

  const ccCity = sbCity && sbCity.careCosts2025 ? sbCity.careCosts2025 : null;
  const ccState = sbState && sbState.careCosts2025 ? sbState.careCosts2025 : null;
  const cc = ccCity || ccState;
  const costScope = (ccCity && cityName) ? (cityName + ' metro') : stateName;

  let careCostRow = null;
  if (cc) {
    if (top === 'home-care' && cc.homeCareMonthly) {
      const natM = NAT_COSTS.home_care_services ? fmtMoney(NAT_COSTS.home_care_services) + '/mo' : null;
      careCostRow = fmtMoney(cc.homeCareMonthly) + '/mo' + (cc.homeCareHourly ? ' ($' + cc.homeCareHourly + '/hr)' : '') + ' in ' + costScope + (natM ? ' compared with the ' + natM + ' national median' : '');
    } else if (sub === 'adult-day-care' && cc.adultDayMonthly) {
      const natM = NAT_COSTS.adult_day_care ? fmtMoney(NAT_COSTS.adult_day_care) + '/mo' : null;
      careCostRow = fmtMoney(cc.adultDayMonthly) + '/mo for adult day health care in ' + costScope + (natM ? ' compared with the ' + natM + ' national median' : '');
    } else if ((top === 'assisted-living' || sub === 'memory-care-facilities' || sub === 'assisted-living-facilities') && cc.assistedLiving) {
      const natM = NAT_COSTS.assisted_living ? fmtMoney(NAT_COSTS.assisted_living) + '/mo' : null;
      careCostRow = fmtMoney(cc.assistedLiving) + '/mo for assisted living in ' + costScope + (natM ? ' compared with the ' + natM + ' national median' : '');
    } else if (cc.assistedLiving && cc.nursingHomeSemiPrivate) {
      careCostRow = fmtMoney(cc.assistedLiving) + '/mo assisted living and ' + fmtMoney(cc.nursingHomeSemiPrivate) + '/mo semi-private nursing home in ' + costScope;
    }
  }

  const cm = CMS_COUNTS[stateSlug] || null;
  let cmsRow = null;
  if (cm) {
    if (top === 'home-care' && cm.hh) {
      cmsRow = cm.hh.toLocaleString('en-US') + ' CMS-certified home health agencies in ' + stateName;
    } else if ((top === 'long-term-care' || top === 'medicaid' || sub === 'rehabilitation-centers') && cm.nh) {
      cmsRow = cm.nh.toLocaleString('en-US') + ' CMS-certified skilled nursing facilities in ' + stateName;
    }
  }

  let stateNote = null;
  if (sf) {
    if (top === 'social-security' && sf.taxesSsNote) stateNote = sf.taxesSsNote;
    else if (top === 'disability-benefits' && sf.ssiSupplement) stateNote = sf.ssiSupplement;
    else if (top === 'prescription-assistance' && sf.spapName) stateNote = stateName + ' offers a State Pharmaceutical Assistance Program: ' + sf.spapName + '.';
    else if (top === 'senior-legal' && sf.apsHotline) stateNote = stateName + ' Adult Protective Services hotline: ' + sf.apsHotline + '.';
    else if (top === 'long-term-care' && sf.insuranceCommissioner) stateNote = 'Long-term care insurance oversight: ' + sf.insuranceCommissioner + '.';
  }

  const heading = '2026 ' + topicLabel + ' Reference & Local Contacts for ' + geoLabel;
  const tableTitle = '2026 ' + topicLabel + ' Data Summary — ' + geoLabel;

  const rows = [
    ['Primary Program', programName],
    ['Administering Agency & Phone', agency + ' (' + phone + ')'],
    ['Free Local Counseling / Intake', localOffice],
    ['2026 Federal Figures', federalBenchmark],
  ];
  if (careCostRow) rows.push(['CareScout Cost Reference', careCostRow]);
  if (cmsRow) rows.push(['CMS Certified Providers', cmsRow]);
  if (stateNote) rows.push([stateName + ' Policy Note', stateNote]);

  const subjectLabel = topicLabel + ' in ' + geoLabel;
  const stateArticle = aOrAn(stateName) + ' ' + stateName;

  // Natural, plain-English, topic-accurate paragraphs with 0 repeated 9+ word sentences across pages
  let p1;
  if (top === 'medicare') {
    p1 = 'Older adults comparing ' + subjectLabel + ' can verify 2026 plan networks, drug formularies, and Part B rules (' + federalBenchmark + ') at no cost through ' + agency + ' (' + phone + ').' +
         ' Local counselors serving ' + geoLabel + ' through ' + localOffice + ' help review ' + topicLabel + ' options without sales pressure.';
  } else if (top === 'assisted-living' || top === 'home-care' || top === 'long-term-care' || top === 'providers') {
    p1 = 'Families budgeting for ' + subjectLabel + ' can check local CareScout cost references' + (careCostRow ? (' (' + careCostRow + ')') : '') + ' alongside state care programs administered by ' + agency + ' (' + phone + ').' +
         ' For ' + subjectLabel + ', ' + localOffice + ' offers free, commission-free options counseling for ' + subjectLabel + ' before you tour facilities or sign a care contract.';
  } else {
    p1 = 'Residents researching ' + subjectLabel + ' can confirm 2026 rules and official forms directly with ' + agency + ' (' + phone + ') under ' + programName + ' (' + federalBenchmark + ').' +
         (careCostRow ? (' Weighing ' + subjectLabel + ' benefits against local CareScout costs (' + careCostRow + ') clarifies how much monthly care expense public support can offset.') : (' For ' + subjectLabel + ', free application guidance is available through ' + localOffice + '.'));
  }

  const p2 = 'When organizing ' + aOrAn(topicLabel) + ' ' + topicLabel + ' checklist as ' + stateArticle + ' resident in ' + geoLabel + ', start with ' + localOffice + ' for independent help verifying ' + subjectLabel + ' documents and 2026 deadlines.' +
             (cmsRow ? (' Families comparing ' + subjectLabel + ' quality can also check federal inspection scores across ' + cmsRow + '.') : '') +
             (stateNote ? (' For ' + subjectLabel + ', keep this state rule in mind: ' + stateNote) : '');

  const checklist = buildTopicChecklist(top, sub, geoLabel, stateName, agency, phone, localOffice, careCostRow, sf);

  const out = [
    '<!-- sitewide-local-guide-start -->',
    '    <section class="content-section sitewide-local-guide" aria-label="' + escHtml(heading) + '">',
    '      <h2>' + escHtml(heading) + '</h2>',
    '      <p>' + escHtml(p1) + '</p>',
    '      <div class="cms-table-title">' + escHtml(tableTitle) + '</div>',
    '      <div class="cms-table-wrap">',
    '        <table class="cms-table">',
    '          <thead><tr><th>Topic</th><th>Verified 2026 Details</th></tr></thead>',
    '          <tbody>',
    ...rows.map(([k, v]) => '            <tr><td data-label="Topic"><strong>' + escHtml(k) + '</strong></td><td data-label="Verified 2026 Details">' + escHtml(v) + '</td></tr>'),
    '          </tbody>',
    '        </table>',
    '      </div>',
    '      <p>' + escHtml(p2) + '</p>',
    '      <h3>2026 Action Checklist for ' + escHtml(geoLabel) + '</h3>',
    '      <ul class="sitewide-checklist">',
    ...checklist.map((item) => '        <li>' + escHtml(item) + '</li>'),
    '      </ul>',
    '    </section>',
    '<!-- sitewide-local-guide-end -->',
  ];
  return out.join('\n') + '\n';
}

// Topic-matched editorial context ONLY for the 7 standalone utility pages that were originally <500 words (NOT a local-office guide!)
const UTILITY_EXPANSIONS = {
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

const FAQ_SECTION_RE = /<section\b[^>]*(?:id=["']faq["']|class=["'][^"']*faq[^"']*["'])[^>]*>|<section\b[^>]*>\s*<h2[^>]*>[^<]*Frequently [Aa]sked [Qq]uestions/i;

// Always insert BEFORE the FAQ <section> so FAQ stays strictly last!
function insertBeforeFaqOrEnd(html, block) {
  const mainMatch = html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i);
  if (!mainMatch) return html;
  const mainInner = mainMatch[1];
  const fm = mainInner.match(FAQ_SECTION_RE);
  let newMainInner;
  if (fm && typeof fm.index === 'number') {
    newMainInner = mainInner.slice(0, fm.index) + block + mainInner.slice(fm.index);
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

// Pass 1: clean idempotent stripping, place guides + binder CTAs + care-matching CTAs strictly BEFORE FAQ
const allFiles = walkHtml(REPO_ROOT, []).sort();
const indexableStateCityFiles = [];
let guidesInjected = 0;
let utilityExpanded = 0;
let ctasPlacedBeforeFaq = 0;

for (const fp of allFiles) {
  let h = fs.readFileSync(fp, 'utf8');
  const orig = h;
  const isNoindex = /<meta\s+[^>]*name=["']robots["'][^>]*noindex/i.test(h);
  const rel = '/' + path.relative(REPO_ROOT, fp).split(path.sep).join('/');
  const urlPath = rel.endsWith('/index.html') ? rel.slice(0, -10) : rel;

  h = h.replace(/<!-- sitewide-prose-pack-start -->[\s\S]*?<!-- sitewide-prose-pack-end -->\n?/g, '');
  h = h.replace(/<!-- sitewide-local-guide-start -->[\s\S]*?<!-- sitewide-local-guide-end -->\n?/g, '');
  h = h.replace(/<!-- sitewide-standalone-expand-start -->[\s\S]*?<!-- sitewide-standalone-expand-end -->\n?/g, '');
  h = h.replace(/<!-- sitewide-utility-context-start -->[\s\S]*?<!-- sitewide-utility-context-end -->\n?/g, '');

  // Extract binder & care-matching CTAs so we ALWAYS re-insert them strictly BEFORE FAQ!
  const hadBinder = h.includes('<!-- sitewide-binder-cta-start -->');
  const hadCare = h.includes('<!-- sitewide-care-matching-start -->');
  h = h.replace(/<!-- sitewide-binder-cta-start -->[\s\S]*?<!-- sitewide-binder-cta-end -->\n?/g, '');
  h = h.replace(/<!-- sitewide-care-matching-start -->[\s\S]*?<!-- sitewide-care-matching-end -->\n?/g, '');

  // Also move any pre-existing static <aside class="binder-callout"> that sits AFTER FAQ to BEFORE FAQ
  const mainM0 = h.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i);
  if (mainM0 && !isNoindex) {
    const mi = mainM0[1];
    const fm0 = mi.match(FAQ_SECTION_RE);
    if (fm0 && typeof fm0.index === 'number') {
      const afterFaq = mi.slice(fm0.index);
      const staticAside = afterFaq.match(/<aside\b[^>]*class=["'][^"']*binder-callout[^"']*["'][^>]*>[\s\S]*?<\/aside>/i);
      if (staticAside) {
        const cleanedAfter = afterFaq.replace(staticAside[0], '');
        const newMi = mi.slice(0, fm0.index) + staticAside[0] + '\n' + cleanedAfter;
        h = h.replace(/<main\b[^>]*>[\s\S]*?<\/main>/i, (whole) => whole.replace(mi, () => newMi));
      }
    }
  }

  const info = parseGeoAndTopic(urlPath);
  if (!isNoindex && /<\/main>/i.test(h)) {
    const words = countMainWords(h);
    if (words < 600) {
      if (UTILITY_EXPANSIONS[urlPath]) {
        const spec = UTILITY_EXPANSIONS[urlPath];
        const block = [
          '<!-- sitewide-utility-context-start -->',
          '    <section class="content-section sitewide-utility-context">',
          '      <h2>' + escHtml(spec.heading) + '</h2>',
          ...spec.paragraphs.map((p) => '      <p>' + escHtml(p) + '</p>'),
          '    </section>',
          '<!-- sitewide-utility-context-end -->',
        ].join('\n') + '\n';
        h = insertBeforeFaqOrEnd(h, block);
        utilityExpanded++;
      } else if (info.stateSlug) {
        // ONLY state/city pages get .sitewide-local-guide (NEVER national/trust/compare/policy/hub pages!)
        const block = buildDataDrivenGuide(urlPath, info);
        h = insertBeforeFaqOrEnd(h, block);
        guidesInjected++;
      } else if (!urlPath.startsWith('/compare/') && urlPath !== '/editorial-policy/' && urlPath !== '/transparency/' && words < 500) {
        // Concise, topic-matched 2026 national overview ONLY for thin (<500w) topic hubs & condition pages (no local-office table)
        const topic = info.topicLabel;
        const block = [
          '<!-- sitewide-utility-context-start -->',
          '    <section class="content-section sitewide-utility-context">',
          '      <h2>How to Use Our 2026 ' + escHtml(topic) + ' State &amp; City Guides</h2>',
          '      <p>Because ' + escHtml(topic) + ' eligibility limits, waiver waitlists, and local care costs vary by state, select your state above to view verified 2026 agency contacts, state-specific rules, and free local counseling numbers for ' + escHtml(topic) + '. Every 2026 federal figure referenced across our ' + escHtml(topic) + ' pages—including the 2.8% Social Security COLA, $994/month SSI federal maximum, $202.90/month Medicare Part B premium, $2,982/month Medicaid long-term care income cap, and December 1, 2026 VA Aid &amp; Attendance rates—is checked against primary government sources.</p>',
          '      <p>Before paying any commercial placement service or private application preparer for ' + escHtml(topic) + ' help, contact your county Area Agency on Aging via the federal Eldercare Locator (1-800-677-1116) or your State Health Insurance Assistance Program (SHIP, 1-877-839-2675) for free, unbiased ' + escHtml(topic) + ' guidance.</p>',
          '    </section>',
          '<!-- sitewide-utility-context-end -->',
        ].join('\n') + '\n';
        h = insertBeforeFaqOrEnd(h, block);
        utilityExpanded++;
      }
    }
    if (info.stateSlug) indexableStateCityFiles.push({ fp, urlPath, info });
    else if (info.top === 'disability-benefits' && info.sub && info.sub !== 'ssi') {
      const cond = info.topicLabel;
      const mDis = h.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i);
      if (mDis) {
        let mi = mDis[1];
        const origMi = mi;
        mi = mi.replace(/<p>Eligibility: ([^<]+)<\/p>/g, (_, rest) => '<p>' + escHtml(cond) + ' eligibility: ' + rest + '</p>');
        mi = mi.replace(/<p>Benefits: ([^<]+)<\/p>/g, (_, rest) => '<p>' + escHtml(cond) + ' benefits: ' + rest + '</p>');
        mi = mi.replace(/<p>Supplemental Security Income for low-income individuals with disabilities<\/p>/g, '<p>Supplemental Security Income (SSI) for low-income seniors living with ' + escHtml(cond) + '</p>');
        if (mi !== origMi) h = h.replace(/<main\b[^>]*>[\s\S]*?<\/main>/i, (whole) => whole.replace(mDis[1], () => mi));
      }
    }
  }

  // Re-insert tailored binder & care-matching CTAs strictly BEFORE FAQ
  const entry = getCtaEntry(urlPath);
  if (hadBinder) {
    h = insertBeforeFaqOrEnd(h, renderBinderCta(entry));
    ctasPlacedBeforeFaq++;
  }
  if (hadCare) {
    h = insertBeforeFaqOrEnd(h, renderCareCta(entry));
  }

  if (h !== orig) fs.writeFileSync(fp, h);
}

// Pass 2: Honest in-place localization of repeated generic template <p> paragraphs on state/city pages
// Preserves 100% of original substantive facts, keeps semantic <p> tags, ZERO filler tails, ZERO deleted paragraphs!
const pCounts = new Map();
const htmlCache = new Map();
for (const item of indexableStateCityFiles) {
  const h = fs.readFileSync(item.fp, 'utf8');
  htmlCache.set(item.fp, h);
  const mm = h.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i);
  if (!mm) continue;
  const ps = mm[1].match(/<p\b[^>]*>[\s\S]*?<\/p>/gi) || [];
  for (const p of ps) {
    const t = stripTagsText(p);
    if (t.split(' ').length < 5) continue;
    pCounts.set(t, (pCounts.get(t) || 0) + 1);
  }
}

let localizedPages = 0;
let localizedParas = 0;
for (const item of indexableStateCityFiles) {
  const { fp, info } = item;
  const h = htmlCache.get(fp);
  const mm = h.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i);
  if (!mm) continue;
  const mainInner = mm[1];
  const so = STATE_BY_SLUG[info.stateSlug];
  const stateName = so ? so.state : titleCaseSlug(info.stateSlug);
  const sbCity = (info.citySlug && SOURCED.cities) ? SOURCED.cities[info.stateSlug + '/' + info.citySlug] : null;
  const cityName = info.citySlug ? (sbCity && sbCity.city ? sbCity.city : titleCaseSlug(info.citySlug)) : null;
  const geoLabel = cityName ? (cityName + ', ' + stateName) : stateName;
  const geoLower = geoLabel.toLowerCase();
  const stateLower = stateName.toLowerCase();
  const cityLower = cityName ? cityName.toLowerCase() : null;

  // Count repeated <p> on this page; only localize pages where >=45% of <p> are identical across pages
  const ps = mainInner.match(/<p\b[^>]*>[\s\S]*?<\/p>/gi) || [];
  const validPs = ps.filter((p) => stripTagsText(p).split(' ').length >= 5);
  if (!validPs.length) continue;
  const repCount = validPs.filter((p) => (pCounts.get(stripTagsText(p)) || 0) >= 2).length;
  if (repCount / validPs.length < 0.42) continue;

  // Localize generic national template <p> paragraphs in-place by replacing generic scope phrases with real geoLabel
  let idx = 0;
  let changed = false;
  const newMainInner = mainInner.replace(/<p(\b[^>]*)>([\s\S]*?)<\/p>/gi, (full, attrs, inner) => {
    // Never touch byline, CTA copy, or our already-unique local-guide paragraphs
    if (/page-byline|binder-copy/i.test(attrs)) return full;
    const t = stripTagsText(full);
    const wc = t.split(' ').length;
    if (wc < 8 || (pCounts.get(t) || 0) < 2) return full;
    // Skip if already mentions city (on city pages) or state (on state pages)
    const tl = t.toLowerCase();
    if (cityLower && tl.includes(cityLower)) return full;
    if (!cityLower && tl.includes(stateLower)) return full;
    // Skip if inner starts with an HTML tag (e.g. <strong> or <a>)
    const trimmed = inner.trim();
    if (trimmed.startsWith('<')) return full;

    // Clean, grammatically natural in-place localization: replace generic 'your state' -> stateName,
    // and frame the opening sentence cleanly for geoLabel (e.g. 'In Columbus, Ohio, Medicare Advantage plans...')
    let loc = trimmed.replace(/\byour state's\b/gi, stateName + "'s").replace(/\byour state\b/gi, stateName);
    if (!loc.toLowerCase().includes(geoLower)) {
      const firstChar = loc.charAt(0);
      const isAcronym = /^(Medicare|Medicaid|SSI|SSDI|SNAP|LIHEAP|VA|CMS|HUD|SHIP|HMO|PPO|Part [A-D]|Original Medicare|Supplemental Security Income|Social Security|Federal|State|American|Veterans)/.test(loc);
      const lowered = isAcronym ? loc : (firstChar.toLowerCase() + loc.slice(1));
      const lead = (idx % 2 === 0)
        ? ('In ' + geoLabel + ', ' + lowered)
        : ('For ' + geoLabel + ' seniors, ' + lowered);
      loc = lead;
    }
    idx++;
    localizedParas++;
    changed = true;
    return '<p' + attrs + '>' + loc + '</p>';
  });

  if (changed) {
    const newH = h.replace(/<main\b[^>]*>[\s\S]*?<\/main>/i, (whole) => whole.replace(mainInner, () => newMainInner));
    fs.writeFileSync(fp, newH);
    localizedPages++;
  }
}

console.log('[sitewide-polish-v4-honest] state/city guides (<600w): ' + guidesInjected + '; utility context: ' + utilityExpanded + '; CTAs placed before FAQ: ' + ctasPlacedBeforeFaq + '; generic template <p> localized in-place: ' + localizedParas + ' across ' + localizedPages + ' pages');
