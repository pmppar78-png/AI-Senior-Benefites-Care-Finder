#!/usr/bin/env node
/**
 * Adds short, page-type-specific callouts linking to the 2027 Medicaid guides.
 * Runs after the site build so generated pages keep the callouts.
 * Idempotent: skips a page that already has data-medicaid-2027-callout.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const MARK = 'data-medicaid-2027-callout';

const CALLOUTS = {
  application:
    'Before you file, note the month you apply. Medicaid applications filed through December 31, 2026 can cover unpaid Medicaid-covered bills up to 3 calendar months before the application month. For applications filed on or after January 1, 2027, that window is 1 calendar month before the application month for expansion adults ages 19–64, and 2 calendar months for everyone else, including seniors 65+. See the <a href="/medicaid/retroactive-coverage/">retroactive coverage calculator</a>.',
  'spend-down':
    'If you are spending down to qualify, the month you apply still controls retroactive coverage. Through December 31, 2026, Medicaid can reach back up to 3 calendar months before the application month. From January 1, 2027, that is 2 calendar months for most seniors and people who are blind or disabled, and 1 calendar month for expansion adults ages 19–64. Use the <a href="/medicaid/retroactive-coverage/">retroactive coverage calculator</a>.',
  eligibility:
    'Starting January 1, 2027, expansion adults ages 19–64 may need to meet an 80-hour monthly work or community engagement requirement, or show $580 in monthly income, unless an exclusion applies. Their Medicaid renewals also move from every 12 months to every 6 months. Seniors 65+ and people on Medicare are not subject to the work rule. Read the <a href="/medicaid/2027-changes/">2027 Medicaid changes</a> and the <a href="/medicaid/work-requirements/">work requirements guide</a>.',
  'home-care-waivers':
    'Home-care waiver applicants are often seniors or people with disabilities. The 2027 Medicaid work requirement applies to expansion adults ages 19–64, not to seniors 65+ or people on Medicare. Retroactive coverage does change for these applicants: applications filed on or after January 1, 2027 can reach back 2 calendar months before the application month, instead of up to 3. See the <a href="/medicaid/2027-changes/">2027 Medicaid changes</a> and the <a href="/medicaid/retroactive-coverage/">retroactive coverage calculator</a>.',
  'waiver-programs':
    'Medicaid waiver programs for seniors and people with disabilities are generally outside the 2027 work requirement, which applies to expansion adults ages 19–64 who are not on Medicare. The shorter retroactive window still matters for long-term care applications filed on or after January 1, 2027. Review the <a href="/medicaid/2027-changes/">2027 Medicaid changes</a> and check dates with the <a href="/medicaid/retroactive-coverage/">retroactive coverage calculator</a>.',
  caregiver:
    'Family caregivers of a disabled person, or of a child age 13 or under, are excluded from the 2027 Medicaid work requirement if they would otherwise be expansion adults ages 19–64. Seniors 65+ and people on Medicare are not subject to that work rule. Use the <a href="/medicaid/work-requirements/#exempt-checker">“Am I exempt?” checker</a>.',
  'nursing-homes':
    'If a nursing home stay may need Medicaid, apply promptly. Applications filed through December 31, 2026 can reach back up to 3 calendar months before the application month. Applications filed on or after January 1, 2027 can reach back 2 calendar months for seniors and nursing home applicants. The work requirement does not apply to seniors 65+ or nursing home Medicaid. Check your dates with the <a href="/medicaid/retroactive-coverage/">retroactive coverage calculator</a>.',
  'medicaid-planning':
    'Long-term care Medicaid planning should account for the shorter retroactive window starting January 1, 2027. Applications filed through December 31, 2026 can reach back up to 3 calendar months before the application month; later applications can reach back 2 calendar months for seniors, people who are blind or disabled, and nursing home applicants. The work rule is for expansion adults ages 19–64, not seniors 65+. Use the <a href="/medicaid/retroactive-coverage/">retroactive coverage calculator</a> and the <a href="/medicaid/2027-changes/">2027 Medicaid changes</a> guide.',
  'ltc-general':
    'Planning for long-term care? Medicaid retroactive coverage gets shorter for applications filed on or after January 1, 2027 (up to 2 calendar months before the application month for seniors and nursing home applicants, and some states like Florida and Tennessee restrict it further). The 2027 work requirement does not apply to seniors 65+ or nursing home Medicaid. See the <a href="/medicaid/2027-changes/">2027 Medicaid changes</a> and the <a href="/medicaid/retroactive-coverage/">retroactive coverage calculator</a>.',
  'ltc-index':
    'Families comparing long-term care should know that Medicaid retroactive coverage gets shorter for applications filed on or after January 1, 2027: up to 2 calendar months before the application month for seniors and nursing home applicants, instead of up to 3. The work requirement applies to expansion adults ages 19–64, not to seniors 65+. See the <a href="/medicaid/retroactive-coverage/">retroactive coverage calculator</a> and the <a href="/medicaid/2027-changes/">2027 Medicaid changes</a>.',
};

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
  if (p === 'caregiver-resources/index.html') return 'caregiver';
  if (p === 'long-term-care/index.html') return 'ltc-index';
  if (p.startsWith('long-term-care/nursing-homes/')) return 'nursing-homes';
  if (p.startsWith('long-term-care/medicaid-planning/')) return 'medicaid-planning';
  if (p.startsWith('long-term-care/')) return 'ltc-general';
  if (p === 'medicaid/index.html') return null; // hub already links to all three guides
  if (p.startsWith('medicaid/2027-changes/') || p.startsWith('medicaid/work-requirements/') || p.startsWith('medicaid/retroactive-coverage/')) return null;
  const m = p.match(/^medicaid\/(application|eligibility|spend-down|home-care-waivers|waiver-programs)\//);
  if (m) return m[1];
  return null;
}

function box(kind) {
  return (
    '\n    <aside class="info-box" ' + MARK + '="' + kind + '" role="note">' +
    '<p style="color:var(--text-main);margin:0;">' + CALLOUTS[kind] + '</p>' +
    '</aside>\n'
  );
}

function insertCallout(html, kind) {
  const snippet = box(kind);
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

const counts = {};
let skipped = 0;
let failed = 0;
for (const file of files) {
  const rel = path.relative(ROOT, file);
  const kind = classify(rel);
  if (!kind) continue;
  let html = fs.readFileSync(file, 'utf8');
  if (kind === 'ltc-general' && /<meta[^>]+noindex/i.test(html)) { skipped++; continue; }
  if (html.includes(MARK)) { skipped++; continue; }
  const next = insertCallout(html, kind);
  if (!next || next === html) { failed++; console.error('Could not insert callout:', rel); continue; }
  fs.writeFileSync(file, next, 'utf8');
  counts[kind] = (counts[kind] || 0) + 1;
}
const total = Object.values(counts).reduce((a, b) => a + b, 0);
console.log('[medicaid-2027-callouts] added', total, JSON.stringify(counts), 'already present', skipped, 'failed', failed);
if (failed) process.exit(1);
