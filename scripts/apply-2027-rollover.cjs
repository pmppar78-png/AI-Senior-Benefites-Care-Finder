'use strict';
// 2027 New Year rollover for Senior Benefits Care Finder.
// Runs last in the Netlify build, after every generator/polish step, so the
// deployed HTML shows 2027 wherever 2026 was only a "current year" label.
// Source-year data keeps its real year: dated citations ("December 27, 2026"),
// "2026 HHS Poverty Guidelines", "CMS CY2026", "AALTCI 2026", FY2026 SNAP,
// "2025-2026" ranges, and the 2026 PDF binder (until a 2027 PDF is delivered).
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');

const SKIP_DIRS = new Set(['node_modules', '.git', 'netlify', 'scripts', 'engines']);
// The binder page describes the delivered PDF. It stays "2026" until the 2027 PDF edition is uploaded.
const SKIP_FILES = new Set(['senior-benefits-binder/index.html']);

function walk(dir, out) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.isDirectory()) { if (!SKIP_DIRS.has(e.name)) walk(path.join(dir, e.name), out); }
    else if (e.name.endsWith('.html')) out.push(path.join(dir, e.name));
  }
  return out;
}

const MONTH = '(?:January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sept|Sep|Oct|Nov|Dec)';

// Replace a standalone 2026 year token, but never a calendar date, an ISO date,
// a 2025-2026 range, a fiscal/calendar-year code, or a phone-number fragment.
function flipYear(text) {
  return text.replace(/2026/g, (m, off, s) => {
    const before = s.slice(Math.max(0, off - 24), off);
    const after = s.slice(off + 4, off + 8);
    if (/^[-\/]\d\d/.test(after)) return m;                      // 2026-12-27
    if (/\d-$/.test(before)) return m;                              // ...-2026
    if (/\d$/.test(before)) return m;                               // phone digits
    if (new RegExp(MONTH + '\\.?\\s*\\d{0,2},?\\s*$').test(before)) return m; // Dec 2, 2026 / Nov 2026
    if (/2025\s*(?:\u2013|\u2014|-|&ndash;|&mdash;)\s*$/.test(before)) return m; // 2025-2026
    if (/(?:FY|CY)\s*$/.test(before)) return m;                    // FY2026 / CY2026
    if (/^\s*(?:\u2013|\u2014|-)\s*2027/.test(s.slice(off + 4, off + 12))) return m; // 2026-2027 range
    return '2027';
  });
}

const META_KEYS = new Set(['description', 'og:title', 'twitter:title', 'og:description', 'twitter:description', 'og:image:alt', 'twitter:image:alt']);

function rolloverHtml(html) {
  let s = html;
  s = s.replace(/(<title[^>]*>)([\s\S]*?)(<\/title>)/gi, (m, a, b, c) => a + flipYear(b) + c);
  s = s.replace(/(<h1[^>]*>)([\s\S]*?)(<\/h1>)/gi, (m, a, b, c) => a + flipYear(b) + c);
  s = s.replace(/<meta\b[^>]*>/gi, tag => {
    const k = tag.match(/(?:name|property)=["']([^"']+)["']/i);
    if (!k || !META_KEYS.has(k[1].toLowerCase())) return tag;
    return tag.replace(/(content=["'])([^"']*)/i, (m, a, b) => a + flipYear(b));
  });
  // JSON-LD headline/name values (only the quoted value changes; formatting kept).
  s = s.replace(/(<script\b[^>]*application\/ld\+json[^>]*>)([\s\S]*?)(<\/script>)/gi, (m, a, body, c) => {
    const nb = body.replace(/("(?:headline|name)"\s*:\s*")((?:[^"\\]|\\.)*)(")/g, (mm, x, v, y) => x + flipYear(v) + y);
    return a + nb + c;
  });
  // Footer copyright year.
  s = s.replace(/(&copy;|\u00a9)(\s*)2026(?=\s)/g, '$1$22027');
  // Known leftovers from the December 2027-figures refresh.
  s = s.split('Verified 2026 Details').join('Verified 2027 Details');
  s = s.split('Check 2026 Part D formularies &amp; the $2,400 cap').join('Check 2027 Part D formularies &amp; the $2,400 cap');
  s = s.split('Check 2026 Part D formularies & the $2,400 cap').join('Check 2027 Part D formularies & the $2,400 cap');
  s = s.split('verify 2026 copays under the $2,400 Part D out-of-pocket cap').join('verify 2027 copays under the $2,400 Part D out-of-pocket cap');
  s = s.split('(2026 CMS Rates)').join('(2027 CMS Rates)');

  // Body planning-year labels (current-year wording, not a dated source).
  s = s.replace(/\b2026 (Action Checklist|Benefit Amounts)/g, '2027 $1');
  s = s.replace(/\b2026 ([A-Z][A-Za-z0-9 &,;:'\u2019()\/-]{0,80}? Data &(?:amp;)? Local Contacts)/g, '2027 $1');
  s = s.replace(/\b(needs|plans|coverage|strategies|options) in 2026\b/g, '$1 in 2027');
  s = s.replace(/\bcomparing 2026 plans\b/g, 'comparing 2027 plans');
  s = s.replace(/\b2026 Part D formulary\b/g, '2027 Part D formulary');
  s = s.replace(/\bCheck 2026 Medicare\b/g, 'Check 2027 Medicare');
  s = s.replace(/\bguide covers 2026\b/g, 'guide covers 2027');
  s = s.replace(/\bAs of 2026\b/g, 'As of 2027');
  // Section headings and aria labels that open with the current-year label.
  // Kept: "2026 Medicare Part A Skilled Nursing Rehab Coverage Rules" (table shows
  // CMS 2026 figures, $1,736 Part A deductible) and the 2026 study report heading.
  s = s.replace(/(<h[2-4]\b[^>]*>\s*)2026(?! Medicare Part A Skilled Nursing Rehab)(?! Federal Baselines Used)/g, '$12027');
  s = s.replace(/(aria-label=["'])2026\b/g, '$12027');
  // Spend-down table lists the 2027 special income cap ($3,087 = 300% of the 2027 SSI rate).
  s = s.split('>2026 Individual Figure<').join('>2027 Individual Figure<');
  s = s.split('>2026 Married (One Spouse Applying)<').join('>2027 Married (One Spouse Applying)<');
  return s;
}

// Hub pages whose visible label still said "Updated: March 2026" although the
// pages were refreshed in December 2026. Dates are each page's sitemap lastmod.
const MARCH_LABEL_DATES = {
  'medicare/index.html': 'December 27, 2026',
  'medicaid/index.html': 'December 29, 2026',
  'low-income-programs/index.html': 'December 30, 2026',
  'social-security/index.html': 'December 27, 2026',
  'disability-benefits/index.html': 'December 27, 2026',
  'prescription-assistance/index.html': 'December 27, 2026',
  'home-care/index.html': 'December 27, 2026',
  'veterans-benefits/index.html': 'December 27, 2026',
  'caregiver-resources/index.html': 'December 29, 2026',
  'senior-legal/index.html': 'December 27, 2026',
  'medical-alert-systems/index.html': 'December 27, 2026',
  'compare/dental-insurance-vs-dental-discount/index.html': 'December 27, 2026',
  'compare/otc-hearing-aids-vs-prescription/index.html': 'December 27, 2026',
};

// Rules that started on January 1, 2027: future tense becomes present/past tense.
const TENSE_FIXES = [
  ['take effect on January 1, 2027', 'took effect on January 1, 2027'],
  ['take effect January 1, 2027', 'took effect January 1, 2027'],
  ['taking effect January 1, 2027', 'in effect since January 1, 2027'],
  ['The three federal changes start January 1, 2027', 'The three federal changes started January 1, 2027'],
  ['When the federal changes begin on January 1, 2027,', 'Now that the federal changes began on January 1, 2027,'],
  ['Federal rules will set a maximum of 2 prior calendar months', 'Federal rules set a maximum of 2 prior calendar months'],
];

function run() {
  const files = walk(ROOT, []);
  let changed = 0;
  for (const file of files) {
    const rel = path.relative(ROOT, file).split(path.sep).join('/');
    if (SKIP_FILES.has(rel)) continue;
    const orig = fs.readFileSync(file, 'utf8');
    let s = rolloverHtml(orig);
    if (MARCH_LABEL_DATES[rel]) s = s.split('Updated: March 2026').join('Updated: ' + MARCH_LABEL_DATES[rel]);
    for (const [a, b] of TENSE_FIXES) if (s.includes(a)) s = s.split(a).join(b);
    if (s !== orig) { fs.writeFileSync(file, s); changed++; }
  }
  console.log('[2027-rollover] updated ' + changed + ' of ' + files.length + ' HTML files');
}

module.exports = { run, flipYear };
if (require.main === module) run();
