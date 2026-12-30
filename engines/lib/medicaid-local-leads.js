'use strict';
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '../..');
const read = f => JSON.parse(fs.readFileSync(path.join(ROOT, f), 'utf8'));
const local = read('data/offices/local-offices.json');
const medicaid = read('data/offices/medicaid-local-offices.json');
const offices = read('data/offices/state-offices.json').states;
function firstPhone(s) { const m = String(s || '').match(/(?:1-)?\d{3}-\d{3}-\d{4}/); return m ? m[0] : ''; }
function contactFor(stateSlug, geo) {
  const st = Object.values(offices).find(o => o.slug === stateSlug);
  let city = '';
  if (st && geo && geo !== st.state) {
    const suffix = ', ' + st.state;
    city = stateSlug === 'district-of-columbia' ? 'Washington' : (String(geo).endsWith(suffix) ? String(geo).slice(0, -suffix.length) : String(geo));
  }
  const normalized = city.toLowerCase().replace(/\./g, '').replace(/[^a-z0-9]+/g, '-');
  const withPhone = (name, phone) => name + (firstPhone(phone) ? ' (' + firstPhone(phone) + ')' : '');
  if (city) {
    const metro = medicaid.top_50_metro_medicaid_offices.find(o => o.state_slug === stateSlug && o.city_slug === normalized);
    if (metro) return withPhone(String(metro.office_name).split(';')[0], metro.phone);
    const office = local.audited_local_offices.find(o => o.state_slug === stateSlug && o.city_slug === normalized && !/snap/i.test(o.kind || '') && !/nutrition|meals on wheels/i.test(o.name || ''));
    if (office) return withPhone(office.name, office.phones);
  }
  if (stateSlug === 'district-of-columbia') return 'DC Department of Health Care Finance (DHCF) (855-532-5465)';
  const agency = medicaid.state_medicaid_agencies.find(o => o.state_slug === stateSlug);
  if (agency) return withPhone(agency.agency_name, agency.phone);
  return (st ? st.state : 'the state') + ' Medicaid agency';
}
function leadIn(stateSlug, geo, stateName, topic) {
  const c = contactFor(stateSlug, geo);
  const t = String(topic || '');
  if (/application/i.test(t)) return 'Before filing a Medicaid application in ' + geo + ', contact ' + c + ' to verify retroactive eligibility for earlier unpaid medical bills, which depends on ' + stateName + ' rules and the federal 2027 limits.';
  if (/spend.down/i.test(t)) return 'If you are spending down to qualify for Medicaid in ' + geo + ', check retroactive eligibility with ' + c + ' before filing, because ' + stateName + ' rules and federal 2027 limits determine whether earlier unpaid medical bills can be paid.';
  if (/home.care/i.test(t)) return 'For home-care waiver applicants in ' + geo + ', coverage of earlier unpaid medical bills depends on ' + stateName + ' rules together with federal 2027 limits, and ' + c + ' can help those applicants find out where to verify retroactive eligibility before filing.';
  if (/waiver/i.test(t)) return c + ' is one contact for ' + geo + ' families preparing a waiver application who need to verify retroactive eligibility before filing, because earlier unpaid medical bills are governed by ' + stateName + ' rules and federal 2027 limits.';
  if (/eligib/i.test(t)) return 'When checking Medicaid eligibility in ' + geo + ', remember that earlier unpaid medical bills are subject to both ' + stateName + ' rules and federal 2027 limits; verify retroactive coverage before filing, using ' + c + ' as a starting point.';
  return 'Before filing for ' + (/long.term care/i.test(t) ? 'long-term care Medicaid' : t) + ' in ' + geo + ', verify whether retroactive Medicaid covers earlier unpaid medical bills under ' + stateName + ' rules and federal 2027 limits, using ' + c + ' as a starting point.';
}
module.exports = { leadIn, contactFor };
