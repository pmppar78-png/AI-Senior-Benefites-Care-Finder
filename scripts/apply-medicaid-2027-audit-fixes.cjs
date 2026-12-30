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

(function addApplicationHubBreadcrumb() {
  const fp = path.join(ROOT, 'medicaid/application/index.html');
  if (!fs.existsSync(fp)) return;
  let html = fs.readFileSync(fp, 'utf8');
  if (html.includes('"@type": "BreadcrumbList"') || html.includes('"@type":"BreadcrumbList"')) {
    console.log('[audit] application hub breadcrumb already present');
    return;
  }
  const block = '<script type="application/ld+json">\n{\n  "@context": "https://schema.org",\n  "@type": "BreadcrumbList",\n  "itemListElement": [\n    {"@type": "ListItem", "position": 1, "name": "Home", "item": "https://seniorbenefitscarefinder.com/"},\n    {"@type": "ListItem", "position": 2, "name": "Medicaid", "item": "https://seniorbenefitscarefinder.com/medicaid/"},\n    {"@type": "ListItem", "position": 3, "name": "Medicaid Application", "item": "https://seniorbenefitscarefinder.com/medicaid/application/"}\n  ]\n}\n</script>\n';
  html = html.replace('</head>', block + '</head>');
  fs.writeFileSync(fp, html);
  console.log('[audit] application hub BreadcrumbList added');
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
      n = n.replace(/(<section class="related-section" id="city-guides">\s*<h2>[^<]*?) for other Virginia cities<\/h2>/g,
        '$1 for nearby cities in Virginia</h2>');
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

require('../engines/lib/readable-intros').finishIntros(ROOT, walk);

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
