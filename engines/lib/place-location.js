'use strict';
// Preserve legacy city URLs while resolving the jurisdiction to which the city belongs.
const CITY_JURISDICTIONS = { 'washington-dc': 'district-of-columbia' };
const DC = { name: 'District of Columbia', abbr: 'DC', slug: 'district-of-columbia' };
function jurisdictionFor(stateSlug, citySlug) {
  return Object.prototype.hasOwnProperty.call(CITY_JURISDICTIONS, citySlug || '') ? CITY_JURISDICTIONS[citySlug] : stateSlug;
}
function formatPlaceName(value) {
  if (typeof value !== 'string') return value;
  if (/^(?:https?:\/\/|\/)/.test(value)) return value;
  return value.replace(/(^|[\s(-])St (?=[A-Z][A-Za-z])/g, '$1St. ');
}
module.exports = { jurisdictionFor, formatPlaceName, DC };
