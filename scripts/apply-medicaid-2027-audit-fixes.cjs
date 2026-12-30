#!/usr/bin/env node
/**
 * Audit fixes after the site build:
 * - move the nursing-home retroactive note into the Medicaid comparison section
 * - add clickable source links on hub pages where hub text is escaped
 * - restore the Eldercare/SHIP "How to Use Our" sections if a word-count threshold dropped them
 * - date only pages changed by the Medicaid 2027 work as 2026-12-29
 * - set sitemap lastmod from each page's dateModified
 */
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const NEW_DATE = '2026-12-29';
const NEW_LABEL = 'December 29, 2026';

const LAW = 'https://www.congress.gov/119/plaws/publ21/PLAW-119publ21.htm';
const CIB = 'https://www.medicaid.gov/federal-policy-guidance/downloads/cib111826.pdf';

function walk(dir, out) {
  if (!fs.existsSync(dir)) return;
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    if (ent.name === '.git' || ent.name === 'node_modules') continue;
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) walk(full, out);
    else if (ent.name.endsWith('.html')) out.push(full);
  }
}

function urlOf(file) {
  let rel = path.relative(ROOT, file).replace(/\\/g, '/');
  if (rel === 'index.html') return '/';
  if (rel.endsWith('/index.html')) return '/' + rel.slice(0, -'index.html'.length);
  return '/' + rel;
}

function utilityBlock(topic) {
  return [
    '<!-- sitewide-utility-context-start -->',
    '    <section class="content-section sitewide-utility-context">',
    '      <h2>How to Use Our 2026 ' + topic + ' State &amp; City Guides</h2>',
    '      <p>Because ' + (topic === 'Medicaid Eligibility' ? 'Medicaid eligibility' : topic + ' eligibility') + ' limits, waiver waitlists, and local care costs vary by state, select your state below to view verified 2026 agency contacts, state-specific rules, and free local counseling numbers. Every 2027 federal figure referenced across our ' + topic + ' pages—including the 3.6% Social Security COLA, $1,029/month SSI federal maximum, $209.40/month Medicare Part B premium, $3,087/month Medicaid long-term care income cap, and December 1, 2026 VA Aid &amp; Attendance rates—is checked against primary government sources.</p>',
    '      <p>Before paying any commercial placement service or private application preparer for ' + topic + ' help, contact your local Area Agency on Aging via the federal Eldercare Locator (1-800-677-1116) or your State Health Insurance Assistance Program (SHIP, 1-877-839-2675) for free, unbiased guidance. Both federally funded networks can review your exact income statements, drug formularies, and 2026 application deadlines at zero cost.</p>',
    '    </section>',
    '<!-- sitewide-utility-context-end -->',
    ''
  ].join('\n');
}

function restoreUtility(file, topic) {
  let html = fs.readFileSync(file, 'utf8');
  if (html.includes('How to Use Our 2026 ' + topic + ' State')) return false;
  if (html.includes('sitewide-utility-context-start')) return false;
  const block = utilityBlock(topic);
  const faq = html.search(/<section\b[^>]*(?:id=["']faq["']|class=["'][^"']*faq)/i);
  const faqH = html.search(/<h2[^>]*>\s*Frequently Asked Questions/i);
  let at = -1;
  if (faq !== -1) at = faq;
  else if (faqH !== -1) at = html.lastIndexOf('<section', faqH);
  else at = html.lastIndexOf('</main>');
  if (at < 0) return false;
  html = html.slice(0, at) + block + html.slice(at);
  fs.writeFileSync(file, html);
  return true;
}

// Move nursing-home note
{
  const file = path.join(ROOT, 'long-term-care/nursing-homes/index.html');
  let html = fs.readFileSync(file, 'utf8');
  const noteRe = /<p>Apply promptly when nursing home care begins:[\s\S]*?<\/p>\s*/;
  const noteRe2 = /<p>Timing[\s\S]*?<\/p>/;
  let note = null;
  const m = html.match(/<p>[^<]*Apply promptly when nursing home care begins:[\s\S]*?<\/p>/);
  if (m) note = m[0];
  const noteText = 'Apply promptly when nursing home care begins. Retroactive Medicaid depends on the application date.</p>' +
    '<ul><li>A nursing home Medicaid application filed through Dec 31, 2026 can reach up to 3 calendar months before the application month.</li>' +
    '<li>A nursing home Medicaid application filed on or after Jan 1, 2027 can reach 2 calendar months before the application month for seniors and nursing home applicants.</li></ul>' +
    '<p>Earlier nursing home bills can be paid only if the person was eligible in each earlier month, and the care must be covered by Medicaid. Some states limit nursing home retroactive coverage under a Section 1115 waiver. Nursing home sources: <a href="' + LAW + '">Public Law 119-21, Section 71112</a> and <a href="' + CIB + '">CMS guidance</a>. Check dates with the <a href="/medicaid/retroactive-coverage/">retroactive coverage calculator</a>.';
  if (note) {
    html = html.replace(note, '');
  }
  const h2 = html.search(/<h2[^>]*>[^<]*Long-Term Medicaid<\/h2>/);
  if (h2 !== -1 && !html.includes('Apply promptly when nursing home care begins')) {
    const insertAt = html.indexOf('</h2>', h2) + 5;
    html = html.slice(0, insertAt) + '\n        <p>' + noteText + '</p>\n' + html.slice(insertAt);
    fs.writeFileSync(file, html);
    console.log('[audit] moved nursing-home retroactive note');
  } else {
    console.log('[audit] nursing-home note move skipped', { foundNote: !!note, h2 });
    fs.writeFileSync(file, html);
  }
}

// Clickable sources on hub pages whose guide text is HTML-escaped
function linkifyHub(file) {
  let html = fs.readFileSync(file, 'utf8');
  if (!html.includes('Sources: Public Law 119-21, Section 71112, and CMS guidance.')) return false;
  if (html.includes(LAW) && html.includes('/medicaid/retroactive-coverage/')) return false;
  const linked = 'Sources: <a href="' + LAW + '">Public Law 119-21, Section 71112</a> and <a href="' + CIB + '">CMS guidance</a>. Check dates with the <a href="/medicaid/retroactive-coverage/">retroactive coverage calculator</a>.';
  html = html.replace('Sources: Public Law 119-21, Section 71112, and CMS guidance. Check dates with the retroactive coverage calculator.', linked);
  fs.writeFileSync(file, html);
  return true;
}

const restored = [];
if (restoreUtility(path.join(ROOT, 'medicaid/application/index.html'), 'Medicaid Application')) restored.push('/medicaid/application/');
console.log('[audit] restored utility sections', restored.join(', ') || 'none');

let linkedHubs = 0;
for (const rel of ['medicaid/application/index.html', 'long-term-care/medicaid-planning/index.html', 'long-term-care/nursing-homes/index.html']) {
  if (linkifyHub(path.join(ROOT, rel))) linkedHubs++;
}
console.log('[audit] hub source links added', linkedHubs);

const R2_DATE = '2026-12-30';
const R2_LABEL = 'December 30, 2026';
function isRound2ChangedPage(rel, html) {
  if (rel === 'index.html' || rel === 'tools/index.html' || rel === 'low-income-programs/index.html' || rel === 'studies/2026-medicaid-snap-senior-gap-report/index.html') return true;
  if (rel === 'medicaid/2027-changes/index.html' || rel === 'medicaid/work-requirements/index.html' || rel === 'medicaid/retroactive-coverage/index.html') return true;
  if (rel === 'long-term-care/medicaid-planning/index.html') return true;
  if (html.includes('data-medicaid-2027-callout="ltc-general"')) return true;
  if (html.includes('retroactive coverage calculator') && /(florida|tennessee|arkansas|oklahoma)/.test(rel)) return true;
  return false;
}
function stampDateVal(html, dateStr, labelStr) {
  html = html.replace(/("dateModified"\s*:\s*")\d{4}-\d{2}-\d{2}(")/g, '$1' + dateStr + '$2');
  html = html.replace(/(<time\s+datetime=")[^"]+("[^>]*>)[^<]*(<\/time>)/g, '$1' + dateStr + '$2' + labelStr + '$3');
  html = html.replace(/Updated:?\s*December\s+\d{1,2},\s+2026/g, (m) => m.replace(/December\s+\d{1,2},\s+2026/, labelStr));
  html = html.replace(/Updated:?\s*May\s+\d{1,2},\s+2026/g, (m) => m.replace(/May\s+\d{1,2},\s+2026/, labelStr));
  return html;
}
function isChangedPage(rel, html) {
  if (html.includes('data-medicaid-2027-callout')) return true;
  if (html.includes('retroactive coverage calculator') && html.includes('Public Law 119-21')) return true;
  // Do not rewrite the three Part B pages; another worker owns those files.
  if (rel === 'medicaid/index.html' && html.includes('medicaid-2027-law-hub')) return true;
  if (rel === 'medicaid/application/index.html') return true;
  if (rel === 'long-term-care/nursing-homes/index.html' || rel === 'long-term-care/medicaid-planning/index.html') return true;
  return false;
}

function stampDate(html) {
  html = html.replace(/("dateModified"\s*:\s*")\d{4}-\d{2}-\d{2}(")/g, '$1' + NEW_DATE + '$2');
  html = html.replace(/(<time\s+datetime=")[^"]+("[^>]*>)[^<]*(<\/time>)/g, '$1' + NEW_DATE + '$2' + NEW_LABEL + '$3');
  html = html.replace(/Updated:?\s*December\s+\d{1,2},\s+2026/g, (m) => m.replace(/December\s+\d{1,2},\s+2026/, NEW_LABEL));
  html = html.replace(/Updated:?\s*May\s+\d{1,2},\s+2026/g, (m) => m.replace(/May\s+\d{1,2},\s+2026/, NEW_LABEL));
  return html;
}


function unescapeRules(html) {
  if (!html.includes('&lt;/p&gt;') && !html.includes('&lt;li') && !html.includes('&lt;a ')) return html;
  // Narrative HTML is escaped by the generator. Decode escaped tags regardless of the opening sentence.
  return html.replace(/&lt;(\/?)(p|ul|ol|li|a)\b([\s\S]*?)&gt;/g, (chunk, close, tag, attrs) => {
    const decodedAttrs = attrs
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/&amp;/g, '&');
    return '<' + close + tag + decodedAttrs + '>';
  });
}

const files = [];
walk(ROOT, files);
let unescaped = 0;
for (const file of files) {
  const html = fs.readFileSync(file, 'utf8');
  const next = unescapeRules(html);
  if (next !== html) {
    fs.writeFileSync(file, next);
    unescaped++;
  }
}
console.log('[audit] unescaped retroactive rule blocks', unescaped);

let stamped = 0;
const changedUrls = new Set();
for (const file of files) {
  const rel = path.relative(ROOT, file).replace(/\\/g, '/');
  let html = fs.readFileSync(file, 'utf8');
  if (isRound2ChangedPage(rel, html)) {
    const next = stampDateVal(html, R2_DATE, R2_LABEL);
    if (next !== html) {
      fs.writeFileSync(file, next);
      stamped++;
    }
    changedUrls.add(urlOf(file));
    continue;
  }
  if (!isChangedPage(rel, html)) continue;
  const next = stampDate(html);
  if (next !== html) {
    fs.writeFileSync(file, next);
    stamped++;
  }
  changedUrls.add(urlOf(file));
}
console.log('[audit] stamped changed pages', stamped, 'changed urls', changedUrls.size);

function pageDate(urlPath) {
  let rel = urlPath.replace(/^\//, '');
  if (!rel || rel.endsWith('/')) rel += 'index.html';
  const file = path.join(ROOT, rel);
  if (!fs.existsSync(file)) return null;
  const html = fs.readFileSync(file, 'utf8');
  const m = html.match(/"dateModified"\s*:\s*"(\d{4}-\d{2}-\d{2})"/);
  if (m) return m[1];
  const t = html.match(/<time\s+datetime="(\d{4}-\d{2}-\d{2})"/);
  if (t) return t[1];
  return null;
}

let lastmodUpdated = 0;
const dateCounts = {};
for (const name of fs.readdirSync(ROOT)) {
  if (!/^sitemap-.*\.xml$/.test(name)) continue;
  const fp = path.join(ROOT, name);
  let xml = fs.readFileSync(fp, 'utf8');
  let touched = false;
  xml = xml.replace(/<loc>(https:\/\/seniorbenefitscarefinder\.com([^<]*))<\/loc>\s*<lastmod>([^<]*)<\/lastmod>/g, (all, loc, urlPath, curDate) => {
    const d = pageDate(urlPath || '/');
    if (d && (d === '2026-12-29' || d === '2026-12-30')) {
      dateCounts[d] = (dateCounts[d] || 0) + 1;
      lastmodUpdated++;
      touched = true;
      return '<loc>' + loc + '</loc><lastmod>' + d + '</lastmod>';
    }
    dateCounts[curDate] = (dateCounts[curDate] || 0) + 1;
    return all;
  });
  if (touched) fs.writeFileSync(fp, xml);
}
console.log('[audit] sitemap url lastmods rewritten', lastmodUpdated, JSON.stringify(dateCounts));


const indexPath = path.join(ROOT, 'sitemap.xml');
if (fs.existsSync(indexPath)) {
  let idx = fs.readFileSync(indexPath, 'utf8');
  idx = idx.replace(/<loc>https:\/\/seniorbenefitscarefinder\.com\/(sitemap-[^<]+)<\/loc>\s*<lastmod>[^<]*<\/lastmod>/g, (all, name) => {
    const child = path.join(ROOT, name);
    let max = '2026-12-27';
    if (fs.existsSync(child)) {
      const dates = [...fs.readFileSync(child, 'utf8').matchAll(/<lastmod>(\d{4}-\d{2}-\d{2})<\/lastmod>/g)].map(m => m[1]);
      if (dates.length) max = dates.sort().slice(-1)[0];
    }
    return '<loc>https://seniorbenefitscarefinder.com/' + name + '</loc><lastmod>' + max + '</lastmod>';
  });
  fs.writeFileSync(indexPath, idx);
  console.log('[audit] sitemap index lastmods updated');
}

// Shared binder product name and shared 50-state work-requirement table.
(function syncSharedSources() {
  const binder = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/binder-product.json'), 'utf8'));
  const label = binder.name + ' (' + binder.priceNote + ')';
  const pages = [
    'medicaid/2027-changes/index.html',
    'medicaid/work-requirements/index.html',
    'medicaid/retroactive-coverage/index.html',
  ];
  let binderUpdates = 0;
  for (const rel of pages) {
    const fp = path.join(ROOT, rel);
    if (!fs.existsSync(fp)) continue;
    let html = fs.readFileSync(fp, 'utf8');
    const safeLabel = label.replace(/&/g, '&amp;');
    const next = html.replace(/(<a href="\/senior-benefits-binder\/" class="m27-link">)([^<]*)(<\/a>)/g, function(_, a, _b, c) { return a + safeLabel + c; });
    if (next !== html) {
      fs.writeFileSync(fp, next);
      binderUpdates++;
    }
  }
  console.log('[audit] binder product name synced', binderUpdates, label);

  const states = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/medicaid-2027-states.json'), 'utf8'));
  const work = path.join(ROOT, 'medicaid/work-requirements/index.html');
  let html = fs.readFileSync(work, 'utf8');
  const encoded = JSON.stringify(states);
  const next = html.replace(/var STATES = \{[\s\S]*?\};/, 'var STATES = ' + encoded + ';');
  if (next !== html) fs.writeFileSync(work, next);
  html = fs.readFileSync(work, 'utf8');
  const nd = states.ND && states.ND.portalUrl;
  if (nd) {
    html = html.replace(/https:\/\/apps\.nd\.gov\/dhs\/sp\//g, nd);
    fs.writeFileSync(work, html);
  }
  console.log('[audit] state table synced from data/medicaid-2027-states.json');
})();

(function addTopPageGuideLinks() {
  const targets = [
    ['index.html', '/medicaid/2027-changes/', 'See the <a href="/medicaid/2027-changes/">Medicaid changes 2027</a> guide for work requirements, retroactive coverage, and 6-month renewals.'],
    ['senior-financial-assistance/index.html', '/medicaid/2027-changes/', 'If you also use Medicaid, read the <a href="/medicaid/2027-changes/">Medicaid changes 2027</a> guide before a renewal or a new application.'],
    ['senior-discounts/index.html', '/medicaid/2027-changes/', 'Some discounts depend on Medicaid. The <a href="/medicaid/2027-changes/">Medicaid changes 2027</a> guide explains the 2027 work, renewal, and retroactive-coverage rules.'],
    ['low-income-programs/california/index.html', '/medicaid/2027-changes/', 'California Medi-Cal applicants should also read <a href="/medicaid/2027-changes/">Medicaid changes 2027</a> and check <a href="/medicaid/work-requirements/">Medicaid work requirements by state</a>.'],
    ['low-income-programs/north-carolina/index.html', '/medicaid/2027-changes/', 'North Carolina Medicaid applicants should also read <a href="/medicaid/2027-changes/">Medicaid changes 2027</a> and check <a href="/medicaid/work-requirements/">Medicaid work requirements by state</a>.'],
    ['home-care/cost/new-york/rochester/index.html', '/medicaid/retroactive-coverage/', 'If Medicaid may pay for earlier home-care bills, use the <a href="/medicaid/retroactive-coverage/">Medicaid retroactive coverage 2027</a> calculator.'],
    ['low-income-programs/snap/california/index.html', '/medicaid/work-requirements/', 'SNAP rules are separate from Medicaid. For the 2027 Medicaid work rule, see <a href="/medicaid/work-requirements/">Medicaid work requirements 2027</a>.'],
    ['low-income-programs/snap/ohio/index.html', '/medicaid/work-requirements/', 'SNAP rules are separate from Medicaid. For the 2027 Medicaid work rule, see <a href="/medicaid/work-requirements/">Medicaid work requirements 2027</a>.'],
    ['low-income-programs/snap/south-carolina/index.html', '/medicaid/work-requirements/', 'SNAP rules are separate from Medicaid. For the 2027 Medicaid work rule, see <a href="/medicaid/work-requirements/">Medicaid work requirements 2027</a>.'],
    ['low-income-programs/snap/pennsylvania/index.html', '/medicaid/work-requirements/', 'SNAP rules are separate from Medicaid. For the 2027 Medicaid work rule, see <a href="/medicaid/work-requirements/">Medicaid work requirements 2027</a>.'],
    ['low-income-programs/snap/north-carolina/index.html', '/medicaid/work-requirements/', 'SNAP rules are separate from Medicaid. For the 2027 Medicaid work rule, see <a href="/medicaid/work-requirements/">Medicaid work requirements 2027</a>.'],
    ['low-income-programs/snap/wisconsin/index.html', '/medicaid/work-requirements/', 'SNAP rules are separate from Medicaid. For the 2027 Medicaid work rule, see <a href="/medicaid/work-requirements/">Medicaid work requirements 2027</a>.'],
    ['low-income-programs/snap/washington/index.html', '/medicaid/work-requirements/', 'SNAP rules are separate from Medicaid. For the 2027 Medicaid work rule, see <a href="/medicaid/work-requirements/">Medicaid work requirements 2027</a>.'],
    ['low-income-programs/snap/massachusetts/index.html', '/medicaid/work-requirements/', 'SNAP rules are separate from Medicaid. For the 2027 Medicaid work rule, see <a href="/medicaid/work-requirements/">Medicaid work requirements 2027</a>.'],
    ['low-income-programs/snap/index.html', '/medicaid/work-requirements/', 'SNAP rules are separate from Medicaid. For the 2027 Medicaid work rule, see <a href="/medicaid/work-requirements/">Medicaid work requirements 2027</a>.'],
    ['low-income-programs/housing-assistance/california/index.html', '/medicaid/2027-changes/', 'Housing help is separate from Medicaid. The <a href="/medicaid/2027-changes/">Medicaid changes 2027</a> guide covers work requirements, renewals, and retroactive coverage.'],
    ['low-income-programs/housing-assistance/texas/index.html', '/medicaid/2027-changes/', 'Housing help is separate from Medicaid. The <a href="/medicaid/2027-changes/">Medicaid changes 2027</a> guide covers work requirements, renewals, and retroactive coverage.'],
    ['low-income-programs/housing-assistance/north-carolina/index.html', '/medicaid/2027-changes/', 'Housing help is separate from Medicaid. The <a href="/medicaid/2027-changes/">Medicaid changes 2027</a> guide covers work requirements, renewals, and retroactive coverage.'],
    ['providers/rehabilitation-centers/index.html', '/medicaid/retroactive-coverage/', 'If Medicaid may cover earlier rehab or nursing bills, check <a href="/medicaid/retroactive-coverage/">Medicaid retroactive coverage 2027</a>.'],
    ['senior-financial-assistance/index.html', '/medicaid/work-requirements/', 'For exemptions from the 2027 rule, use the <a href="/medicaid/work-requirements/">Medicaid work requirements</a> guide.'],
  ];
  let added = 0;
  for (const [rel, href, sentence] of targets) {
    const fp = path.join(ROOT, rel);
    if (!fs.existsSync(fp)) continue;
    let html = fs.readFileSync(fp, 'utf8');
    const mainStart = html.indexOf('<main');
    const mainEnd = html.indexOf('</main>');
    if (mainStart < 0 || mainEnd < 0) continue;
    const main = html.slice(mainStart, mainEnd);
    if (main.includes('data-top-guide-link="' + href + '"')) continue;
    if (main.includes('href="' + href + '"') && rel !== 'senior-financial-assistance/index.html') continue;
    const snippet = '\n    <p data-top-guide-link="' + href + '">' + sentence + '</p>\n';
    const intro = html.indexOf('<div class="intro-text">', mainStart);
    let insertAt = -1;
    if (intro >= 0 && intro < mainEnd) {
      const close = html.indexOf('</div>', intro);
      if (close > 0 && close < mainEnd) insertAt = close + 6;
    }
    if (insertAt < 0) {
      const h1 = html.indexOf('</h1>', mainStart);
      if (h1 > 0 && h1 < mainEnd) insertAt = h1 + 5;
    }
    if (insertAt < 0) continue;
    html = html.slice(0, insertAt) + snippet + html.slice(insertAt);
    fs.writeFileSync(fp, html);
    added++;
  }
  console.log('[audit] top-page guide links added', added);
})();


// Round 4: restore the application-hub binder card and clickable federal source links.
(function restoreApplicationHubCard() {
  const fp = path.join(ROOT, 'medicaid/application/index.html');
  if (!fs.existsSync(fp)) return;
  let html = fs.readFileSync(fp, 'utf8');
  const LAW = 'https://www.congress.gov/119/plaws/publ21/PLAW-119publ21.htm';
  const CIB = 'https://www.medicaid.gov/federal-policy-guidance/downloads/cib111826.pdf';
  html = html.replace(
    'Medicaid application sources: Public Law 119-21, Section 71112, and CMS guidance. Check dates with the retroactive coverage calculator.',
    'Medicaid application sources: <a href="' + LAW + '">Public Law 119-21, Section 71112</a> and <a href="' + CIB + '">CMS guidance</a>. Check dates with the <a href="/medicaid/retroactive-coverage/">retroactive coverage calculator</a>.'
  );
  const productName = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/binder-product.json'), 'utf8')).name;
  const productHtml = productName.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const binderPhrase = 'printable 16-page ' + productHtml;
  const card = '<!-- sitewide-binder-cta-start -->\n    <aside class="binder-callout sitewide-binder-cta" aria-label="Printable 2026 senior benefits application binder">\n      <h3>Keep Your Medicaid Paperwork &amp; 60-Month Look-Back Organized</h3>\n      <p class="binder-copy">Most first-time Medicaid delays happen over a missing bank statement or a missed 10-day verification deadline. Our $24 ' + binderPhrase + ' includes the 2026 federal limit tables, an account-by-account 60-month look-back log, and plain-English appeal templates you can print at home.</p>\n      <a class="binder-cta" href="/senior-benefits-binder/">See What\'s Inside the $24 Binder &rarr;</a>\n    </aside>\n<!-- sitewide-binder-cta-end -->\n';
  const main = html.match(/<main\b[^>]*>[\s\S]*?<\/main>/i);
  if (main && !main[0].includes('Keep Your Medicaid Paperwork')) {
    if (html.includes('<section class="section hub-faq-section">')) {
      html = html.replace('<section class="section hub-faq-section">', card + '    <section class="section hub-faq-section">');
    } else {
      html = html.replace('</main>', card + '  </main>');
    }
  }
  html = html.replace(/<!-- sitewide-binder-cta-start -->[\s\S]*?<!-- sitewide-binder-cta-end -->/, (existing) =>
    existing.split('printable 16-page Senior Benefits Binder').join(binderPhrase));
  fs.writeFileSync(fp, html);
  console.log('[audit] application hub binder and source links restored');
})();

// Decode HTML entities stored inside JSON-LD text. Visible HTML text is unchanged.
(function decodeJsonLdEntities() {
  const files = [];
  walk(ROOT, files);
  let pages = 0;
  const named = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0' };
  const entity = /&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos|nbsp);/gi;
  function decode(value) {
    if (typeof value === 'string') {
      return value.replace(entity, (all, key) => {
        if (key[0] !== '#') return named[key.toLowerCase()];
        const n = key[1].toLowerCase() === 'x' ? parseInt(key.slice(2), 16) : parseInt(key.slice(1), 10);
        return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : all;
      });
    }
    if (Array.isArray(value)) return value.map(decode);
    if (value && typeof value === 'object') {
      return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, decode(v)]));
    }
    return value;
  }
  for (const file of files) {
    const html = fs.readFileSync(file, 'utf8');
    const next = html.replace(/<script([^>]*type=["']application\/ld\+json["'][^>]*)>([\s\S]*?)<\/script>/gi, (all, attrs, body) => {
      if (!body.match(entity)) return all;
      try {
        const parsed = JSON.parse(body);
        return '<script' + attrs + '>' + JSON.stringify(decode(parsed)).replace(/</g, '\\u003c') + '<\/script>';
      } catch (_) {
        return all;
      }
    });
    if (next !== html) {
      fs.writeFileSync(file, next);
      pages++;
    }
  }
  console.log('[audit] JSON-LD entities decoded on', pages, 'pages');
})();

(function canonicalizeVancouverDuplicates() {
  const pairs = [
    ['medicaid/eligibility/washington/vancouver/index.html', 'https://seniorbenefitscarefinder.com/medicaid/eligibility/washington/vancouver-wa/'],
    ['assisted-living/cost/washington/vancouver/index.html', 'https://seniorbenefitscarefinder.com/assisted-living/cost/washington/vancouver-wa/'],
  ];
  for (const [rel, canon] of pairs) {
    const fp = path.join(ROOT, rel);
    if (!fs.existsSync(fp)) continue;
    let html = fs.readFileSync(fp, 'utf8');
    html = html.replace(/<link rel="canonical" href="[^"]+"\s*\/?>/i, '<link rel="canonical" href="' + canon + '">');
    fs.writeFileSync(fp, html);
  }
  const drops = [
    'https://seniorbenefitscarefinder.com/medicaid/eligibility/washington/vancouver/',
    'https://seniorbenefitscarefinder.com/assisted-living/cost/washington/vancouver/',
  ];
  const maps = [];
  walk(ROOT, maps);
  // walk collects html only; handle sitemaps separately
  for (const name of fs.readdirSync(ROOT)) {
    if (!name.startsWith('sitemap') || !name.endsWith('.xml')) continue;
    const fp = path.join(ROOT, name);
    let xml = fs.readFileSync(fp, 'utf8');
    let changed = false;
    for (const url of drops) {
      const re = new RegExp('\\s*<url><loc>' + url.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '</loc>[\\s\\S]*?</url>', 'g');
      const next = xml.replace(re, '');
      if (next !== xml) { xml = next; changed = true; }
    }
    if (changed) fs.writeFileSync(fp, xml);
  }
  console.log('[audit] Vancouver duplicate canonicals set');
})();


(function finishRepeatedLabelsAndInternalLinks() {
  const eligibility = path.join(ROOT, 'medicaid/eligibility/index.html');
  if (fs.existsSync(eligibility)) {
    const h = fs.readFileSync(eligibility, 'utf8');
    const n = h.split('Because Medicaid Eligibility eligibility limits,').join('Because Medicaid eligibility limits,');
    if (n !== h) fs.writeFileSync(eligibility, n);
  }

  const files = [];
  walk(ROOT, files);
  let changed = 0;
  for (const file of files) {
    const h = fs.readFileSync(file, 'utf8');
    let n = h;
    if (/washington\/vancouver/.test(h)) {
      n = n.replace(/<a\b[^>]*>/gi, tag => tag.replace(
        /(\bhref\s*=\s*["'])((?:https:\/\/seniorbenefitscarefinder\.com)?\/(?:medicaid\/eligibility|assisted-living\/cost)\/washington\/vancouver)(\/?)(?=["'#?])/gi,
        (all, prefix, url) => prefix + url + '-wa/'
      ));
    }
    const rel = path.relative(ROOT, file).split(path.sep).join('/');
    if (/(^|\/)virginia\/washington-dc\/index\.html$/.test(rel)) {
      n = n.replace(/(<section class="related-section" id="city-guides">\s*<h2>)([^<]*?) (?:for other Virginia cities|for nearby Virginia cities)<\/h2>/g,
        (_, open, heading) => open + heading.replace(/ eligibility guides$/i, ' guides') + ' for other cities in the region</h2>');
    }
    if (n !== h) { fs.writeFileSync(file, n); changed++; }
  }
  console.log('[audit] existing Vancouver links and DC related-city headings updated on', changed, 'pages');
})();

require('../engines/lib/display-place-names').formatLegacyPlaceNames(ROOT, walk);

// The earlier pass adds callouts before escaped retroactive blocks are restored.
// Merge the restored Florida application blocks into their existing callout now.
(function finishFloridaApplicationBlocks() {
  const dir = path.join(ROOT, 'medicaid/application/florida');
  const files = [];
  if (fs.existsSync(dir)) walk(dir, files);
  const fl = require('../engines/lib/florida-medicaid-callouts');
  let count = 0;
  for (const file of files) {
    const h = fs.readFileSync(file, 'utf8');
    if (!h.includes('data-medicaid-2027-callout="application"')) continue;
    const n = fl.removeOlderFloridaBlock(h);
    if (n !== h) { fs.writeFileSync(file, n, 'utf8'); count++; }
  }
  console.log('[audit] merged older Florida application blocks on', count, 'pages');
})();

// Intro rewrite reverted: keep main generic introductions.

(function finishGuideAndHubWording() {
  const targets = new Set([
    'index.html', 'tools/index.html', 'medicaid/index.html',
    'medicaid/work-requirements/index.html', 'medicaid/2027-changes/index.html',
    'medicaid/retroactive-coverage/index.html'
  ]);
  let count = 0;
  for (const file of files) {
    if (!fs.existsSync(file)) continue;
    const rel = path.relative(ROOT, file).split(path.sep).join('/');
    const h = fs.readFileSync(file, 'utf8');
    let n = h;
    if (targets.has(rel)) {
      n = n.split('under old vs. 2027 federal rules').join('under current rules and the rules starting in 2027')
           .split('under old vs. 2027 rules').join('under current rules and the rules starting in 2027')
           .split('>Old vs. 2027 Rules<').join('>Current Rules vs. 2027 Rules<');
    }
    if (n.includes('class="content-section sitewide-utility-context"')) {
      n = n.replace(/<!-- sitewide-utility-context-start -->[\s\S]*?<!-- sitewide-utility-context-end -->/g, block => {
        const heading = block.match(/<h2>How to Use Our 2026 ([^<]+) State (?:&amp;|&) City Guides<\/h2>/);
        if (!heading) return block;
        const labels = {
          "Assisted Living Care Levels": "assisted living care levels",
          "Elder Abuse Protection": "protection from elder abuse",
          "Home Care Services": "home care services",
          "Medicaid Waiver Programs": "Medicaid waiver programs",
          "Medicare Advantage": "Medicare Advantage",
          "Medicare Supplement (Medigap)": "Medicare Supplement (Medigap)",
          "Medigap Plan Comparison": "Medigap plan comparisons",
          "Memory Care": "memory care",
          "Palliative Care": "palliative care",
          "Patient Assistance Programs": "patient assistance programs",
          "Prescription Assistance Programs": "prescription assistance programs",
          "Respite Care": "respite care",
          "SSI Disability Benefits": "SSI disability benefits",
          "Senior Estate Planning": "estate planning for seniors",
          "Social Security": "Social Security",
          "Social Security Disability (SSDI)": "Social Security Disability (SSDI)",
          "VA Veterans Pension": "VA Veterans Pension",
          'Low Income Programs': 'low-income programs',
          'Long Term Care': 'long-term care',
          'Senior Legal': 'senior legal assistance',
          'Prescription Assistance': 'prescription assistance',
          'Medicaid Eligibility': 'Medicaid eligibility',
          'Medicaid Application': 'Medicaid applications'
        };
        const topic = heading[1];
        const natural = labels[topic] || topic;
        return block
          .split('Because ' + topic + ' eligibility limits,').join('Because eligibility limits for ' + natural + ',')
          .split('across our ' + topic + ' pages').join('across our guides to ' + natural)
          .split('private application preparer for ' + topic + ' help').join('private application preparer for help with ' + natural).split('<h2>How to Use Our 2026 Medicaid Waiver Programs State &amp; City Guides</h2>').join('<h2>How to Use Our 2026 Medicaid Waiver Guides by State and City</h2>');
      });
    }
    if (n !== h) {
      fs.writeFileSync(file, n);
      count++;
    }
  }
  console.log('[audit] corrected calculator and hub wording on', count, 'pages');
})();

(function finishDistrictArticles() {
  const rx = /\b(in|across|requires|is)(\s+)District of Columbia\b/gi;
  const fix = t => t.replace(rx, '$1$2the District of Columbia');
  const all = [];
  walk(ROOT, all);
  let changed = 0;
  for (const file of all) {
    const h = fs.readFileSync(file, 'utf8');
    if (!/District of Columbia/i.test(h)) continue;
    rx.lastIndex = 0;
    if (!rx.test(h.replace(/<[^>]+>/g, ' ')) && !rx.test(h)) continue;
    let n = h.split(/(<!--[\s\S]*?-->|<script\b[^>]*>[\s\S]*?<\/script>|<style\b[^>]*>[\s\S]*?<\/style>|<[^>]+>)/gi).map((part, i) => {
      if (i % 2 === 0) return part.split(/(https?:\/\/[^\s<>"']+)/g).map((t, j) => j % 2 ? t : fix(t)).join('');
      if (/^<script\b[^>]*type=["']application\/ld\+json["']/i.test(part)) return fix(part);
      if (/^<(?:script|style|!--)/i.test(part)) return part;
      return part.replace(/(\s(?:title|alt|aria-label|content)\s*=\s*)(["'])(.*?)\2/gi,
        (whole, prefix, quote, value) => prefix + quote + (/^(?:https?:\/\/|\/)/.test(value) ? value : fix(value)) + quote);
    }).join('');
    // Handle a preposition immediately before a linked District name.
    rx.lastIndex = 0;
    const tokens = n.split(/(<!--[\s\S]*?-->|<script\b[^>]*>[\s\S]*?<\/script>|<style\b[^>]*>[\s\S]*?<\/style>|<[^>]+>)/gi);
    for (let i = 2; i < tokens.length; i += 2) {
      if (!/^District of Columbia\b/.test(tokens[i])) continue;
      let j = i - 2;
      if (j < 0) continue;
      const between = tokens.slice(j + 1, i).filter((_, k) => k % 2 === 0);
      if (!between.every(t => /^<\/?(?:a|span|strong|em|b)\b[^>]*>$/i.test(t))) continue;
      if (/\b(?:in|across|requires|is)\s*$/i.test(tokens[j])) tokens[i] = 'the ' + tokens[i];
    }
    n = tokens.join('');
    if (n !== h) { fs.writeFileSync(file, n); changed++; }
  }
  console.log('[audit] District of Columbia articles corrected on', changed, 'pages');
})();

(function syncDistrictProviderSitemap() {
  let count = 0;
  for (const name of fs.readdirSync(ROOT)) {
    if (!/^sitemap-.*\.xml$/.test(name)) continue;
    const fp = path.join(ROOT, name);
    const xml = fs.readFileSync(fp, 'utf8');
    const next = xml.replace(/<loc>(https:\/\/seniorbenefitscarefinder\.com(\/providers\/[^<]*\/district-of-columbia\/))<\/loc>\s*<lastmod>([^<]*)<\/lastmod>/g,
      (all, loc, urlPath, current) => {
        const d = pageDate(urlPath);
        if (!d || d === current) return all;
        count++;
        return '<loc>' + loc + '</loc><lastmod>' + d + '</lastmod>';
      });
    if (next !== xml) fs.writeFileSync(fp, next);
  }
  console.log('[audit] DC provider sitemap dates synchronized', count);
})();

(function finishStaticGuideAndBinderText() {
  const product = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/binder-product.json'), 'utf8')).name;
  const productHtml = product.replace(/&/g, '&amp;');
  const guideReplacements = {
    'medicaid/2027-changes/index.html': [
      ['>Old Rule (Through Dec 31, 2026)<', '>Current Rule (Through Dec 31, 2026)<']
    ],
    'medicaid/retroactive-coverage/index.html': [
      ['under old vs. 2027 rules', 'under current rules and the rules starting in 2027'],
      ['>Old vs. 2027 Rules<', '>Current Rules vs. 2027 Rules<'],
      ['2026 (Old Rule)', '2026 (Current Rule)'],
      ['Old Rule vs. 2027 Rule: Side-by-Side Comparison', 'Current Rule vs. 2027 Rule: Side-by-Side Comparison']
    ],
    'home-care/agencies/index.html': [
      ['High staff turnover is the top complaint in in-home care.', 'High staff turnover is the top complaint about in-home care.']
    ],
    'senior-benefits-binder/index.html': [
      ['2026 Senior Benefits, SNAP and Medicaid Application Binder', productHtml]
    ],
    'senior-benefits-binder/binder-cover.svg': [
      ['2026 Senior Benefits, SNAP and Medicaid Application Binder', productHtml]
    ]
  };
  for (const [rel, replacements] of Object.entries(guideReplacements)) {
    const file = path.join(ROOT, rel);
    if (!fs.existsSync(file)) continue;
    const before = fs.readFileSync(file, 'utf8');
    let after = before;
    for (const [from, to] of replacements) after = after.split(from).join(to);
    if (after !== before) fs.writeFileSync(file, after);
  }
})();

(function clarifyDistrictCityName() {
  const file = path.join(ROOT, 'medicaid/eligibility/virginia/washington-dc/index.html');
  if (!fs.existsSync(file)) return;
  const before = fs.readFileSync(file, 'utf8');
  const after = before
    .split('Coverage for seniors 65+ in Washington with disabilities')
    .join('Coverage for seniors 65+ in Washington, DC with disabilities')
    .split('Waiver program for in-home care in Washington as an alternative')
    .join('Waiver program for in-home care in Washington, DC as an alternative');
  if (after !== before) fs.writeFileSync(file, after);
})();



(function finishProofreadAndDistrictProviders() {
  const cats = ['nursing-homes','home-health-agencies','hospice-providers','assisted-living-facilities','adult-day-care'];
  for (const cat of cats) {
    const src = path.join(ROOT, 'providers', cat, 'virginia', 'washington-dc', 'index.html');
    const dest = path.join(ROOT, 'providers', cat, 'district-of-columbia', 'index.html');
    if (!fs.existsSync(src) || !fs.existsSync(dest)) continue;
    let h = fs.readFileSync(src, 'utf8');
    const destBefore = fs.readFileSync(dest, 'utf8');
    const destCrumb = destBefore.match(/<ol class="breadcrumbs"[\s\S]*?<\/ol>/);
    const from = '/providers/' + cat + '/virginia/washington-dc/';
    const to = '/providers/' + cat + '/district-of-columbia/';
    h = h.split(from).join(to);
    h = h.replace(/<section class="related-section" id="city-guides">[\s\S]*?<\/section>/g, '');
    if (destCrumb) {
      h = h.replace(/<ol class="breadcrumbs"[\s\S]*?<\/ol>/, destCrumb[0]);
      const h1 = (h.match(/<h1[^>]*>([\s\S]*?)<\/h1>/) || [])[1];
      if (h1) {
        const h1Text = h1.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
        h = h.replace(/(<ol class="breadcrumbs"[\s\S]*?<span class="current" itemprop="name">)([\s\S]*?)(<\/span>)/, (_, a, _b, c) => a + h1Text + c);
      }
    }
    // Preserve the destination page's own indexing directives.
    const robotsRe = /<meta\b[^>]*\bname\s*=\s*["'](?:robots|googlebot|bingbot)["'][^>]*>/gi;
    const destRobots = destBefore.match(robotsRe) || [];
    let robotIndex = 0;
    h = h.replace(robotsRe, () => robotIndex < destRobots.length ? destRobots[robotIndex++] : '');
    if (robotIndex < destRobots.length) {
      h = h.replace(/<\/head>/i, () => destRobots.slice(robotIndex).join('\n') + '\n</head>');
    }
    fs.writeFileSync(dest, h);
  }
  const sourcedCosts = JSON.parse(fs.readFileSync(path.join(ROOT, 'engines/data/sources/senior-benefits-sourced-2026.json'), 'utf8'));
  const dcAl = sourcedCosts.states.DC.careCosts2025.assistedLiving;
  const natAl = sourcedCosts.federal.careCostsNational2025.monthly.assisted_living;
  const dcAssistedPct = (((dcAl - natAl) / natAl) * 100).toFixed(1);

  const mdFixes = [
    ['District of Columbia Medicaid (HealthChoice)', 'DC Medicaid (Department of Health Care Finance)'],
    ['District of Columbia Long-Term Care Ombudsman Program (410-767-1100)', 'DC Long-Term Care Ombudsman Program (Legal Counsel for the Elderly) (202-434-2190)'],
    ['District of Columbia Long-Term Care Ombudsman Program', 'DC Long-Term Care Ombudsman Program (Legal Counsel for the Elderly)'],
    ['410-767-1100', '202-434-2190'],
    ['District of Columbia Department of Health — Office of Health Care Quality (OHCQ)', 'DC Health — Health Regulation and Licensing Administration (HRLA)'],
    ['District of Columbia Department of Health (855-642-8572)', 'DC Department of Health Care Finance (DHCF) (855-532-5465)'],
    ['855-642-8572', '855-532-5465'],
    ['Home and Community-Based Options Waiver', 'Elderly and Persons with Physical Disabilities (EPD) Waiver'],
    ['Hebrew Home Of Greater Washington', 'Lisner Louise Dickson Hurthome'],
    ['221 certified', '16 certified'],
    ['across 221 ', 'across 16 '],
    ['106 rated 4', '8 rated 4'],
    ['106 (48%)', '8 (50%)'],
    ['214 accepting', '16 accepting'],
    ['214 of the facilities', '16 of the facilities'],
    ['77 have 1 or 2 stars', '5 have 1 or 2 stars'],
    ['average of 3.3 out of 5', 'average of 3.5 out of 5'],
    ['$12,927', '$12,228'],
    ['$7,173', '$9,845'],
    ['15.7% above the $6,200/month national median', dcAssistedPct + '% above the $6,200/month national median'],
    ['$6,673', '$7,245'],
  ];
  for (const cat of ['memory-care-facilities','rehabilitation-centers']) {
    const dest = path.join(ROOT, 'providers', cat, 'district-of-columbia', 'index.html');
    if (!fs.existsSync(dest)) continue;
    let h = fs.readFileSync(dest, 'utf8');
    for (const [a,b] of mdFixes) h = h.split(a).join(b);
    fs.writeFileSync(dest, h);
  }

  const files = [];
  walk(ROOT, files);
  for (const file of files) {
    const rel = path.relative(ROOT, file).split(path.sep).join('/');
    let h = fs.readFileSync(file, 'utf8');
    const before = h;
    if (rel.includes('washington-dc') || rel.includes('/district-of-columbia/')) {
      h = h.replace(/(<(?:p|li|h2|h3|h4|td|span|a)\b[^>]*>)([\s\S]*?)(<\/(?:p|li|h2|h3|h4|td|span|a)>)/gi, (all, open, inner, close) => {
        if (/<table/i.test(all)) return all;
        let t = inner;
        t = t.replace(/\bin Washington(?!, DC)(?! DC)(?! Ctr)/g, 'in Washington, DC');
        t = t.replace(/\bserving Washington(?!, DC)(?! DC)/g, 'serving Washington, DC');
        t = t.replace(/\bfacilities in Washington(?!, DC)/g, 'facilities in Washington, DC');
        t = t.replace(/Showing (\d+) of (\d+) Washington (?!DC)/g, 'Showing $1 of $2 Washington, DC ');
        t = t.replace(/\bIn Washington,(?! DC)/g, 'In Washington, DC,');
        return open + t + close;
      });
      h = h.replace(/(<span itemprop="name">)Washington(<\/span>)/g, '$1Washington, DC$2');
    }
    if (rel === 'medicare/virginia/washington-dc/index.html') {
      h = h.replace('Special Medicare Programs in Washington, DC', 'Special Medicare Programs in the District of Columbia');
    }
    if (!rel.endsWith('/florida/st-petersburg/index.html')) h = h.replace(/\(Area Agency on Aging PSA \d+\) \(Area Agency on Aging\)/g, (m) => m.replace(' (Area Agency on Aging)', ''));
    h = h.replace(/<strong>Phone:<\/strong> Toll-free:/g, '<strong>Toll-free phone:</strong>');
    h = h.replace(/Before signing an in-home care residency agreement or agency contract/g, 'Before signing a home care agency contract');
    h = h.replace(/Before signing an In-Home Senior Care residency agreement or agency contract/g, 'Before signing a home care agency contract');
    h = h.replace(/Before signing a home care residency agreement or agency contract/g, 'Before signing a home care agency contract');
    h = h.replace(/Before signing a home health care residency agreement or agency contract/g, 'Before signing a home health agency contract');
    h = h.replace(/helps families make a sustainable budget for nursing home\./g, 'helps families make a sustainable budget for nursing home care.');
    h = h.replace(/coordinating nursing home in /g, 'coordinating nursing home care in ');
    h = h.replace(/Forest Hills Of Dc/g, 'Forest Hills of DC');
    h = h.replace(/\bLlc\b/g, 'LLC');
    h = h.replace(/District of Columbia state veterans homes/g, 'veterans homes in the District of Columbia');
    h = h.replace(/Select your state to explore medicaid spend-down options/g, 'Select your state to explore Medicaid spend-down options');
    h = h.replace(/<strong>2026 Quick Answer:<\/strong> In 2027/g, '<strong>Quick answer for 2027:</strong> In 2027');
    if (rel === 'medicaid/2027-changes/index.html' && !h.includes('Some states started earlier, and Alaska has an exemption; see the timeline below. The three federal changes')) {
      h = h.replace('The three federal changes start January 1, 2027:', 'Some states started earlier, and Alaska has an exemption; see the timeline below. The three federal changes start January 1, 2027:');
    }
    if (rel === 'medicaid/spend-down/index.html') {
      const blocks = h.match(/<section class="section hub-faq-section">[\s\S]*?<\/section>/g) || [];
      if (blocks.length > 1 && blocks[0] === blocks[1]) {
        const first = h.indexOf(blocks[0]);
        const second = h.indexOf(blocks[1], first + blocks[0].length);
        if (second >= 0) h = h.slice(0, second) + h.slice(second + blocks[1].length);
      }
    }
    if (h !== before) fs.writeFileSync(file, h);
  }
  console.log('[audit] proofread and district provider pages updated');
})();


(function clarifyLtcMedianNote() {
  const files = [];
  walk(ROOT, files);
  let n = 0;
  for (const file of files) {
    const rel = path.relative(ROOT, file).split(path.sep).join('/');
    if (!rel.startsWith('long-term-care/')) continue;
    let h = fs.readFileSync(file, 'utf8');
    const next = h.replace(/Figures are CareScout 2025 medians \(([^()]+?) statewide medians \(semi-private nursing home room; home care at 44 hours a week\)\)\./g,
      'Figures are CareScout 2025 $1 medians. Home care is based on 44 hours a week.');
    if (next !== h) { fs.writeFileSync(file, next); n++; }
  }
  console.log('[audit] clarified LTC median notes on', n, 'pages');
})();


(function restoreMainBoilerplateIntros() {
  const readable = require('../engines/lib/readable-intros');
  const labels = {
    'medicaid/spend-down': 'Medicaid Spend Down',
    'medicaid/waiver-programs': 'Medicaid Waiver Help',
    'medicaid/home-care-waivers': 'Medicaid Home Care Waivers',
    'medicaid/application': 'Medicaid application Help',
    'medicaid/eligibility': 'Medicaid eligibility',
    'long-term-care/nursing-homes': 'Nursing Home Help',
    'long-term-care/insurance': 'Long-Term Care Insurance',
    'long-term-care/medicaid-planning': 'Long-Term Care Medicaid Help',
    'veterans-benefits/health-care': 'VA Health Care',
    'social-security/retirement-planning': 'Social Security Planning',
    'social-security/disability': 'SSDI Benefits',
    'social-security/survivors': 'Survivor Benefits',
    'social-security/retirement': 'Social Security Retirement',
    'prescription-assistance/patient-assistance': 'Patient Assistance',
    'prescription-assistance/discount-cards': 'Rx Discount Cards',
    'prescription-assistance/programs': 'Prescription Assistance',
    'assisted-living/memory-care': 'Memory Care Help',
    'assisted-living/types': 'Assisted Living Options',
    'assisted-living/cost': 'Assisted Living Cost Help',
    'disability-benefits/ssi': 'SSI Benefits',
    'low-income-programs/housing-assistance': 'Senior Housing Assistance',
    'medicare/enrollment': 'Medicare Enrollment',
    'medicare/supplement': 'Medigap Plans',
    'medicare/supplement-plans': 'Medicare Supplement Plans',
    'medicare/eligibility': 'Medicare Eligibility',
    'senior-legal/elder-abuse': 'Elder Abuse Reporting',
    'senior-legal/estate-planning': 'Estate Planning for Seniors',
    'home-care/palliative': 'Palliative Home Care',
    'home-care/services': 'Home Care Services',
    'home-care/agencies': 'Home Care Agencies'
  };
  const topics = {
    'medicaid/application': 'Medicaid application',
    'low-income-programs/liheap': 'LIHEAP Energy Assistance',
    'disability-benefits/ssi': 'SSI Disability Benefits',
    'veterans-benefits/health-care': 'VA Senior Health Care',
    'low-income-programs/housing-assistance': 'Senior Housing Assistance',
    'medicare/supplement-plans': 'Medigap Plan Comparison',
    'prescription-assistance/programs': 'Prescription Assistance Programs',
    'medicaid/spend-down': 'Medicaid spend-down',
    'social-security/disability': 'Social Security Disability (SSDI)',
    'medicare/supplement': 'Medicare Supplement (Medigap)',
    'assisted-living/respite-care': 'Respite Care',
    'medicaid/home-care-waivers': 'Medicaid home-care waivers',
    'senior-legal/elder-abuse': 'Elder Abuse Protection',
    'providers/rehabilitation-centers': 'Rehabilitation Centers',
    'prescription-assistance/discount-cards': 'Senior Prescription Discount Cards',
    'prescription-assistance/patient-assistance': 'Patient Assistance Programs',
    'social-security/survivors': 'Social Security Survivor Benefits',
    'medicare/enrollment': 'Medicare Enrollment',
    'long-term-care/insurance': 'Long-Term Care Insurance',
    'social-security/retirement': 'Social Security Retirement',
    'home-care/palliative': 'Palliative Care',
    'providers/memory-care-facilities': 'Memory Care Facilities',
    'medicaid/waiver-programs': 'Medicaid waiver programs',
    'medicare/eligibility': 'Medicare Eligibility',
    'medicare/advantage': 'Medicare Advantage',
    'veterans-benefits/pension': 'VA Veterans Pension',
    'home-care/fall-prevention': 'Senior Fall Prevention',
    'veterans-benefits/aid-attendance': 'VA Aid & Attendance',
    'medicare/part-d': 'Medicare Part D Prescription Coverage',
    'assisted-living/types': 'Assisted Living Care Levels',
    'long-term-care/nursing-homes': 'Nursing Home Care',
    'social-security/retirement-planning': 'Social Security Retirement Planning',
    'senior-legal/estate-planning': 'Senior Estate Planning',
    'long-term-care/medicaid-planning': 'Long-Term Care Medicaid Planning',
    'home-care/agencies': 'In-Home Care Agencies',
    'home-care/services': 'Home Care Services',
    'assisted-living/memory-care': 'Memory Care',
    'medicaid/eligibility': 'Medicaid eligibility',
    'assisted-living/cost': 'Assisted Living Costs'
  };
  const files = [];
  walk(ROOT, files);
  let intros = 0, helps = 0;
  for (const file of files) {
    const rel = path.relative(ROOT, file).split(path.sep).join('/');
    let h = fs.readFileSync(file, 'utf8');
    const before = h;
    const key = rel.split('/').slice(0, 2).join('/');
    h = h.replace(/<p class="engine-intro">([\s\S]*?)<\/p>/, (all, inner) => {
      const label = labels[key];
      if (!label) return all;
      const text = inner.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
      if (text.startsWith('Use this guide to decide what to check next for ')) return all;
      const probe = readable.makeIntro(rel, 'LOC');
      if (!probe) return all;
      const [pre, post] = probe.split('LOC');
      if (!text.startsWith(pre) || (post && !text.endsWith(post))) return all;
      const loc = text.slice(pre.length, post ? text.length - post.length : undefined);
      if (!loc) return all;
      intros++;
      return '<p class="engine-intro">Use this guide to decide what to check next for ' + label + ' in ' + loc + '. It focuses on eligibility, costs, documents, payment-help options, and practical next steps so seniors and caregivers can move from research to action without guessing.</p>';
    });
    const topic = topics[key];
    if (topic) {
      h = h.replace(/Need help ([\s\S]*?) in ([^?<]+)\? Contact ([\s\S]*?) for free local caseworker guidance, or ask our Senior Benefits AI assistant to walk through 2026 ([\s\S]*?) eligibility rules\./g, (all, _open, geo, office, state) => {
        helps++;
        return 'Need help comparing ' + topic + ' in ' + geo + '? Contact ' + office + ' for free local caseworker guidance, or ask our Senior Benefits AI assistant to walk through 2026 ' + state + ' eligibility limits for ' + topic + '.';
      });
      h = h.replace(/Need help comparing Medicaid Spend-Down in /g, 'Need help comparing Medicaid spend-down in ');
      h = h.replace(/eligibility limits for Medicaid Spend-Down\./g, 'eligibility limits for Medicaid spend-down.');
    }
    if (h !== before) fs.writeFileSync(file, h);
  }
  console.log('[audit] restored main boilerplate intros', intros, 'help paragraphs', helps);
})();

(function restoreDistrictJsonLdBreadcrumbs() {
  const cats = ['nursing-homes','home-health-agencies','hospice-providers','assisted-living-facilities','adult-day-care'];
  let n = 0;
  for (const cat of cats) {
    const dest = path.join(ROOT, 'providers', cat, 'district-of-columbia', 'index.html');
    if (!fs.existsSync(dest)) continue;
    let h = fs.readFileSync(dest, 'utf8');
    const vis = h.match(/<ol class="breadcrumbs"[\s\S]*?<\/ol>/);
    if (!vis) continue;
    const items = [];
    const liRx = /<li\b[^>]*itemprop="itemListElement"[\s\S]*?<\/li>/g;
    let m;
    while ((m = liRx.exec(vis[0]))) {
      const li = m[0];
      const name = ((li.match(/itemprop="name">([\s\S]*?)<\/span>/) || [])[1] || '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
      const href = (li.match(/href="([^"]+)"/) || [])[1] || '';
      items.push({ name, href });
    }
    if (!items.length) continue;
    const list = items.map((it, i) => {
      const obj = { '@type': 'ListItem', position: i + 1, name: it.name };
      if (it.href) obj.item = 'https://seniorbenefitscarefinder.com' + it.href;
      return obj;
    });
    const json = JSON.stringify({ '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: list });
    let replaced = false;
    const next = h.replace(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g, (all, body) => {
      if (replaced) return all;
      let data;
      try { data = JSON.parse(body); } catch (e) { return all; }
      const types = Array.isArray(data) ? data.map(x => x && x['@type']) : [data && data['@type']];
      if (!types.includes('BreadcrumbList')) return all;
      replaced = true;
      return '<script type="application/ld+json">' + json + '</script>';
    });
    if (next !== h) { fs.writeFileSync(dest, next); n++; }
  }
  console.log('[audit] district JSON-LD breadcrumbs regenerated', n);
})();


(function restoreHubUtilitySections() {
  const hubs = {
    'medicaid/waiver-programs/index.html': 'Medicaid Waiver Programs',
    'medicaid/eligibility/index.html': 'Medicaid Eligibility',
    'veterans-benefits/pension/index.html': 'VA Veterans Pension',
    'social-security/disability/index.html': 'Social Security Disability (SSDI)',
    'prescription-assistance/patient-assistance/index.html': 'Patient Assistance Programs',
    'prescription-assistance/programs/index.html': 'Prescription Assistance Programs',
    'assisted-living/respite-care/index.html': 'Respite Care',
    'assisted-living/memory-care/index.html': 'Memory Care',
    'assisted-living/types/index.html': 'Assisted Living Care Levels',
    'disability-benefits/ssi/index.html': 'SSI Disability Benefits',
    'medicare/advantage/index.html': 'Medicare Advantage',
    'medicare/supplement/index.html': 'Medicare Supplement (Medigap)',
    'medicare/supplement-plans/index.html': 'Medigap Plan Comparison',
    'senior-legal/elder-abuse/index.html': 'Elder Abuse Protection',
    'senior-legal/estate-planning/index.html': 'Senior Estate Planning',
    'home-care/palliative/index.html': 'Palliative Care',
    'home-care/services/index.html': 'Home Care Services',
    'home-care/agencies/index.html': 'Home Care Agencies'
  };
  let n = 0;
  for (const [rel, topic] of Object.entries(hubs)) {
    const file = path.join(ROOT, rel);
    if (!fs.existsSync(file)) continue;
    let html = fs.readFileSync(file, 'utf8');
    if (html.includes('sitewide-utility-context-start')) continue;
    const because = topic === 'Medicaid Eligibility' ? 'Medicaid eligibility' : topic + ' eligibility';
    const block = [
      '<!-- sitewide-utility-context-start -->',
      '    <section class="content-section sitewide-utility-context">',
      '      <h2>How to Use Our 2026 ' + topic + ' State &amp; City Guides</h2>',
      '      <p>Because ' + because + ' limits, waiver waitlists, and local care costs vary by state, select your state below to view verified 2026 agency contacts, state-specific rules, and free local counseling numbers. Every 2027 federal figure referenced across our ' + topic + ' pages—including the 3.6% Social Security COLA, $1,029/month SSI federal maximum, $209.40/month Medicare Part B premium, $3,087/month Medicaid long-term care income cap, and December 1, 2026 VA Aid &amp; Attendance rates—is checked against primary government sources.</p>',
      '      <p>Before paying any commercial placement service or private application preparer for ' + topic + ' help, contact your local Area Agency on Aging via the federal Eldercare Locator (1-800-677-1116) or your State Health Insurance Assistance Program (SHIP, 1-877-839-2675) for free, unbiased guidance. Both federally funded networks can review your exact income statements, drug formularies, and 2026 application deadlines at zero cost.</p>',
      '    </section>',
      '<!-- sitewide-utility-context-end -->',
      ''
    ].join('\n');
    const faq = html.search(/<section\b[^>]*(?:id=["']faq["']|class=["'][^"']*faq)/i);
    const faqH = html.search(/<h2[^>]*>\s*Frequently Asked Questions/i);
    let at = -1;
    if (faq !== -1) at = faq;
    else if (faqH !== -1) at = html.lastIndexOf('<section', faqH);
    else at = html.lastIndexOf('</main>');
    if (at < 0) continue;
    html = html.slice(0, at) + block + html.slice(at);
    fs.writeFileSync(file, html);
    n++;
  }
  console.log('[audit] restored hub utility sections', n);
})();


(function restoreProvidersHubBinder() {
  const file = path.join(ROOT, 'providers/index.html');
  if (!fs.existsSync(file)) return;
  let html = fs.readFileSync(file, 'utf8');
  if (html.includes('sitewide-binder-cta-start')) return;
  const card = '<!-- sitewide-binder-cta-start -->\n    <aside class="binder-callout sitewide-binder-cta" aria-label="Printable 2026 senior benefits application binder">\n      <h3>Bring One Clean Packet to Every Discharge Meeting &amp; Facility Tour</h3>\n      <p class="binder-copy">Hospital discharges and facility searches move fast, and missing one award letter or medication sheet can stall Medicaid or SNAP help. Our $24 printable 16-page Senior Benefits Binder keeps 2026 federal limits, SNAP medical deduction worksheets, and caseworker call logs together in one US-Letter PDF.</p>\n      <a class="binder-cta" href="/senior-benefits-binder/">See the $24 Senior Benefits Binder &rarr;</a>\n    </aside>\n<!-- sitewide-binder-cta-end -->\n';
  const care = html.indexOf('<!-- sitewide-care-matching-start -->');
  const end = html.lastIndexOf('</main>');
  const at = care >= 0 ? care : end;
  if (at < 0) return;
  html = html.slice(0, at) + card + html.slice(at);
  fs.writeFileSync(file, html);
  console.log('[audit] restored providers hub binder card');
})();


(function alignBinderCardsToMainPlacement() {
  const MAIN_CARDS = {
  "medicaid/spend-down/index.html": "<!-- sitewide-binder-cta-start -->\n    <aside class=\"binder-callout sitewide-binder-cta\" aria-label=\"Printable 2026 senior benefits application binder\">\n      <h3>Keep Your Medicaid Paperwork &amp; 60-Month Look-Back Organized</h3>\n      <p class=\"binder-copy\">Most first-time Medicaid delays happen over a missing bank statement or a missed 10-day verification deadline. Our $24 printable 16-page Senior Benefits Binder includes the 2026 federal limit tables, an account-by-account 60-month look-back log, and plain-English appeal templates you can print at home.</p>\n      <a class=\"binder-cta\" href=\"/senior-benefits-binder/\">See What's Inside the $24 Binder &rarr;</a>\n    </aside>\n<!-- sitewide-binder-cta-end -->",
  "medicaid/waiver-programs/index.html": "<!-- sitewide-binder-cta-start -->\n    <aside class=\"binder-callout sitewide-binder-cta\" aria-label=\"Printable 2026 senior benefits application binder\">\n      <h3>Keep Your Medicaid Paperwork &amp; 60-Month Look-Back Organized</h3>\n      <p class=\"binder-copy\">Most first-time Medicaid delays happen over a missing bank statement or a missed 10-day verification deadline. Our $24 printable 16-page Senior Benefits Binder includes the 2026 federal limit tables, an account-by-account 60-month look-back log, and plain-English appeal templates you can print at home.</p>\n      <a class=\"binder-cta\" href=\"/senior-benefits-binder/\">See What's Inside the $24 Binder &rarr;</a>\n    </aside>\n<!-- sitewide-binder-cta-end -->",
  "medicaid/home-care-waivers/index.html": "<!-- sitewide-binder-cta-start -->\n    <aside class=\"binder-callout sitewide-binder-cta\" aria-label=\"Printable 2026 senior benefits application binder\">\n      <h3>Keep Your Medicaid Paperwork &amp; 60-Month Look-Back Organized</h3>\n      <p class=\"binder-copy\">Most first-time Medicaid delays happen over a missing bank statement or a missed 10-day verification deadline. Our $24 printable 16-page Senior Benefits Binder includes the 2026 federal limit tables, an account-by-account 60-month look-back log, and plain-English appeal templates you can print at home.</p>\n      <a class=\"binder-cta\" href=\"/senior-benefits-binder/\">See What's Inside the $24 Binder &rarr;</a>\n    </aside>\n<!-- sitewide-binder-cta-end -->",
  "medicaid/eligibility/index.html": "<!-- sitewide-binder-cta-start -->\n    <aside class=\"binder-callout sitewide-binder-cta\" aria-label=\"Printable 2026 senior benefits application binder\">\n      <h3>Keep Your Medicaid Paperwork &amp; 60-Month Look-Back Organized</h3>\n      <p class=\"binder-copy\">Most first-time Medicaid delays happen over a missing bank statement or a missed 10-day verification deadline. Our $24 printable 16-page Senior Benefits Binder includes the 2026 federal limit tables, an account-by-account 60-month look-back log, and plain-English appeal templates you can print at home.</p>\n      <a class=\"binder-cta\" href=\"/senior-benefits-binder/\">See What's Inside the $24 Binder &rarr;</a>\n    </aside>\n<!-- sitewide-binder-cta-end -->",
  "medicaid/application/index.html": "<!-- sitewide-binder-cta-start -->\n    <aside class=\"binder-callout sitewide-binder-cta\" aria-label=\"Printable 2026 senior benefits application binder\">\n      <h3>Keep Your Medicaid Paperwork &amp; 60-Month Look-Back Organized</h3>\n      <p class=\"binder-copy\">Most first-time Medicaid delays happen over a missing bank statement or a missed 10-day verification deadline. Our $24 printable 16-page Senior Benefits Binder includes the 2026 federal limit tables, an account-by-account 60-month look-back log, and plain-English appeal templates you can print at home.</p>\n      <a class=\"binder-cta\" href=\"/senior-benefits-binder/\">See What's Inside the $24 Binder &rarr;</a>\n    </aside>\n<!-- sitewide-binder-cta-end -->",
  "veterans-benefits/aid-attendance/index.html": "<!-- sitewide-binder-cta-start -->\n    <aside class=\"binder-callout sitewide-binder-cta\" aria-label=\"Printable 2026 senior benefits application binder\">\n      <h3>Organize Service Records, Care Receipts &amp; Benefit Letters in One Folder</h3>\n      <p class=\"binder-copy\">Whether you are pairing VA Aid and Attendance with Medicaid or documenting recurring medical expenses for SNAP and pension reviews, clean paper records speed up every claim. Our $24 printable 16-page Senior Benefits Binder gives families ready-to-print checklists, caseworker logs, and 2026 federal benefit tables.</p>\n      <a class=\"binder-cta\" href=\"/senior-benefits-binder/\">Preview the $24 Senior Benefits Binder &rarr;</a>\n    </aside>\n<!-- sitewide-binder-cta-end -->",
  "veterans-benefits/pension/index.html": "<!-- sitewide-binder-cta-start -->\n    <aside class=\"binder-callout sitewide-binder-cta\" aria-label=\"Printable 2026 senior benefits application binder\">\n      <h3>Organize Service Records, Care Receipts &amp; Benefit Letters in One Folder</h3>\n      <p class=\"binder-copy\">Whether you are pairing VA Aid and Attendance with Medicaid or documenting recurring medical expenses for SNAP and pension reviews, clean paper records speed up every claim. Our $24 printable 16-page Senior Benefits Binder gives families ready-to-print checklists, caseworker logs, and 2026 federal benefit tables.</p>\n      <a class=\"binder-cta\" href=\"/senior-benefits-binder/\">Preview the $24 Senior Benefits Binder &rarr;</a>\n    </aside>\n<!-- sitewide-binder-cta-end -->",
  "veterans-benefits/health-care/index.html": "<!-- sitewide-binder-cta-start -->\n    <aside class=\"binder-callout sitewide-binder-cta\" aria-label=\"Printable 2026 senior benefits application binder\">\n      <h3>Organize Service Records, Care Receipts &amp; Benefit Letters in One Folder</h3>\n      <p class=\"binder-copy\">Whether you are pairing VA Aid and Attendance with Medicaid or documenting recurring medical expenses for SNAP and pension reviews, clean paper records speed up every claim. Our $24 printable 16-page Senior Benefits Binder gives families ready-to-print checklists, caseworker logs, and 2026 federal benefit tables.</p>\n      <a class=\"binder-cta\" href=\"/senior-benefits-binder/\">Preview the $24 Senior Benefits Binder &rarr;</a>\n    </aside>\n<!-- sitewide-binder-cta-end -->",
  "providers/index.html": "<!-- sitewide-binder-cta-start -->\n    <aside class=\"binder-callout sitewide-binder-cta\" aria-label=\"Printable 2026 senior benefits application binder\">\n      <h3>Bring One Clean Packet to Every Discharge Meeting &amp; Facility Tour</h3>\n      <p class=\"binder-copy\">Hospital discharges and facility searches move fast, and missing one award letter or medication sheet can stall Medicaid or SNAP help. Our $24 printable 16-page Senior Benefits Binder keeps 2026 federal limits, SNAP medical deduction worksheets, and caseworker call logs together in one US-Letter PDF.</p>\n      <a class=\"binder-cta\" href=\"/senior-benefits-binder/\">See the $24 Senior Benefits Binder &rarr;</a>\n    </aside>\n<!-- sitewide-binder-cta-end -->",
  "assisted-living/cost/index.html": "<!-- sitewide-binder-cta-start -->\n    <aside class=\"binder-callout sitewide-binder-cta\" aria-label=\"Printable 2026 senior benefits application binder\">\n      <h3>Prepare Your Family's Financial &amp; Care Folder Before Touring</h3>\n      <p class=\"binder-copy\">Comparing monthly care tiers, Medicaid waiver rules, and out-of-pocket medical deductions is much less stressful when every account balance and benefit limit sits in one binder. Grab our $24 printable 16-page Senior Benefits Binder for 2026 federal tables, look-back logs, and caseworker tracking sheets.</p>\n      <a class=\"binder-cta\" href=\"/senior-benefits-binder/\">Get the $24 Printable Binder &rarr;</a>\n    </aside>\n<!-- sitewide-binder-cta-end -->",
  "studies/2026-nursing-home-inspection-index/index.html": "<!-- sitewide-binder-cta-start -->\n    <aside class=\"binder-callout sitewide-binder-cta\" aria-label=\"Printable 2026 senior benefits application binder\">\n      <h3>Turn These 2026 Numbers Into an Actionable Family Checklist</h3>\n      <p class=\"binder-copy\">Data tables show where the gaps are, and clean paperwork is how families close them at the county office. Our $24 printable 16-page Senior Benefits Binder puts the 2026 federal limits, SNAP medical-deduction worksheet, Medicaid look-back log, and appeal templates right at your kitchen table.</p>\n      <a class=\"binder-cta\" href=\"/senior-benefits-binder/\">Download Details for the $24 Binder &rarr;</a>\n    </aside>\n<!-- sitewide-binder-cta-end -->",
  "medicare/advantage/index.html": "<!-- sitewide-binder-cta-start -->\n    <aside class=\"binder-callout sitewide-binder-cta\" aria-label=\"Printable 2026 senior benefits application binder\">\n      <h3>Walk Into Your Medicare or SHIP Review Ready With Every Form</h3>\n      <p class=\"binder-copy\">Tracking Part B enrollment deadlines, Form CMS-L564 employer verification, and annual prescription changes is far easier on paper than juggling loose envelopes. The $24 printable Senior Benefits Binder bundles our 2026 Medicare &amp; SHIP Appointment Pack with 12 unbiased questions to bring to your counselor.</p>\n      <a class=\"binder-cta\" href=\"/senior-benefits-binder/\">View the $24 Printable Binder &rarr;</a>\n    </aside>\n<!-- sitewide-binder-cta-end -->",
  "medicare/enrollment/index.html": "<!-- sitewide-binder-cta-start -->\n    <aside class=\"binder-callout sitewide-binder-cta\" aria-label=\"Printable 2026 senior benefits application binder\">\n      <h3>Walk Into Your Medicare or SHIP Review Ready With Every Form</h3>\n      <p class=\"binder-copy\">Tracking Part B enrollment deadlines, Form CMS-L564 employer verification, and annual prescription changes is far easier on paper than juggling loose envelopes. The $24 printable Senior Benefits Binder bundles our 2026 Medicare &amp; SHIP Appointment Pack with 12 unbiased questions to bring to your counselor.</p>\n      <a class=\"binder-cta\" href=\"/senior-benefits-binder/\">View the $24 Printable Binder &rarr;</a>\n    </aside>\n<!-- sitewide-binder-cta-end -->",
  "medicare/part-d/index.html": "<!-- sitewide-binder-cta-start -->\n    <aside class=\"binder-callout sitewide-binder-cta\" aria-label=\"Printable 2026 senior benefits application binder\">\n      <h3>Walk Into Your Medicare or SHIP Review Ready With Every Form</h3>\n      <p class=\"binder-copy\">Tracking Part B enrollment deadlines, Form CMS-L564 employer verification, and annual prescription changes is far easier on paper than juggling loose envelopes. The $24 printable Senior Benefits Binder bundles our 2026 Medicare &amp; SHIP Appointment Pack with 12 unbiased questions to bring to your counselor.</p>\n      <a class=\"binder-cta\" href=\"/senior-benefits-binder/\">View the $24 Printable Binder &rarr;</a>\n    </aside>\n<!-- sitewide-binder-cta-end -->",
  "medicare/supplement/index.html": "<!-- sitewide-binder-cta-start -->\n    <aside class=\"binder-callout sitewide-binder-cta\" aria-label=\"Printable 2026 senior benefits application binder\">\n      <h3>Walk Into Your Medicare or SHIP Review Ready With Every Form</h3>\n      <p class=\"binder-copy\">Tracking Part B enrollment deadlines, Form CMS-L564 employer verification, and annual prescription changes is far easier on paper than juggling loose envelopes. The $24 printable Senior Benefits Binder bundles our 2026 Medicare &amp; SHIP Appointment Pack with 12 unbiased questions to bring to your counselor.</p>\n      <a class=\"binder-cta\" href=\"/senior-benefits-binder/\">View the $24 Printable Binder &rarr;</a>\n    </aside>\n<!-- sitewide-binder-cta-end -->",
  "medicare/supplement-plans/index.html": "<!-- sitewide-binder-cta-start -->\n    <aside class=\"binder-callout sitewide-binder-cta\" aria-label=\"Printable 2026 senior benefits application binder\">\n      <h3>Walk Into Your Medicare or SHIP Review Ready With Every Form</h3>\n      <p class=\"binder-copy\">Tracking Part B enrollment deadlines, Form CMS-L564 employer verification, and annual prescription changes is far easier on paper than juggling loose envelopes. The $24 printable Senior Benefits Binder bundles our 2026 Medicare &amp; SHIP Appointment Pack with 12 unbiased questions to bring to your counselor.</p>\n      <a class=\"binder-cta\" href=\"/senior-benefits-binder/\">View the $24 Printable Binder &rarr;</a>\n    </aside>\n<!-- sitewide-binder-cta-end -->",
  "medicare/eligibility/index.html": "<!-- sitewide-binder-cta-start -->\n    <aside class=\"binder-callout sitewide-binder-cta\" aria-label=\"Printable 2026 senior benefits application binder\">\n      <h3>Walk Into Your Medicare or SHIP Review Ready With Every Form</h3>\n      <p class=\"binder-copy\">Tracking Part B enrollment deadlines, Form CMS-L564 employer verification, and annual prescription changes is far easier on paper than juggling loose envelopes. The $24 printable Senior Benefits Binder bundles our 2026 Medicare &amp; SHIP Appointment Pack with 12 unbiased questions to bring to your counselor.</p>\n      <a class=\"binder-cta\" href=\"/senior-benefits-binder/\">View the $24 Printable Binder &rarr;</a>\n    </aside>\n<!-- sitewide-binder-cta-end -->"
};
  const keep = new Set(Object.keys(MAIN_CARDS));
  const files = [];
  walk(ROOT, files);
  let removed = 0, restored = 0, replaced = 0;
  const marker = /<!-- sitewide-binder-cta-start -->[\s\S]*?<!-- sitewide-binder-cta-end -->\n?/g;
  for (const file of files) {
    const rel = path.relative(ROOT, file).split(path.sep).join('/');
    let html = fs.readFileSync(file, 'utf8');
    const count = (html.match(/<!-- sitewide-binder-cta-start -->/g) || []).length;
    if (!keep.has(rel)) {
      if (!count) continue;
      const next = html.replace(marker, '');
      if (next !== html) { fs.writeFileSync(file, next); removed++; }
      continue;
    }
    const want = MAIN_CARDS[rel];
    if (rel === 'medicaid/application/index.html' && count === 1) continue;
    if (count === 1) {
      const current = html.match(/<!-- sitewide-binder-cta-start -->[\s\S]*?<!-- sitewide-binder-cta-end -->/)[0];
      if (current === want) continue;
      html = html.replace(/<!-- sitewide-binder-cta-start -->[\s\S]*?<!-- sitewide-binder-cta-end -->/, want);
      fs.writeFileSync(file, html);
      replaced++;
      continue;
    }
    if (count > 1) html = html.replace(marker, '');
    const card = want + '\n';
    let at = -1;
    const faqLd = html.search(/<script type="application\/ld\+json">\{"@context":"https:\/\/schema\.org","@type":"FAQPage"/);
    const faqSec = html.search(/<section\b[^>]*(?:id=["']faq["']|class=["'][^"']*faq)/i);
    const care = html.indexOf('<!-- sitewide-care-matching-start -->');
    const end = html.lastIndexOf('</main>');
    if (rel === 'providers/index.html' || rel === 'assisted-living/cost/index.html') at = care >= 0 ? care : end;
    else if (faqLd >= 0) at = faqLd;
    else if (faqSec >= 0) at = faqSec;
    else at = end;
    if (at < 0) continue;
    html = html.slice(0, at) + card + html.slice(at);
    fs.writeFileSync(file, html);
    restored++;
  }
  console.log('[audit] binder cards aligned to main placement; removed', removed, 'restored', restored, 'replaced', replaced);
})();


(function placeBinderAfterUtility() {
  const files = [];
  walk(ROOT, files);
  let n = 0;
  const binderRe = /<!-- sitewide-binder-cta-start -->[\s\S]*?<!-- sitewide-binder-cta-end -->\n?/;
  for (const file of files) {
    let html = fs.readFileSync(file, 'utf8');
    const b = html.indexOf('<!-- sitewide-binder-cta-start -->');
    const u = html.indexOf('<!-- sitewide-utility-context-start -->');
    const ue = html.indexOf('<!-- sitewide-utility-context-end -->');
    if (b < 0 || u < 0 || ue < 0 || b > u) continue;
    const m = html.match(binderRe);
    if (!m) continue;
    html = html.replace(binderRe, '');
    const end = html.indexOf('<!-- sitewide-utility-context-end -->');
    if (end < 0) continue;
    const at = end + '<!-- sitewide-utility-context-end -->'.length;
    html = html.slice(0, at) + '\n' + m[0].replace(/\n$/, '') + html.slice(at);
    fs.writeFileSync(file, html);
    n++;
  }
  console.log('[audit] binder cards moved after utility section', n);
})();
(function removeExtraApplicationHubBreadcrumb() {
  const fp = path.join(ROOT, 'medicaid/application/index.html');
  if (!fs.existsSync(fp)) return;
  const html = fs.readFileSync(fp, 'utf8');
  const next = html.replace(/<script type="application\/ld\+json">([\s\S]*?)<\/script>\n?/g, (all, body) => {
    try {
      const data = JSON.parse(body);
      if (data && !Array.isArray(data) && data['@type'] === 'BreadcrumbList') return '';
    } catch (e) {}
    return all;
  });
  if (next !== html) fs.writeFileSync(fp, next);
  console.log('[audit] application hub extra BreadcrumbList removed', next !== html);
})();


(function applyFinalTargetedWordingFixes() {
  const counts = {};
  function edit(rel, key, fn) {
    const fp = path.join(ROOT, rel);
    if (!fs.existsSync(fp)) return;
    const h = fs.readFileSync(fp, 'utf8');
    const n = fn(h);
    if (n !== h) { fs.writeFileSync(fp, n); counts[key] = (counts[key] || 0) + 1; }
  }
  edit('medicaid/work-requirements/index.html', 'work requirements guide', h =>
    h.split('Veterans with a VA disability rated as total').join('Veterans whose VA disability is rated as total')
     .split('received a CMS-approved federal good-faith exemption').join('received a federal good-faith exemption approved by CMS')
     .split('for at least 1 consecutive month immediately before the application month').join('for at least the month immediately before the application month'));
  edit('medicaid/2027-changes/index.html', 'duplicate exemption', h => {
    const sentence = 'Seniors age 65+, Medicare dual-eligibles, nursing home residents, and family caregivers of disabled adults or children 13 and under are exempt from the work requirement.';
    if (h.split(sentence).length !== 3) return h;
    return h.replace(' <strong>' + sentence + '</strong>', '');
  });
  const files = [];
  walk(ROOT, files);
  const generic = "You can apply for Medicaid through multiple channels: online through your state's Medicaid website or Healthcare.gov, by phone through your state's Medicaid hotline, in person at your local Department of Social Services or Human Services office, or by mail by requesting and submitting a paper application.";
  for (const file of files) {
    const rel = path.relative(ROOT, file).split(path.sep).join('/');
    if (/^medicaid\/application\/florida\/(?:[^/]+\/)?index\.html$/.test(rel)) {
      edit(rel, 'Florida application', h => {
        const replacement = 'You can apply for Florida Medicaid online through <a href="https://myaccess.myflfamilies.com/">ACCESS Florida</a> (Florida Department of Children and Families, DCF), or in person at a DCF ACCESS service center or a community partner site.';
        const pattern = /You can apply for Medicaid through multiple channels: online through your state(?:'|&#39;|&apos;|&#x27;)s Medicaid website or Healthcare\.gov, by phone through your state(?:'|&#39;|&apos;|&#x27;)s Medicaid hotline, in person at your local Department of Social Services or Human Services office, or by mail by requesting and submitting a paper application\./g;
        return h.replace(pattern, () => replacement);
      });
    }
  }
  console.log('[audit] final targeted wording fixes', JSON.stringify(counts));
})();

(function finishLateDistrictArticles() {
  const files = [];
  walk(ROOT, files);
  let changed = 0;
  for (const file of files) {
    const h = fs.readFileSync(file, 'utf8');
    if (!h.includes('District of Columbia')) continue;
    const fix = t => t.replace(/\bfor(\s+)District of Columbia\b/g, 'for$1the District of Columbia')
      .replace(/(^|[.!?]\s+)District of Columbia has\b/g, '$1The District of Columbia has');
    const n = h.split(/(<!--[\s\S]*?-->|<script\b[^>]*>[\s\S]*?<\/script>|<style\b[^>]*>[\s\S]*?<\/style>|<[^>]+>)/gi).map((part, i) => {
      if (i % 2 === 0) return part.split(/(https?:\/\/[^\s<>"']+)/g).map((t, j) => j % 2 ? t : fix(t)).join('');
      if (/^<script\b[^>]*type=["']application\/ld\+json["']/i.test(part)) {
        return part.replace(/(for\s+)District of Columbia\b/g, '$1the District of Columbia')
          .replace(/([".!?](?:\s*))District of Columbia has\b/g, '$1The District of Columbia has');
      }
      if (/^<(?:script|style|!--)/i.test(part)) return part;
      if (/^<[^>]+>$/.test(part)) return part.replace(/(content|aria-label|title|alt)="([^"]*)"/g, (a, k, v) => k + '="' + fix(v) + '"');
      return part;
    }).join('');
    if (n !== h) { fs.writeFileSync(file, n); changed++; }
  }
  console.log('[audit] late District of Columbia articles corrected on', changed, 'pages');
})();

(function finishDistrictPhoneAndNursingLabels() {
  const files = [];
  walk(ROOT, files);
  let count = 0;
  for (const file of files) {
    const rel = path.relative(ROOT, file).split(path.sep).join('/');
    if (!(rel.includes('washington-dc') || rel.includes('/district-of-columbia/'))) continue;
    const h = fs.readFileSync(file, 'utf8');
    let n = h.split('<strong>Phone:</strong> Customer Service: 855-532-5465')
      .join('<strong>Customer Service:</strong> 855-532-5465');
    if (rel === 'providers/nursing-homes/virginia/washington-dc/index.html' ||
        rel === 'providers/nursing-homes/district-of-columbia/index.html') {
      n = n.replace(/(<div class="cms-filter-status">Showing \d+ of \d+ )Washington nursing homes\./g, '$1Washington, DC nursing homes.');
    }
    if (n !== h) { fs.writeFileSync(file, n); count++; }
  }
  console.log('[audit] DC phone and nursing labels corrected on', count, 'pages');
})();

// PR 3: improve search snippets and opening answers on selected home-care and respite pages.
require('./apply-pr3-homecare-ctr.cjs');

// PR 4: targeted SNAP search and content improvements.
require("./apply-pr4-snap.cjs");
