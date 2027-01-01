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
function keepYear(before, after, full, off) {
  // CMS plan-count data remains the 2026 data after plain-language rewriting.
  if (/CMS(?:'s|’s|&#39;|&apos;)\s+$/i.test(before)
      && /^\s+(?:Medicare Advantage and Part D\s+)?l/i.test(full.slice(off + 4, off + 48))) return true;
  if (/CMS,?\s+$/i.test(before)) return true;
  if (/CMS landscape data for\s+$/i.test(before)) return true;
  if (/CMS plan counts and medians for\s+$/i.test(before)) return true;
  if (/CMS plan counts and medians \($/i.test(before) && full.slice(off + 4, off + 15) === ' landscape)') return true;
  if (/^[-\/]\d\d/.test(after)) return true;
  if (/\d-$/.test(before)) return true;
  if (/\d$/.test(before)) return true;
  if (new RegExp(MONTH + '\\.?\\s*\\d{0,2},?\\s*$').test(before)) return true;
  if (/2025\s*(?:–|—|-|&ndash;|&mdash;)\s*$/.test(before)) return true;
  if (/(?:FY|CY)\s*$/.test(before)) return true;
  if (/^\s*(?:–|—|-)\s*2027/.test(full.slice(off + 4, off + 12))) return true;
  // Citations and source years.
  if (/(?:AALTCI|CareScout|NFDA|KFF|NASEO|USDA|SSA|CMS|HHS|IRS|Genworth)\s+$/i.test(before)) return true;
  if (/\b(?:AALTCI|CMS|HHS|SSA|USDA|IRS|KFF|NFDA|NASEO|Genworth|MSP|LIS|QMB|SLMB)\s+$/.test(before)) return true;
  if (/^\s*data\b/i.test(full.slice(off + 4, off + 12))) return true;
  if (/\bas of\b[^.]{0,48}$/i.test(before)) return true;
  if (/^\s*(?:MSP|LIS|Medicare Savings|QMB)\b/.test(full.slice(off + 4, off + 28))) return true;
  if (/Binder/i.test(full.slice(Math.max(0, off - 80), off + 110))) return true;
  // A year in parentheses right after a price, rate, or median is the figure's year.
  if (/\(\s*$/.test(before) && /(?:\$|median|\/\s*mo|\/\s*hr|\/hour|per month)/i.test(before)) return true;
  if (/(?:median|\/mo|\/hr)\s*\(\s*$/i.test(before)) return true;
  // Dataset years in parentheses stay with the source year.
  if (/\(\s*$/.test(before) && /(?:CMS Ratings|CMS Directory|\bCost\b|CareScout|survey)/i.test(before)) return true;
  // Published guideline years.
  if (/^\s*(?:HHS|Poverty|Federal Poverty)/i.test(full.slice(off + 4, off + 28))) return true;
  if (/Federal Baselines Used/i.test(full.slice(off, off + 40))) return true;
  if (/Medicare Part A Skilled Nursing Rehab/i.test(full.slice(off, off + 55))) return true;
  return false;
}

function flipYear(text) {
  return text.replace(/2026/g, (m, off, s) => keepYear(s.slice(Math.max(0, off - 48), off), s.slice(off + 4, off + 8), s, off) ? m : '2027');
}

const TITLE_META = new Set(['og:title', 'twitter:title']);
const DESC_META = new Set(['description', 'og:description', 'twitter:description']);

function flipDescription(text) {
  // Descriptions that carry a price or figure keep their 2026 year.
  if (/\$\s?\d/.test(text)) return text;
  if (/AALTCI|CareScout|\(2026 data\)|2026 HHS/i.test(text)) return text;
  return flipYear(text);
}

function rolloverHtml(html) {
  let s = html;
  s = s.replace(/(<title[^>]*>)([\s\S]*?)(<\/title>)/gi, (m, a, b, c) => a + flipYear(b) + c);
  s = s.replace(/(<h[1-6]\b[^>]*>)([\s\S]*?)(<\/h[1-6]>)/gi, (m, a, b, c) => a + flipYear(b) + c);
  s = s.replace(/<meta\b[^>]*>/gi, tag => {
    const k = tag.match(/(?:name|property)=["']([^"']+)["']/i);
    if (!k) return tag;
    const key = k[1].toLowerCase();
    if (TITLE_META.has(key)) return tag.replace(/(content=["'])([^"']*)/i, (m, a, b) => a + flipYear(b));
    if (DESC_META.has(key)) return tag.replace(/(content=["'])([^"']*)/i, (m, a, b) => a + flipDescription(b));
    return tag;
  });
  // JSON-LD headline is the page title. Names flip only when they are not FAQ questions,
  // so schema questions stay aligned with visible question text.
  s = s.replace(/(<script\b[^>]*application\/ld\+json[^>]*>)([\s\S]*?)(<\/script>)/gi, (m, a, body, c) => {
    const nb = body.replace(/("(headline)"\s*:\s*")((?:[^"\\]|\\.)*)(")/g, (mm, x, key, v, y) => x + flipYear(v) + y);
    const nb2 = nb.replace(/("(name)"\s*:\s*")((?:[^"\\]|\\.)*)(")/g, (mm, x, key, v, y) => {
      if (/\?\s*$/.test(v)) return mm;
      return x + flipYear(v) + y;
    });
    const nb3 = nb2.replace(/("(description)"\s*:\s*")((?:[^"\\]|\\.)*)(")/g, (mm, x, key, v, y) => x + flipDescription(v) + y);
    return a + nb3 + c;
  });
  // Copyright.
  s = s.replace(/(&copy;|©)(\s*)2026(?=\s)/g, '$1$22027');
  // Freshness wording.
  s = s.split('Verified 2026 Details').join('Verified Details');
  s = s.split('Verified 2027 Details').join('Verified Details');
  s = s.split('2026 Quick Answer').join('2027 Quick Answer');
  s = s.split('medical alert systems for seniors in 2026').join('medical alert systems for seniors in 2027');
  s = s.split('coverage options for medical alert systems in 2026').join('coverage options for medical alert systems in 2027');
  s = s.split('benefits available to you in 2026').join('benefits available to you in 2027');
  s = s.split('dual eligible benefits for seniors who qualify for both Medicare and Medicaid in 2026').join('dual eligible benefits for seniors who qualify for both Medicare and Medicaid in 2027');
  s = s.replace(/Home Care 2027: (\$[0-9,]+\/hr Median)/g, 'Home Care: $1 (CareScout 2025)');
  s = s.replace(/Assisted Living in ([^<(]+) \(2027\): (\$[0-9,]+\/mo Median)/g, 'Assisted Living in $1 (CareScout 2025): $2');
  s = s.replace(/Long-Term Care in ([^<(]+) \(2027\): (Nursing Home \$[0-9,]+\/mo)/g, 'Long-Term Care in $1 (CareScout 2025): $2');
  s = s.replace(/Veterans Benefits 2027: (\$[0-9,]+\/mo A&(?:amp;)?A)/g, 'Veterans Benefits: $1 (Dec 1, 2026)');
  s = s.replace(/VA Aid &(?:amp;)? Attendance 2027 — Up to (\$[0-9,]+\/mo)/g, 'VA Aid &amp; Attendance — Up to $1 (Dec 1, 2026)');
  s = s.replace(/Assisted Living Costs by State \(2027\)/g, 'Assisted Living Costs by State (CareScout 2025)');
  s = s.replace(/Nursing Home Costs by State \(2027\)/g, 'Nursing Home Costs by State (CareScout 2025)');
  s = s.replace(/Home Care Costs by State \(2027\)/g, 'Home Care Costs by State (CareScout 2025)');
  s = s.replace(/ — 2027 Pricing &(?:amp;)? Payment Help/g, ' — Pricing &amp; Payment Help (CareScout 2025)');
  s = s.replace(/ — 2027 Facilities &(?:amp;)? Costs/g, ' — Facilities &amp; Costs (CareScout 2025)');
  s = s.replace(/Assisted Living Types 2027 — Options, Levels &(?:amp;)? Costs/g, 'Assisted Living Types — Options, Levels &amp; Costs (CareScout 2025)');
  s = s.replace(/Palliative Home Care 2027 — Services, Costs &(?:amp;)? Coverage/g, 'Palliative Home Care — Services, Costs &amp; Coverage (CareScout 2025)');
  s = s.replace(/ — 2027 Options &(?:amp;)? Costs/g, ' — Options &amp; Costs (CareScout 2025)');
  s = s.replace(/Long-Term Care Insurance 2027 — Costs, Options &(?:amp;)? Alternatives/g, 'Long-Term Care Insurance — Costs, Options &amp; Alternatives');
  s = s.replace(/Respite Care 2027: What It Is, Costs &(?:amp;)? How to Pay/g, 'Respite Care: What It Is, Costs &amp; How to Pay');
  s = s.replace(/Respite Care in ([^<:]+) \(2027\):/g, 'Respite Care in $1:');
  s = s.replace(/Respite Care in ([^<:]+): 2027 Costs/g, 'Respite Care in $1: Costs');
  s = s.replace(/Funeral and Burial Costs for Seniors \(2027\)/g, 'Funeral and Burial Costs for Seniors');
  s = s.replace(/VA Aid &(?:amp;)? Attendance by State \(2027\) — Up to (\$[0-9,]+\/mo)/g, 'VA Aid &amp; Attendance by State — Up to $1 (Dec 1, 2026)');


  // Nav / section labels that are current-year labels, including aria-labels.
  s = s.replace(/(aria-label=["'])2026\b/g, '$12027');
  s = s.replace(/\b2026 (Action Checklist|Benefit Amounts)/g, '2027 $1');
  s = s.replace(/\b2026 ([A-Z][A-Za-z0-9 &,;:'’()\/-]{0,80}? Data &(?:amp;)? Local Contacts)/g, '2027 $1');
  // Planning wording.
  s = s.replace(/\bplanning for 2026\b/gi, (m) => m.replace('2026', '2027'));
  s = s.replace(/\b(needs|plans|coverage|strategies|options) in 2026\b/g, '$1 in 2027');
  s = s.replace(/\bcomparing 2026 plans\b/g, 'comparing 2027 plans');
  s = s.replace(/\bCheck 2026 Medicare\b/g, 'Check 2027 Medicare');
  s = s.replace(/\bguide covers 2026\b/g, 'guide covers 2027');
  // 2027 Part D figures already on the page.
  s = s.split('Check 2026 Part D formularies &amp; the $2,400 cap').join('Check 2027 Part D formularies &amp; the $2,400 cap');
  s = s.split('Check 2026 Part D formularies & the $2,400 cap').join('Check 2027 Part D formularies & the $2,400 cap');
  s = s.split('verify 2026 copays under the $2,400 Part D out-of-pocket cap').join('verify 2027 copays under the $2,400 Part D out-of-pocket cap');
  s = s.replace(/\b2026 Part D formulary\b/g, '2027 Part D formulary');
  s = s.split('(2026 CMS Rates)').join('(2027 CMS Rates)');
  s = s.split('>2026 Individual Figure<').join('>2027 Individual Figure<');
  s = s.split('>2026 Married (One Spouse Applying)<').join('>2027 Married (One Spouse Applying)<');
  return s;
}

// Care-cost pages and local Medicare pages show older survey or plan data.
function plainCmsYears(html) {
  if (!html.includes('CY')) return html;
  return html
    .replace(/\(CY2026 landscape\)/g, '(2026 landscape)')
    .replace(/\bCY2026 CMS landscape\b/g, 'CMS landscape data for 2026')
    // Keep the official internal filenames untouched if one is ever rendered.
    .replace(/\bCY2026\b(?!_)/g, '2026');
}

// Page-level titles and structured data use the year of the page's data.
function alignPageYears(html, rel) {
  let target = null;
  if (rel === 'long-term-care/nursing-homes/index.html') target = '2025';
  // Veterans Benefits state pages and Aid & Attendance use 2027 (effective Dec 1, 2026 VA rates).
  else if (/^assisted-living\/cost\/(?:arizona\/phoenix|california\/los-angeles|florida\/miami|texas\/houston)\/index\.html$/.test(rel)) target = '2025';

  let s = html;
  if (!target) return s;

  // Only align pages whose existing title identifies the expected data year.
  const title = s.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
  if (!title) return s;
  const titleYears = title[1].match(/(?<!\d)20(?:1\d|2\d|3\d)(?!\d)/g) || [];
  const assisted = rel.startsWith('assisted-living/');
  if (!(titleYears.length === 1 && (titleYears[0] === target || (assisted && titleYears[0] === '2026')))) return s;

  const fix = value => value.replace(/(?<!\d)20(?:25|26|27)(?!\d)/g, target);
  s = s.replace(/(<title\b[^>]*>|<h1\b[^>]*>)([\s\S]*?)(<\/title>|<\/h1>)/gi, (m,a,b,c) => a + fix(b) + c);
  s = s.replace(/<meta\b[^>]*>/gi, tag => /(?:name|property)=["'](?:og:title|twitter:title)["']/i.test(tag)
    ? tag.replace(/(content\s*=\s*)("[^"]*"|'[^']*')/i, (m,a,b) => a + fix(b)) : tag);
  s = s.replace(/(<span\b[^>]*class="current"[^>]*>)([\s\S]*?)(<\/span>)/gi, (m,a,b,c) => a + fix(b) + c);

  const decode = v => v.replace(/&amp;/g,'&').replace(/&#39;|&apos;/g,"'").replace(/&quot;/g,'"').replace(/<[^>]*>/g,'').trim();
  const labels = new Set();
  for (const m of html.matchAll(/<title\b[^>]*>([\s\S]*?)<\/title>|<h1\b[^>]*>([\s\S]*?)<\/h1>|<span\b[^>]*class="current"[^>]*>([\s\S]*?)<\/span>/gi)) {
    labels.add(decode(m[1] || m[2] || m[3] || ''));
  }
  const canonical = html.match(/<link\b[^>]*rel=["']canonical["'][^>]*href=["']([^"']+)["']/i);
  const current = '/' + rel.replace(/index\.html$/, '');
  function samePage(x) {
    const link = x.item && typeof x.item === 'string' ? x.item
      : x.item && typeof x.item === 'object' ? (x.item['@id'] || x.item.url || '') : (x.url || '');
    if (!link) return false;
    try {
      const p = new URL(link, 'https://seniorbenefitscarefinder.com').pathname;
      return p === current || (canonical && link === canonical[1]);
    } catch { return false; }
  }

  s = s.replace(/(<script\b[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>)([\s\S]*?)(<\/script>)/gi, (m,a,body,c) => {
    let data;
    try { data=JSON.parse(body); } catch { return m; }
    const changes=[];
    function rec(x) {
      if (Array.isArray(x)) { x.forEach(rec); return; }
      if (!x || typeof x !== 'object') return;
      const types=[].concat(x['@type'] || []);
      if (!types.includes('Question')) {
        for (const k of ['name','headline']) {
          const v=x[k];
          if (typeof v !== 'string' || /\?\s*$/.test(v)) continue;
          const eligible = k === 'headline'
            || types.some(t => /^(?:Article|BlogPosting|NewsArticle|WebPage|MedicalWebPage|CollectionPage|Dataset)$/.test(t))
            || (types.includes('ListItem') && (samePage(x) || labels.has(decode(v))));
          if (eligible && fix(v)!==v) changes.push([v,fix(v)]);
        }
      }
      for (const [k,v] of Object.entries(x)) {
        if (v && typeof v==='object') rec(v);
      }
    }
    rec(data);
    if (!changes.length) return m;
    // Preserve the original JSON formatting by replacing only matching values.
    let next=body.replace(/("(?:name|headline)"\s*:\s*)("(?:[^"\\]|\\.)*")/g,(mm,key,raw)=>{
      const v=JSON.parse(raw);
      const hit=changes.find(ch=>ch[0]===v);
      return hit ? key + JSON.stringify(hit[1]) : mm;
    });
    return a+next+c;
  });
  return s;
}

function fixCareCostLabels(html, rel) {
  let s = html;
  const care = /^(?:home-care|assisted-living|long-term-care|nursing-home|nursing-homes)\//.test(rel)
    || /^providers\/nursing-homes\//.test(rel)
    || /^compare\/.*(?:nursing-home|hospice-vs-palliative-care)/.test(rel);
  const directCost = /^(?:home-care\/cost|assisted-living\/cost|long-term-care\/nursing-homes|nursing-home|nursing-homes)\//.test(rel);
  const ltcLocal = /^long-term-care\//.test(rel)
    && !/^long-term-care\/(?:index\.html|insurance\/|medicaid-planning\/)/.test(rel);
  const titleMatch = s.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const medicareLocal = /^medicare\//.test(rel) && titleMatch && (/^Medicare in /.test(titleMatch[1].trim()) || /^[^:]{1,80} Medicare Decisions 2027:/.test(titleMatch[1].trim()))
    && /(?:CY)?2026\s+(?:plans|landscape|Medicare Advantage and Part D)|CMS(?:'s|’s|&#39;)? (?:CY)?2026|for 2026/.test(s);

  const primary = [];
  for (const re of [/<title[^>]*>([\s\S]*?)<\/title>/gi, /<h1\b[^>]*>([\s\S]*?)<\/h1>/gi]) {
    for (const m of s.matchAll(re)) primary.push(m[1]);
  }
  const costWords = /\bcosts?\b|pricing|\bprices?\b|\$\s?\d/i;
  const costPage = care && (directCost || ltcLocal || primary.some(v => costWords.test(v)));

  const adds = [
    ['everything families need to know in 2026', 'everything families need to know in 2027'],
    ['How much does assisted living cost in 2026?', 'How much does assisted living cost?'],
    ['The national median cost of assisted living in 2026 varies', 'The national median cost of assisted living varies'],
    ['<span>2026 Comparison</span>', '<span>2027 Comparison</span>'],
    ['between OTC and prescription hearing aids in 2026', 'between OTC and prescription hearing aids in 2027'],
    ['For the clearest 2026 guidance', 'For the clearest 2027 guidance'],
    ['and 2026 application deadlines at zero cost', 'and 2027 application deadlines at zero cost'],
    ['Typical heating assistance ranges from $200 to $1,000 per season.', 'Typical heating assistance ranges from $200 to $1,000 per season (FY2026).'],
  ];
  for (const [a, b] of adds) if (s.includes(a)) s = s.split(a).join(b);
  // Current-year framing only; FAQ answers retain their original data years.
  const faqPatterns = [
    [/(Where can [^<>"\n?]{1,100}? seniors get free civil legal aid in )2026\?/g, '$12027?'],
    [/(Does [^<>"\n?]{1,80}? have a State Pharmaceutical Assistance Program \(SPAP\) in )2026\?/g, '$12027?'],
    [/(Where can [^<>"\n?]{1,100}? seniors get free help comparing )2026( Part D formularies\?)/g, '$12027$2'],
    [/(Does [^<>"\n?]{1,80}? tax Social Security benefits in )2026\?/g, '$12027?'],
  ];
  for (const [pattern, replacement] of faqPatterns) s = s.replace(pattern, replacement);
  // This dated study and its citation remain the 2026 edition.
  if (s.includes('2027 Nursing Home Inspection') || s.includes('2027 State-by-State Nursing Home Inspection')) {
    s = s.replace(/2027 (Nursing Home Inspection|State-by-State Nursing Home Inspection)/g, '2026 $1');
  }

  // Local Medicare plan counts and premiums come from the 2026 CMS landscape.
  if (/^medicare\//.test(rel) && /CMS(?:'s|’s|&#39;)? (?:CY)?2026\b|CMS plan counts and medians \(2026 landscape\)/.test(s) && s.includes('id="costs"')) {
    s = s.replace(/<span>202[67] Plans (?:&amp;|&) Costs<\/span>/g, '<span>Plans &amp; Costs</span>');
    s = s.replace(/(<a href="#costs">)202[67] (Costs (?:&amp;|&) Premiums<\/a>)/g, '$1$2');
    s = s.replace(/(<h2\b[^>]*>)202[67] (Medicare Costs in )/g, '$1$2');
    s = s.replace(/(<(?:h2|a|span)\b[^>]*>|aria-label=["'])202[67] (Medicare Plans (?:&amp;|&) Enrollment Local Data (?:&amp;|&) Analysis for )/g, '$1$2');
    s = s.replace(/(Medicare plans available in [^<>.!?\n]{1,100}?) for 202[67]\./g, '$1.');
  }
  if (/^long-term-care\/insurance\/[^/]+\/index\.html$/.test(rel)) {
    s = s.replace(/(<(title|h1)\b[^>]*>[^<]*? Long-Term Care Insurance) 202[67](<\/\2>)/g,
      '$1 — Costs, Options &amp; Alternatives$3');
    s = s.replace(/<meta\b[^>]*>/gi, tag => {
      if (!/(?:property|name)=["'](?:og:title|twitter:title)["']/i.test(tag)) return tag;
      return tag.replace(/( Long-Term Care Insurance) 202[67](["'])/g, '$1 — Costs, Options &amp; Alternatives$2');
    });
    s = s.replace(/("(headline|name)"\s*:\s*"[^"]*? Long-Term Care Insurance) 202[67](")/g,
      '$1 — Costs, Options & Alternatives$3');
  }

  // Trim long CareScout titles while retaining the source-year label.
  s = s.replace(/(<title\b[^>]*>)([\s\S]*?)(<\/title>)/i, (all, open, value, close) => {
    const length = v => v.replace(/&amp;|&quot;|&#39;/g, 'x').length;
    if (!value.includes('(CareScout 2025)') || length(value) <= 70) return all;
    let short = value
      .replace(/^Home Care Services in (.+) — Options (?:&amp;|&) Costs \(CareScout 2025\)$/, 'Home Care Services in $1 (CareScout 2025)')
      .replace(/^(.*?) Home Care Costs: Hourly Rates, Payment Help \(CareScout 2025\)$/, '$1 Home Care Costs (CareScout 2025)');
    if (length(short) > 70) {
      const parts = short.match(/^(.+?)\s*(?:—|&mdash;|–|:)\s*.*?\s*\(CareScout 2025\)$/);
      if (parts && parts[1].length >= 12) short = parts[1].trim() + ' (CareScout 2025)';
    }
    return open + short + close;
  });

  if (!costPage && !medicareLocal) return s;

  const useSource = costPage && directCost && /CareScout/.test(s);
  const mapped = new Map();
  const decode = x => x.replace(/&amp;/g, '&');
  function clean(v) {
    if (!/2027/.test(v)) return v;
    let n = v;
    const replacement = useSource && !/CareScout/.test(v) ? ' (CareScout 2025)' : '';
    if (/\(2027\)/.test(n)) {
      n = n.replace(/\s*\(2027\)/g, replacement);
    } else {
      n = n.replace(/(?<![\w-])2027(?![\w-])/g, (m, off, str) => {
        const before = str.slice(Math.max(0, off - 18), off);
        if (/(?:FY|CY)$/.test(before) || new RegExp(MONTH + '\\.?\\s*\\d{0,2},?\\s*$').test(before)) return m;
        return '';
      });
      if (n !== v) {
        n = n.replace(/\b(?:for|in)\s*$/i, '').replace(/\b(?:for|in)\s+(?=:)/gi, '');
        n = n.replace(/ {2,}/g, ' ').replace(/\s+([:—–])/g, '$1').replace(/\s*[—–]\s*$/, '').trim();
        if (replacement) n += replacement;
      }
    }
    mapped.set(decode(v), n);
    return n;
  }

  s = s.replace(/(<title[^>]*>|<h1\b[^>]*>)([\s\S]*?)(<\/title>|<\/h1>)/gi, (m,a,b,c) => a + clean(b) + c);
  s = s.replace(/<meta\b[^>]*>/gi, tag => {
    if (!/(?:name|property)=["'](?:og:title|twitter:title)["']/i.test(tag)) return tag;
    return tag.replace(/(content=")([^"]*)(")/i, (m,a,b,c) => a + clean(b) + c);
  });
  s = s.replace(/(<script\b[^>]*application\/ld\+json[^>]*>)([\s\S]*?)(<\/script>)/gi, (m,a,body,c) => {
    const nb = body.replace(/("(headline|name)"\s*:\s*")((?:[^"\\]|\\.)*)(")/g, (mm,x,key,v,y) => {
      if (key === 'headline') return x + decode(clean(v)) + y;
      if (mapped.has(decode(v))) return x + decode(mapped.get(decode(v))) + y;
      return mm;
    });
    return a + nb + c;
  });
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
  'medical-alert-systems/index.html': 'April 27, 2026',
  'compare/dental-insurance-vs-dental-discount/index.html': 'April 27, 2026',
  'compare/otc-hearing-aids-vs-prescription/index.html': 'April 27, 2026',
  'compare/index.html': 'May 9, 2026',
  'dental-vision-hearing/index.html': 'April 27, 2026',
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


function isoDate(label) {
  const m = label.match(/^(January|February|March|April|May|June|July|August|September|October|November|December) (\d{1,2}), (\d{4})$/);
  if (!m) return label;
  const months = {January:'01',February:'02',March:'03',April:'04',May:'05',June:'06',July:'07',August:'08',September:'09',October:'10',November:'11',December:'12'};
  return m[3] + '-' + months[m[1]] + '-' + String(m[2]).padStart(2, '0');
}

// Final corrections: keep source years attached to historical costs and plan counts.
const FIGURE_YEAR_FIXES = [
  ['city Medicare description', /Medicare in ([^<>"\n:]{1,100}?): statewide CY2026 CMS counts \((\d[\d,]*) Advantage, (\d[\d,]*) Part D plans\), Medigap basics and the Oct 15–Dec 7 enrollment window\./g,
    'Medicare in $1: CMS counted $2 Medicare Advantage and $3 Part D plans statewide for 2026. See Medigap basics and the Oct 15–Dec 7 enrollment window.'],
  ['legacy city Medicare description', /Medicare in ([^<>"\n:]{1,100}?) for 2027: statewide CMS counts \((\d[\d,]*) Advantage, (\d[\d,]*) Part D plans\), Medigap basics and the Oct 15–Dec 7 enrollment window\./g,
    'Medicare in $1: CMS counted $2 Medicare Advantage and $3 Part D plans statewide for 2026. See Medigap basics and the Oct 15–Dec 7 enrollment window.'],
  ['state Medicare description', /CMS lists (\d[\d,]*) Medicare Advantage and (\d[\d,]*) Part D plans in ([^<>"\n.]{1,100}?) for 2027\./g,
    'CMS counted $1 Medicare Advantage and $2 Part D plans in $3 for 2026.'],
  ['previous state Medicare description', /CY2026 CMS counts: (\d[\d,]*) Medicare Advantage and (\d[\d,]*) Part D plans in ([^<>"\n.]{1,100}?)\./g,
    'CMS counted $1 Medicare Advantage and $2 Part D plans in $3 for 2026.'],
  ['home care hub', /(?<![\w-])2027 rates for companion care, personal care, and home health\./g,
    'Rates for companion care, personal care, and home health.'],
  ['assisted living price label', /2027 Costs (&amp;|&) Pricing\b/g, 'Costs $1 Pricing (CareScout 2025)'],
  ['long-term care price label', /2027 Costs (&amp;|&) Planning\b/g, 'Costs $1 Planning (CareScout 2025)'],
  ['home care price label', /2027 Rates (&amp;|&) Options\b/g, 'Rates $1 Options (CareScout 2025)'],
  ['home care glance', /2027 Cost at a Glance/g, 'Cost at a Glance (CareScout 2025)'],
  ['assisted living analysis heading', /2027 (Assisted Living Costs?(?: (&amp;|&) Options)?)(?= (?:Local )?Data)/g, '$1'],
  ['assisted living comparison', /2027 (Assisted Living Cost: [^<>"\n]*? vs\. National Average)/g, '$1 (CareScout 2025)'],
  ['reduce assisted living costs', /How to Reduce Assisted Living Costs in 2027/g, 'How to Reduce Assisted Living Costs'],
  ['assisted living description', /(Compare (?:[^<>"\n.]|\.(?=\s+[A-Z])){1,100}? assisted living costs) for 2027,/g, '$1,'],
  ['long-term care state description', /(Plan for long-term care in [^<>"\n:]{1,100}?) for 2027: (nursing home \$[\d,]+\/mo(?: [^<>"\n,]{0,80}?)? median)/g,
    '$1: $2 (CareScout 2025)'],
  ['long-term care city description', /(long-term care planning) for 2027: (nursing home \$[\d,]+\/mo(?: [^<>"\n,]{0,80}?)? median)/g,
    '$1: $2 (CareScout 2025)'],
  ['long-term care intro', /Compare 2027 long-term care costs and insurance options/g, 'Compare long-term care costs (CareScout 2025) and insurance options'],
  ['long-term care description', /(Compare long-term care costs and insurance options in (?:[^<>"\n.]|\.(?=\s+[A-Z])){1,100}?) for 2027\./g, '$1.'],
  ['long-term care hub', /(?<![\w-])2027 cost data and strategies\./g, 'Cost data and strategies.'],
  ['nursing home costs', /((?:[Nn]ursing home|[Hh]ome care|[Aa]ssisted living) costs (?:in|by) (?:[^<>"\n.]|\.(?=\s+[A-Z])){1,100}?) (?:for|in) 2027\./g, '$1.'],
  ['providers', /(Compare providers, services, costs,) and ratings for 2027\./g, 'Compare providers, services, and costs; check ratings for 2027.'],
  ['providers intro', /(services offered, costs,) and how to choose the right facility for your needs in 2027\./g,
    '$1 and how to choose the right facility for your needs.'],
  ['Social Security historical average', /(Social Security for [^<>"\n:]{1,100}?) in 2027: (state average [^<>"\n]{1,100}?, Dec 2024\)), 3\.6% COLA/g,
    '$1: $2, 2027 COLA of 3.6%'],
  ['assisted living neighboring costs', /Nursing home and home care costs, Medicaid waivers and VA help for 2027\./g,
    'Nursing home and home care costs, Medicaid waivers and ways to get VA help.'],
  ['assisted living neighboring costs 2', /Nursing home, home care and adult day costs, plus ways to pay in 2027\./g,
    'Nursing home, home care and adult day costs, plus ways to pay.'],
  ['home care neighboring costs', /Medicaid waivers, VA benefits and agency vetting for 2027\./g,
    'Medicaid waivers, VA benefits and agency vetting.'],
  ['home care neighboring costs 2', /Medicaid HCBS coverage and choosing an agency in 2027\./g,
    'Medicaid HCBS coverage and choosing an agency.'],
  ['home care scenarios', /2027 In-Home Senior Care Cost Scenarios/g, 'In-Home Senior Care Cost Scenarios'],
  ['care local data headings', /(?<![-\w])2027 ((?:In-Home Senior Care|Long-Term Care Insurance|Nursing Home Care|Memory Care|Respite Care|In-Home Care Agencies|Home Care Services|Assisted Living Care Levels|Palliative Care) (?:Local Data|Data (&amp;|&) Local Contacts))/g,
    '$1'],
  ['legacy long-term care citation', /(nursing home \$[\d,]+\/mo(?: [^<>"\n,]{0,80}?)? median), (LTC insurance prices|premiums, Partnership status) \(CareScout 2025\)/g,
    (m, nursing, rest) => nursing + ' (CareScout 2025), ' + (rest === 'LTC insurance prices' ? 'LTC insurance prices (AALTCI 2026)' : 'premiums, Partnership status')],
  ['assisted living hub costs', /National median assisted living costs sit near \$5,500 to \$5,900 per month in 202[67]/g, () => 'The CareScout 2025 national median for assisted living is $6,200 per month ($74,400 per year)'],
  ['assisted living hub caption', /Typical 202[67] Assisted Living Monthly Cost Breakdown/g, 'Typical Assisted Living Monthly Cost Breakdown'],
  ['memory care hub costs', /\$6,800 to \$8,500 per month nationwide in 202[67]/g, '$6,800 to $8,500 per month nationwide'],
  ['respite care hub costs', /In 2027, residential assisted living respite typically runs \$200 to \$350 per day/g, 'Residential assisted living respite typically runs $200 to $350 per day'],
  ['respite care hub caption', /202[67] Respite Care Settings (&amp;|&) Payment Options/g, 'Respite Care Settings $1 Payment Options'],
  ['home care hub costs', /In 2027, licensed non-medical home care agencies charge a national median of roughly \$32 to \$36 per hour/g,
    'Licensed non-medical home care agencies charge a national median of roughly $32 to $36 per hour'],
  ['nursing home hub costs', /national median private-pay rates exceeding \$9,500 per month for a semi-private room and \$10,800\+ for a private room in 202[67]/g,
    "CareScout 2025 national median private-pay rates of $9,581 per month for a semi-private room and $10,798 per month for a private room"],
  ['nursing home hub caption', /2026 Medicare Skilled Nursing Facility \(SNF\) vs\. Long-Term Medicaid/g, '2027 Medicare Skilled Nursing Facility (SNF) vs. Long-Term Medicaid'],
  ['assisted living directory description', /2027 monthly prices, care levels, payment options, and tips for choosing the right community\./g,
    'Monthly prices (CareScout 2025), care levels, payment options, and tips for choosing the right community.'],
  ['care cost explorer heading', /Understanding 2027 State (&amp;|&) Metro Care Cost Differences/g, 'Understanding State $1 Metro Care Cost Differences (CareScout 2025)'],
  ['reduce home care costs', /How to Reduce Home Care Costs in 2027/g, 'How to Reduce Home Care Costs'],
  ['Miami assisted living description', /Compare 2027 Miami assisted living costs,/g, 'Compare Miami assisted living costs,'],
  ['Houston assisted living description', /Compare Houston assisted living costs for 2027 with care levels,/g, 'Compare Houston assisted living costs with care levels,'],
  ['VA aid and attendance hub caption', /202[67] VA Aid (&amp;|&) Attendance Maximum Annual (&amp;|&) Monthly Rates(?: \(Est\. 3\.6% COLA\))?/g,
    '2027 VA Aid $1 Attendance Maximum Annual $2 Monthly Rates'],
  ['VA pension hub caption', /202[67] VA Basic Pension vs\. Housebound vs\. Aid (&amp;|&) Attendance Tiers/g,
    '2027 VA Basic Pension vs. Housebound vs. Aid $1 Attendance Tiers'],
  ['Medicaid home equity limits', /(<tr><td>Home Equity Limit \(Federal Floor \/ Cap\)<\/td><td>)\$730,000 – \$1,097,000(<\/td>)/g,
    (m, a, b) => a + '$780,000 – $1,172,000' + b],
  ['preserve Medicare plan-count year', /(CMS counted \d[\d,]* Medicare Advantage and \d[\d,]* Part D plans (?:across|in) [^<>"\n.]{1,100}? for )2027\./g, (m, a) => a + '2026.'],
];

function fixFigureYears(html) {
  let s = html;
  for (const [, pattern, replacement] of FIGURE_YEAR_FIXES) s = s.replace(pattern, replacement);
  return s;
}

function fixLegacyCmsDescriptions(html) {
  if (!html.includes('CY2026 CMS counts')) return html;
  let s = html;
  for (const [name, pattern, replacement] of FIGURE_YEAR_FIXES) {
    if (name === 'city Medicare description' || name === 'previous state Medicare description') s = s.replace(pattern, replacement);
  }
  return s;
}

// Targeted final corrections for remaining 2027 rollover items.
const REMAINING_2027_FIXES = {
  "senior-benefits-binder/index.html": [
    ["Key figures were checked against official government and industry sources on December 31, 2026, and each is labeled with its source year.", "2027 Edition: Each key figure is labeled with the year of its government or industry source."],
    ["A numbered list of links to official sources for the federal benefit figures and rules in this binder. Sources were checked on December 31, 2026.", "A numbered list of links to official sources for the federal benefit figures and rules in this 2027 edition."],
  ],
  "senior-life-insurance/index.html": [
    ["For 2026, the federal estate tax exemption is approximately $13.6 million per individual ($27.2 million per married couple).", "For 2027, the federal estate tax exemption is $15.48 million per individual, according to the <a href=\"https://www.irs.gov/newsroom/irs-releases-tax-inflation-adjustments-for-tax-year-2027-taxpayers-continue-to-benefit-from-the-working-families-tax-cuts\" rel=\"noopener\">IRS</a>. A married couple can potentially exclude up to $30.96 million combined by using both spouses’ exclusions."],
    [">2026 national average funeral costs</a>", ">national average funeral costs</a>"],
  ],
  "dual-eligible/index.html": [
    ["What are the income limits for dual eligibility in 2026?", "What are the income limits for dual eligibility in 2027?"],
    ["While specific limits depend on your state, here are the approximate federal benchmarks used to determine dual eligibility in 2026:", "While specific limits depend on your state, here are the federal benchmarks in the 48 contiguous states and D.C. The full Medicaid amount is calculated from the latest published <a href=\"https://aspe.hhs.gov/topics/poverty-economic-mobility/poverty-guidelines\" rel=\"noopener\">2026 HHS poverty guideline</a> ($15,960 per year for one person). Medicare Savings Program amounts are the <a href=\"https://www.medicare.gov/basics/costs/help/medicare-savings-programs\" rel=\"noopener\">2026 Medicare.gov limits</a>, which include the $20 monthly general income disregard. These limits usually update in the spring. For married couples, the 2026 monthly limits are $1,824 for QMB, $2,184 for SLMB and $2,455 for QI. The individual benchmarks are:"],
    ["<strong>$1,715/month</strong>", "<strong>$1,835/month</strong>"],
    ["(approximately $1,255/month in 2026)", "(up to $1,350/month under the 2026 Medicare.gov limit)"],
    ["(approximately $1,255 to $1,506/month)", "(above $1,350 and up to $1,616/month under the 2026 Medicare.gov limit)"],
    ["(approximately $1,506 to $1,694/month)", "(above $1,616 and up to $1,816/month under the 2026 Medicare.gov limit)"],
    ["In 2026, QMB is available to individuals with income at or below <strong>100% of the Federal Poverty Level</strong> (approximately $1,255/month for an individual).", "QMB is available to individuals with income at or below <strong>100% of the Federal Poverty Level</strong> ($1,350/month for an individual under the 2026 Medicare.gov limit, including the $20 disregard)."],
    ["(approximately $1,255 to $1,506/month for an individual in 2026)", "(above $1,350 and up to $1,616/month for an individual under the 2026 Medicare.gov limit, including the $20 disregard)"],
    ["(approximately $1,506 to $1,694/month for an individual in 2026)", "(above $1,616 and up to $1,816/month for an individual under the 2026 Medicare.gov limit, including the $20 disregard)"],
    ["approximately $1,715 in 2026 (about 138% of the federal poverty level in expansion states)", "approximately $1,835 (about 138% of the 2026 HHS federal poverty guideline, the latest published, in expansion states)"],
    ["approximately $1,715 in 2026 (about 138% FPL in expansion states)", "approximately $1,835 (about 138% FPL in expansion states, based on the latest published 2026 HHS poverty guideline)"],
    ["QMB covers individuals up to 100% FPL (about $1,255/month), SLMB up to 120% FPL (about $1,506/month), and QI up to 135% FPL (about $1,694/month).", "Under the 2026 Medicare.gov limits, which include the $20 disregard and usually update in the spring, QMB covers individuals up to 100% FPL ($1,350/month), SLMB up to 120% FPL ($1,616/month), and QI up to 135% FPL ($1,816/month)."],
    ["$18,710 for an individual or $37,340 for a couple (2026, Medicare.gov)", "$18,710 for an individual or $37,340 for a couple (2027, CMS)"],
  ],
  "senior-care-planning/index.html": [
    ["senior care in 2026", "senior care in 2027"],
  ],
  "how-we-research/index.html": [
    ["https://www.cms.gov/newsroom/fact-sheets/2026-medicare-parts-b-premiums-deductibles", "https://www.cms.gov/newsroom/fact-sheets/2027-medicare-parts-b-premiums-deductibles"],
    ["For 2026 that means a $209.40 Part B premium", "For 2027 that means a $209.40 Part B premium"],
  ],
  "providers/index.html": [
    ["Senior Care Provider Directory: CMS Ratings &amp; Lookups (2026)", "Senior Care Provider Directory: CMS Ratings &amp; Lookups (2027)"],
    ["Senior Care Provider Directory (2026)", "Senior Care Provider Directory (2027)"],
  ],
  "tools/benefits-screener/index.html": [
    ["Household Benefits &amp; Spend-Down Screener (FY2027 SNAP, 2026 MSP &amp; LIS)", "Household Benefits &amp; Spend-Down Screener (2027)"],
    ["For <strong>2026 Medicare Savings Programs</strong>, federal baseline monthly limits", "In early 2027, this tool screens for <strong>Medicare Savings Programs</strong> using the latest published limits, from 2026. Those federal baseline monthly limits"],
    ["2026 Medicare Savings Programs (QMB, SLMB, QI), 2026 Part D Extra Help (LIS),", "2026 Medicare Savings Programs (QMB, SLMB, QI), Part D Extra Help (LIS; 2026 HHS income limits),"],
    ["<strong>2026 Part D Extra Help (LIS)</strong> covers individuals", "<strong>Part D Extra Help (LIS), based on 2026 HHS income limits,</strong> covers individuals"],
    ["Medicare.gov — 2027 Part D Extra Help (LIS) Limits (2026 HHS FPL income; 2027 CMS assets &amp; $2,400 cap)", "Medicare.gov — Part D Extra Help (LIS) Limits (latest published 2026 HHS FPL income limits)"],
    ["\"Above 2026 LIS Limit\"", "\"Above LIS Income Limit (2026 HHS FPL)\""],
    ["Income is at or below the 2026 Part D Extra Help (LIS) baseline of ", "Income is at or below the Part D Extra Help (LIS) income baseline under the 2026 HHS poverty guidelines, or "],
    ["(2026 resource limit: $18,710 single / $37,340 couple with burial)", "(2027 CMS resource limit: $18,710 single / $37,340 couple with burial)"],
    ["Income exceeds the 2026 federal Extra Help baseline of ", "Income exceeds the Extra Help income baseline under the 2026 HHS poverty guidelines, which is "],
    ["{ title: \"2026 Part D Extra Help (LIS)\",", "{ title: \"Part D Extra Help (LIS): 2026 HHS Income Limits\","],
  ],
  "social-security/index.html": [
    ["For someone claiming at FRA in 2026, the maximum is approximately $3,800-$4,000/month.", "According to SSA, for a worker retiring at FRA in 2027, the maximum is $4,188/month."],
    ["to view verified 2026 agency contacts, state-specific rules, and free local counseling numbers.", "to view agency contacts, state-specific rules, and free local counseling numbers."],
  ],
  "dental-vision-hearing/index.html": [
    ["As of 2026, approximately 70% of Medicare Advantage plans include some level of dental coverage, and many also include vision and hearing benefits.", "In 2027, 98% of individual Medicare Advantage plans include some level of dental coverage, and most also include vision and hearing benefits, according to <a href=\"https://www.kff.org/medicare/medicare-advantage-2027-spotlight-a-first-look-at-plan-premiums-benefits-and-out-of-pocket-limits/\" rel=\"noopener\">KFF</a>."],
    ["As of 2026, most states provide at least emergency dental coverage through Medicaid", "Most states provide at least emergency dental coverage through Medicaid"],
  ],
  "medical-alert-systems/index.html": [
    ["Typical ranges in 2026 are:", "The following ranges are estimates from 2026. Confirm current 2027 prices with each provider:"],
  ],
  "caregiver-resources/index.html": [
    ["As of 2026, 13 states and the District of Columbia have enacted paid family and medical leave programs", "A number of states and the District of Columbia have enacted paid family and medical leave programs"],
  ],
  "senior-discounts/index.html": [
    [">California senior aid programs for 2026</a>", ">California senior aid programs for 2027</a>"],
    [">Maryland senior aid options for 2026</a>", ">Maryland senior aid options for 2027</a>"],
    ["pair everyday discounts with high-impact 2026 federal programs: the <strong>2026 Social Security 3.6% COLA</strong>", "pair everyday discounts with high-impact federal programs: the <strong>2027 Social Security 3.6% COLA</strong>"],
  ],
  "tools/senior-care-cost-explorer/index.html": [
    ["When budgeting for care in 2026,", "When budgeting for care in 2027,"],
    ["compare 2026 waiver income caps ($3,087/mo)", "compare 2027 waiver income caps ($3,087/mo)"],
  ],
  "sitemap-guide/index.html": [
    ["from national 2026 rules to their exact state agency", "from national 2027 rules to their exact state agency"],
    ["Every state and city page draws from verified 2026 primary public sources—CMS Care Compare quality and inspection data, CareScout median care cost benchmarks, USDA SNAP tables, Social Security Administration 2026 COLA figures,", "Every state and city page draws from primary public sources—CMS Care Compare quality and inspection data, CareScout median care cost benchmarks, USDA SNAP tables, Social Security Administration 2027 COLA figures,"],
    ["kept synchronized with our indexable pages after every 2026 data update.", "kept synchronized with our indexable pages after every data update."],
    ["or original 2026 research study.", "or our research studies from 2026."],
  ],
};

const replacementStatus = new Map();
const globalReplacementCounts = { partd: 0, summary: 0, eligibility: 0 };

function applyRemaining2027Fixes(html, rel) {
  let s = html;
  (REMAINING_2027_FIXES[rel] || []).forEach(([from, to], index) => {
    const key = rel + '#' + index;
    if (s.includes(from)) {
      s = s.split(from).join(to);
      replacementStatus.set(key, true);
    } else if (s.includes(to)) {
      // The source HTML or an earlier generator already contains the corrected text.
      replacementStatus.set(key, true);
    } else {
      replacementStatus.set(key, false);
    }
  });
  if (rel === 'senior-discounts/index.html') {
    s = s.replace(/<h2>December 2026 Verification Note: Winter Savings &amp; 202[67] Benefit Pairing<\/h2>/g, '<h2>Winter Savings &amp; 2027 Benefit Pairing</h2>');
  }
  // Current-year Plan Finder guidance; CMS historical plan-count sentences are untouched.
  s = s.replace(/(Find Medicare Part D drug plans in [^<"]+ for )202[67]\./g, (all, before) => { globalReplacementCounts.partd++; return before + '2027.'; });

  // Local summary tables mix 2027 benefits with CareScout 2025 costs.
  // Name the data years present in each table.
  if (s.includes('cms-table-title">2026 ')) {
    const top = rel.split('/')[0];
    s = s.replace(/(<div class="cms-table-title">)2026 ([^<]*? Summary) (—|&mdash;) ([^<]*<\/div>)(\s*<div class="cms-table-wrap">\s*<table[\s\S]*?<\/table>)/g,
      (all, open, topic, dash, rest, table) => {
        const hasCare = table.includes('CareScout 2025 Cost Benchmark');
        let label;
        if (top === 'low-income-programs' || top === 'senior-legal') {
          // General program and legal guidance, with no annual benefit amount.
          label = topic + (hasCare ? ' (CareScout 2025 Costs)' : '');
        } else if (top === 'veterans-benefits') {
          label = topic + ' (VA Rates Effective Dec 1, 2026' + (hasCare ? '; CareScout 2025 Costs' : '') + ')';
        } else if ((top === 'assisted-living' || top === 'home-care' || top === 'long-term-care') && !rel.startsWith('long-term-care/medicaid-planning/') && hasCare) {
          label = topic + ' (CareScout 2025 Costs and 2027 Benefits)';
        } else if (hasCare) {
          label = topic + ' (2027 Benefits and CareScout 2025 Costs)';
        } else {
          label = '2027 ' + topic;
        }
        return open + label + ' ' + dash + ' ' + rest + table;
      });
  }

  // Eligibility prompts invite visitors to ask about applying for benefits now.
  if (s.includes('ask our Senior Benefits AI assistant to walk through 2026 ')) {
    const top = rel.split('/')[0];
    s = s.replace(/(ask our Senior Benefits AI assistant to walk through )2026 ([^<"]+? eligibility limits for )([^<"]*?)\.(?=<)/g,
      (all, before, middle, topic) => {
        // LIHEAP and housing follow state schedules; prescription assistance can
        // use 2026 poverty guidelines; legal help and provider directories have
        // no single 2027 eligibility year.
        if (top === 'low-income-programs') return before + (/SNAP/.test(topic) ? 'FY2027 ' : '') + middle + topic + '.';
        if (top === 'prescription-assistance' || top === 'senior-legal' || top === 'providers') return before + middle + topic + '.';
        if (['medicaid', 'medicare', 'social-security', 'disability-benefits', 'veterans-benefits',
             'assisted-living', 'home-care', 'long-term-care'].includes(top)) return before + '2027 ' + middle + topic + '.';
        return all;
      });
  }

  if (s.includes('<!-- sitewide-local-guide-start -->')) {
    const n = s.match(/<div class="cms-table-title">[^<]* Summary [^<]*<\/div>/g);
    if (n) globalReplacementCounts.summary += n.length;
  }
  if (s.includes('ask our Senior Benefits AI assistant to walk through ')) {
    const n = s.match(/ask our Senior Benefits AI assistant to walk through [^<"]+? eligibility limits for /g);
    if (n) globalReplacementCounts.eligibility += n.length;
  }
  if (/Find Medicare Part D drug plans in [^<"]+ for 2027\./.test(s)) globalReplacementCounts.partd += 1;

  s = applySiteBylineLabels(s);
  s = applyCheckSentences(s, rel);
  s = applyExactCurrentYearFixes(s, rel);

  // Force browsers to fetch the updated affiliates.js.
  return s.replace(/(<script\b[^>]*\bsrc=["'])\/affiliates\.js(?:\?[^"']*)?(["'])/gi, '$1/affiliates.js?v=20261231b$2');
}


const DATE_2026 = '(?:January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)\\.? \\d{1,2}, 2026|December 2026';

function rewriteCheckDateText(text) {
  return text;
}

const CHECK_DATE = '((?:January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)\\.?\\s+\\d{1,2},\\s+2026)';

function extractOurCheckDate(inner) {
  const plain = inner.replace(/<[^>]+>/g, ' ');
  const patterns = [
    new RegExp('\\b(?:Checked|Verified|Last updated|Updated)\\s+' + CHECK_DATE),
    new RegExp('\\b(?:verified|checked|reviewed|confirmed|calibrated|Calibrated)\\s+' + CHECK_DATE),
    new RegExp('\\b(?:[Rr]ead|consulted|gathered|copied|taken|compared|opened|accessed|calibrated|Calibrated|checked)\\b(?:(?!effective|began|since|apply)[^.<]){0,70}?\\b(?:on\\s+)?' + CHECK_DATE),
    new RegExp('\\b(?:published|stood|appeared|directory)\\s+on\\s+' + CHECK_DATE),
    new RegExp('\\bas of\\s+' + CHECK_DATE),
  ];
  for (const re of patterns) {
    const m = plain.match(re);
    if (m) return m[1];
  }
  return null;
}

function datelessCheckSentence(inner, date) {
  let t = inner;
  const esc = date.replace(/[.*+?^$()|[\]\\]/g, '\\$&');
  t = t.replace(new RegExp('\\b(Checked|Verified)\\s+' + esc + '\\s+against\\b'), 'Checked against');
  t = t.replace(new RegExp('\\bUpdated\\s+' + esc + '\\s+using\\b'), 'This page uses');
  t = t.replace(new RegExp('\\b(verified|checked|reviewed|confirmed|calibrated)\\s+' + esc), '$1');
  t = t.replace(new RegExp('\\s+(?:on\\s+)?' + esc), '');
  t = t.replace(new RegExp('\\bas of\\s+' + esc), '');
  t = t.replace(/\s{2,}/g, ' ');
  t = t.replace(/\s+([,.;:])/g, '$1');
  if (!/Source dates are listed below/.test(t)) {
    if (/<\/em>\s*$/.test(t)) t = t.replace(/<\/em>\s*$/, ' Source dates are listed below.</em>');
    else t += ' Source dates are listed below.';
  }
  return t;
}

function addDateToOneSource(html, date, hint) {
  const re = /<h2[^>]*>[^<]*(?:sources|references)[^<]*<\/h2>\s*<ul>([\s\S]*?)<\/ul>/i;
  const m = re.exec(html);
  if (!m) return { html, placed: false };
  const ul = m[1];
  const items = [...ul.matchAll(/<li>([\s\S]*?)<\/li>/g)];
  if (!items.length) return { html, placed: false };
  let chosen = 0;
  const hintWords = (hint || '').toLowerCase().replace(/<[^>]+>/g, ' ').match(/[a-z]{4,}/g) || [];
  let best = -99;
  items.forEach((it, i) => {
    const text = it[1].toLowerCase();
    let score = 0;
    for (const w of hintWords) if (text.includes(w)) score++;
    if (/updated\s+(?:nov|november)/i.test(text)) score -= 1;
    if (score > best) { best = score; chosen = i; }
  });
  const item = items[chosen][0];
  if (item.includes('(checked ' + date + ')')) return { html, placed: true };
  let updated = item;
  if (/<\/a>/.test(updated)) updated = updated.replace(/<\/a>/, ' (checked ' + date + ')</a>');
  else updated = updated.replace(/<\/li>/, ' (checked ' + date + ')</li>');
  const newUl = ul.replace(item, updated);
  return { html: html.replace(ul, newUl), placed: true };
}

function ensureSourceList(html, date, hint) {
  const placed = addDateToOneSource(html, date, hint);
  if (placed.placed) return placed.html;
  const label = (hint || 'Sources named on this page').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 160);
  const block = '\n<section class="info-block"><h2>Sources</h2><ul><li>' + label.replace(/Source dates are listed below\.?/, '').trim() + ' (checked ' + date + ')</li></ul></section>\n';
  return html.replace(/(<p class="(?:reviewed-line|engine-updated)"[^>]*>[\s\S]*?<\/p>)/, '$1' + block);
}

function applyCheckSentences(html, rel) {
  let s = html;
  const blocks = [...s.matchAll(/<p class="(reviewed-line|engine-updated)"([^>]*)>([\s\S]*?)<\/p>/g)];
  for (const m of blocks) {
    const inner = m[3];
    const plain = inner.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    if (/Last updated\s+/i.test(plain) && !/\busing\b|\bagainst\b/i.test(plain)) {
      const next = inner.replace(/Last updated\s+(?:<time\b[^>]*>)?[^<]*2026(?:<\/time>)?\.?/, '2027 Edition.');
      s = s.replace(m[0], '<p class="' + m[1] + '"' + m[2] + '>' + next + '</p>');
      continue;
    }
    const date = extractOurCheckDate(inner);
    if (!date) continue;
    const nextInner = datelessCheckSentence(inner, date);
    s = s.replace(m[0], '<p class="' + m[1] + '"' + m[2] + '>' + nextInner + '</p>');
    s = ensureSourceList(s, date, plain);
  }
  s = s.replace(/(<div class="cms-table-title"[^>]*>Verified [^<]*oversight contacts) \(verified (Dec 24, 2026)\)(<\/div>[\s\S]*?<tbody>\s*<tr>\s*<td><strong>)([^<]+)(<\/strong>)/,
    (all, title, date, mid, name) => {
      if (name.includes('checked ' + date)) return all;
      return title + mid + name + ' (checked ' + date + ')</strong>';
    });
  return s;
}

function applySiteBylineLabels(html) {
  let s = html;
  s = s.replace(/<p class="page-byline"([^>]*)>([\s\S]*?)<\/p>/g, (all, attrs, inner) => {
    const next = inner
      .replace(/&middot;\s*Updated\s+(<time\b[^>]*>[^<]*2026<\/time>)/g, '&middot; 2027 Edition')
      .replace(/&middot;\s*Sources as of\s+(<time\b[^>]*>[^<]*2026<\/time>)/g, '&middot; 2027 Edition');
    return '<p class="page-byline"' + attrs + '>' + next + '</p>';
  });
  s = s.replace(/<span class="meta-badge">(?:Updated:?|Sources as of)\s+([^<]*2026)<\/span>/g, '<span class="meta-badge">2027 Edition</span>');
  // Keep source-entry check dates. Do not relabel source-verified badges as 2027 Edition.
  s = s.replace(/<div class="hero-meta">([\s\S]*?)<\/div>/g, (all, inner) => {
    const next = inner.replace(/<span>(?:Updated:?|Sources as of)\s+([^<]*2026)<\/span>/g, '<span>2027 Edition</span>');
    return '<div class="hero-meta">' + next + '</div>';
  });
  s = s.replace(/<p class="reviewed-line"([^>]*)>([\s\S]*?)<\/p>/g, (all, attrs, inner) => {
    return '<p class="reviewed-line"' + attrs + '>' + rewriteCheckDateText(inner) + '</p>';
  });
  s = s.replace(/<p class="engine-updated"([^>]*)>([\s\S]*?)<\/p>/g, (all, attrs, inner) => {
    return '<p class="engine-updated"' + attrs + '>' + rewriteCheckDateText(inner) + '</p>';
  });
  s = s.replace(/<p class="cms-cat-summary"([^>]*)>([\s\S]*?)<\/p>/g, (all, attrs, inner) => {
    const next = inner.replace(/<em>Updated December 24, 2026\.<\/em>/g, '<em>2027 Edition.</em>');
    return '<p class="cms-cat-summary"' + attrs + '>' + next + '</p>';
  });
  return s;
}

function applyExactCurrentYearFixes(html, rel) {
  let s = html;
  const pairs = [
    ['In 2026, the SGA limit is adjusted annually.', 'The SGA limit is adjusted annually.'],
    ['In 2026, the limit is adjusted annually.', 'The limit is adjusted annually.'],
    ['The standard Part B premium is $209.40 per month in 2026,', 'The standard Part B premium is $209.40 per month in 2027,'],
    ['Assisted Living Cost Help (2026)', 'Assisted Living Cost Help (2027)'],
    ['<em>Updated using official USDA FNS FY2027 SNAP tables', '<em>This page uses official USDA FNS FY2027 SNAP tables'],
    // C: VA Aid & Attendance and Pension 2027 table headers & official Dec 1, 2026 VA.gov rates
    ['>2026 Max Monthly Rate<', '>2027 Max Monthly Rate<'],
    ['>2026 Net Worth Ceiling<', '>2027 Net Worth Ceiling<'],
    ['>2026 Single Veteran Max (Approx.)<', '>2027 Single Veteran Max (Approx.)<'],
    ['VA.gov — 2026 Veterans Pension Rate Tables', 'VA.gov — Veterans Pension Rate Tables'],
    // D: CMS 2027 SNF coinsurance ($222/day) and Medicare Eligibility 2027 Standard Monthly Cost
    ['>Medicare Part A SNF Benefit (2026)<', '>Medicare Part A SNF Benefit (2027)<'],
    ['$217 / day coinsurance (Medigap Plan G/N covers)', '$222 / day coinsurance (Medigap Plan G/N covers)'],
    ['>2026 Standard Monthly Cost<', '>2027 Standard Monthly Cost<'],
    ['$0 (40+ credits); $285–$518 if bought', '$0 (40+ credits); $328–$597 if bought'],
    // E: Medicaid SSI-derived 2027 headers and CareScout-based year-free headers
    ['>Typical 2026 Monthly Income Limit<', '>Typical 2027 Monthly Income Limit<'],
    ['>Typical 2026 Standard<', '>Typical 2027 Standard<'],
    ['>Typical 2026 Monthly Cost<', '>Typical Monthly Cost<'],
    ['>Typical 2026 Cost<', '>Typical Cost<'],
  ];
  if (rel === 'veterans-benefits/pension/index.html') {
    s = s.split('~$1,452 / month').join('~$1,506 / month');
    s = s.split('~$1,774 / month').join('~$1,840 / month');
    s = s.split('~$973 / month').join('~$1,010 / month');
    s = s.split('~$169,593 in 2027').join('$169,593 in 2027');
  }
  if (rel === 'veterans-benefits/aid-attendance/index.html') {
    s = s.split('~$169,593').join('$169,593');
  }
  for (const [from, to] of pairs) if (s.includes(from)) s = s.split(from).join(to);
  return s;
}

function run() {
  const files = walk(ROOT, []);
  let changed = 0;
  for (const file of files) {
    const rel = path.relative(ROOT, file).split(path.sep).join('/');
    if (SKIP_FILES.has(rel)) {
      const origSkip = fs.readFileSync(file, 'utf8');
      const nextSkip = applyRemaining2027Fixes(origSkip.replace(/(&copy;|©)(\s*)2026(?=\s)/g, '$1$22027'), rel);
      if (nextSkip !== origSkip) { fs.writeFileSync(file, nextSkip); changed++; }
      continue;
    }
    const orig = fs.readFileSync(file, 'utf8');
    // Rewrite legacy CMS description wording first, then all remaining CMS jargon.
    const normalized = plainCmsYears(fixLegacyCmsDescriptions(orig));
    let s = rel === 'tools/benefits-screener/index.html' ? normalized.replace(/(&copy;|©)(\s*)2026(?=\s)/g, '$1$22027') : rolloverHtml(normalized);
    if (rel !== 'tools/benefits-screener/index.html') s = fixCareCostLabels(s, rel);
    if (MARCH_LABEL_DATES[rel]) {
      const when = MARCH_LABEL_DATES[rel];
      const iso = isoDate(when);
      s = s.split('Updated: March 2026').join('Updated: ' + when);
      s = s.split('Updated March 2026').join('Updated ' + when);
      if (rel === 'compare/index.html') {
        s = s.split('Updated December 24, 2026').join('Updated ' + when);
        s = s.split('Updated: December 24, 2026').join('Updated: ' + when);
        s = s.split('"dateModified": "2026-12-24"').join('"dateModified": "' + iso + '"');
      }
      s = s.split('"dateModified": "2026-03-11"').join('"dateModified": "' + iso + '"');
      s = s.split('"dateModified": "March 11, 2026"').join('"dateModified": "' + when + '"');
      s = s.split('"dateModified": "2026-04-27"').join('"dateModified": "' + iso + '"');
    }
    for (const [a, b] of TENSE_FIXES) if (s.includes(a)) s = s.split(a).join(b);
    s = fixFigureYears(s);
    s = plainCmsYears(s);
    if (/^(?:assisted-living\/cost|assisted-living\/memory-care|assisted-living\/respite-care|home-care\/cost|long-term-care\/nursing-homes)\/index\.html$/.test(rel)) {
      s = s.replace(/(<strong>)2027 (Quick Answer:<\/strong>)/gi, '$1$2');
    }
    s = alignPageYears(s, rel);
    s = applyRemaining2027Fixes(s, rel);
    if (s !== orig) { fs.writeFileSync(file, s); changed++; }
  }
  const missing = [];
  for (const [rel, pairs] of Object.entries(REMAINING_2027_FIXES)) {
    pairs.forEach(([from], index) => {
      if (replacementStatus.get(rel + '#' + index) !== true) {
        missing.push(rel + ': expected replacement matched nothing: ' + JSON.stringify(from));
      }
    });
  }
  for (const [name, count] of Object.entries(globalReplacementCounts)) {
    if (!count) missing.push('sitewide ' + name + ': expected replacement matched nothing');
  }
  const oldLeft = { summary: 0, eligibility: 0, partd: 0 };
  for (const file of files) {
    const html = fs.readFileSync(file, 'utf8');
    oldLeft.summary += (html.match(/cms-table-title">2026 /g) || []).length;
    oldLeft.eligibility += (html.match(/walk through 2026 /g) || []).length;
    oldLeft.partd += (html.match(/Find Medicare Part D drug plans in [^<"]+ for 2026/g) || []).length;
  }
  for (const [name, count] of Object.entries(oldLeft)) {
    if (count) missing.push('sitewide ' + name + ': old 2026 string still present ' + count + ' time(s)');
  }
  if (missing.length) {
    throw new Error('[2027-rollover] Build failed; ' + missing.length + ' expected replacement(s) matched nothing:\n' + missing.map(m => '  - ' + m).join('\n'));
  }
  console.log('[2027-rollover] verified ' + replacementStatus.size + ' page-specific replacements and sitewide replacements');
  console.log('[2027-rollover] updated ' + changed + ' of ' + files.length + ' HTML files');
}

module.exports = { run, flipYear, keepYear, fixFigureYears, FIGURE_YEAR_FIXES };
if (require.main === module) { run(); require('./restore-senior-dates.cjs').run(); }
