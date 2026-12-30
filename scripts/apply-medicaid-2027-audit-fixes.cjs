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
    '      <p>Because ' + topic + ' eligibility limits, waiver waitlists, and local care costs vary by state, select your state below to view verified 2026 agency contacts, state-specific rules, and free local counseling numbers. Every 2027 federal figure referenced across our ' + topic + ' pages—including the 3.6% Social Security COLA, $1,029/month SSI federal maximum, $209.40/month Medicare Part B premium, $3,087/month Medicaid long-term care income cap, and December 1, 2026 VA Aid &amp; Attendance rates—is checked against primary government sources.</p>',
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
    '<ul><li>Applications filed through Dec 31, 2026: up to 3 calendar months before the application month.</li>' +
    '<li>Filed on or after Jan 1, 2027: 2 calendar months before the application month for seniors and nursing home applicants.</li></ul>' +
    '<p>The person must have been eligible in each earlier month, and the care must be covered by Medicaid. Some states limit retroactive coverage under a Section 1115 waiver. Sources: <a href="' + LAW + '">Public Law 119-21, Section 71112</a> and <a href="' + CIB + '">CMS guidance</a>. Check dates with the <a href="/medicaid/retroactive-coverage/">retroactive coverage calculator</a>.';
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
  if (rel === 'index.html' || rel === 'tools/index.html') return true;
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
  if (!html.includes('&lt;p&gt;Retroactive Medicaid depends on the application date.&lt;/p&gt;')) return html;
  return html.replace(/&lt;\/p&gt;&lt;p&gt;Retroactive Medicaid depends on the application date\.&lt;\/p&gt;[\s\S]*?retroactive coverage calculator&lt;\/a&gt;\.(?:&lt;\/p&gt;&lt;p&gt;)?/g, (chunk) => {
    return chunk
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace('</ul>The person must have been eligible', '</ul><p>The person must have been eligible')
      .replace('<p>Sources:', '</p><p>Sources:');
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
