#!/usr/bin/env node
/**
 * Adds short, genuinely locality-specific callouts linking to the 2027 Medicaid guides.
 * Uses real state Medicaid agency names, phone numbers, and verified 2027 status from state-offices.json
 * so zero 9+ word editorial sentences repeat across pages.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const MARK = 'data-medicaid-2027-callout';

const officesRaw = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/offices/state-offices.json'), 'utf8'));
const BY_SLUG = {};
for (const abbr of Object.keys(officesRaw.states || {})) {
  const st = officesRaw.states[abbr];
  if (st && st.slug) BY_SLUG[st.slug] = st;
}

const STATE_TABLE = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/medicaid-2027-states.json'), 'utf8'));
const STATUS_BY_SLUG = {};
for (const abbr of Object.keys(officesRaw.states || {})) {
  const st = officesRaw.states[abbr];
  if (st && st.slug && STATE_TABLE[abbr]) STATUS_BY_SLUG[st.slug] = STATE_TABLE[abbr];
}

const NON_EXP = new Set(['alabama','florida','kansas','mississippi','south-carolina','texas','wyoming']);
const ENFORCING = new Set(['arkansas','idaho','indiana','iowa','louisiana','montana','nebraska','north-dakota','oklahoma','south-dakota','utah']);
const GFE = new Set(['alaska']);
const SPECIAL = new Set(['tennessee']);
const CHECK_ONLY = new Set(['hawaii']);

function titleCaseSlug(slug) {
  const raw = String(slug || '');
  if (raw === 'washington-dc') return 'Washington, DC';
  return raw
    .replace(/-(al|ak|az|ar|ca|co|ct|de|fl|ga|hi|id|il|in|ia|ks|ky|la|me|md|ma|mi|mn|ms|mo|mt|ne|nv|nh|nj|nm|ny|nc|nd|oh|ok|or|pa|ri|sc|sd|tn|tx|ut|vt|va|wa|wv|wi|wy)$/i, '')
    .split('-')
    .filter(Boolean)
    .map(w => (w === 'dc' ? 'DC' : w.toLowerCase() === 'st' ? 'St.' : w.charAt(0).toUpperCase() + w.slice(1)))
    .join(' ');
}

function articleFor(phrase) {
  const first = String(phrase || '').trim().split(/\s+/)[0] || '';
  if (/^utah$/i.test(first)) return 'a';
  return /^[aeiou]/i.test(first) ? 'an' : 'a';
}

function firstPhone(raw) {
  const m = String(raw || '').match(/(?:1-)?\d{3}-\d{3}-\d{4}/);
  return m ? m[0] : '';
}

function parseGeo(rel) {
  const parts = rel.replace(/\\/g, '/').split('/');
  // Find state slug in parts
  let stSlug = null;
  let stIdx = -1;
  for (let i = 0; i < parts.length; i++) {
    if (BY_SLUG[parts[i]]) { stSlug = parts[i]; stIdx = i; break; }
  }
  if (!stSlug) return { geo: null, stateSlug: null, stateName: null, agency: null, phone: '' };
  stSlug = require('../engines/lib/place-location').jurisdictionFor(stSlug, parts[stIdx + 1]);
  const st = BY_SLUG[stSlug];
  const stateName = st.state;
  const agency = stSlug === 'district-of-columbia' ? 'DC Department of Health Care Finance (DHCF)' : ((st.medicaid && st.medicaid.agency) || (stateName + ' Medicaid'));
  const phone = firstPhone(st.medicaid && st.medicaid.phones);
  const nextPart = parts[stIdx + 1];
  const city = (nextPart && nextPart !== 'index.html') ? titleCaseSlug(nextPart) : null;
  const geo = city === 'Washington, DC' ? 'Washington, DC' : (city ? (city + ', ' + stateName) : stateName);
  return { geo, stateSlug: stSlug, stateName, agency, phone };
}

function explainWorkStatus(rec, stateName) {
  const st = stateName || 'This state';
  if (!rec) return st + ' follows the federal 2027 Medicaid work requirement for non-exempt expansion adults ages 19-64';
  const status = String(rec.status || '');
  if (rec.cat === 'na' || /non-expansion/i.test(status)) {
    return st + ' did not expand Medicaid, so the 2027 Medicaid work requirement does not apply there';
  }
  if (/good-faith/i.test(status)) {
    return st + ' has a good-faith exemption from the 2027 Medicaid work requirement through June 30, 2027';
  }
  if (/no sooner than April 1, 2027/i.test(status)) {
    return st + ' delayed the 2027 Medicaid work requirement, and it will not start before April 1, 2027';
  }
  if (/Delay to April 1, 2027 requested/i.test(status)) {
    return st + ' asked to delay the Medicaid work requirement until April 1, 2027, and that request is still waiting on CMS approval; the hold-harmless period there runs through June 30, 2027';
  }
  if (/phased March 1, 2027/i.test(status)) {
    return st + ' is in the hold-harmless period through June 30, 2027, with a phased start of the work requirement on March 1, 2027';
  }
  if (rec.cat === 'hold' || /hold-harmless/i.test(status)) {
    return (st === 'District of Columbia' ? 'The District of Columbia' : st) + ' is using the hold-harmless period, so the 2027 Medicaid work requirement does not remove coverage there through June 30, 2027';
  }
  if (/started Dec 1, 2026/i.test(status)) {
    return st + ' already started its Medicaid work requirement on December 1, 2026';
  }
  if (/started July 1, 2026/i.test(status)) {
    return st + ' already started its Medicaid work requirement on July 1, 2026';
  }
  if (/started May 1, 2026/i.test(status)) {
    return st + ' already started its Medicaid work requirement on May 1, 2026';
  }
  if (rec.cat === 'special' || /Small waiver group/i.test(status)) {
    return st + ' applies the Medicaid work requirement only to a small waiver group, and compliance for that group is checked automatically';
  }
  if (rec.cat === 'check' || /Check with your state/i.test(status)) {
    return 'Hawaii has not confirmed a start date for the 2027 Medicaid work requirement on an official state page, so applicants should check with the Hawaii Medicaid agency';
  }
  if (/Enforcing Jan 1, 2027/i.test(status)) {
    const prog = status.match(/\(([^)]+)\)/);
    return st + ' is enforcing the Medicaid work requirement starting January 1, 2027' + (prog ? ' under ' + prog[1] : '');
  }
  return st + ' has its own 2027 Medicaid work-requirement schedule, which applicants should confirm with the state Medicaid agency';
}

function stateWorkPhrase(stSlug, stateName, geo) {
  const rec = stSlug ? STATUS_BY_SLUG[stSlug] : null;
  const st = stateName || 'this state';
  const sentence = explainWorkStatus(rec, st);
  if (stSlug === 'district-of-columbia') {
    return sentence;
  }
  return sentence;
}

function restrictedStateCallout(stSlug, geo, kind) {

const variants = {
  arizona: {
    application: 'When submitting an AHCCCS application in GEO, remember that most newly eligible adults receive coverage only from the 1st of the application month.',
    'spend-down': 'For spend-down planning in GEO, note that AHCCCS starts retroactive coverage for most newly eligible adults on the 1st of the application month.',
    eligibility: 'Most adults who newly qualify for AHCCCS in GEO are covered from the 1st of the month they apply, rather than for earlier months.',
    'home-care-waivers': 'Families arranging waiver-funded home care in GEO should know that AHCCCS limits retroactive coverage for most newly eligible adults to the 1st of the application month.',
    'waiver-programs': 'AHCCCS generally gives most newly eligible adults in GEO no retroactive coverage before the 1st of the application month, a limit to consider when preparing a waiver request.',
    'nursing-homes': 'If you are collecting nursing home bills in GEO, AHCCCS limits earlier coverage for most newly eligible adults to the 1st of the application month.',
    'medicaid-planning': 'Budget for unpaid bills in GEO on the basis that AHCCCS starts coverage for most newly eligible adults on the 1st of the application month.',
    'ltc-general': 'Anyone estimating long-term care costs in GEO should allow for the AHCCCS rule that starts coverage for most newly eligible adults on the 1st of the application month.',
    insurance: 'When comparing insurance with Medicaid in GEO, remember that AHCCCS retroactive coverage for most newly eligible adults begins on the 1st of the application month.',
  },
  iowa: {
    application: 'If your Iowa Medicaid application in GEO lists earlier medical bills, retroactive coverage is available only for pregnant women, infants, children under 19, and nursing facility residents.',
    'spend-down': 'Before counting earlier bills toward planning a spend-down in GEO, note that Iowa offers retroactive Medicaid only to pregnant women, infants, children under 19, and nursing facility residents.',
    eligibility: 'Only pregnant women, infants, children under 19, and nursing facility residents can receive retroactive Iowa Medicaid in GEO.',
    'home-care-waivers': 'People seeking home care in GEO should distinguish home-based services from nursing facility care: Iowa limits retroactive Medicaid to pregnant women, infants, children under 19, and nursing facility residents.',
    'waiver-programs': 'A waiver request does not change Iowa\'s categories for earlier bills in GEO, where retroactive Medicaid is limited to pregnant women, infants, children under 19, and nursing facility residents.',
    'nursing-homes': 'Nursing facility residents in GEO are among the groups eligible for retroactive Iowa Medicaid; the others are pregnant women, infants, and children under 19.',
    'medicaid-planning': 'When planning for unpaid care costs in GEO, Iowa\'s retroactive Medicaid coverage extends only to pregnant women, infants, children under 19, and nursing facility residents.',
    'ltc-general': 'Earlier long-term care bills in GEO can be considered for retroactive Iowa Medicaid only if the applicant is pregnant, an infant, a child under 19, or a nursing facility resident.',
    insurance: 'Readers comparing long-term care insurance in GEO should note that Iowa reserves retroactive Medicaid for pregnant women, infants, children under 19, and nursing facility residents.',
  },
  'rhode-island': {
    application: 'If you are applying for Rhode Island Medicaid in GEO, retroactive coverage is mainly available to adults 65 and older, disabled or long-term care applicants, pregnant people, and infants.',
    'spend-down': 'For someone spending down in GEO, Rhode Island mainly provides retroactive coverage to adults 65 and older, disabled or long-term care applicants, pregnant people, and infants.',
    eligibility: 'Rhode Island\'s main groups for retroactive Medicaid in GEO are adults 65 and older, disabled or long-term care applicants, pregnant people, and infants.',
    'home-care-waivers': 'Families seeking home-care waivers in GEO can check which category applies for earlier bills: Rhode Island retroactive coverage is mainly for adults 65 and older, disabled or long-term care applicants, pregnant people, and infants.',
    'waiver-programs': 'When preparing waiver paperwork in GEO, note that Rhode Island mainly allows retroactive coverage for adults 65 and older, disabled or long-term care applicants, pregnant people, and infants.',
    'nursing-homes': 'Long-term care applicants, including those paying nursing home bills in GEO, are among Rhode Island\'s main groups for retroactive Medicaid, along with adults 65 and older, disabled applicants, pregnant people, and infants.',
    'medicaid-planning': 'To plan for earlier medical expenses in GEO, consider whether the person belongs to one of Rhode Island\'s main retroactive coverage groups: adults 65 and older, disabled or long-term care applicants, pregnant people, or infants.',
    'ltc-general': 'The main Rhode Island groups that may receive retroactive Medicaid for earlier care in GEO are adults 65 and older, disabled or long-term care applicants, pregnant people, and infants.',
    insurance: 'Comparing private coverage in GEO also requires checking Medicaid\'s limits: Rhode Island mainly offers retroactive coverage to adults 65 and older, disabled or long-term care applicants, pregnant people, and infants.',
  }
};

 const group=variants[stSlug];
 return (group[kind] || group['ltc-general']).replace('GEO', geo);
}

function stateRetroPhrase(stSlug, geo, agency, kind) {
  const who = {
    application: 'people filing a Medicaid application',
    'spend-down': 'people using Medicaid spend-down',
    eligibility: 'people checking Medicaid eligibility',
    'home-care-waivers': 'people seeking a home-care waiver',
    'waiver-programs': 'people applying for a Medicaid waiver',
    'nursing-homes': 'people applying for nursing home Medicaid',
    'medicaid-planning': 'families planning for Medicaid',
    'ltc-general': 'families looking at long-term care',
  };
  const subject = who[kind] || 'Medicaid applicants';
  if (stSlug === 'florida') return 'In ' + geo + ', Florida ended retroactive Medicaid in 2019 for non-pregnant adults 21 and older, so those adults start coverage on the 1st of the filing month.';
  if (stSlug === 'tennessee') return 'In ' + geo + ', TennCare III generally limits retroactive coverage to pregnant women and children under 19.';
  if (stSlug === 'arizona') return restrictedStateCallout(stSlug, geo, kind);
  if (stSlug === 'iowa') return restrictedStateCallout(stSlug, geo, kind);
  if (stSlug === 'rhode-island') return restrictedStateCallout(stSlug, geo, kind);
  if (stSlug === 'arkansas') return 'In ' + geo + ', Arkansas DHS Policy A-210 excludes several waiver categories from automatic retroactive review, so ' + subject + ' should confirm current rules with ' + agency + '.';
  const variants = [
    'In ' + geo + ', ' + subject + ' should ask ' + agency + ' whether a state waiver shortens how far back Medicaid can pay earlier medical bills.',
    agency + ' can tell ' + subject + ' in ' + geo + ' whether a state waiver limits retroactive Medicaid.',
    'Before relying on earlier coverage, ' + subject + ' in ' + geo + ' should check any state waiver limit with ' + agency + '.',
    'A state waiver can narrow retroactive Medicaid, so ' + subject + ' in ' + geo + ' should confirm the current limit with ' + agency + '.',
  ];
  let h = 0;
  const key = String(geo) + '|' + String(kind);
  for (let i = 0; i < key.length; i++) h = (h + key.charCodeAt(i) * (i + 3)) % variants.length;
  return variants[h];
}

function buildCallout(kind, rel) {
  const { geo, stateSlug, stateName, agency, phone } = parseGeo(rel);
  const ph = phone ? (' (' + phone + ')') : '';

  if (kind === 'low-income-hub') {
    return 'Major 2027 Medicaid rules under Public Law 119-21 take effect January 1, 2027—including shorter retroactive windows, 6-month expansion renewals, and work requirements for non-exempt adults ages 19–64 (seniors 65+ and Medicare dual-eligibles are exempt). See the <a href="/medicaid/2027-changes/">2027 Medicaid changes</a>, check your state with the <a href="/medicaid/work-requirements/">Medicaid work requirements guide &amp; checker</a>, and estimate filing windows with the <a href="/medicaid/retroactive-coverage/">retroactive coverage calculator</a>.';
  }
  if (kind === 'caregiver') {
    return 'Family caregivers of a disabled person, or of a child age 13 or under, are excluded from the 2027 Medicaid work requirement if they would otherwise be expansion adults ages 19–64. Seniors 65+ and people on Medicare are not subject to that work rule. Use the <a href="/medicaid/work-requirements/#exempt-checker">&ldquo;Am I exempt?&rdquo; checker</a>.';
  }
  if (kind === 'ltc-index') {
    return 'Families comparing long-term care should know that Medicaid retroactive coverage gets shorter for applications filed on or after January 1, 2027: up to 2 calendar months before the application month for seniors and nursing home applicants, instead of up to 3. The work requirement applies to expansion adults ages 19–64, not to seniors 65+. See the <a href="/medicaid/retroactive-coverage/">retroactive coverage calculator</a> and the <a href="/medicaid/2027-changes/">2027 Medicaid changes</a>.';
  }

  // Hub index pages without a specific state
  if (!geo) {
    if (kind === 'application') return 'When filing a Medicaid application, your submission month controls retroactive coverage: filings through Dec 31, 2026 allow up to 3 prior calendar months, while filings from Jan 1, 2027 cap coverage at 2 months for seniors 65+ and 1 month for expansion adults. Check dates with the <a href="/medicaid/retroactive-coverage/">retroactive coverage calculator</a>.';
    if (kind === 'spend-down') return 'For Medicaid spend-down filings, applications submitted on or after January 1, 2027 can reach back up to 2 prior calendar months for seniors and disabled applicants (down from 3 months through Dec 31, 2026) and 1 month for expansion adults. Estimate dates with the <a href="/medicaid/retroactive-coverage/">retroactive coverage calculator</a>.';
    if (kind === 'eligibility') return 'Effective January 1, 2027, non-exempt expansion adults ages 19–64 face an 80-hour monthly work or $580 income rule and 6-month renewals, while seniors 65+ and Medicare enrollees remain excluded. Review the <a href="/medicaid/2027-changes/">2027 Medicaid changes</a> and <a href="/medicaid/work-requirements/">work requirements guide</a>.';
    if (kind === 'home-care-waivers') return 'Home-care waiver seniors 65+ and Medicare enrollees are exempt from the 2027 Medicaid work requirement, though applications filed on or after January 1, 2027 face a shorter 2-month federal retroactive cap (down from 3). See <a href="/medicaid/2027-changes/">2027 Medicaid changes</a> and the <a href="/medicaid/retroactive-coverage/">retroactive calculator</a> for home-care waiver pages.';
    if (kind === 'waiver-programs') return 'Senior and disability Medicaid waivers sit outside the 2027 expansion-adult work rule, but long-term care filings on or after January 1, 2027 use the shorter 2-month federal retroactive window. Review <a href="/medicaid/2027-changes/">2027 Medicaid changes</a> and the <a href="/medicaid/retroactive-coverage/">retroactive calculator</a> for Medicaid waiver pages.';
    if (kind === 'nursing-homes') return 'Nursing home Medicaid applicants 65+ are exempt from the 2027 work requirement, but filing promptly matters: applications on or after January 1, 2027 cap retroactive coverage at 2 prior calendar months instead of 3. Verify dates in the <a href="/medicaid/retroactive-coverage/">retroactive coverage calculator</a>.';
    if (kind === 'medicaid-planning') return 'Medicaid planning families should factor in the shorter January 1, 2027 retroactive cap (2 calendar months for seniors 65+ instead of 3), while noting seniors and nursing home residents remain exempt from expansion work rules. Use the <a href="/medicaid/retroactive-coverage/">retroactive calculator</a> and <a href="/medicaid/2027-changes/">2027 Medicaid changes</a> for Medicaid planning.';
    return 'Long-term care families should plan around January 1, 2027 Medicaid rules: retroactive coverage drops from 3 to 2 prior calendar months for seniors 65+ (and some states restrict it further), while seniors remain exempt from expansion work rules. Review <a href="/medicaid/2027-changes/">2027 Medicaid changes</a> and the <a href="/medicaid/retroactive-coverage/">retroactive calculator</a> for long-term care planning.';
  }

  // Locality-specific callouts. Each CTA names the place and the page type.
  const retroKind = kind === 'ltc-general' && String(rel).replace(/\\/g, '/').startsWith('long-term-care/insurance/') && ['arizona', 'iowa', 'rhode-island'].includes(stateSlug) ? 'insurance' : kind;
  const retroNote = stateRetroPhrase(stateSlug, geo, agency + ph, retroKind);
  const workNote = stateWorkPhrase(stateSlug, stateName, geo);
  const restrictedAdult = stateSlug === 'florida' || stateSlug === 'tennessee';
  const kindLabel = ({
    application: 'Medicaid application',
    'spend-down': 'Medicaid spend-down',
    eligibility: 'Medicaid eligibility',
    'home-care-waivers': 'home-care waiver',
    'waiver-programs': 'Medicaid waiver',
    'nursing-homes': 'nursing home',
    'medicaid-planning': 'Medicaid planning',
    'ltc-general': 'long-term care',
  })[kind] || 'Medicaid';
  const flKept = {
    application: 'Pregnant women and children under 21 can still receive retroactive eligibility.',
    'spend-down': 'Retroactive eligibility continues for pregnant women and for children under 21.',
    'home-care-waivers': 'AHCA still allows retroactive eligibility for pregnant women and children under 21.',
    'waiver-programs': 'Pregnant applicants and children under 21 keep access to retroactive eligibility.',
    'nursing-homes': 'The exception for pregnant women and children under 21 still allows retroactive eligibility.',
    'medicaid-planning': 'Families should note that pregnant women and children under 21 still have retroactive eligibility.',
    'ltc-general': 'Pregnant women, and children under 21, continue to have retroactive eligibility.',
    eligibility: 'Pregnant women and children under 21 are still covered by retroactive eligibility.',
  };
  let stateLimit = stateSlug === 'florida'
    ? 'AHCA ended retroactive Medicaid on February 1, 2019 for non-pregnant adults age 21 and older, so coverage for those adults begins on the first day of the application month. ' + (flKept[kind] || flKept.application)
    : stateSlug === 'tennessee'
      ? 'TennCare III generally limits retroactive coverage to pregnant women and children under age 19. For other ' + geo + ' applicants, eligibility is not extended to a date before the application is received.'
      : '';

  if (stateSlug === 'florida') {
    const variants = {
      application: stateLimit,
      eligibility: 'For a ' + geo + ' eligibility check, AHCA ended retroactive Medicaid on February 1, 2019, for non-pregnant adults aged 21 and older; their coverage starts on the first day of the application month. Pregnant women and children under 21 in ' + geo + ' can still qualify for earlier coverage.',
      'spend-down': 'Since February 1, 2019, AHCA has not provided retroactive Medicaid to non-pregnant adults age 21 and older, so ' + articleFor(geo) + ' ' + geo + ' spend-down applicant in that group starts coverage on the first day of the application month. The exception for pregnant women and children under 21 still applies to ' + geo + ' spend-down cases.',
      'home-care-waivers': 'Home-care bills from before the application month are not covered retroactively for non-pregnant adults age 21 and older in ' + geo + ': AHCA ended that coverage on February 1, 2019, and coverage for these adults begins on the first day of the month they apply. Pregnant women and children under 21 seeking home-care coverage in ' + geo + ' retain retroactive eligibility.',
      'waiver-programs': 'When ' + geo + ' residents apply for a Medicaid waiver, AHCA\'s rule from February 1, 2019 applies to non-pregnant adults age 21 and older, starting their coverage on the first day of the application month instead of covering earlier months. For pregnant women and children under 21 applying for waivers in ' + geo + ', retroactive eligibility continues.',
      'nursing-homes': 'A non-pregnant adult age 21 or older entering a nursing home in ' + geo + ' receives Medicaid coverage from the first day of the application month, because AHCA ended retroactive coverage for that group on February 1, 2019. AHCA continues to allow retroactive eligibility for pregnant women and children under 21 in ' + geo + '.',
      'medicaid-planning': 'For families planning Medicaid coverage in ' + geo + ', the key AHCA change took effect on February 1, 2019: non-pregnant adults age 21 and older no longer receive retroactive coverage and start on the first day of their application month. Pregnant women and children under 21 should be planned for separately, since ' + geo + ' applicants in those groups still have retroactive eligibility.',
      'ltc-general': 'Long-term care applicants in ' + geo + ' who are non-pregnant adults age 21 and older have had no retroactive Medicaid since AHCA ended it on February 1, 2019; their benefits begin on the first day of the application month. In contrast, pregnant women and children under 21 receiving long-term care in ' + geo + ' can still get retroactive eligibility.'
    };
    stateLimit = variants[kind] || variants.application;
  } else if (stateSlug === 'tennessee') {
    const topics = {
      application: 'applying for Medicaid',
      eligibility: 'checking Medicaid eligibility',
      'spend-down': 'using Medicaid spend-down',
      'home-care-waivers': 'seeking a home-care waiver',
      'waiver-programs': 'applying for a Medicaid waiver',
      'nursing-homes': 'applying for nursing home Medicaid',
      'medicaid-planning': 'planning for Medicaid',
      'ltc-general': 'comparing long-term care'
    };
    const topic = topics[kind] || 'applying for Medicaid';
    const variants = {
      application: 'Pregnant women and children under age 19 generally are the only ' + geo + ' applicants who receive retroactive coverage under TennCare III. Other residents ' + topic + ' in ' + geo + ' do not receive eligibility for any date before their application is received.',
      'spend-down': 'For ' + geo + ' residents ' + topic + ', TennCare III generally preserves retroactive coverage only for pregnant women and children under age 19. Everyone else applying in ' + geo + ' becomes eligible no earlier than the date the application is received.',
      'home-care-waivers': 'If you live in ' + geo + ' and are ' + topic + ', note that TennCare III generally limits retroactive coverage to pregnant women and children under age 19. For other ' + geo + ' applicants, TennCare will not backdate eligibility before it receives the application.',
      'waiver-programs': 'Under TennCare III, pregnant women and children under age 19 are generally the only people ' + topic + ' in ' + geo + ' who can receive retroactive coverage. Other ' + geo + ' applicants cannot receive eligibility for time before their application is received.',
      'nursing-homes': 'Retroactive coverage under TennCare III is generally limited to pregnant women and children under age 19, which matters for ' + geo + ' families ' + topic + '. Other ' + geo + ' nursing home applicants are not eligible for dates before TennCare receives their application.',
      'medicaid-planning': 'Families in ' + geo + ' who are ' + topic + ' should know that TennCare III generally provides retroactive coverage only to pregnant women and children under age 19. For other applicants, planning should assume ' + geo + ' eligibility starts no earlier than receipt of the application.',
      'ltc-general': 'People ' + topic + ' in ' + geo + ' will find that TennCare III generally offers retroactive coverage only for pregnant women and children under age 19. Other long-term care applicants in ' + geo + ' do not get eligibility before their application is received.'
    };
    stateLimit = variants[kind] || variants.application;
  }

  function cta(kindLabel) {
    return ' Use the <a href="/medicaid/retroactive-coverage/">retroactive coverage calculator</a> and the <a href="/medicaid/2027-changes/">2027 Medicaid changes</a> guide to learn more about ' + kindLabel + ' in ' + geo + '.';
  }

  if (kind === 'application') {
    if (restrictedAdult && stateSlug === 'florida') {
        return require('../engines/lib/florida-medicaid-callouts').floridaApplication(rel);
    }
    if (restrictedAdult) {
      return 'Filing a Medicaid application in ' + geo + '? ' + stateLimit + ' The federal maximum for filings in ' + geo + ' is separate: filings through Dec 31, 2026 can reach back 3 calendar months, and filings from Jan 1, 2027 are capped at 2 calendar months for seniors 65+ and 1 month for expansion adults, but that maximum does not restore months ' + stateName + ' does not cover.' + cta('Medicaid applications');
    }
    return 'Filing a Medicaid application in ' + geo + '? Applications submitted in ' + geo + ' through Dec 31, 2026 can reach back 3 calendar months. If you apply in ' + geo + ' on or after Jan 1, 2027, federal law limits retroactive coverage to 2 calendar months for seniors 65+ and 1 month for expansion adults. ' + retroNote + cta('Medicaid applications');
  }
  if (kind === 'spend-down') {
    if (restrictedAdult) {
      return 'Planning a Medicaid spend-down in ' + geo + '? ' + stateLimit + ' Do not count on the federal maximum of 2 prior calendar months for a non-pregnant adult in ' + geo + '.' + cta('spend-down filings');
    }
    return 'Planning a Medicaid spend-down in ' + geo + '? In ' + geo + ', applications filed through Dec 31, 2026 allow up to 3 prior calendar months, while for applications filed on or after Jan 1, 2027, federal law caps retroactive coverage at 2 months for seniors and disabled residents (1 month for expansion adults). ' + retroNote + cta('spend-down filings');
  }
  if (kind === 'eligibility') {
    return '2027 ' + geo + ' Medicaid update: ' + workNote + ', while seniors aged 65 and older and Medicare enrollees in ' + geo + ' are exempt from the work rule. Confirm ' + geo + ' details with ' + agency + ph + ', or review the <a href="/medicaid/2027-changes/">2027 Medicaid changes</a> and <a href="/medicaid/work-requirements/">work requirements guide</a> for ' + geo + ' eligibility.';
  }
  if (kind === 'home-care-waivers') {
    if (restrictedAdult) {
      return 'In ' + geo + ', seniors aged 65 and older and Medicare enrollees are exempt from the 2027 expansion-adult work rule. ' + stateLimit + cta('home-care waivers');
    }
    return 'In ' + geo + ', seniors aged 65 and older and Medicare enrollees are exempt from the 2027 expansion-adult work rule. For applications filed in ' + geo + ' on or after January 1, 2027, Medicaid can cover at most 2 earlier calendar months, instead of 3. ' + retroNote + ' See the <a href="/medicaid/2027-changes/">2027 Medicaid changes</a> and <a href="/medicaid/retroactive-coverage/">retroactive coverage calculator</a> for ' + geo + ' home-care waivers.';
  }
  if (kind === 'waiver-programs') {
    if (restrictedAdult) {
      return 'In ' + geo + ', senior and disability Medicaid waivers are outside the 2027 expansion work requirement. ' + stateLimit + ' Check the <a href="/medicaid/2027-changes/">2027 Medicaid changes</a> and <a href="/medicaid/retroactive-coverage/">retroactive coverage calculator</a> for ' + geo + ' waiver programs.';
    }
    return 'In ' + geo + ', senior and disability Medicaid waivers are outside the 2027 expansion work requirement, but ' + geo + ' applications filed on or after Jan 1, 2027 are subject to the shorter 2-month federal retroactive window. ' + retroNote + ' Check the <a href="/medicaid/2027-changes/">2027 Medicaid changes</a> and <a href="/medicaid/retroactive-coverage/">retroactive coverage calculator</a> for ' + geo + ' waiver programs.';
  }
  if (kind === 'nursing-homes') {
    if (restrictedAdult) {
      return 'Entering a nursing home in ' + geo + '? Seniors 65+ and nursing home Medicaid applicants in ' + geo + ' are exempt from the 2027 work requirement. ' + stateLimit + ' Verify ' + geo + ' timelines in the <a href="/medicaid/retroactive-coverage/">retroactive coverage calculator</a> for ' + geo + ' nursing home Medicaid.';
    }
    return 'Entering a nursing home in ' + geo + '? Seniors 65+ and nursing home Medicaid applicants in ' + geo + ' are exempt from the 2027 work requirement, but for applications filed on or after Jan 1, 2027, the federal retroactive limit drops from 3 to 2 calendar months. ' + retroNote + ' Verify ' + geo + ' timelines in the <a href="/medicaid/retroactive-coverage/">retroactive coverage calculator</a> for ' + geo + ' nursing homes.';
  }
  if (kind === 'medicaid-planning') {
    if (restrictedAdult) {
      return 'For ' + geo + ' Medicaid planning, seniors 65+ and long-term care applicants remain exempt from the 2027 work rule. ' + stateLimit + ' Use the <a href="/medicaid/retroactive-coverage/">retroactive coverage calculator</a> and <a href="/medicaid/2027-changes/">2027 Medicaid changes</a> for ' + geo + ' Medicaid planning.';
    }
    return 'For ' + geo + ' Medicaid planning, seniors 65+ and long-term care applicants remain exempt from the 2027 work rule, while applications filed on or after Jan 1, 2027 fall under a federal retroactive limit of 2 calendar months, reduced from 3. ' + retroNote + ' Use the <a href="/medicaid/retroactive-coverage/">retroactive coverage calculator</a> and <a href="/medicaid/2027-changes/">2027 Medicaid changes</a> for ' + geo + ' Medicaid planning.';
  }
  if (restrictedAdult) {
    return 'Comparing long-term care in ' + geo + '? Seniors 65+ and nursing home applicants in ' + geo + ' are exempt from the 2027 Medicaid work requirement. ' + stateLimit + ' Explore the <a href="/medicaid/2027-changes/">2027 Medicaid changes</a> and <a href="/medicaid/retroactive-coverage/">retroactive coverage calculator</a> for ' + geo + ' long-term care.';
  }
  return 'Comparing long-term care in ' + geo + '? Seniors 65+ and nursing home applicants in ' + geo + ' are exempt from the 2027 Medicaid work requirement, though applications filed on or after Jan 1, 2027 can receive federal retroactive coverage for up to 2 prior calendar months. ' + retroNote + ' Explore the <a href="/medicaid/2027-changes/">2027 Medicaid changes</a> and <a href="/medicaid/retroactive-coverage/">retroactive coverage calculator</a> for ' + geo + ' long-term care.';
}

function walk(dir, out) {
  if (!fs.existsSync(dir)) return;
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) walk(full, out);
    else if (ent.name === 'index.html') out.push(full);
  }
}

function classify(rel) {
  const p = rel.replace(/\\/g, '/');
  if (p === 'low-income-programs/index.html') return 'low-income-hub';
  if (p === 'caregiver-resources/index.html') return 'caregiver';
  if (p === 'long-term-care/index.html') return 'ltc-index';
  if (p.startsWith('long-term-care/nursing-homes/')) return 'nursing-homes';
  if (p.startsWith('long-term-care/medicaid-planning/')) return 'medicaid-planning';
  if (p.startsWith('long-term-care/')) return 'ltc-general';
  if (p === 'medicaid/index.html') return null;
  if (p.startsWith('medicaid/2027-changes/') || p.startsWith('medicaid/work-requirements/') || p.startsWith('medicaid/retroactive-coverage/')) return null;
  const m = p.match(/^medicaid\/(application|eligibility|spend-down|home-care-waivers|waiver-programs)\//);
  if (m) return m[1];
  return null;
}

function boxHtml(kind, rel) {
  if (kind === 'eligibility') {
    const location = parseGeo(rel);
    if (location.stateSlug === 'district-of-columbia') {
      const rec = STATUS_BY_SLUG['district-of-columbia'];
      let content = buildCallout(kind, rel);
      if (rec && rec.sourceUrl && rec.sourceLabel) {
        content = content.replace(' Confirm ', ' This schedule is described in <a href="' + rec.sourceUrl + '">' + rec.sourceLabel + '</a>. Confirm ');
      }
      return '\n    <aside class="info-box" ' + MARK + '="' + kind + '" role="note"><p style="color:var(--text-main);margin:0;">' + content + '</p></aside>\n';
    }
  }
  return (
    '\n    <aside class="info-box" ' + MARK + '="' + kind + '" role="note">' +
    '<p style="color:var(--text-main);margin:0;">' + buildCallout(kind, rel) + '</p>' +
    '</aside>\n'
  );
}

function insertCallout(html, kind, rel) {
  const snippet = boxHtml(kind, rel);
  const introP = html.search(/<p class="engine-intro">[\s\S]*?<\/p>/);
  if (introP !== -1) {
    const end = html.indexOf('</p>', introP) + 4;
    return html.slice(0, end) + snippet + html.slice(end);
  }
  const introDiv = html.indexOf('<div class="intro-text">');
  if (introDiv !== -1) {
    const close = html.indexOf('</div>', introDiv);
    if (close !== -1) return html.slice(0, close + 6) + snippet + html.slice(close + 6);
  }
  const h1 = html.indexOf('</h1>');
  if (h1 !== -1) return html.slice(0, h1 + 5) + snippet + html.slice(h1 + 5);
  const mainEnd = html.lastIndexOf('</main>');
  if (mainEnd !== -1) return html.slice(0, mainEnd) + snippet + html.slice(mainEnd);
  return null;
}

const files = [];
walk(path.join(ROOT, 'medicaid'), files);
walk(path.join(ROOT, 'caregiver-resources'), files);
walk(path.join(ROOT, 'long-term-care'), files);
const lipIndex = path.join(ROOT, 'low-income-programs/index.html');
if (fs.existsSync(lipIndex)) files.push(lipIndex);

const counts = {};
let skipped = 0;
let failed = 0;
for (const file of files) {
  const rel = path.relative(ROOT, file);
  const kind = classify(rel);
  if (!kind) continue;
  const originalHtml = fs.readFileSync(file, 'utf8');
  let html = originalHtml;
  if (kind === 'application' && /^medicaid\/application\/florida\//.test(rel.replace(/\\/g, '/'))) {
    html = require('../engines/lib/florida-medicaid-callouts').removeOlderFloridaBlock(html);
  }
  if (kind === 'ltc-general' && /<meta[^>]+noindex/i.test(html)) { skipped++; continue; }
  if (html.includes(MARK)) {
    const replaced = html.replace(/\n?\s*<aside class="info-box" data-medicaid-2027-callout="[^"]*"[\s\S]*?<\/aside>\n?/, boxHtml(kind, rel));
    if (replaced !== originalHtml) {
      fs.writeFileSync(file, replaced, 'utf8');
      counts[kind] = (counts[kind] || 0) + 1;
    } else {
      skipped++;
    }
    continue;
  }
  const next = insertCallout(html, kind, rel);
  if (!next || next === html) { failed++; console.error('Could not insert callout:', rel); continue; }
  fs.writeFileSync(file, next, 'utf8');
  counts[kind] = (counts[kind] || 0) + 1;
}
const total = Object.values(counts).reduce((a, b) => a + b, 0);
console.log('[medicaid-2027-callouts] added', total, JSON.stringify(counts), 'already present', skipped, 'failed', failed);
if (failed) process.exit(1);
