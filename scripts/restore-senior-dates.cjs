const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const badges = JSON.parse(fs.readFileSync(path.join(__dirname, 'data', 'senior-source-check-badges.json'), 'utf8'));
const compare = JSON.parse(fs.readFileSync(path.join(__dirname, 'data', 'senior-compare-restore.json'), 'utf8'));
const jsonld = JSON.parse(fs.readFileSync(path.join(__dirname, 'data', 'senior-main-jsonld-dates.json'), 'utf8'));
const bylineDates = JSON.parse(fs.readFileSync(path.join(__dirname, 'data', 'senior-byline-source-dates.json'), 'utf8'));

function walkObjects(o, fn) {
  if (Array.isArray(o)) { o.forEach(v => walkObjects(v, fn)); return; }
  if (o && typeof o === 'object') {
    fn(o);
    Object.values(o).forEach(v => walkObjects(v, fn));
  }
}

function restoreJsonLd(html, rel) {
  if (!(rel in jsonld)) return html;
  const expected = jsonld[rel];
  const queues = new Map();
  for (const item of expected) {
    const key = String(item.type) + '|' + String(item.url || '');
    if (!queues.has(key)) queues.set(key, []);
    queues.get(key).push(item.dates);
  }
  return html.replace(/<script([^>]*application\/ld\+json[^>]*)>([\s\S]*?)<\/script>/gi, (all, attrs, body) => {
    let data;
    try { data = JSON.parse(body); } catch (e) { return all; }
    let changed = false;
    walkObjects(data, (obj) => {
      const has = ['datePublished', 'dateModified', 'lastReviewed'].some(k => Object.prototype.hasOwnProperty.call(obj, k));
      if (!has) return;
      const key = String(obj['@type']) + '|' + String(obj.url || obj['@id'] || '');
      const q = queues.get(key);
      const want = q && q.length ? q.shift() : null;
      for (const field of ['datePublished', 'dateModified', 'lastReviewed']) {
        if (want && Object.prototype.hasOwnProperty.call(want, field)) {
          if (obj[field] !== want[field]) { obj[field] = want[field]; changed = true; }
        } else if (Object.prototype.hasOwnProperty.call(obj, field)) {
          delete obj[field];
          changed = true;
        }
      }
    });
    if (!changed) return all;
    return '<script' + attrs + '>' + JSON.stringify(data) + '</script>';
  });
}

function insertBadge(html, item) {
  if (!item.href) return { html, ok: false };
  const href = item.href.replace(/[.*+?^$()|[\]\\]/g, '\\$&');
  const re = new RegExp('(<a\\b[^>]*href="' + href + '"[^>]*>[\\s\\S]*?<\\/a>)(\\s*)(?!<span class="source-verified")');
  const lists = [...html.matchAll(/<(ol|ul) class="sources-list"[\s\S]*?<\/\1>/g)];
  for (const list of lists) {
    const block = list[0];
    if (!block.includes('href="' + item.href + '"')) continue;
    const next = block.replace(re, (m, a, sp) => a + '\n        ' + item.span + sp);
    if (next !== block) return { html: html.replace(block, next), ok: true };
  }
  return { html, ok: false };
}

function restoreBadges(html, rel) {
  const items = badges[rel];
  if (!items || !items.length) return html;
  let s = html;
  const labels = items.map(i => i.label);
  let idx = 0;
  s = s.replace(/(<span class="source-verified"[^>]*>)2027 Edition(<\/span>)/g, (all, a, b) => {
    const label = labels[Math.min(idx, labels.length - 1)];
    idx++;
    return a + label + b;
  });
  if (/<span class="source-verified"[^>]*>[^<]*2026/.test(s)) return s;
  let placed = 0;
  for (const item of items) {
    const res = insertBadge(s, item);
    s = res.html;
    if (res.ok) placed++;
  }
  if (placed) return s;
  const span = items[0].span;
  const label = items[0].label;
  const lm = s.match(/<(ol|ul) class="sources-list"[\s\S]*?<\/\1>/);
  if (lm) {
    let block = lm[0];
    if (!/source-verified[^>]*>[^<]*2026/.test(block)) {
      if (/<\/a>/.test(block)) block = block.replace(/<\/a>/, '<\/a>\n        ' + span);
      else block = block.replace(/<\/li>/, ' <span class="source-verified">' + label + '</span></li>');
      s = s.replace(lm[0], block);
    }
  }
  return s;
}

function restoreCompareSources(html, rel) {
  const secs = compare[rel];
  if (!secs || !secs.sources) return html;
  const oldList = secs.sources.match(/<ol class="sources-list">[\s\S]*?<\/ol>/);
  const nowList = html.match(/<ol class="sources-list">[\s\S]*?<\/ol>/);
  if (oldList && nowList && />AARP<\/a>/.test(nowList[0]) && !/source-verified/.test(nowList[0])) {
    html = html.replace(nowList[0], oldList[0]);
  }
  if (secs.title) {
    const title = secs.title.replace(/\(2026\)/g, '(2027)');
    html = html.replace(/<title>[^<]*<\/title>/, '<title>' + title + '</title>');
    html = html.replace(/(<meta property="og:title" content=")[^"]*(")/, '$1' + title + '$2');
    html = html.replace(/(<meta name="twitter:title" content=")[^"]*(")/, '$1' + title + '$2');
  }
  return html;
}

function sourceHasDate(html, dateText) {
  const heads = [...html.matchAll(/<h2[^>]*>[^<]*(?:Sources|References)[^<]*<\/h2>/gi)];
  for (const hm of heads) {
    const after = html.slice(hm.index, hm.index + 8000);
    if (after.includes(dateText)) return true;
  }
  return false;
}

function addSourceCheck(html, dateText, sourceHint) {
  const marker = '(checked ' + dateText + ')';
  if (sourceHasDate(html, dateText)) return html;
  const hm = /<h2[^>]*>[^<]*(?:Sources|References)[^<]*<\/h2>/i.exec(html);
  if (hm) {
    const after = html.slice(hm.index);
    const list = after.match(/<(ol|ul)[^>]*>[\s\S]*?<\/\1>/);
    if (list) {
      let updated = list[0];
      if (/<\/a>/.test(updated)) updated = updated.replace(/<\/a>/, ' ' + marker + '</a>');
      else updated = updated.replace(/<\/li>/, ' ' + marker + '</li>');
      return html.slice(0, hm.index) + after.replace(list[0], updated);
    }
  }
  const block = '\n<section class="sources-section"><h2>Sources</h2><ul class="sources-list"><li>' + (sourceHint || 'Source named on this page') + ' ' + marker + '</li></ul></section>\n';
  if (html.includes('</main>')) return html.replace('</main>', block + '</main>');
  return html.replace('</body>', block + '</body>');
}

function datelessOwnChecks(html) {
  let s = html;
  if (s.includes('[Medicare.gov costs, checked Nov 2026]')) {
    s = s.split('[Medicare.gov costs, checked Nov 2026]').join('[Medicare.gov costs]');
    s = addSourceCheck(s, 'Nov 2026', 'Medicare.gov costs');
  }
  if (s.includes('State Licensing &amp; Inspection Lookup (checked Dec 24, 2026)')) {
    s = s.split('State Licensing &amp; Inspection Lookup (checked Dec 24, 2026)').join('State Licensing &amp; Inspection Lookup');
    s = addSourceCheck(s, 'Dec 24, 2026', 'State Licensing &amp; Inspection Lookup');
  }
  if (s.includes(' (verified Dec 24, 2026)')) {
    s = s.split(' (verified Dec 24, 2026)').join('');
    s = addSourceCheck(s, 'Dec 24, 2026', 'Official state offices');
  }
  if (s.includes('Amounts are those published by the agency named in the Sources section, checked December 20, 2026.')) {
    s = s.split('Amounts are those published by the agency named in the Sources section, checked December 20, 2026.').join('Amounts are those published by the agency named in the Sources section.');
    s = addSourceCheck(s, 'December 20, 2026', 'Agency named in the Sources section');
  }
  if (s.includes('county contact directory on sccgov.org, checked November 15, 2026')) {
    s = s.split('county contact directory on sccgov.org, checked November 15, 2026').join('county contact directory on sccgov.org');
    s = addSourceCheck(s, 'November 15, 2026', 'Santa Clara County Social Services Agency contact directory');
  }
  s = s.replace(/Founder &amp; Independent Researcher &middot; Updated Dec 30, 2026 &middot;/g, 'Founder &amp; Independent Researcher &middot; 2027 Edition &middot;');
  s = s.replace(/, last updated December 30, 2026\./g, '.');
  if (s.includes('All discount categories on this page were re-verified in December 2026.')) {
    s = s.split('All discount categories on this page were re-verified in December 2026.').join('All discount categories on this page were re-verified.');
    s = addSourceCheck(s, 'December 2026', 'Discount categories on this page');
  }
  if (s.includes('Verified Status (December 30, 2026)')) {
    s = s.split('Verified Status (December 30, 2026)').join('Verified Status');
    s = addSourceCheck(s, 'December 30, 2026', 'State Medicaid agency announcements and CMS notices');
  }
  return s;
}

function currentYearFixes(html) {
  let s = html;
  const pairs = [
    ['In 2026 the limits are $23,940 in yearly income for one person ($32,460 for a couple) and $18,710 in resources ($37,340 for a couple).',
     'The income limits are $23,940 in yearly income for one person ($32,460 for a couple), based on the 2026 HHS poverty guidelines. The 2027 CMS resource limits are $18,710 for one person ($37,340 for a couple, including the burial allowance).'],
    ['In 2026 the limits are $23,940 in yearly income for one person ($32,460 for a couple) and $18,090 in resources ($36,100 for a couple).',
     'The income limits are $23,940 in yearly income for one person ($32,460 for a couple), based on the 2026 HHS poverty guidelines. The 2027 CMS resource limits are $18,710 for one person ($37,340 for a couple, including the burial allowance).'],
    ['As of 2026 only about a dozen states run one.', 'Only about a dozen states run one.'],
    ['In 2026, $1 in benefits is withheld for every $2 earned above $22,320 (approximate). In the year you reach FRA, $1 is withheld for every $3 earned above approximately $59,520 for months before your birthday.',
     'In 2027, $1 in benefits is withheld for every $2 earned above $25,560. In the year you reach FRA, $1 is withheld for every $3 earned above $67,920 for months before your birthday.'],
    ['usually $713,000 in 2026', 'which in 2027 ranges from $780,000 to $1,172,000'],
  ];
  for (const [a, b] of pairs) if (s.includes(a)) s = s.split(a).join(b);
  s = s.replace(/up to an equity limit, which in 2027 ranges from \$780,000 to \$1,172,000/g, 'up to a state equity limit, which in 2027 ranges from $780,000 to $1,172,000');
  return s;
}

function walk(dir, out) {
  for (const name of fs.readdirSync(dir)) {
    if (name === 'node_modules' || name === '.git') continue;
    const fp = path.join(dir, name);
    const st = fs.statSync(fp);
    if (st.isDirectory()) walk(fp, out);
    else if (name.endsWith('.html')) out.push(fp);
  }
  return out;
}

function run() {
  const files = walk(ROOT, []);
  let changed = 0;
  for (const file of files) {
    const rel = path.relative(ROOT, file).split(path.sep).join('/');
    if (rel.startsWith('engines/')) continue;
    const orig = fs.readFileSync(file, 'utf8');
    let s = orig;
    s = restoreCompareSources(s, rel);
    s = restoreBadges(s, rel);
    s = datelessOwnChecks(s);
    s = currentYearFixes(s);
    if (bylineDates[rel]) s = addSourceCheck(s, bylineDates[rel], 'Sources used on this page');
    // The December 24 date belongs to the state assisted-living registry record,
    // not to Medicare.gov Care Compare. Keep the registry data and leave this link undated.
    s = s.replace(/Care Compare \(CMS\) \(checked [^)]*\)/g, 'Care Compare (CMS)');
    s = restoreJsonLd(s, rel);
    if (s !== orig) { fs.writeFileSync(file, s); changed++; }
  }
  console.log('[restore-senior-dates] updated ' + changed + ' HTML files');
}

module.exports = { run };
if (require.main === module) run();
