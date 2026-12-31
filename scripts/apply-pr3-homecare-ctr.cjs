#!/usr/bin/env node
// PR 3: search titles, descriptions and direct answers for a fixed list of home-care and respite pages.
// Reads only sourced repository data. Idempotent. Does not change URLs, canonicals, ads or binders.
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');
const SRC_ROOT = path.resolve(__dirname, '..');
const readJSON = p => JSON.parse(fs.readFileSync(path.join(SRC_ROOT, p), 'utf8'));
const targets = readJSON('data/pr3-homecare-ctr-pages.json').pages;
const SRC = readJSON('engines/data/sources/senior-benefits-sourced-2026.json');
const offices = Object.values(readJSON('data/offices/state-offices.json').states);
const officeBySlug = Object.fromEntries(offices.map(o => [o.slug, o]));
const waiverJSON = readJSON('engines/data/sources/senior-waivers-2026.json').states;

// Same precedence as engines/seed-data.js: hand-written state programs override the JSON entries.
const seed = fs.readFileSync(path.join(SRC_ROOT, 'engines/seed-data.js'), 'utf8');
const wm = /const SENIOR_WAIVERS = (\{[\s\S]*?\n\});/.exec(seed);
if (!wm) throw new Error('Could not read SENIOR_WAIVERS');
const handwritten = vm.runInNewContext('(' + wm[1] + ')', Object.create(null), { timeout: 1000 });

const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const decode = s => String(s).replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n))
  .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
  .replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const usd = n => '$' + Number(n).toLocaleString('en-US');
const num = n => Number(n).toLocaleString('en-US');
const has = n => typeof n === 'number' && Number.isFinite(n);
const A = (url, label) => '<a href="' + esc(url) + '" target="_blank" rel="noopener noreferrer">' + esc(label) + '</a>';
const dateLabel = iso => new Date(iso + 'T12:00:00Z').toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' });

const careSource = SRC.sources.carescout2025;
const medicareHome = 'https://www.medicare.gov/coverage/home-health-services';
const aclCaregivers = 'https://acl.gov/programs/support-caregivers/national-family-caregiver-support-program';
const vaRespite = 'https://www.va.gov/geriatrics/pages/Respite_Care.asp';
const careCompare = 'https://www.medicare.gov/care-compare/?providerType=HomeHealth';

function waiverFor(slug) {
  const w = (handwritten[slug] || waiverJSON[slug] || {}).hc;
  return w && w.name && w.url ? w : null;
}

function pickTitle(candidates, url) {
  const t = candidates.find(c => c.length <= 60);
  if (!t) throw new Error(url + ': no title fits 60 characters');
  return t;
}

function pickDescription(bases, suffixes, url) {
  for (const base of bases) {
    for (const suffix of suffixes) {
      const d = (base + (suffix ? ' ' + suffix : '')).trim();
      if (d.length >= 140 && d.length <= 160) return d;
    }
  }
  throw new Error(url + ': no description fits 140–160 characters: ' + bases.join(' | '));
}

function facts(url) {
  const parts = url.split('/').filter(Boolean);
  const type = parts[1] === 'respite-care' ? 'respite' : parts[1];
  const n = SRC.federal.careCostsNational2025;
  const national = { hourly: n.hourly.home_care_services, monthly: n.monthly.home_care_services };
  if (parts.length === 2) {
    return {
      type, hub: true, national,
      hourly: national.hourly, monthly: national.monthly,
      skilled: n.hourly.skilled_nursing_by_hours, adultDay: n.monthly.adult_day_care,
      area: 'United States', areaPhrase: 'national',
      skilledArea: 'United States', adultDayArea: 'United States',
      sources: [A(careSource.url, careSource.title)]
    };
  }
  if (parts.length > 4 || !officeBySlug[parts[2]]) throw new Error('Unsupported target ' + url);
  const slug = parts[2], citySlug = parts[3];
  const office = officeBySlug[slug];
  const state = SRC.states[office.abbr];
  const sc = state.careCosts2025;
  const cityData = citySlug ? (SRC.cities[slug + '/' + citySlug] || null) : null;
  const city = cityData ? cityData.city : null;
  if (citySlug && !city) throw new Error(url + ': city is missing from sourced data');
  const cc = (cityData && cityData.careCosts2025) || {};
  const metro = cityData ? cityData.careScoutArea + ' metro area' : null;
  const useCity = !!(cityData && has(cc.homeCareHourly) && has(cc.homeCareMonthly));
  const f = {
    type, hub: false, national, slug, state: state.name, abbr: office.abbr, city,
    place: city ? city + ', ' + state.name : state.name,
    short: city ? city + ', ' + office.abbr : state.name,
    hourly: useCity ? cc.homeCareHourly : sc.homeCareHourly,
    monthly: useCity ? cc.homeCareMonthly : sc.homeCareMonthly,
    area: useCity ? metro : state.name,
    useCity, metro,
    waiver: waiverFor(slug), office,
    stateCosts: sc
  };
  if (cityData && has(cc.skilledNursingHourly)) { f.skilled = cc.skilledNursingHourly; f.skilledArea = metro; }
  else { f.skilled = sc.skilledNursingHourly; f.skilledArea = state.name; }
  if (cityData && has(cc.adultDayMonthly)) { f.adultDay = cc.adultDayMonthly; f.adultDayArea = metro; }
  else { f.adultDay = sc.adultDayMonthly; f.adultDayArea = state.name; }
  if (!has(f.hourly) || !has(f.monthly)) throw new Error(url + ': missing sourced home-care cost');
  if (cityData && cityData.careCosts2025 && !(cityData.source || []).includes('carescout2025')) throw new Error(url + ': unexpected cost source');
  return f;
}

function costBasis(f) {
  if (f.hub) return 'national median';
  return f.useCity ? 'median for the ' + f.area : f.state + ' statewide median';
}

// Each local page has its own direct answer; placeholders read the current sourced figures.
const LOCAL_ANSWERS = {
  "/home-care/services/idaho/": "Idaho residents who qualify for the Aged and Disabled Waiver can receive attendant care, homemaker help and respite; non-medical home care in Idaho has a median cost of {hr} an hour (CareScout 2025).",
  "/home-care/services/illinois/": "CareScout 2025 reports Illinois median hourly rates of {hr} for non-medical care and {sk} for skilled nursing at home, while the Persons who are Elderly Waiver provides in-home service and emergency home response to eligible residents.",
  "/home-care/services/delaware/": "Delaware residents who are elderly or physically disabled may receive personal care, home-delivered meals and respite through Diamond State Health Plan Plus; non-medical home care in Delaware has a median cost of {hr} per hour (CareScout 2025).",
  "/home-care/services/kentucky/": "Kentucky's Home and Community Based Waiver provides attendant care, specialized respite and minor home adaptations for eligible people who need a nursing facility level of care, and skilled nursing at home in Kentucky costs a median {sk} an hour (CareScout 2025).",
  "/home-care/services/arizona/tempe/": "Tempe families can compare non-medical home care at a Phoenix-area median of {hr} an hour with skilled nursing at {sk} an hour (CareScout 2025); eligible Arizonans may also receive home or community-based long-term care through ALTCS.",
  "/home-care/services/wyoming/": "Wyoming's Community Choices Waiver offers eligible residents home health aide, homemaker and personal support services; non-medical home care in Wyoming has a median cost of {hr} per hour (CareScout 2025).",
  "/home-care/services/utah/": "Utah residents aged 65 or older who need nursing-facility-level care may get companion, chore and homemaker services through the state's Waiver for Individuals Age 65 or Older; CareScout 2025 puts Utah's median for non-medical home care at {hr} an hour.",
  "/home-care/services/kansas/": "Kansas home care includes personal care, adult day care and medication reminders through the KanCare Frail Elderly waiver for eligible residents aged 65 and older, and CareScout 2025 reports a statewide median of {hr} an hour for non-medical home care.",
  "/home-care/services/missouri/": "Missouri's Aged and Disabled Waiver covers homemaker and chore services as well as basic and advanced respite for eligible participants; skilled nursing at home costs a median {sk} per hour in Missouri (CareScout 2025).",
  "/home-care/services/north-dakota/": "North Dakota's Medicaid Waiver for Home and Community Based Services lists homemaker help, personal care and respite care for eligible residents; the statewide median cost of non-medical home care is {hr} an hour (CareScout 2025).",
  "/home-care/services/illinois/naperville/": "Naperville is part of the Chicago-Naperville-Elgin area, where CareScout 2025 reports medians of {hr} an hour for non-medical home care and {sk} an hour for skilled nursing; Illinois's Persons who are Elderly Waiver also provides eligible residents with in-home service and automated medication dispensers.",
  "/home-care/services/mississippi/": "Mississippi's Elderly and Disabled Waiver provides eligible participants with personal care, in-home respite and extended home health services; non-medical home care in Mississippi has a median cost of {hr} per hour (CareScout 2025).",
  "/home-care/services/washington/": "Washington's COPES Waiver can provide eligible residents with home delivered meals, environmental modifications and adult day health; for medical needs at home, skilled nursing in Washington has a median cost of {sk} an hour (CareScout 2025).",
  "/home-care/agencies/california/sacramento/": "Sacramento has {count} CMS-certified home health agencies, {nursing} of which offer nursing, and California's Multipurpose Senior Services Program Waiver provides care management and supplemental personal care to eligible adults aged 60 or older.",
  "/home-care/agencies/colorado/denver/": "Denver families needing medical care at home can compare {count} CMS-certified home health agencies, with skilled nursing at a Denver-area median of {sk} an hour (CareScout 2025); Colorado's Elderly, Blind, and Disabled Waiver also offers eligible residents respite and home modifications.",
  "/home-care/agencies/alabama/birmingham/": "Birmingham has {count} CMS-certified home health agencies listed on Care Compare, and Alabama's Elderly and Disabled Waiver offers another route for eligible residents, covering homemaker, personal care, skilled respite and adult companion services.",
  "/home-care/agencies/california/san-diego/": "Of the {count} CMS-certified home health agencies in San Diego, {five} have five-star quality ratings and {nursing} offer nursing; California's MSSP Waiver separately provides care management and supplemental homemaker services to eligible adults.",
  "/home-care/agencies/connecticut/hartford/": "Hartford has {count} CMS-certified home health agencies, all offering nursing, while Connecticut residents aged 65 and older who meet the criteria for the Connecticut Home Care Program for Elders can receive homemaker and companion services through that state program.",
  "/home-care/agencies/ohio/toledo/": "Toledo families needing nurses can compare {nursing} certified home health agencies that offer nursing, out of {count} in the city; Ohio's PASSPORT waiver, run by the Ohio Department of Aging, pays for personal care and home-delivered meals for eligible older residents.",
  "/home-care/agencies/alaska/anchorage/": "Anchorage has {count} CMS-certified home health agencies, and non-medical home care across Alaska has a median cost of {hr} an hour (CareScout 2025); Medicaid's Alaskans Living Independently Waiver covers host home care and respite for eligible residents.",
  "/home-care/agencies/michigan/": "Michigan has {count} CMS-certified home health agencies, {five} of them rated five stars; non-medical help such as coordinated caregiving and adult day health may be available through the MI Choice Waiver for eligible Michigan residents.",
  "/home-care/agencies/utah/": "Utah's {count} CMS-certified home health agencies include {nursing} that offer nursing, with skilled nursing at home costing a statewide median of {sk} an hour (CareScout 2025); eligible Utahans aged 65 or older may also receive chore and companion services through the state's senior Medicaid waiver.",
  "/home-care/agencies/indiana/": "Indiana residents can compare {count} CMS-certified home health agencies, {five} with five-star quality ratings, and those who qualify for the PathWays for Aging Waiver may receive attendant care or adult family care through Medicaid.",
  "/home-care/agencies/new-york/yonkers/": "Yonkers families can compare {count} CMS-certified home health agencies across New York, {five} with five-star quality ratings, while non-medical home care in the New York metro area costs a median {hr} an hour (CareScout 2025); for help with assistive technology, environmental modifications and transportation, eligible residents can turn to New York's Nursing Home Transition and Diversion Waiver.",
  "/home-care/agencies/california/escondido/": "Escondido has {count} CMS-certified home health agencies, {nursing} of which provide nursing, and skilled nursing in the San Diego metro area costs a median {sk} per hour (CareScout 2025); California's MSSP Waiver may cover care management for eligible adults aged 60 or older.",
  "/home-care/agencies/iowa/": "Iowa has {count} CMS-certified home health agencies offering medical home health, including {five} rated five stars, while Iowa's HCBS Elderly Waiver covers home health aide, homemaker and nursing care for eligible residents aged 65 or older.",
  "/home-care/cost/hawaii/honolulu/": "Non-medical home care in Urban Honolulu costs a median {hr} an hour, or {mo} a month for 44 hours a week (CareScout 2025); skilled nursing there is {sk} an hour, and Hawaii Medicaid delivers long-term services and supports through QUEST Integration.",
  "/home-care/cost/florida/": "Florida families paying {hr} an hour, the statewide median for non-medical home care, would spend {mo} monthly for 44 hours a week (CareScout 2025); Florida Medicaid's SMMC LTC program can cover home and community-based long-term care but has a waitlist.",
  "/home-care/cost/oregon/portland/": "Portland-area home care costs a median {hr} per hour, or {mo} a month for 44 hours weekly (CareScout 2025), against {ad} a month for adult day care; Oregon Medicaid's Aged and Physically Disabled Waiver serves eligible people who need a nursing facility level of care.",
  "/home-care/cost/kansas/wichita/": "In the Wichita area, 44 hours of weekly non-medical home care costs a median {mo} per month at {hr} an hour (CareScout 2025); financially eligible Kansas residents can apply through an Aging and Disability Resource Center for the Frail Elderly waiver, which covers personal care and adult day care.",
  "/home-care/cost/texas/san-antonio/": "San Antonio-area home care has a median cost of {hr} an hour and {mo} a month for 44 hours a week (CareScout 2025); Texans with full Medicaid eligibility can be placed on the STAR+PLUS HCBS interest list for personal assistance and home-delivered meals.",
  "/home-care/cost/wisconsin/": "Wisconsin's median non-medical home care rate is {hr} per hour, bringing 44 hours of weekly care to {mo} a month (CareScout 2025), while the Family Care Waiver covers adult day care, respite and assistive technology for eligible Medicaid members.",
  "/home-care/cost/kentucky/": "Kentucky residents pay a median {hr} an hour for non-medical home care, or {mo} monthly at 44 hours a week, compared with {sk} an hour for skilled nursing at home (CareScout 2025); the state's Home and Community Based Waiver covers attendant care for eligible people.",
  "/home-care/cost/california/long-beach/": "Long Beach families can use the Los Angeles metro median of {hr} an hour to budget for non-medical home care, or {mo} per month for 44 hours a week (CareScout 2025); eligible Californians aged 60 or older may receive care management through the MSSP Waiver.",
  "/home-care/cost/illinois/": "Home care in Illinois costs a median {mo} a month for 44 hours of non-medical help each week, compared with {ad} a month for adult day care (CareScout 2025); the hourly home care median is {hr}.",
  "/home-care/cost/texas/austin/": "Austin-area non-medical home care has a median rate of {hr} an hour, equivalent to {mo} a month for 44 hours weekly (CareScout 2025); Texas STAR+PLUS HCBS covers personal assistance, home-delivered meals and minor home modifications for eligible adults with full Medicaid.",
  "/home-care/cost/new-jersey/": "In New Jersey, non-medical home care costs a median {hr} per hour, or {mo} a month for 44 hours a week, and skilled nursing costs {sk} per hour (CareScout 2025); NJ FamilyCare's MLTSS program provides long-term care at home or in residential settings.",
  "/home-care/cost/new-mexico/albuquerque/": "Albuquerque families would pay a median {mo} monthly for 44 hours of non-medical home care each week at {hr} an hour (CareScout 2025); New Mexico Health Care Authority members may instead receive in-home supports through Turquoise Care's Community Benefit.",
  "/home-care/cost/arizona/tucson/": "Tucson-area non-medical home care costs a median {hr} an hour, or {mo} a month for 44 hours a week, while skilled nursing at home has a median of {sk} an hour (CareScout 2025); ALTCS covers home and community-based care for eligible Arizonans with age-related or physical disabilities.",
  "/home-care/cost/kentucky/louisville/": "Louisville-area home care costs a median {hr} per hour for non-medical help, totaling {mo} a month for 44 hours weekly (CareScout 2025); Kentucky's Home and Community Based Waiver may pay for attendant care and specialized respite for people who need nursing-facility-level care.",
  "/home-care/cost/iowa/": "Iowa families pay a median {hr} an hour for non-medical home care, or {mo} per month for 44 hours a week (CareScout 2025), whereas adult day care has a median monthly cost of {ad}; the HCBS Elderly Waiver also covers homemaker and home health aide services for eligible Iowans.",
  "/assisted-living/respite-care/idaho/boise/": "Respite care gives Boise caregivers a temporary break, and eligible Idaho residents can receive respite, adult day health or adult residential care through the Aged and Disabled Waiver.",
  "/assisted-living/respite-care/indiana/": "Indiana caregivers can take a break by using adult day care, which costs a median {ad} a month statewide (CareScout 2025); the PathWays for Aging Waiver also lists adult day service and adult family care for eligible participants.",
  "/assisted-living/respite-care/kentucky/louisville/": "Louisville caregivers can get temporary relief through respite care; Kentucky's Home and Community Based Waiver includes specialized respite and adult day health for eligible participants.",
  "/assisted-living/respite-care/michigan/grand-rapids/": "Grand Rapids caregivers can take time off while a senior receives temporary care, including respite or coordinated caregiving through Michigan's MI Choice Waiver for people who qualify.",
  "/assisted-living/respite-care/indiana/indianapolis/": "Indianapolis caregivers can use adult day care for a daytime break at a metro median of {ad} per month (CareScout 2025), and Indiana's PathWays for Aging Waiver also lists adult day service for eligible participants.",
  "/assisted-living/respite-care/ohio/columbus/": "Columbus caregivers can arrange temporary help through adult day programs, which have a local median cost of {ad} a month (CareScout 2025); Ohio's PASSPORT waiver also pays for in-home personal care for eligible older adults.",
  "/assisted-living/respite-care/north-carolina/raleigh/": "Raleigh caregivers can use respite care for a temporary break, with options including adult day health and CAP in-home aide services for eligible members of North Carolina's Community Alternatives Program for Disabled Adults.",
  "/assisted-living/respite-care/texas/dallas/": "Dallas caregivers can get short-term relief through respite care, which Texas STAR+PLUS HCBS covers for eligible adults; people join the program's interest list through Texas Health and Human Services or a STAR+PLUS health plan.",
  "/assisted-living/respite-care/tennessee/knoxville/": "Knoxville caregivers can take a temporary break while the senior attends adult day care, at a Knoxville-area median of {ad} a month (CareScout 2025); longer-term support at home or in the community is available to eligible adults through TennCare CHOICES.",
  "/assisted-living/respite-care/ohio/": "Ohio family caregivers can take a break with respite care; PASSPORT, run by the Ohio Department of Aging, pays for personal care and homemaker services for eligible older Ohioans, and adult day care in the state costs a median {ad} a month (CareScout 2025).",
  "/assisted-living/respite-care/arizona/scottsdale/": "Scottsdale caregivers can use Phoenix-area adult day care for daytime relief at a median {ad} per month (CareScout 2025), and eligible Arizonans who need nursing-facility-level care may receive community-based services through ALTCS.",
  "/assisted-living/respite-care/ohio/cleveland/": "Cleveland caregivers can take a break with respite care; PASSPORT covers home-delivered meals and homemaker services for eligible older Ohioans, and adult day care in the Cleveland area costs a median {ad} a month (CareScout 2025).",
  "/assisted-living/respite-care/texas/houston/": "Houston family caregivers can take a temporary break using respite care, and Houston-area adult day care costs a median {ad} a month (CareScout 2025); eligible Texans can also seek respite through STAR+PLUS HCBS."
};

function content(url, index) {
  const f = facts(url);
  const v = index % 3;
  const hr = usd(f.hourly), mo = usd(f.monthly), nat = usd(f.national.hourly);
  const loc = f.hub ? '' : (f.city ? f.city : f.state);
  const place = f.hub ? 'the United States' : f.place;
  let title, description, answer;
  const rows = [];
  const cites = [[careSource.url, 'CareScout 2025 Cost of Care Survey']];

  function addRow(label, value, area) {
    rows.push([label, value, area]);
  }
  function homeRow(label) {
    addRow(label || 'Non-medical home care', hr + '/hour; ' + mo + '/month (44 hrs/week)', f.area);
  }
  function skilledRow() {
    if (has(f.skilled)) addRow('Skilled nursing at home', usd(f.skilled) + '/hour', f.skilledArea);
  }
  function adultRow() {
    if (has(f.adultDay)) addRow('Adult day care', usd(f.adultDay) + '/month', f.adultDayArea);
  }

  let waiverText = '';
  function medicaidRow() {
    if (f.waiver) {
      rows.push(['Medicaid program', A(f.waiver.url, f.waiver.name), null, true]);
    } else {
      const m = f.office.medicaid;
      rows.push(['Medicaid office', A(m.website, m.agency), null, true]);
    }
  }

  if (f.type === 'services') {
    if (f.hub) {
      title = pickTitle(['In-Home Care Services & Personal Care Types (2026)'], url);
      answer = 'In-home care services help older adults remain at home by providing personal care, such as bathing and dressing, as well as companionship, meal preparation and light housekeeping. Skilled home health is different: licensed nurses and therapists provide medical care and therapy.';
      description = pickDescription(
        ['In-home care services and personal care services include bathing help, companionship and nursing. US median: ' + hr + '/hour (CareScout 2025).'],
        ['Compare by state.', 'Compare states.', 'Browse state guides.', 'See state guides.'], url);
    } else {
      const where = f.city ? f.short : f.state;
      title = pickTitle([
        'In-Home Care Services in ' + where + ' (2026): Costs',
        'In-Home Care Services in ' + where + ' (2026)',
        'In-Home Care Services in ' + loc + ' (2026)',
        'Home Care Services: ' + f.short + ' (2026)'
      ], url);
      const areaCost = f.useCity ? 'the ' + f.area : f.state;
      if (v === 0) {
        answer = 'In-home care services in ' + place + ' include help with bathing, dressing and mobility, plus companionship, meals and housekeeping. According to CareScout 2025, non-medical home care in ' + areaCost + ' costs a median ' + hr + ' per hour.';
      } else if (v === 1) {
        answer = 'Households in ' + place + ' can arrange in-home care for help with bathing, dressing and meals or for companionship, and skilled home health for nursing or therapy. The median cost of non-medical home care in ' + areaCost + ' is ' + hr + ' per hour (CareScout 2025).';
      } else {
        answer = 'In-home care services in ' + place + ' range from companion visits and help with daily tasks to skilled nursing and therapy ordered by a doctor. CareScout\'s 2025 survey puts the median cost of non-medical home care in ' + areaCost + ' at ' + hr + ' per hour.';
      }
      description = pickDescription([
        'In-home care services in ' + f.short + ': personal care, companionship and nursing. Median home care ' + hr + '/hr (CareScout 2025).',
        'In-home care services in ' + loc + ': personal care and nursing. Median cost ' + hr + '/hr (CareScout 2025).'
      ], ['Compare costs and ways to pay.', 'See 2026 options and payment help.', 'Explore costs, Medicaid and local help.', 'See how to choose care and get help paying.'], url);
    }
    homeRow();
    skilledRow();
    if (!f.hub) addRow('National home care median', nat + '/hour', 'United States');
    if (!f.hub) medicaidRow();
    cites.push([medicareHome, 'Medicare.gov home health services']);
  } else if (f.type === 'agencies') {
    let cms = null, count = 0, cmsPlace = '';
    if (!f.hub) {
      cms = readJSON('data/cms/hh-' + f.slug + '.json');
      if (f.city) {
        count = cms.agencies.filter(a => String(a.c || '').toLowerCase() === f.city.toLowerCase()).length;
        cmsPlace = f.city;
      }
      if (!f.city || count === 0) {
        count = cms.summary.count;
        cmsPlace = f.state;
      }
    }
    if (f.hub) {
      title = pickTitle(['Home Care Professionals: Choosing an Agency (2026)'], url);
      answer = 'Home care professionals work through different types of agencies. Medicare-certified home health agencies provide skilled nursing and therapy, while non-medical home care agencies help with personal care, meals and companionship. Check licensing and costs before choosing one.';
      description = pickDescription(["Home care professionals offer personal care, companionship or skilled nursing. Compare agencies by state."],
        ['US median: ' + hr + '/hr (CareScout 2025).', 'US median: ' + hr + '/hour (CareScout 2025).', 'The US median is ' + hr + '/hour (CareScout 2025).' ], url);
    } else {
      title = pickTitle([
        'Home Care Professionals & Agencies in ' + f.short + ' (2026)',
        'Home Care Professionals & Agencies: ' + loc + ' 2026',
        'Home Care Professionals: ' + f.short + ' (2026)'
      ], url);
      const agencyWord = count === 1 ? 'certified home health agency' : 'certified home health agencies';
      if (v === 0) {
        answer = 'Home care professionals in ' + place + ' work for agencies that provide personal care, homemaking or skilled health care. CMS Care Compare lists ' + num(count) + ' ' + agencyWord + ' in ' + cmsPlace + '; this count covers medical home health, not every non-medical caregiver.';
      } else if (v === 1) {
        answer = 'To choose among home care professionals and agencies in ' + place + ', first decide whether you need daily personal care or skilled medical care. The CMS Care Compare directory lists ' + num(count) + ' ' + agencyWord + ' in ' + cmsPlace + '.';
      } else {
        answer = 'Home care agencies in ' + place + ' send professionals to help with bathing, meals, companionship or medical needs. For skilled care, CMS Care Compare lists ' + num(count) + ' ' + agencyWord + ' in ' + cmsPlace + '. Ask each agency about its state license and written rates.';
      }
      description = pickDescription([
        'Compare home care professionals and agencies in ' + f.short + '. CMS lists ' + num(count) + ' ' + agencyWord + ' in ' + cmsPlace + '.',
        'Home care professionals in ' + f.short + ': compare home care agencies and costs. CMS lists ' + num(count) + ' ' + agencyWord + ' in ' + cmsPlace + '.',
        'Home care professionals in ' + loc + ': compare agencies. CMS lists ' + num(count) + ' ' + agencyWord + ' in ' + cmsPlace + '.',
        'Home care professionals in ' + f.short + ': compare agencies and home care costs (' + hr + '/hr median, CareScout 2025).',
        'Home care professionals in ' + loc + ': compare agencies and costs. Home care median ' + hr + '/hr (CareScout 2025).'
      ], ['', 'See costs.', 'Check costs and coverage.', 'See costs and what to ask before hiring.', 'Learn how to compare providers in 2026.', 'Find out what to ask agencies before hiring.'], url);
      rows.push(['CMS-certified home health agencies in ' + cmsPlace, A(careCompare, num(count) + ' on Medicare Care Compare'), null, true]);
      cites.push([careCompare, 'Medicare Care Compare (CMS data released ' + dateLabel(cms.released) + ')']);
    }
    homeRow();
    skilledRow();
    if (!f.hub) medicaidRow();
    cites.push([medicareHome, 'Medicare.gov home health services']);
    if (f.hub) cites.push([careCompare, 'Medicare Care Compare']);
  } else if (f.type === 'cost') {
    // Cost pages already prepared for 2027 keep that year; the underlying survey remains labeled 2025.
    const year = url ? currentCostYear(url) : '2026';
    if (f.hub) {
      title = pickTitle(['Home Care Cost per Hour: ' + hr + '/hr US Median (CareScout 2025)', 'In-Home Care Cost: ' + hr + '/hr US Median (CareScout 2025)'], url);
      answer = 'The national median cost of non-medical in-home care is ' + hr + ' per hour, or ' + mo + ' per month for 44 hours a week, according to CareScout\'s 2025 Cost of Care Survey.';
    } else {
      title = pickTitle([
        'In-Home Care Cost in ' + f.short + ': ' + hr + '/hr (CareScout 2025)',
        'Home Care Cost in ' + f.short + ': ' + hr + '/hr (CareScout 2025)',
        'Home Care Cost: ' + loc + ' ' + hr + '/hr (CareScout 2025)'
      ], url);
      const basis = f.useCity ? 'the ' + f.area : f.state;
      if (v === 0) answer = 'Non-medical in-home care in ' + basis + ' costs a median ' + hr + ' per hour, or ' + mo + ' per month for 44 hours a week, according to CareScout 2025.' + (f.city ? ' Use this benchmark to plan for care in ' + f.city + '.' : '');
      else if (v === 1) answer = 'Families in ' + place + ' can budget around a median of ' + hr + ' per hour for non-medical home care in ' + basis + '. At 44 hours a week, that is ' + mo + ' per month (CareScout 2025).';
      else answer = "In-home care cost in " + place + ": according to CareScout 2025, non-medical home care in " + basis + " has a median of " + hr + " per hour. For 44 hours a week, the monthly median is " + mo + ".";
    }
    const descPlace = f.hub ? 'in the US' : 'in ' + f.short;
    description = pickDescription([
      'In-home care cost ' + descPlace + ': median ' + hr + '/hour or ' + mo + '/month for 44 hours a week (CareScout 2025).',
      'In-home care cost in ' + loc + ': median ' + hr + '/hour, ' + mo + '/month for 44 hours weekly (CareScout 2025).'
    ], ['See ways to pay.', 'Compare care options and ways to pay.', 'See Medicare, Medicaid and payment options.', 'Compare costs and find help paying for care.'], url);
    homeRow();
    skilledRow();
    adultRow();
    addRow('National home care median', nat + '/hour; ' + usd(f.national.monthly) + '/month', 'United States');
    if (f.hub) rows.pop();
    if (!f.hub) medicaidRow();
    cites.push([medicareHome, 'Medicare.gov home health services']);
  } else if (f.type === 'respite') {
    if (f.hub) {
      title = pickTitle(['Respite Care 2026: What It Is, Costs & How to Pay'], url);
      answer = 'Respite care is temporary care for an older adult that gives the regular family caregiver a break. It can take place at home, at an adult day program, or during a short stay in a care facility.';
      description = pickDescription(['Respite care gives family caregivers a temporary break through in-home help, adult day programs or short facility stays.'],
        ['Compare 2026 options and payment help.', 'See costs and how to find respite by state.'], url);
    } else {
      title = pickTitle([
        'Respite Care in ' + f.place + ': 2026 Costs & Options',
        'Respite Care in ' + f.short + ': 2026 Costs & Options',
        'Respite Care in ' + f.short + ': 2026 Options'
      ], url);
      if (v === 0) answer = 'Respite care in ' + place + ' gives family caregivers a temporary break while someone else cares for their loved one. Options include a caregiver coming to the home, daytime programs and short stays in a facility.';
      else if (v === 1) answer = 'If you need a break from caregiving in ' + place + ', respite care provides short-term help at home, at an adult day program or during a residential stay.';
      else answer = "In " + place + ", family caregivers can arrange respite care so a senior receives short-term care at home, through an adult day program or during a facility stay.";
      answer += ' As a cost benchmark, non-medical in-home care in ' + (f.useCity ? 'the ' + f.area : f.state) + ' has a median cost of ' + hr + ' per hour (CareScout 2025).';
      description = pickDescription([
        'Respite care in ' + f.short + ': compare in-home, adult day and facility options. In-home care benchmark ' + hr + '/hr (CareScout 2025).',
        'Respite care in ' + loc + ': compare in-home, adult day and facility options. Home care benchmark ' + hr + '/hr (CareScout 2025).',
        'Respite care in ' + loc + ': in-home and adult day options. Home care benchmark ' + hr + '/hr (CareScout 2025).'
      ], ['Find help paying.', 'See 2026 costs and payment help.', 'Learn how caregivers can get help paying.', 'See how to find care and help paying.'], url);
    }
    homeRow('In-home care benchmark');
    adultRow();
    if (!f.hub) {
      medicaidRow();
      if (f.waiver && /\brespite\b/i.test(f.waiver.fact || '')) {
        waiverText = A(f.waiver.url, f.waiver.name) + ' lists respite among its services for people who meet the program\'s eligibility rules.';
      }
    } else {
      rows.push(['Caregiver support', A(aclCaregivers, 'National Family Caregiver Support Program'), null, true]);
      rows.push(['Veterans', A(vaRespite, 'VA respite care'), null, true]);
    }
    cites.push([aclCaregivers, 'ACL National Family Caregiver Support Program']);
    if (!f.hub) cites.push([vaRespite, 'VA respite care']);
  } else {
    throw new Error('Unsupported type ' + url);
  }

  if (LOCAL_ANSWERS[url]) {
    const values = { hr, mo, sk: has(f.skilled) ? usd(f.skilled) : null, ad: has(f.adultDay) ? usd(f.adultDay) : null };
    if (f.type === 'agencies') {
      const cms = readJSON('data/cms/hh-' + f.slug + '.json');
      let list = f.city ? cms.agencies.filter(a => String(a.c || '').toLowerCase() === f.city.toLowerCase()) : [];
      if (!list.length) list = cms.agencies;
      values.count = num(list.length);
      values.five = num(list.filter(a => a.q === 5).length);
      values.nursing = num(list.filter(a => a.nu === 1).length);
      if (url === '/home-care/agencies/connecticut/hartford/' && !list.every(a => a.nu === 1)) throw new Error(url + ': Hartford nursing data changed');
    }
    const direct = LOCAL_ANSWERS[url].replace(/\{(\w+)\}/g, (_, key) => {
      if (values[key] === undefined || values[key] === null) throw new Error(url + ': missing value ' + key);
      return values[key];
    });
    const benchmark = f.type === 'respite' ? ' As a cost benchmark, non-medical in-home care in ' + (f.useCity ? 'the ' + f.area : f.state) + ' has a median cost of ' + hr + ' per hour (CareScout 2025).' : '';
    answer = direct + benchmark;
    if (f.type === 'respite') waiverText = '';
  }

  // Show the geographic basis only where rows differ, keeping the snippet compact.
  const areas = new Set(rows.filter(r => !r[3] && r[2]).map(r => r[2]));
  const cell = 'padding:0.4rem 0.6rem;border-bottom:1px solid rgba(128,128,128,0.35);text-align:left;vertical-align:top;white-space:normal;text-transform:none;letter-spacing:normal;overflow-wrap:anywhere;';
  let table = '<div style="overflow-x:auto;"><table class="data-table" style="width:100%;border-collapse:collapse;table-layout:fixed;font-size:0.92rem;">';
  table += '<caption style="text-align:left;font-weight:700;padding:0 0 0.4rem;">' + esc(f.hub ? 'Quick facts: United States' : 'Quick facts: ' + f.place) + '</caption>';
  table += '<tbody>' + rows.map(r => {
    const showArea = !r[3] && (r[2] !== f.area);
    const val = r[3] ? r[1] : esc(r[1]) + (showArea ? ' <span style="font-size:0.86rem;">(' + esc(r[2]) + ')</span>' : '');
    return '<tr><th scope="row" style="' + cell + 'font-weight:600;">' + esc(r[0]) + '</th><td style="' + cell + '">' + val + '</td></tr>';
  }).join('') + '</tbody></table></div>';

  let link = '';
  if (!f.hub) {
    const hub = '/' + url.split('/').filter(Boolean).slice(0, 2).join('/') + '/';
    const labels = {
      services: 'National in-home care guide',
      agencies: 'National guide to care agencies',
      cost: 'Compare in-home care costs by state',
      respite: 'National respite care guide'
    };
    link = '<p style="margin:0.5rem 0 0;font-size:0.92rem;"><a href="' + hub + '">' + labels[f.type] + '</a></p>';
  }
  let note = '<p style="margin:0.6rem 0 0;font-size:0.86rem;">Cost figures: ' + esc(costBasis(f)) + ' unless marked otherwise. Sources: ' +
    cites.map(c => A(c[0], c[1])).join('; ') + '.</p>';
  if (!f.hub || f.type !== 'respite') {
    const geography = f.hub ? 'United States' : f.area;
    const localCites = cites.map(c => {
      if (c[0] === careCompare && !f.hub) {
        const released = readJSON('data/cms/hh-' + f.slug + '.json').released;
        return A(c[0], 'Medicare Care Compare, released ' + released);
      }
      return A(c[0], c[1]);
    });
    note = '<div style="margin:0.6rem 0 0;font-size:0.86rem;"><p style="margin:0;">Cost medians: ' + esc(geography) + '.</p>' +
      '<p style="margin:0.4rem 0 0;">Sources:</p><ul style="margin:0;padding-left:1.2rem;">' +
      localCites.map(c => '<li>' + c + '</li>').join('') + '</ul></div>';
  }
  // On national pages the same median is labeled national everywhere.
  const html = '<!-- pr3-ctr-start --><p class="engine-intro" style="font-size:1.02rem;line-height:1.6;margin:0.5rem 0 0.85rem;">' + esc(answer) + '</p>' +
    '<div class="pr3-quick-facts" style="border:1px solid rgba(128,128,128,0.45);border-radius:0.75rem;padding:0.75rem 0.9rem;margin:0 0 1.25rem;">' +
    table + (waiverText ? '<p style="margin:0.5rem 0 0;font-size:0.92rem;">' + waiverText + '</p>' : '') + note + link + '</div><!-- pr3-ctr-end -->';
  return { title, description, html };
}

let currentHTML = '';
function currentCostYear(url) {
  const h1 = (/<h1\b[^>]*>([\s\S]*?)<\/h1>/i.exec(currentHTML) || [])[1] || '';
  const title = (/<title[^>]*>([\s\S]*?)<\/title>/i.exec(currentHTML) || [])[1] || '';
  const y = /\b(202[67])\b/.exec(title) || /\b(202[67])\b/.exec(h1);
  if (!y && /CareScout 2025/.test(title + ' ' + h1)) return '2025';
  if (!y) throw new Error(url + ': no guide year found');
  return y[1];
}

function transform(html, url, index) {
  if (html.includes('<!-- pr3-ctr-start -->')) return html;
  currentHTML = html;
  const c = content(url, index);
  const tm = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html);
  const dm = /<meta\s+name="description"\s+content="([^"]*)"[^>]*>/i.exec(html);
  if (!tm || !dm) throw new Error(url + ': missing title or description');
  const oldTitle = decode(tm[1]).trim();
  const oldDesc = decode(dm[1]).trim();

  let out = html.replace(tm[0], () => '<title>' + esc(c.title).replace(/&quot;/g, '"') + '</title>');
  out = out.replace(/<meta\b[^>]*>/gi, tag => {
    const key = (/(?:name|property)="([^"]+)"/i.exec(tag) || [])[1];
    if (key === 'description' || key === 'og:description' || key === 'twitter:description')
      return tag.replace(/content="[^"]*"/i, () => 'content="' + esc(c.description) + '"');
    if (key === 'og:title' || key === 'twitter:title')
      return tag.replace(/content="[^"]*"/i, () => 'content="' + esc(c.title) + '"');
    return tag;
  });

  out = out.replace(/(<script\b[^>]*type=["']application\/ld\+json["'][^>]*>)([\s\S]*?)(<\/script>)/gi, (all, open, body, close) => {
    const data = JSON.parse(body);
    let changed = false;
    function walk(x) {
      if (Array.isArray(x)) { x.forEach(walk); return; }
      if (!x || typeof x !== 'object') return;
      const types = [].concat(x['@type'] || []);
      if (types.some(t => ['Article', 'WebPage', 'CollectionPage', 'MedicalWebPage', 'BlogPosting'].includes(t))) {
        if (typeof x.headline === 'string' && decode(x.headline).trim() === oldTitle) { x.headline = c.title; changed = true; }
        if (typeof x.name === 'string' && decode(x.name).trim() === oldTitle) { x.name = c.title; changed = true; }
        if (typeof x.description === 'string' && decode(x.description).trim() === oldDesc) { x.description = c.description; changed = true; }
      }
      Object.values(x).forEach(walk);
    }
    walk(data);
    return changed ? open + JSON.stringify(data, null, body.includes('\n') ? 2 : 0).replace(/</g, '\\u003c') + close : all;
  });

  const h1End = out.indexOf('</h1>');
  if (h1End < 0) throw new Error(url + ': missing h1');
  const before = out.slice(0, h1End + 5);
  let after = out.slice(h1End + 5);
  const parts = url.split('/').filter(Boolean);

  if (parts.length === 2) {
    // Keep every original hub section and add the new answer above it.
    const byline = /^(\s*<p class="page-byline"[\s\S]*?<\/p>)/.exec(after);
    if (!byline) throw new Error(url + ': missing hub byline');
    after = byline[1] + '\n    ' + c.html + after.slice(byline[1].length);
  } else if (parts[1] === 'cost') {
    const intro = /<div class="intro-text">\s*<p>[\s\S]*?<\/p>\s*<\/div>/.exec(after);
    if (!intro) throw new Error(url + ': unexpected cost introduction');
    const original = /<p>([\s\S]*?)<\/p>/.exec(intro[0])[1];
    // Remove only the generic closing sentence; preserve cost facts and Medicaid explanations verbatim.
    const retained = original
      .replace(/\s+Below are skilled nursing and adult day costs for comparison\.\s*$/, '')
      .replace(/\s+Below you'll find home care, skilled nursing and adult day costs and how .+? residents use Medicaid waivers, VA benefits, and long-term care insurance to pay\.\s*$/, '')
      .trim();
    const restored = retained ? '<p class="pr3-retained-intro">' + retained + '</p>' : '';
    after = after.replace(intro[0], () => '<div class="intro-text">' + c.html + restored + '</div>');
  } else {
    const intro = /<p class="engine-intro">[\s\S]*?<\/p>/.exec(after);
    if (!intro) throw new Error(url + ': missing introduction');
    after = after.slice(0, intro.index) + c.html + after.slice(intro.index + intro[0].length);
  }
  return before + after;
}

let count = 0;
targets.forEach((url, index) => {
  if (!/^\/(?:home-care\/(?:services|agencies|cost)|assisted-living\/respite-care)\//.test(url)) throw new Error('Out-of-scope target ' + url);
  const file = path.join(ROOT, url.slice(1), 'index.html');
  if (!fs.existsSync(file)) throw new Error('Missing target page ' + url);
  const html = fs.readFileSync(file, 'utf8');
  const out = transform(html, url, index);
  if (out !== html) { fs.writeFileSync(file, out); count++; }
});
console.log('[pr3-homecare-ctr] updated ' + count + ' of ' + targets.length + ' pages');
