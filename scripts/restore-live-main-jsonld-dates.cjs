#!/usr/bin/env node
'use strict';
// Final build step for Senior PR #106.
// Restores JSON-LD datePublished, dateModified and lastReviewed to the values on the published main site.
// The map is taken from a full Netlify-command build of main, not from committed HTML.
// Runs after the residual patch so later steps cannot leave the dates changed.

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const MAP = path.join(__dirname, 'data', 'senior-live-main-jsonld-dates.json');
const FIELDS = ['datePublished', 'dateModified', 'lastReviewed'];

function fail(msg) {
  console.error('[live-main-jsonld-dates] FAILED: ' + msg);
  process.exit(1);
}

if (!fs.existsSync(MAP)) fail('missing ' + MAP);
const map = JSON.parse(fs.readFileSync(MAP, 'utf8'));

function skipWs(s, i) {
  while (i < s.length && /\s/.test(s[i])) i++;
  return i;
}

function parseString(s, i) {
  if (s[i] !== '"') throw new Error('expected string at ' + i);
  let j = i + 1;
  while (j < s.length) {
    if (s[j] === '\\') { j += 2; continue; }
    if (s[j] === '"') return j + 1;
    j++;
  }
  throw new Error('unterminated string');
}

function parseValue(s, i, path, objects) {
  i = skipWs(s, i);
  const c = s[i];
  if (c === '{') return parseObject(s, i, path, objects);
  if (c === '[') return parseArray(s, i, path, objects);
  if (c === '"') return parseString(s, i);
  const m = /^(?:true|false|null|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)/.exec(s.slice(i));
  if (!m) throw new Error('bad value at ' + i);
  return i + m[0].length;
}

function parseArray(s, i, path, objects) {
  i++;
  let idx = 0;
  i = skipWs(s, i);
  if (s[i] === ']') return i + 1;
  while (i < s.length) {
    i = parseValue(s, i, path + '[' + idx + ']', objects);
    idx++;
    i = skipWs(s, i);
    if (s[i] === ',') { i++; continue; }
    if (s[i] === ']') return i + 1;
    throw new Error('bad array at ' + i);
  }
  throw new Error('unterminated array');
}

function parseObject(s, i, path, objects) {
  const start = i;
  i++;
  const keys = {};
  i = skipWs(s, i);
  if (s[i] === '}') {
    objects.push({ path, start, end: i + 1, keys });
    return i + 1;
  }
  while (i < s.length) {
    i = skipWs(s, i);
    const keyStart = i;
    const keyEnd = parseString(s, i);
    const key = JSON.parse(s.slice(keyStart, keyEnd));
    i = skipWs(s, keyEnd);
    if (s[i] !== ':') throw new Error('expected colon at ' + i);
    i = skipWs(s, i + 1);
    const valueStart = i;
    const valueEnd = parseValue(s, i, path + '.' + key, objects);
    keys[key] = { keyStart, keyEnd, valueStart, valueEnd };
    i = skipWs(s, valueEnd);
    if (s[i] === ',') { i++; continue; }
    if (s[i] === '}') {
      objects.push({ path, start, end: i + 1, keys });
      return i + 1;
    }
    throw new Error('bad object at ' + i);
  }
  throw new Error('unterminated object');
}

function scan(body) {
  const objects = [];
  parseValue(body, 0, '$', objects);
  return objects;
}

function editObject(body, obj, want) {
  const edits = [];
  for (const field of FIELDS) {
    const has = Object.prototype.hasOwnProperty.call(obj.keys, field);
    const wanted = want && Object.prototype.hasOwnProperty.call(want, field);
    if (wanted && has) {
      const cur = JSON.parse(body.slice(obj.keys[field].valueStart, obj.keys[field].valueEnd));
      if (cur !== want[field]) {
        edits.push({ start: obj.keys[field].valueStart, end: obj.keys[field].valueEnd, text: JSON.stringify(want[field]) });
      }
    } else if (wanted && !has) {
      const anchor = obj.keys['@type'] || null;
      const insertAt = anchor ? anchor.valueEnd : obj.start + 1;
      const piece = (anchor ? '' : '') + ',"' + field + '":' + JSON.stringify(want[field]);
      // If inserting right after "{", don't lead with a comma when the object is empty.
      let text = piece;
      if (!anchor) {
        const next = skipWs(body, obj.start + 1);
        text = '"' + field + '":' + JSON.stringify(want[field]) + (body[next] === '}' ? '' : ',');
      }
      edits.push({ start: insertAt, end: insertAt, text });
    } else if (!wanted && has) {
      // Remove the key, including one adjacent comma.
      let start = obj.keys[field].keyStart;
      let end = obj.keys[field].valueEnd;
      let before = start - 1;
      while (before > obj.start && /\s/.test(body[before])) before--;
      let after = end;
      while (after < obj.end && /\s/.test(body[after])) after++;
      if (body[before] === ',') start = before;
      else if (body[after] === ',') end = after + 1;
      edits.push({ start, end, text: '' });
    }
  }
  if (!edits.length) return body;
  edits.sort((a, b) => b.start - a.start || b.end - a.end);
  let out = body;
  for (const e of edits) out = out.slice(0, e.start) + e.text + out.slice(e.end);
  return out;
}

const scriptRe = /<script\b[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi;

function applyPage(html, items) {
  const byScript = new Map();
  for (const item of items) {
    if (!byScript.has(item.script)) byScript.set(item.script, []);
    byScript.get(item.script).push(item);
  }
  let scriptIndex = -1;
  let missing = 0;
  const next = html.replace(scriptRe, (all, body) => {
    scriptIndex++;
    const wanted = byScript.get(scriptIndex) || [];
    let objects;
    try { objects = scan(body); } catch (e) { missing++; return all; }
    const byPath = new Map();
    for (const obj of objects) {
      if (!byPath.has(obj.path)) byPath.set(obj.path, []);
      byPath.get(obj.path).push(obj);
    }
    // Apply from the end of the script so earlier offsets stay valid.
    const jobs = [];
    const seen = new Set();
    for (const item of wanted) {
      const list = byPath.get(item.path);
      const obj = list && list.length ? list.shift() : null;
      if (!obj) { missing++; continue; }
      seen.add(obj);
      jobs.push({ obj, dates: item.dates });
    }
    for (const obj of objects) {
      if (seen.has(obj)) continue;
      const has = FIELDS.some(f => Object.prototype.hasOwnProperty.call(obj.keys, f));
      if (has) jobs.push({ obj, dates: {} });
    }
    jobs.sort((a, b) => b.obj.start - a.obj.start);
    let updated = body;
    for (const job of jobs) updated = editObject(updated, job.obj, job.dates);
    if (updated === body) return all;
    return all.replace(body, updated);
  });
  return { html: next, missing };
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

let changed = 0;
let missing = 0;
let checked = 0;
for (const file of walk(ROOT, [])) {
  const rel = path.relative(ROOT, file).split(path.sep).join('/');
  if (rel.startsWith('engines/')) continue;
  if (!(rel in map)) continue;
  checked++;
  const orig = fs.readFileSync(file, 'utf8');
  const res = applyPage(orig, map[rel]);
  missing += res.missing;
  if (res.html !== orig) {
    fs.writeFileSync(file, res.html);
    changed++;
  }
}
if (missing) fail('could not place dates on ' + missing + ' JSON-LD nodes');
console.log('[live-main-jsonld-dates] checked ' + checked + ' pages; updated ' + changed + ' HTML files');

const BADGES = JSON.parse(fs.readFileSync(path.join(__dirname, 'data', 'senior-live-main-source-badges.json'), 'utf8'));
const badgeSpan = /<span class="source-verified"[^>]*>[\s\S]*?<\/span>/g;

function restoreBadges(html, expected) {
  const spans = html.match(badgeSpan) || [];
  if (!expected.length) {
    if (!spans.length) return html;
    return html.replace(/\s*<span class="source-verified"[^>]*>[\s\S]*?<\/span>/g, '');
  }
  if (spans.length !== expected.length) {
    throw new Error('badge count ' + spans.length + ' != expected ' + expected.length);
  }
  let i = 0;
  return html.replace(badgeSpan, (span) => {
    const label = expected[i++];
    return span.replace(/>[\s\S]*<\/span>$/, '>' + label + '</span>');
  });
}

const TRUE_SOURCE_DATES = {
  "medicaid/index.html": "December 29, 2026",
  "contact/index.html": "December 27, 2026",
  "compare/index.html": "May 9, 2026",
  "care-matching/index.html": "Dec 24, 2026",
  "senior-care-planning/index.html": "December 24, 2026",
  "editorial-policy/index.html": "December 27, 2026",
  "terms-of-use/index.html": "December 27, 2026",
  "long-term-care/index.html": "December 29, 2026",
  "veterans-benefits/index.html": "December 27, 2026",
  "privacy-policy/index.html": "December 27, 2026",
  "social-security/index.html": "December 27, 2026",
  "senior-benefits-binder/index.html": "December 31, 2026",
  "providers/index.html": "December 24, 2026",
  "caregiver-resources/index.html": "December 29, 2026",
  "prescription-assistance/index.html": "December 27, 2026",
  "assisted-living/index.html": "December 24, 2026",
  "disability-benefits/index.html": "December 27, 2026",
  "low-income-programs/index.html": "December 30, 2026",
  "senior-life-insurance/index.html": "December 24, 2026",
  "medicare/index.html": "December 27, 2026",
  "medical-review-policy/index.html": "December 24, 2026",
  "about/index.html": "December 27, 2026",
  "senior-financial-assistance/index.html": "December 24, 2026",
  "transparency/index.html": "December 24, 2026",
  "senior-legal/index.html": "December 27, 2026",
  "home-care/index.html": "December 27, 2026",
  "how-we-research/index.html": "December 27, 2026",
  "sitemap-guide/index.html": "December 27, 2026",
  "disclaimer/index.html": "December 23, 2026",
  "author/paul-paradis/index.html": "December 24, 2026",
  "tools/caseworker-prep-sheet/index.html": "December 27, 2026"
};

const BADGE_STYLE = 'display:inline-block;margin-left:0.5rem;padding:0.1rem 0.5rem;font-size:0.75em;background:rgba(56,189,248,0.12);color:var(--accent,#38bdf8);border-radius:3px;';

function fixSourcesUsed(html, rel) {
  // Remove only the placeholder Sources section. Sections with real source entries stay.
  const stub = /<section class="sources-section"><h2>Sources<\/h2><ul class="sources-list"><li>Sources used on this page(?:[ \t]*<span class="source-verified"[^>]*>[\s\S]*?<\/span>| \(checked [^)]*\))?<\/li><\/ul><\/section>\n?/g;
  let s = html.replace(stub, (section) => {
    const listItems = section.match(/<li\b/g) || [];
    return listItems.length === 1 && !/<a\b/i.test(section) ? '' : section;
  });
  if (!TRUE_SOURCE_DATES[rel]) return s;
  // Any other Sources heading remains dateless; individual source entries retain their dates.
  s = s.replace(/Sources used on this page \(checked [^)]+\)/g, 'Sources used on this page');
  s = s.replace(/Sources used on this page[ \t]*<span class="source-verified"[^>]*>[\s\S]*?<\/span>/g, 'Sources used on this page');
  return s;
}


// === Sweep currency fixes + PR #109 mobile table layout ===
const CMS_2027_MEDIANS = (() => {
  try {
    return JSON.parse(fs.readFileSync(path.join(ROOT, 'scripts', 'data', 'cms-2027-state-medians.json'), 'utf8'));
  } catch (e) {
    return null;
  }
})();

const STATE_SLUG_TO_ABBR = {
  'alabama': 'AL', 'alaska': 'AK', 'arizona': 'AZ', 'arkansas': 'AR', 'california': 'CA',
  'colorado': 'CO', 'connecticut': 'CT', 'delaware': 'DE', 'district-of-columbia': 'DC',
  'florida': 'FL', 'georgia': 'GA', 'hawaii': 'HI', 'idaho': 'ID', 'illinois': 'IL',
  'indiana': 'IN', 'iowa': 'IA', 'kansas': 'KS', 'kentucky': 'KY', 'louisiana': 'LA',
  'maine': 'ME', 'maryland': 'MD', 'massachusetts': 'MA', 'michigan': 'MI', 'minnesota': 'MN',
  'mississippi': 'MS', 'missouri': 'MO', 'montana': 'MT', 'nebraska': 'NE', 'nevada': 'NV',
  'new-hampshire': 'NH', 'new-jersey': 'NJ', 'new-mexico': 'NM', 'new-york': 'NY',
  'north-carolina': 'NC', 'north-dakota': 'ND', 'ohio': 'OH', 'oklahoma': 'OK', 'oregon': 'OR',
  'pennsylvania': 'PA', 'rhode-island': 'RI', 'south-carolina': 'SC', 'south-dakota': 'SD',
  'tennessee': 'TN', 'texas': 'TX', 'utah': 'UT', 'vermont': 'VT', 'virginia': 'VA',
  'washington': 'WA', 'west-virginia': 'WV', 'wisconsin': 'WI', 'wyoming': 'WY'
};

function fmtUsd(n) {
  if (n === 0) return '$0';
  return '$' + Number(n).toFixed(2);
}

function fmtUsd2(n) {
  return '$' + Number(n).toFixed(2);
}

function applySweepFixes(html, rel) {
  let s = html;

  // --- Item 1: Retroactive Medicaid (PL 119-21 §71112; CMS CIB Nov 18, 2026) ---
  if (rel.startsWith('medicaid/') || rel.startsWith('long-term-care/')) {
    // 1a. Swap 2-bullet retroactive lists so the Jan 1, 2027 rule leads and pre-2027 is past tense.
    s = s.replace(/<ul>(<li>[^<]*?through Dec(?:ember)?\.?\s*31,\s*2026[\s\S]*?<\/li>)(<li>[\s\S]*?Jan(?:uary)?\.?\s*1,\s*2027[\s\S]*?<\/li>)<\/ul>/gi,
      (all, liOld, liNew) => {
        let past = liOld
          .replace(/through Dec(?:ember)?\.?\s*31,\s*2026/gi, 'before Jan 1, 2027')
          .replace(/federal law permits coverage/gi, 'federal law permitted coverage')
          .replace(/can include up to 3 calendar months before the application month under the federal rule that still applies through that date/gi,
                   'could include up to 3 calendar months before the application month under the prior federal rule')
          .replace(/can reach back up to 3 calendar months/gi, 'could reach back up to 3 calendar months')
          .replace(/can reach unpaid covered bills up to 3 calendar months/gi, 'could reach unpaid covered bills up to 3 calendar months')
          .replace(/can reach up to 3 calendar months/gi, 'could reach up to 3 calendar months');
        return '<ul>' + liNew + past + '</ul>';
      }
    );

    // 1b. Callout paragraphs leading with "through Dec 31, 2026"
    s = s.replace(
      /Applications submitted in ([^.<>]+) through Dec(?:ember)?\.?\s*31,\s*2026 can reach back 3 calendar months\.\s*If you apply in \1 on or after Jan(?:uary)?\.?\s*1,\s*2027, federal law limits retroactive coverage to 2 calendar months for seniors 65\+ and 1 month for expansion adults\./gi,
      (_, geo) => 'Under PL 119-21 §71112, Medicaid applications filed in ' + geo + ' on or after Jan 1, 2027 cover up to 2 prior calendar months for seniors 65+ and disabled adults, or 1 month for expansion adults (applications filed before Jan 1, 2027 could reach back 3 months).'
    );
    s = s.replace(
      /In ([^,<>]+), applications filed through Dec(?:ember)?\.?\s*31,\s*2026 allow up to 3 prior calendar months, while for applications filed on or after Jan(?:uary)?\.?\s*1,\s*2027, federal law caps retroactive coverage at 2 months for seniors and disabled residents \(1 month for expansion adults\)\./gi,
      (_, geo) => 'In ' + geo + ', under PL 119-21 §71112, applications filed on or after Jan 1, 2027 cap retroactive coverage at 2 prior calendar months for seniors and disabled residents or 1 month for expansion adults (applications filed before Jan 1, 2027 allowed up to 3 months).'
    );
    s = s.replace(
      /\(down from 3 months through Dec(?:ember)?\.?\s*31,\s*2026\)/gi,
      '(down from 3 months for applications filed before Jan 1, 2027)'
    );
    // Catch any remaining standalone "through Dec 31, 2026" in Medicaid/LTC body sentences
    s = s.replace(
      /A Medicaid planning application filed through Dec(?:ember)?\.?\s*31,\s*2026 can reach unpaid covered bills up to 3 calendar months before the application month\./gi,
      'Under PL 119-21 §71112, a Medicaid planning application filed on or after Jan 1, 2027 covers up to 2 prior calendar months for seniors and disabled applicants or 1 month for expansion adults (applications filed before Jan 1, 2027 could reach back 3 months).'
    );
    s = s.replace(
      /A nursing home Medicaid application filed through Dec(?:ember)?\.?\s*31,\s*2026 can reach up to 3 calendar months before the application month\./gi,
      'Under PL 119-21 §71112, a nursing home Medicaid application filed on or after Jan 1, 2027 covers up to 2 prior calendar months (applications filed before Jan 1, 2027 could reach back 3 months).'
    );

    // 1c. Florida Medicaid application pages (11 pages with expired "through 2026" wording)
    if (rel.startsWith('medicaid/application/florida/')) {
      const flFixes = [
        ['Through the rest of 2026, the state rule continues to start those adults', 'Under Florida’s ongoing state rule, those adults'],
        ['under a rule that remains in effect through 2026.', 'under a state rule that remains in effect.'],
        ['a policy that remains unchanged through 2026;', 'a state policy that remains in effect;'],
        ['their application is received, throughout 2026.', 'their application is received.'],
        ['including for applications made through 2026.', 'under Florida’s ongoing policy.'],
        ['and that rule continues through 2026.', 'and that state rule remains in effect.'],
        ['and the same state rule applies through 2026.', 'and that state rule remains in effect.'],
        ['this remains true through 2026.', 'this state rule remains in effect.'],
        ['both now and through the end of 2026.', 'under Florida’s ongoing policy.'],
        ['and that continues through 2026.', 'and that policy remains in effect.'],
        ['this state rule still applies through 2026.', 'this state rule remains in effect.'],
        ['For statewide applications filed through Dec 31, 2026, federal law still permits up to 3 calendar months before the application month',
         'For statewide applications filed before Jan 1, 2027, federal law permitted up to 3 calendar months before the application month'],
        ['Through Dec 31, 2026, federal law permits St. Petersburg applications to look back up to 3 calendar months',
         'For St. Petersburg applications filed before Jan 1, 2027, federal law permitted a lookback of up to 3 calendar months'],
        ['Tampa residents submitting an application through Dec 31, 2026 have a federal maximum lookback of 3 calendar months before the application month.',
         'Tampa residents who submitted an application before Jan 1, 2027 had a federal maximum lookback of 3 calendar months before the application month.'],
        ['For Fort Lauderdale filings made by Dec 31, 2026, federal law allows coverage up to 3 calendar months before the application month.',
         'For Fort Lauderdale filings made before Jan 1, 2027, federal law allowed coverage up to 3 calendar months before the application month (under PL 119-21 §71112, filings on or after Jan 1, 2027 are capped at 2 months for seniors/disabled and 1 month for expansion adults).']
      ];
      for (const [a, b] of flFixes) s = s.split(a).join(b);
    }

    // 1d. /medicaid/2027-changes/ and /medicaid/retroactive-coverage/ (body + JSON-LD + inline JS)
    if (rel === 'medicaid/2027-changes/index.html' || rel === 'medicaid/retroactive-coverage/index.html') {
      const m27Fixes = [
        ['Applications filed through December 31, 2026 can reach back up to 3 calendar months.',
         'Applications filed before January 1, 2027 could reach back up to 3 calendar months.'],
        ['Applications filed through December 31, 2026 keep the current 3-calendar-month rule, which applies through December 31, 2026.',
         'Applications filed before January 1, 2027 kept the prior 3-calendar-month rule.'],
        ['Current Rule (Through Dec 31, 2026)', 'Prior Rule (Before Jan 1, 2027)'],
        ['New Rule (On or After Jan 1, 2027)', 'Current Rule (On or After Jan 1, 2027)'],
        ['Applications Through Dec 31, 2026', 'Applications Filed Before Jan 1, 2027'],
        ['2026 (Current Rule)', 'Prior Rule (Before Jan 1, 2027)'],
        ['gets the current 3-calendar-month window', 'received the prior 3-calendar-month window'],
        ['Current Federal Rule Applies (Through Dec 31, 2026)', 'Prior Federal Rule Applied (Filed Before Jan 1, 2027)'],
        ['Pre-2027 CHIP Rule Applies (Through Dec 31, 2026)', 'Prior CHIP Rule Applied (Filed Before Jan 1, 2027)'],
        ['Under the current rule (through Dec 31, 2026), earliest coverage would be', 'Under the prior rule (filings before Jan 1, 2027), earliest coverage was'],
        ['Through December 31, 2026, Medicaid can cover care', 'For applications filed before January 1, 2027, Medicaid could cover care'],
        ['Last day to file a Medicaid application under the current 3-calendar-month retroactive coverage rule, which applies through December 31, 2026.',
         'Last day to file a Medicaid application under the prior 3-calendar-month retroactive coverage rule (applications filed on or after Jan 1, 2027 follow PL 119-21 §71112).'],
        ['Current Rule vs. 2027 Rule: Side-by-Side Comparison', 'Prior Rule vs. Current 2027 Rule: Side-by-Side Comparison'],
        ['Calculate the earliest calendar month Medicaid covers under current rules and the rules starting in 2027 (PL 119-21 §71112).',
         'Calculate the earliest calendar month Medicaid covers under the current 2027 rule (PL 119-21 §71112) and the prior pre-2027 rule.'],
        ['Applications filed through December 31, 2026 can reach up to 3 calendar months before the application month. Applications filed on or after January 1, 2027 are federally capped at 1 earlier month for expansion adults and 2 earlier months for everyone else.',
         'Applications filed on or after January 1, 2027 are federally capped at 1 earlier month for expansion adults and 2 earlier months for everyone else (PL 119-21 §71112). Applications filed before January 1, 2027 could reach back up to 3 calendar months.'],
        ['under the current rule vs. the 2027 rule.',
         'under the current 2027 rule vs. the prior pre-2027 rule.'],
        ['For Medicaid applications filed <strong>through December 31, 2026</strong>, federal law allows up to <strong>3 calendar months</strong> before the application month. For applications filed <strong>on or after January 1, 2027</strong>, coverage reaches back to the <strong>month before</strong> the application month for expansion adults (19&ndash;64), and to the <strong>second month before</strong> the application month for everyone else&mdash;including seniors 65+, blind/disabled adults, nursing home applicants, children, and pregnant people.',
         'For Medicaid applications filed <strong>on or after January 1, 2027</strong>, coverage reaches back to the <strong>month before</strong> the application month for expansion adults (19&ndash;64), and to the <strong>second month before</strong> the application month for everyone else&mdash;including seniors 65+, blind/disabled adults, nursing home applicants, children, and pregnant people. For applications filed <strong>before January 1, 2027</strong>, federal law allowed up to <strong>3 calendar months</strong> before the application month.'],
        ['Current Rules vs. 2027 Rules', 'Prior Rule vs. Current 2027 Rule'],
        ['If the family files the Medicaid application on <strong>December 31, 2026</strong>, the current 3-calendar-month rule reaches back to <strong>September 2026</strong>, covering October, November, and December. If the family waits until <strong>January 2, 2027</strong>, the new 2-calendar-month rule reaches back only to <strong>November 2026</strong>',
         'If the family filed the Medicaid application on <strong>December 31, 2026</strong>, the prior 3-calendar-month rule reached back to <strong>September 2026</strong>, covering October, November, and December. If the family files on <strong>January 2, 2027</strong>, the current 2-calendar-month rule reaches back only to <strong>November 2026</strong>'],
        ['An application filed on or before December 31, 2026', 'An application filed before January 1, 2027'],
        ['gets the new 2-calendar-month window', 'gets the current 2-calendar-month window'],
        ['before January 1, 2027, there is no federal 3-month retroactive CHIP requirement', 'for applications filed before January 1, 2027, there was no federal 3-month retroactive CHIP requirement'],
        ['Check the earliest covered calendar month under current rules and the rules starting in 2027',
         'Check the earliest covered calendar month under the current 2027 rule and the prior pre-2027 rule']
      ];
      for (const [a, b] of m27Fixes) s = s.split(a).join(b);
      if (!s.includes('cib111826.pdf')) {
        s = s.replace(/<\/ul>\s*<\/section>(?![\s\S]*<\/ul>\s*<\/section>)/i,
          '<li><a href="https://www.medicaid.gov/federal-policy-guidance/downloads/cib111826.pdf" target="_blank" rel="noopener noreferrer">CMS Informational Bulletin (Nov 18, 2026) — Implementation of PL 119-21 §71112 Retroactive Eligibility</a></li></ul></section>');
      }
    }
  }

  // --- PR #109 layout fold-in: m27-cards + data-label on 3 Medicaid pages ---
  if (
    rel === 'medicaid/2027-changes/index.html' ||
    rel === 'medicaid/retroactive-coverage/index.html' ||
    rel === 'medicaid/work-requirements/index.html'
  ) {
    s = s.replace(/<table class="m27-table">([\s\S]*?)<\/table>/g, (all, inner) => {
      const ths = [...inner.matchAll(/<th[^>]*>([\s\S]*?)<\/th>/gi)].map(m =>
        m[1].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim().replace(/"/g, '&quot;')
      );
      if (ths.length < 3 || ths.length > 4) return all;
      const updatedInner = inner.replace(/<tbody>([\s\S]*?)<\/tbody>/i, (tbAll, tbInner) => {
        const nextRows = tbInner.replace(/<tr([^>]*)>([\s\S]*?)<\/tr>/gi, (trAll, trAttr, trInner) => {
          let colIdx = 0;
          const nextCells = trInner.replace(/<td(\s[^>]*)?>/gi, (tdTag, tdAttr) => {
            const i = colIdx++;
            if (i === 0 || !ths[i] || /data-label=/i.test(tdTag)) return tdTag;
            return '<td data-label="' + ths[i] + '"' + (tdAttr || '') + '>';
          });
          return '<tr' + trAttr + '>' + nextCells + '</tr>';
        });
        return '<tbody>' + nextRows + '</tbody>';
      });
      return '<table class="m27-table m27-cards">' + updatedInner + '</table>';
    });
  }

  // --- Item 2: CMS 2027 MA & Part D state medians + national projected averages ---
  if (CMS_2027_MEDIANS && rel.startsWith('medicare/')) {
    const seg = rel.split('/')[1];
    const abbr = STATE_SLUG_TO_ABBR[seg];
    const rec = abbr && CMS_2027_MEDIANS.states && CMS_2027_MEDIANS.states[abbr];
    if (rec && s.includes('medians of 2026 plan premiums from the CMS landscape file')) {
      const maCell = rec.maPlans === 0
        ? 'No MA plans available'
        : (fmtUsd(rec.maMedianPremium) + ' median (' + rec.maZeroPremium + ' of ' + rec.maPlans + ' plans)');
      const pdpCell = rec.pdpMedianPremium === null
        ? 'Varies by plan'
        : (fmtUsd2(rec.pdpMedianPremium) + ' median (lowest ' + fmtUsd2(rec.pdpLowestPremium) + ')');
      s = s.replace(
        /(<td>Medicare Advantage<\/td>\s*<td class="highlight-cell">)[^<]*(<\/td>\s*<td>)\$14\.00\/mo projected average(<\/td>)/,
        (_, g1, g2, g3) => g1 + maCell + g2 + '$12.00/mo projected average' + g3
      );
      s = s.replace(
        /(<td>Part D Drug Plan<\/td>\s*<td class="highlight-cell">)[^<]*(<\/td>\s*<td>)\$34\.50\/mo projected average(<\/td>)/,
        (_, g1, g2, g3) => g1 + pdpCell + g2 + '$36.00/mo projected average' + g3
      );
      s = s.replace(
        /State figures are medians of 2026 plan premiums from the CMS landscape file\. National figures are CMS's projected 2026 average monthly premiums \(Advantage: \$14\.00; stand-alone Part D: \$34\.50\)\s*<sup[^>]*><a href="https:\/\/www\.cms\.gov\/newsroom\/press-releases\/medicare-advantage-medicare-prescription-drug-programs-expected-remain-stable-2026"[^>]*>\[CMS press release, Sept 2025\]<\/a><\/sup>\./,
        () => 'State figures are medians of 2027 plan premiums from the CMS CY2027 landscape file (Dec 2026). National figures are CMS\'s projected 2027 average monthly premiums (Advantage: $12.00; stand-alone Part D: $36.00) <sup style="font-size:0.7em;"><a href="https://www.cms.gov/newsroom/press-releases/medicare-advantage-medicare-prescription-drug-programs-expected-remain-stable-2027" target="_blank" rel="noopener noreferrer" style="color:var(--accent);">[CMS press release, Sept 2026]</a></sup>.'
      );
    }
  }
  if (rel === 'compare/part-d-vs-advantage-drug/index.html') {
    s = s.split('$34.50/month projected average for 2026 (CMS)').join('$36.00/month projected average for 2027 (CMS)');
    s = s.split('Included in the MA plan premium; $14.00/month projected average (CMS)').join('Included in the MA plan premium; $12.00/month projected average for 2027 (CMS)');
  }

  // LIHEAP benefit ranges are removed in the final pass below.

  // --- Item 4: Extra Help (LIS) income limits -> latest published (2026) ---
  s = s.split('against 2026 Medicare Extra Help (LIS) limits ($23,940 single / $32,460 couple)')
       .join('against the latest published (2026) Medicare Extra Help (LIS) income limits ($23,940 single / $32,460 couple)');

  // --- Item 6: CareScout source links (dedupe /home-care/cost/, add missing source links) ---
  if (rel === 'home-care/cost/index.html') {
    let seenCs = false;
    s = s.replace(/<li><a[^>]*href="https:\/\/www\.carescout\.com\/cost-of-care"[^>]*>[\s\S]*?<\/a><\/li>\s*/gi, (m) => {
      if (seenCs) return '';
      seenCs = true;
      return m;
    });
  }
  if (s.includes('(CareScout 2025)')) {
    const hasCareScoutInSourceSection = /<section\b[^>]*(?:class|id)="[^"]*(?:source|reference|citation)[^"]*"[^>]*>[\s\S]*?carescout\.com[\s\S]*?<\/section>/i.test(s)
      || /<h[23][^>]*>[^<]*(?:Source|Reference|Citation)[^<]*<\/h[23]>\s*<ul[^>]*>[\s\S]*?carescout\.com[\s\S]*?<\/ul>/i.test(s);
    if (!hasCareScoutInSourceSection) {
      const li = '<li><a href="https://www.carescout.com/cost-of-care" target="_blank" rel="noopener noreferrer">CareScout — 2025 Cost of Care Survey</a></li>';
      let injected = false;
      s = s.replace(/(<section\b[^>]*(?:class|id)="[^"]*(?:source|reference|citation)[^"]*"[^>]*>[\s\S]*?)(<\/ul>)/i, (all, pre, ulEnd) => {
        injected = true;
        return pre + li + ulEnd;
      });
      if (!injected) {
        s = s.replace(/(<h[23][^>]*>[^<]*(?:Source|Reference|Citation)[^<]*<\/h[23]>\s*<ul[^>]*>[\s\S]*?)(<\/ul>)/i, (all, pre, ulEnd) => {
          injected = true;
          return pre + li + ulEnd;
        });
      }
      if (!injected && s.includes('</main>')) {
        s = s.replace('</main>', '<section class="sources-section"><h2>Care Cost Source</h2><ul>' + li + '</ul></section>\n</main>');
      }
    }
  }

  // --- Item 7: All remaining flagged items ---
  if (rel === 'compare/ssdi-vs-ssi/index.html') {
    s = s.split('<td><strong>2026 Benefit</strong></td>').join('<td><strong>Monthly Benefit</strong></td>');
  }
  if (rel === 'low-income-programs/snap/michigan/index.html') {
    s = s.split('MDHHS notes that upgraded chip- and tap-enabled Bridge Cards are coming later in 2026, so keep the mailing address current')
         .join('MDHHS rolled out upgraded chip- and tap-enabled Bridge Cards in 2026, so keep your mailing address current');
  }
  if (rel === 'low-income-programs/snap/michigan/warren/index.html') {
    s = s.split('watch for the new chip- and tap-enabled Bridge Cards MDHHS says are coming later in 2026.')
         .join('use the upgraded chip- and tap-enabled Bridge Cards MDHHS rolled out in 2026.');
  }
  if (rel === 'low-income-programs/snap/south-carolina/index.html') {
    s = s.split('2026 Senior SNAP Benefits Summary — South Carolina').join('FY2027 Senior SNAP Benefits Summary — South Carolina');
  }
  if (rel === 'medicaid/application/index.html') {
    s = s.split('2026 SSA award letter, pension 1099-R, annuity statements').join('Current SSA award letter, pension 1099-R, annuity statements');
  }
  if (rel === 'medicare/index.html') {
    s = s.split('Check 2026 Medicare Savings Programs &amp; Extra Help').join('Check Medicare Savings Programs &amp; Extra Help (2027 resources; latest published (2026) income limits)');
    s = s.split('Check 2026 Medicare Savings Programs & Extra Help').join('Check Medicare Savings Programs & Extra Help (2027 resources; latest published (2026) income limits)');
  }
  if (rel === 'medicare/eligibility/index.html') {
    s = s.split('Medicare bases 2026 Income-Related Monthly Adjustment Amounts (IRMAA) on your 2024 IRS')
         .join('Medicare bases 2027 Income-Related Monthly Adjustment Amounts (IRMAA) on your 2025 IRS');
  }
  if (rel === 'providers/index.html' || rel === 'sources-methodology/index.html') {
    s = s.split('Benefits Gap Report</a> &ndash; 2026 Medicaid spousal protections').join('Benefits Gap Report</a> &mdash; Medicaid spousal protections (2026 study baselines)');
    s = s.split('Benefits Gap Report</a> – 2026 Medicaid spousal protections').join('Benefits Gap Report</a> — Medicaid spousal protections (2026 study baselines)');
    s = s.split('2026 Senior Medicaid &amp; SNAP Benefits Gap Report – 2026 Medicaid spousal protections')
         .join('2026 Senior Medicaid &amp; SNAP Benefits Gap Report — Medicaid spousal protections (2026 study baselines)');
    s = s.split('2026 Senior Medicaid & SNAP Benefits Gap Report – 2026 Medicaid spousal protections')
         .join('2026 Senior Medicaid & SNAP Benefits Gap Report — Medicaid spousal protections (2026 study baselines)');
  }
  if (rel === 'providers/rehabilitation-centers/index.html') {
    s = s.split('2026 Medicare Part A SNF coverage rules').join('2027 Medicare Part A SNF coverage rules');
  }
  if (rel === 'social-security/retirement-planning/index.html') {
    s = s.split('(2024 for 2026)').join('(2025 for 2027)');
    s = s.split('Verify your updated 2026 benefit statement').join('Verify your updated 2027 benefit statement');
  }
  if (rel === 'tools/index.html' || rel === 'tools/benefits-screener/index.html' || rel === 'tools/caseworker-prep-sheet/index.html') {
    const toolFixes = [
      ['2026 Medicare Savings Programs (QMB/SLMB/QI)', 'Medicare Savings Programs (QMB/SLMB/QI; 2027 resources, 2026 latest published income)'],
      ['2026 Medicare Savings Programs (QMB, SLMB, QI)', 'Medicare Savings Programs (QMB, SLMB, QI; 2027 resources $10,320/$15,470; 2026 latest published income)'],
      ['title: "2026 Medicare Savings Programs"', 'title: "Medicare Savings Programs (2027 resources; latest published (2026) income)"'],
      ['title: "Part D Extra Help (LIS): 2026 HHS Income Limits"', 'title: "Part D Extra Help (LIS): Latest Published (2026) Income Limits"'],
      ['Above LIS Income Limit (2026 HHS FPL)', 'Above LIS Income Limit (latest published 2026 HHS FPL)'],
      ['under the 2026 HHS poverty guidelines', 'under the latest published (2026) HHS poverty guidelines'],
      ['exceeds the 2026 HHS FPL federal QI baseline', 'exceeds the latest published (2026) HHS FPL federal QI baseline'],
      ['For reference, 2026 federal QI reaches', 'For reference, the latest published (2026) federal QI limit reaches'],
      ['2026 Medicare Savings Program thresholds', 'Medicare Savings Program thresholds (2027 resources; latest published 2026 income)'],
      ['based on 2026 HHS income limits', 'based on the latest published (2026) HHS income limits'],
      ['2026 Medicare Savings Programs', 'Medicare Savings Programs (2027 resources; latest published 2026 income)'],
      ['2026 QMB/SLMB/QI', 'QMB/SLMB/QI (2027 resources; latest published 2026 income)'],
      ['2026 MSP, LIS, and LIHEAP', 'MSP (2027 resources; latest published (2026) income limits), LIS, and LIHEAP'],
      ['2026 CMS Medicare Savings Program &amp; Extra Help limits', '2027 CMS MSP ($10,320/$15,470) &amp; Extra Help resource limits (latest published 2026 income limits)'],
      ['2026 Medicare.gov MSP &amp; Extra Help limits', '2027 CMS MSP &amp; Extra Help resource limits (latest published 2026 income limits)'],
      ['Part D Extra Help (LIS; 2026 HHS income limits)', 'Part D Extra Help (LIS; latest published 2026 HHS income limits)'],
      ['test real 2026 federal numbers privately', 'test current 2027 federal numbers privately'],
      ['How the 2026–FY2027 screening math works', 'How the 2027 &amp; FY2027 screening math works'],
      ['using the latest published limits, from 2026.', 'using 2027 resource limits ($10,320 individual / $15,470 couple, CMS CIB Nov 24, 2026) and the latest published (2026) HHS FPL income limits.']
    ];
    for (const [a, b] of toolFixes) s = s.split(a).join(b);
  }
  if (rel === 'chat.html') {
    s = s.split('using verified 2026 federal and state figures.').join('using verified 2027 federal and state figures.');
    s = s.split('verifying 2026 Social Security retirement and survivor benefit rules').join('verifying 2027 Social Security retirement and survivor benefit rules');
    s = s.split('and 2026 VA Aid and Attendance rates ($2,512/month').join('and VA Aid and Attendance rates effective Dec 1, 2026 ($2,512/month');
  }
  if (rel === 'disclaimer/index.html') {
    s = s.split('fund our ongoing 2026 data verification').join('fund our ongoing data verification');
  }
  if (rel === 'dual-eligible/index.html') {
    s = s.split('>2026 Medicare.gov limits</a>').join('>latest published (2026) Medicare.gov income limits</a> (2027 resource limits: $10,320 individual / $15,470 couple)');
    s = s.split('Medicare Savings Program amounts are the 2026 Medicare.gov limits').join('Medicare Savings Program income amounts are the latest published (2026) Medicare.gov limits (2027 resource limits: $10,320 individual / $15,470 couple)');
    s = s.split('For married couples, the 2026 monthly limits are').join('For married couples, the latest published (2026) monthly income limits are');
    s = s.split('under the 2026 Medicare.gov limit').join('under the latest published (2026) Medicare.gov income limit');
    s = s.split('Under the 2026 Medicare.gov limits').join('Under the latest published (2026) Medicare.gov income limits');
  }
  if (rel === 'fact-checking/index.html') {
    s = s.split('and 2026 out-of-pocket drug costs are capped at $2,400.').join('and 2027 out-of-pocket drug costs are capped at $2,400 (up from $2,100 in 2026).');
    s = s.split('dated list of current 2026 figures').join('dated list of verified federal figures');
  }
  if (rel === 'medical-alert-systems/index.html') {
    s = s.split('The following ranges are estimates from 2026.').join('The following ranges are market estimates checked in December 2026.');
  }
  if (rel === 'senior-financial-assistance/index.html') {
    s = s.split('Medicare Extra Help has a 2026 income limit of $23,940').join('Medicare Extra Help has a latest published (2026) income limit of $23,940');
  }
  if (rel === 'sources-methodology/index.html') {
    s = s.split('$2,100 2026 cap').join('$2,400 2027 cap (up from $2,100 in 2026)');
  }
  if (rel === 'studies/2026-medicaid-snap-senior-gap-report/index.html') {
    s = s.split('Under the 2026 federal spousal-impoverishment rules,').join('Under the 2026 federal spousal-impoverishment baselines used in this December 2026 study,');
    s = s.split('2026 Federal Baselines Used in This Report').join('Federal Baselines Used in This December 2026 Report');
    s = s.split('Federal 2026 Medicaid spousal-impoverishment and FY2027 SNAP figures').join('December 2026 study baselines: Medicaid spousal-impoverishment and FY2027 SNAP figures');
    s = s.split('<th>2026 / FY2027 Value</th>').join('<th>Study Baseline Value</th>');
    s = s.split('Medicaid spousal protections: 2026 CMS figures').join('Medicaid spousal protections: CMS 2026 study-baseline figures');
    s = s.split('2026 CMS figures for the CSRA minimum').join('CMS 2026 study-baseline figures for the CSRA minimum');
  }
  if (rel === 'care-matching/index.html') {
    s = s.split('Status (December 2026):').join('Status (January 2027):');
  }

  return s;
}



// === CY2027 Medicare state plan stats (counts, insurers, stars, MOOP) ===
// Source: scripts/data/cms-2027-state-medians.json, generated by
// scripts/build-cms-2027-medians.cjs from the CMS CY2027 Landscape (202612).
// Counts are plan segments (Contract Plan Segment ID) offered anywhere in the
// state; Medicare Advantage = non-SNP MA and MA-PD segments.
const CMS27_LANDING = 'https://www.cms.gov/medicare/coverage/prescription-drug-coverage';
function cms27Usd0(n) { return '$' + Math.round(Number(n)).toLocaleString('en-US'); }
function cms27Usd2(n) { return '$' + Number(n).toFixed(2); }
function cms27Num(n) { return Number(n).toLocaleString('en-US'); }
function cms27ListAnd(a) { return a.length <= 1 ? (a[0] || '') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]; }
function cms27Seg(n) { return cms27Num(n) + ' Medicare Advantage plan segment' + (Number(n) === 1 ? '' : 's'); }
function cms27Insurers(n) { return cms27Num(n) + ' insurer' + (Number(n) === 1 ? '' : 's'); }
function cms27StarsMoop(rec, joiner) {
  const parts = [];
  if (rec.rated) parts.push(cms27Num(rec.fourStarPlus) + ' rated 4+ stars');
  if (rec.medianMoop != null) parts.push(cms27Usd0(rec.medianMoop) + ' median MOOP');
  return parts.length ? joiner + parts.join(', ') : '';
}
function cms27StateFor(rel) {
  if (!rel.startsWith('medicare/')) return null;
  const p = rel.split('/');
  if (STATE_SLUG_TO_ABBR[p[1]] && p[1] !== 'district-of-columbia') return STATE_SLUG_TO_ABBR[p[1]];
  if (['advantage', 'part-d', 'supplement', 'supplement-plans', 'eligibility', 'enrollment'].includes(p[1]) && p[2] && STATE_SLUG_TO_ABBR[p[2]] && p[2] !== 'district-of-columbia') return STATE_SLUG_TO_ABBR[p[2]];
  return null;
}
function cms27MarketItems(rec, where) {
  const n = rec.maSegments;
  const T = rec.planTypes || {};
  const labels = { 'HMO': ['HMO (including HMO-POS)', 'HMOs (including HMO-POS)'], 'PPO': ['local PPO', 'local PPOs'], 'Regional PPO': ['regional PPO', 'regional PPOs'], 'PFFS': ['private fee-for-service (PFFS) plan', 'private fee-for-service (PFFS) plans'], 'MSA': ['Medical Savings Account (MSA) plan', 'Medical Savings Account (MSA) plans'] };
  const short = { 'HMO': 'HMOs', 'PPO': 'local PPOs', 'Regional PPO': 'regional PPOs', 'PFFS': 'PFFS plans', 'MSA': 'MSA plans' };
  const order = Object.keys(T).sort((a, b) => T[b] - T[a] || a.localeCompare(b));
  const top = order[0];
  const share = n ? Math.round(100 * T[top] / n) : 0;
  const lead = order.length <= 1 ? '' : share >= 60 ? ' ' + (short[top] || top).replace(/^./, c => c.toUpperCase()) + ' make up ' + share + '% of the choices.' : ' No single type dominates; the largest group, ' + (short[top] || top) + ', is ' + share + '% of the choices.';
  const types = order.map(k => cms27Num(T[k]) + ' ' + ((labels[k] || [k + ' plan', k + ' plans'])[T[k] === 1 ? 0 : 1]));
  const typeText = order.length === 1 ? (n === 1 ? 'is a' : 'are all') + ' ' + (labels[top] || [top, top + 's'])[n === 1 ? 0 : 1] : 'are ' + cms27ListAnd(types);
  const nWord = (x, one, many) => cms27Num(x) + ' ' + (x === 1 ? one : many);
  const noD = n - rec.maWithPartD;
  const snp = rec.snp || {};
  const snpTotal = rec.snpSegments || 0;
  const snpParts = [];
  if (snp['D-SNP']) snpParts.push(snp['D-SNP'] + ' for people with both Medicare and Medicaid (D-SNPs)');
  if (snp['C-SNP']) snpParts.push(snp['C-SNP'] + ' for certain chronic conditions (C-SNPs)');
  if (snp['I-SNP']) snpParts.push(snp['I-SNP'] + ' for people living in a nursing home or needing that level of care (I-SNPs)');
  const items = [
    '<li><strong>Plan types:</strong> the ' + nWord(n, 'general-enrollment plan segment', 'general-enrollment plan segments') + ' ' + where + ' ' + typeText + '.' + lead + '</li>',
    '<li><strong>Drug coverage:</strong> ' + (rec.maWithPartD === n ? 'every one of them includes Part D drug coverage' : rec.maWithPartD + ' include Part D drug coverage and ' + nWord(noD, 'is a medical-only plan segment', 'are medical-only plan segments') + ' without it') + '.</li>',
    rec.medianMoop != null ? '<li><strong>Out-of-pocket limit:</strong> the median in-network maximum out-of-pocket amount is ' + cms27Usd0(rec.medianMoop) + ' a year.</li>' : '',
    rec.rated ? '<li><strong>Star ratings:</strong> ' + rec.fourStarPlus + ' of the ' + rec.rated + ' rated plan segments ' + (rec.fourStarPlus === 1 ? 'carries' : 'carry') + ' an overall CMS rating of 4 stars or higher, and ' + (rec.orgs === 1 ? 'all of them come from one parent company' : 'they come from ' + rec.orgs + ' parent companies') + '.</li>' : '',
    '<li><strong>Special Needs Plans:</strong> ' + (snpTotal ? snpTotal + ' more plan segment' + (snpTotal === 1 ? ' is' : 's are') + ' open only to specific groups' + (snpParts.length ? ': ' + cms27ListAnd(snpParts) : '') + '.' : 'the file lists no Special Needs Plans ' + where + '.') + '</li>'
  ];
  return items.join('');
}
function applyCms2027PlanStats(html, rel) {
  if (!CMS_2027_MEDIANS || !CMS_2027_MEDIANS.states) return html;
  const abbr = cms27StateFor(rel);
  if (!abbr) return html;
  const rec = CMS_2027_MEDIANS.states[abbr];
  if (!rec || rec.maSegments == null) return html;
  let s = html;
  const name = rec.name;
  const ma = rec.maSegments, pdp = rec.pdpPlans;
  const has = ma > 0;

  // Title / og / twitter titles and JSON-LD headline/name: "Medicare in X: 325 Advantage & 10 Part D Plans"
  s = s.replace(/Medicare in ([^:<"]+): [\d,]+ Advantage &amp; (\d+) Part D Plans/g, (all, st) => 'Medicare in ' + st + ': ' + cms27Num(ma) + ' Advantage Plan Segment' + (ma === 1 ? '' : 's') + ' &amp; ' + pdp + ' Part D Plans');
  s = s.replace(/Medicare in ([^:<"]+): [\d,]+ Advantage & (\d+) Part D Plans/g, (all, st) => 'Medicare in ' + st + ': ' + cms27Num(ma) + ' Advantage Plan Segment' + (ma === 1 ? '' : 's') + ' & ' + pdp + ' Part D Plans');

  // Meta / JSON-LD descriptions
  s = s.replace(/CMS counted [\d,]+ Medicare Advantage and \d+ Part D plans (in|across) ([^.<"]+?) for 2026\./g,
    (all, prep, st) => has
      ? 'CMS\'s CY2027 landscape lists ' + cms27Seg(ma) + ' and ' + pdp + ' stand-alone Part D plans ' + prep + ' ' + st + '.'
      : 'CMS\'s CY2027 landscape lists no general-enrollment Medicare Advantage plans and ' + pdp + ' stand-alone Part D plans ' + prep + ' ' + st + '.');

  // Intro sentence
  s = s.replace(/CMS lists [\d,]+ Medicare Advantage plans \(excluding Special Needs Plans\) and \d+ stand-alone Part D plans offered somewhere in ([^<]+?) for 2026;/g,
    (all, st) => 'CMS\'s CY2027 landscape file lists ' + cms27Seg(ma) + ' (excluding Special Needs Plans) and ' + pdp + ' stand-alone Part D plans offered somewhere in ' + st + ' for 2027;');
  s = s.replace(/CMS lists no Medicare Advantage plans open to general enrollment in ([^<]+?) for 2026, so most residents use Original Medicare with one of \d+ stand-alone Part D plans/g,
    (all, st) => 'CMS\'s CY2027 landscape file lists no Medicare Advantage plans open to general enrollment in ' + st + ' for 2027, so most residents use Original Medicare with one of ' + pdp + ' stand-alone Part D plans');
  s = s.split('Below are CMS plan counts and medians (2026 landscape)').join('Below are CMS plan counts and medians (CY2027 landscape)');

  // Stat cards
  s = s.replace(/(<div class="stat-card">\s*<span class="stat-value">)[\d,]+(<\/span>\s*<span class="stat-label">)Medicare Advantage Plans(<\/span>)/g,
    (all, a, b, c) => a + cms27Num(ma) + b + 'Medicare Advantage Plan Segments' + c);
  s = s.replace(/(<span class="stat-label">Part D Drug Plans<\/span>\s*<\/div>)/g, (all) => all); // unchanged anchor
  s = s.replace(/(<span class="stat-value">)\d+(<\/span>\s*<span class="stat-label">Part D Drug Plans<\/span>)/g, (all, a, b) => a + pdp + b);
  s = s.replace(/Plan counts: CMS 2026 Medicare Advantage and Part D Landscape file \(non-SNP Advantage plans; stand-alone Part D plans\)\./g,
    () => 'Plan counts: CMS CY2027 Medicare Advantage and Part D Landscape file (December 2026; non-SNP Medicare Advantage plan segments, counted once per segment offered anywhere in the state; stand-alone Part D plans).');

  // Table cell: "288 of 308 plans" -> plan segments
  s = s.replace(/(\$[\d,.]+ median \([\d,]+ of [\d,]+ )plans\)/g, (all, a) => a + 'plan segments)');

  // How-to-choose step
  s = s.replace(/CMS 2026 data lists [\d,]+ Medicare Advantage segments in ([^<(]+?) \([^)]*\)/g,
    (all, st) => 'CMS CY2027 data lists ' + cms27Seg(ma) + ' in ' + st + (cms27StarsMoop(rec, ' (') ? cms27StarsMoop(rec, ' (') + ')' : ''));
  s = s.replace(/Because CMS 2026 filings list no private Medicare Advantage HMO\/PPO plans in ([^,]+),/g,
    (all, st) => 'Because CMS CY2027 filings list no private Medicare Advantage HMO/PPO plans in ' + st + ',');

  // Local data paragraph
  s = s.replace(/CMS 2026 landscape records list [\d,]+ Medicare Advantage plan segments statewide \([\d,]+ with Part D drug coverage\) across \d+ insurers, with [\d,]+ rated 4\+ stars(?: and a \$[\d,]+ median in-network cap)?\./g,
    () => 'CMS CY2027 landscape records list ' + cms27Seg(ma) + ' statewide (' + cms27Num(rec.maWithPartD) + ' with Part D drug coverage) across ' + cms27Insurers(rec.orgs) + (rec.rated ? ', with ' + cms27Num(rec.fourStarPlus) + ' rated 4+ stars' : '') + (rec.medianMoop != null ? (rec.rated ? ' and a ' : ', with a ') + cms27Usd0(rec.medianMoop) + ' median in-network cap' : '') + '.');
  s = s.replace(/CMS 2026 landscape filings show no private Medicare Advantage HMO\/PPO plans statewide,/g,
    () => 'CMS CY2027 landscape filings show no private Medicare Advantage HMO/PPO plans statewide,');

  // Market tier notes
  s = s.replace(/Medicare Advantage market \([\d,]+ plan segments? across \d+ insurers?\)/g,
    () => 'Medicare Advantage market (' + cms27Num(ma) + ' plan segment' + (ma === 1 ? '' : 's') + ' across ' + cms27Insurers(rec.orgs) + ')');
  s = s.replace(/offers [\d,]+ Medicare Advantage plan segments? across \d+ insurers?/g,
    () => 'offers ' + cms27Num(ma) + ' Medicare Advantage plan segment' + (ma === 1 ? '' : 's') + ' across ' + cms27Insurers(rec.orgs));
  s = s.replace(/no private Medicare Advantage HMO\/PPO plans in the CMS landscape data for 2026/g,
    () => 'no private Medicare Advantage HMO/PPO plans in the CMS CY2027 landscape data');

  // FAQ question + answer (visible and JSON-LD identical)
  s = s.replace(/How many Medicare Advantage plans are available in ([^<?"]+?) for 2026\?/g,
    (all, geo) => 'How many Medicare Advantage plan segments are available in ' + geo + ' for 2027?');
  s = s.replace(/CMS 2026 landscape data lists [\d,]+ Medicare Advantage plan segments in ([^<(]+?) \([\d,]+ with Part D drug coverage\) across \d+ insurers(?:, including [\d,]+ rated 4\+ stars)?(?: and a \$[\d,]+ median MOOP)?\./g,
    (all, st) => {
      let t = 'CMS CY2027 landscape data lists ' + cms27Seg(ma) + ' in ' + st + ' (' + cms27Num(rec.maWithPartD) + ' with Part D drug coverage) across ' + cms27Insurers(rec.orgs);
      const extra = [];
      if (rec.rated) extra.push(cms27Num(rec.fourStarPlus) + ' rated 4+ stars');
      if (rec.medianMoop != null) extra.push('a ' + cms27Usd0(rec.medianMoop) + ' median MOOP');
      if (extra.length) t += ', including ' + cms27ListAnd(extra);
      return t + '.';
    });
  s = s.replace(/CMS 2026 landscape data shows no private Medicare Advantage HMO\/PPO plans in ([^,]+),/g,
    (all, st) => 'CMS CY2027 landscape data shows no private Medicare Advantage HMO/PPO plans in ' + st + ',');

  // Advantage / Part D state + city intro facts
  s = s.replace(/For 2026, (<a [^>]*>)CMS's landscape data(<\/a>) show [\d,]+ Medicare Advantage plans offered (somewhere in|in) ([^<(]+?)((?: \(not every plan is sold in [^)]+\))?); [\d,]+ of them charge no premium of their own, and the median plan premium is (\$[\d,.]+)( a month)?\./g,
    (all, a, b, prep, st, city, prem, amonth) => 'For 2027, ' + a + 'CMS\'s CY2027 landscape data' + b + ' show ' + cms27Seg(ma) + ' offered ' + prep + ' ' + st + city + '; ' + cms27Num(rec.maZeroPremium) + ' of them charge no premium of their own, and the median plan premium is ' + (rec.maMedianPremium === 0 ? '$0' : cms27Usd2(rec.maMedianPremium) + ' a month') + '.');
  s = s.replace(/For 2026, (<a [^>]*>)CMS's landscape data(<\/a>) list \d+ stand-alone Part D plans in ([^,]+), with a median premium of \$[\d,.]+ a month and the lowest at \$[\d,.]+\./g,
    (all, a, b, st) => 'For 2027, ' + a + 'CMS\'s CY2027 landscape data' + b + ' list ' + pdp + ' stand-alone Part D plans in ' + st + ', with a median premium of ' + cms27Usd2(rec.pdpMedianPremium) + ' a month and the lowest at ' + cms27Usd2(rec.pdpLowestPremium) + '.');

  // Advantage market section
  s = s.replace(/(<li><strong>Plan types:<\/strong> the [\d,]+ general-enrollment plans? )(.*?)(<\/li>)/g,
    (all, a, rest) => {
      const wm = rest.match(/(?:^| )(across|in) /);
      const tail = rest.slice(wm.index + (wm[0].startsWith(' ') ? 1 : 0));
      const where = tail.slice(0, tail.search(/ (is a|are) /));
      return cms27MarketItems(rec, where);
    });
  // The regenerated block already contains drug/MOOP/star/SNP items; drop the old ones that followed.
  s = s.replace(/(<li><strong>Special Needs Plans:<\/strong>(?:(?!<\/li>)[\s\S])*<\/li>)(\s*<li><strong>Drug coverage:<\/strong>[\s\S]*?<li><strong>Special Needs Plans:<\/strong>(?:(?!<\/li>)[\s\S])*<\/li>)/g, (all, a) => a);
  s = s.replace(/(<li><strong>Plans offered:<\/strong> <a [^>]*>)CMS's 2026 Medicare Advantage and Part D landscape file(<\/a>) lists no Medicare Advantage plans for sale ([^<]*?) in 2026, so people here compare Original Medicare with a Medigap policy(?: and one of the state\'s \d+ stand-alone Part D plans)?\./g,
    (all, a, b, where) => a + 'CMS\'s CY2027 Medicare Advantage and Part D landscape file' + b + ' lists no Medicare Advantage plans for sale ' + where + ' in 2027, so people here compare Original Medicare with a Medigap policy and one of the state\'s ' + pdp + ' stand-alone Part D plans.');
  s = s.replace(/Counts are plan segments offered anywhere in the state, from (<a [^>]*>)CMS's 2026 Medicare Advantage and Part D landscape file(<\/a>) \(September 2026 release\)\./g,
    (all, a, b) => 'Counts are plan segments offered anywhere in the state, from ' + a + 'CMS\'s CY2027 Medicare Advantage and Part D landscape file' + b + ' (December 2026 release).');

  // Source list label (the "Checked" badge beside it is left as is)
  s = s.split('>CMS, 2026 Medicare Advantage and Part D Landscape file (Sept 2026 release)<').join('>CMS, CY2027 Medicare Advantage and Part D Landscape file (Dec 2026 release)<');
  return s;
}

function fixWording(html, rel) {
  let s = html;
  s = s.split('How much does VA Aid and Attendance pay in 2026 for').join('How much does VA Aid and Attendance pay in 2027 for');
  s = s.split('($2,512/month single veteran max in 2026)').join('(rate effective Dec 1, 2026)');
  s = s.split('within the 2026 SSI federal cap ($2,000 individual / $3,000 couple)').join('within the SSI federal resource limits ($2,000 individual / $3,000 couple)');
  if (rel === 'providers/home-health-agencies/district-of-columbia/index.html') {
    s = s.split('How much does home health agencies cost in Washington, DC in 2026?').join('How much does home health agencies cost in Washington, DC in 2027?');
  }
  if (rel === 'dual-eligible/index.html') {
    s = s.split('https://www.medicare.gov/your-medicare-costs/get-help-paying-costs/medicare-savings-programs').join('https://www.medicare.gov/basics/costs/help/medicare-savings-programs');
  }
  if (rel === 'medicare/index.html') {
    s = s.split('Check 2027 Medicare Savings Programs &amp; Extra Help').join('Check 2026 Medicare Savings Programs &amp; Extra Help');
    s = s.split('Check 2027 Medicare Savings Programs & Extra Help').join('Check 2026 Medicare Savings Programs & Extra Help');
  }
  if (rel === 'providers/index.html') {
    s = s.split('Senior Care Provider Directory: CMS Ratings &amp; Lookups (2027)').join('Senior Care Provider Directory: CMS Ratings &amp; Lookups');
    s = s.split('Senior Care Provider Directory: CMS Ratings & Lookups (2027)').join('Senior Care Provider Directory: CMS Ratings & Lookups');
    s = s.split('Senior Care Provider Directory (2027)').join('Senior Care Provider Directory');
  }
  if (rel === 'tools/benefits-screener/index.html') {
    s = s.split('Household Benefits &amp; Spend-Down Screener (2027)').join('Household Benefits &amp; Spend-Down Screener');
    s = s.split('Household Benefits & Spend-Down Screener (2027)').join('Household Benefits & Spend-Down Screener');
  }
  // PR #107: remaining 2027 descriptions and official CMS 2027 Medicare amounts.
  if (rel.startsWith('veterans-benefits/aid-attendance/')) {
    s = s.replace(/(VA Aid (?:&amp;|&|and) Attendance (?:in [^"<>\n]+?|benefits by state) for )2026(?= pays up to \$2,512\/month|\. Up to \$2,512\/month)/g,
      (all, prefix) => prefix + '2027');
  }
  if (rel === 'compare/nursing-home-vs-skilled-nursing/index.html' || rel === 'compare/medicare-part-a-vs-part-b/index.html') {
    // https://www.cms.gov/newsroom/fact-sheets/2027-medicare-parts-b-premiums-deductibles
    const compareFixes = [
      ['$209.50 per day copay in 2026', '$222/day copay in 2027'],
      ['$209.50/day copay)', '$222/day copay in 2027)'],
      ['a daily copay of $209.50 in 2026', 'a $222/day copay in 2027'],
      ['a $209.50 daily copay in 2026', 'a $222/day copay in 2027'],
      ['you may pay up to $518 per month in 2026.', 'you pay $328 per month (reduced premium) or $597 per month (full premium) in 2027.'],
      ['up to $518/month otherwise', '$328 or $597/month in 2027 otherwise']
    ];
    for (const [from, to] of compareFixes) s = s.split(from).join(to);
  }
  if (rel === 'medicare/advantage/index.html') {
    s = s.split('Compare Medicare Advantage plans in every state for 2026').join('Compare Medicare Advantage plans in every state for 2027');
  }
  // Provider hub titles and schema names are year-free, matching their H1s.
  if (/^providers\/[^/]+\/index\.html$/.test(rel)) {
    const h1 = s.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i);
    if (h1 && !/\b202[67]\b/.test(h1[1])) {
      const yearFree = (text) => text.replace(/ \(202[67]\)/g, '');
      s = s.replace(/<title\b[^>]*>[\s\S]*?<\/title>/gi, yearFree);
      s = s.replace(/<meta\b[^>]*(?:property|name)=["'](?:og:title|twitter:title)["'][^>]*>/gi, yearFree);
      s = s.replace(/(<script\b[^>]*application\/ld\+json[^>]*>)([\s\S]*?)(<\/script>)/gi, (all, open, body, close) => {
        const data = JSON.parse(body);
        const nodes = [data, ...(data && Array.isArray(data['@graph']) ? data['@graph'] : [])].flat().filter(Boolean);
        let next = body;
        for (const node of nodes) {
          if (!['CollectionPage', 'WebPage', 'MedicalWebPage', 'Article'].includes(node['@type'])) continue;
          for (const key of ['name', 'headline']) {
            if (typeof node[key] !== 'string' || yearFree(node[key]) === node[key]) continue;
            const before = JSON.stringify(key) + ':' + JSON.stringify(node[key]);
            const after = JSON.stringify(key) + ':' + JSON.stringify(yearFree(node[key]));
            if (next.includes(before)) next = next.split(before).join(after);
            else fail('could not update provider hub schema ' + rel + ' ' + key);
          }
        }
        return open + next + close;
      });
    }
  }
  // Official CareScout 2025 national medians: https://www.carescout.com/cost-of-care
  // Nursing home annual medians are published daily rates multiplied by 365.
  if (rel === 'compare/nursing-home-vs-skilled-nursing/index.html') {
    s = s.split('The national median cost of a semi-private room in a nursing home is approximately $8,669 per month ($104,025 per year) in 2026. A private room averages approximately $9,733 per month ($116,800 per year).')
      .join('The CareScout 2025 national median for a semi-private nursing home room is $9,581 per month ($114,975 per year). For a private room, it is $10,798 per month ($129,575 per year).');
    s = s.split('$8,669/month semi-private; $9,733/month private room (national median 2026)')
      .join('$9,581/month semi-private; $10,798/month private room (CareScout 2025 national median)');
  }
  if (rel === 'compare/home-health-aide-vs-personal-care-aide/index.html') {
    s = s.split('The national median cost for home health aide services is approximately $37 per hour in 2026. Personal care aides typically cost slightly less, averaging $34–$36 per hour.')
      .join('The national median cost for home health aide services is $35 per hour (CareScout 2025). CareScout reports the same hourly median for personal care, grouping home health aides and homemaker services as non-medical caregivers.');
    s = s.split('$37/hour median (2026)').join('$35/hour median (CareScout 2025)');
    s = s.split('$34–$36/hour median (2026)').join('$35/hour median (CareScout 2025)');
  }
  if (rel === 'assisted-living/cost/index.html') {
    s = s.split('National median assisted living costs sit near $5,500 to $5,900 per month in 2026')
      .join('The CareScout 2025 national median for assisted living is $6,200 per month ($74,400 per year)');
  }
  if (rel === 'assisted-living/memory-care/index.html') {
    s = s.split('$6,800 to $8,500 per month nationwide in 2026').join('$6,800 to $8,500 per month nationwide');
  }
  // Each page using these medians must link to the primary cost survey.
  if (['assisted-living/cost/index.html', 'compare/nursing-home-vs-skilled-nursing/index.html', 'compare/home-health-aide-vs-personal-care-aide/index.html'].includes(rel)) {
    const sourceSection = /<section\b[^>]*class="[^"]*(?:hub-sources-section|sources-section)[^"]*"[^>]*>[\s\S]*?<\/section>/gi;
    let cited = false;
    s = s.replace(sourceSection, section => {
      if (section.includes('href="https://www.carescout.com/cost-of-care"')) {
        cited = true;
        return section;
      }
      if (cited) return section;
      const link = '<li><a href="https://www.carescout.com/cost-of-care" target="_blank" rel="noopener noreferrer">CareScout (formerly Genworth) — Cost of Care Survey 2025</a></li>';
      if (!/<\/(?:ul|ol)>/.test(section)) return section;
      cited = true;
      return section.replace(/<\/(?:ul|ol)>/, close => link + close);
    });
    if (!cited) fail('missing CareScout source list on ' + rel);
  }
  // PR #108: keep title, social titles and page schema consistent with year-free H1s.
  const titleLabels = {
    'assisted-living/memory-care/index.html': ' (2027)',
    'compare/nursing-home-vs-skilled-nursing/index.html': ' (2027)',
    'compare/home-health-aide-vs-personal-care-aide/index.html': ' (2027)'
  };
  if (titleLabels[rel]) {
    const label = titleLabels[rel];
    const dropLabel = (text) => text.split(label).join('');
    s = s.replace(/<title\b[^>]*>[\s\S]*?<\/title>/gi, dropLabel);
    s = s.replace(/<meta\b[^>]*(?:property|name)=["'](?:og:title|twitter:title)["'][^>]*>/gi, dropLabel);
    s = s.replace(/(<script\b[^>]*application\/ld\+json[^>]*>)([\s\S]*?)(<\/script>)/gi, (all, open, body, close) => {
      const next = body.replace(/("(?:name|headline)"\s*:\s*")((?:[^"\\]|\\.)*)(")/g, (m, start, value, end) => start + dropLabel(value) + end);
      return open + next + close;
    });
  }
  // PR #108 sitewide national median audit; primary source: https://www.carescout.com/cost-of-care
  {
    const auditFixes = {
      'assisted-living/memory-care/index.html': [
        ['$5,500 – $5,900 median', '$6,200/mo (CareScout 2025)']
      ],
      'providers/nursing-homes/index.html': [
        ['The national median cost for a semi-private room in a nursing home is approximately $8,000–$9,500 per month, though costs vary significantly by state and region. Private rooms typically cost 10–20% more.',
         'Nursing home medians in CareScout’s 2025 survey are $9,581 monthly ($114,975 annually) for semi-private rooms and $10,798 monthly ($129,575 annually) for private rooms, although local prices differ.']
      ],
      'home-care/index.html': [
        ['The national median for home health aide services is about $27-$30 per hour.',
         'Homemakers and aides together fall under non-medical in-home care, whose median hourly rate was $35 in the CareScout 2025 survey.']
      ],
      'home-care/cost/index.html': [
        ['Licensed non-medical home care agencies charge a national median of roughly $32 to $36 per hour—meaning 20 hours of weekly help runs about $2,750 to $3,100 per month, while 44 hours per week exceeds $6,100 per month.',
         "CareScout's 2025 survey puts non-medical in-home care at a median $35 hourly. Calculated from that median, 20 hours weekly is about $3,033 per month and 44 hours weekly is about $6,673 per month."]
      ],
      'senior-care-planning/index.html': [
        ['a semi-private nursing home room at $9,581 a month (about $115,000 a year)',
         'a semi-private nursing home room at $9,581 a month ($114,975 a year)']
      ]
    };
    if (rel === 'home-care/cost/index.html') {
      for (const year of ['2026', '2027']) {
        const [from, to] = auditFixes[rel][0];
        const prefixed = 'In ' + year + ', licensed' + from.slice('Licensed'.length);
        s = s.split(prefixed).join(to);
      }
    }
    if (rel === 'providers/nursing-homes/index.html') {
      const [from, to] = auditFixes[rel][0];
      s = s.split(from.replace(/–/g, '&ndash;')).join(to);
      s = s.split(from.replace(/–/g, '&#8211;')).join(to);
    }
    for (const [from, to] of (auditFixes[rel] || [])) s = s.split(from).join(to);
    const newSourceHeadings = {
      'providers/nursing-homes/index.html': 'Nursing Home Cost Source',
      'home-care/index.html': 'Home Care Cost Source',
      'senior-care-planning/index.html': 'Care Planning Cost Source'
    };
    if (newSourceHeadings[rel]) {
      if (!s.includes('<!-- carescout-cost-source-start -->')) {
        if (!s.includes('</main>')) fail('missing main for CareScout source on ' + rel);
        const section = '<section class="sources-section"><!-- carescout-cost-source-start --><h2>' + newSourceHeadings[rel] + '</h2><ul><li><a href="https://www.carescout.com/cost-of-care" target="_blank" rel="noopener noreferrer">CareScout (formerly Genworth) — Cost of Care Survey 2025</a></li></ul></section>\n';
        s = s.replace('</main>', section + '</main>');
      }
    } else if (rel === 'assisted-living/memory-care/index.html' || rel === 'home-care/cost/index.html') {
      let found = false;
      s = s.replace(/<section\b[^>]*class="[^"]*hub-sources-section[^"]*"[^>]*>[\s\S]*?<\/section>/gi, section => {
        if (!section.includes('https://www.carescout.com/cost-of-care')) {
          section = section.replace('</ul>', '<li><a href="https://www.carescout.com/cost-of-care" target="_blank" rel="noopener noreferrer">CareScout (formerly Genworth) — Cost of Care Survey 2025</a></li></ul>');
        }
        found = section.includes('https://www.carescout.com/cost-of-care');
        return section;
      });
      if (!found) fail('missing source list on ' + rel);
    }
  }
  // AdSense: $35/hour is the combined non-medical in-home caregiver median.
  if (rel === 'compare/home-health-aide-vs-personal-care-aide/index.html') {
    s = s.split("The national median cost for home health aide services is $35 per hour (CareScout 2025). CareScout reports the same hourly median for personal care, grouping home health aides and homemaker services as non-medical caregivers.")
      .join("CareScout's 2025 national median for a non-medical in-home caregiver is $35 per hour.");
    s = s.split('$35/hour median (CareScout 2025)').join('$35/hr (non-medical in-home caregiver; CareScout 2025)');
  }
  if (rel === 'assisted-living/respite-care/ohio/index.html' || rel === 'assisted-living/respite-care/indiana/index.html') {
    s = s.split('See 2026 costs and payment help.').join('See costs and payment help.');
  }
  s = applySweepFixes(s, rel);
  return s;
}

let postChanged = 0;
let badgeErrors = 0;
for (const file of walk(ROOT, [])) {
  const rel = path.relative(ROOT, file).split(path.sep).join('/');
  if (rel.startsWith('engines/')) continue;
  const orig = fs.readFileSync(file, 'utf8');
  let s = orig;
  try {
    if (rel in BADGES) s = restoreBadges(s, BADGES[rel]);
  } catch (e) {
    badgeErrors++;
    console.error('[live-main-jsonld-dates] ' + rel + ': ' + e.message);
  }
  s = fixSourcesUsed(s, rel);
  s = fixWording(s, rel);
  s = applyCms2027PlanStats(s, rel);
  if (s !== orig) {
    fs.writeFileSync(file, s);
    postChanged++;
  }
}
if (badgeErrors) fail('badge restore failed on ' + badgeErrors + ' pages');
console.log('[live-main-jsonld-dates] post-pass updated ' + postChanged + ' HTML files');

const sitemapLastmod = {
  'https://seniorbenefitscarefinder.com/low-income-programs/snap/california/': '2026-12-30',
  'https://seniorbenefitscarefinder.com/low-income-programs/snap/florida/': '2026-12-30',
  'https://seniorbenefitscarefinder.com/low-income-programs/snap/idaho/': '2026-12-30',
  'https://seniorbenefitscarefinder.com/low-income-programs/snap/illinois/': '2026-12-30',
  'https://seniorbenefitscarefinder.com/low-income-programs/snap/kansas/': '2026-12-30',
  'https://seniorbenefitscarefinder.com/low-income-programs/snap/michigan/': '2026-12-30',
  'https://seniorbenefitscarefinder.com/low-income-programs/snap/new-jersey/': '2026-12-30',
  'https://seniorbenefitscarefinder.com/low-income-programs/snap/north-carolina/': '2026-12-30',
  'https://seniorbenefitscarefinder.com/low-income-programs/snap/oklahoma/': '2026-12-30',
  'https://seniorbenefitscarefinder.com/low-income-programs/snap/pennsylvania/': '2026-12-30',
  'https://seniorbenefitscarefinder.com/low-income-programs/snap/south-carolina/': '2026-12-30',
  'https://seniorbenefitscarefinder.com/low-income-programs/snap/wisconsin/': '2026-12-30',
  'https://seniorbenefitscarefinder.com/tools/benefits-screener/': '2026-12-30',
};
for (const name of ['sitemap-low-income.xml', 'sitemap-tools.xml']) {
  const fp = path.join(ROOT, name);
  if (!fs.existsSync(fp)) continue;
  let xml = fs.readFileSync(fp, 'utf8');
  const before = xml;
  for (const [loc, lm] of Object.entries(sitemapLastmod)) {
    const re = new RegExp('<loc>' + loc.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '</loc><lastmod>[^<]+</lastmod>');
    xml = xml.replace(re, '<loc>' + loc + '</loc><lastmod>' + lm + '</lastmod>');
  }
  if (xml !== before) fs.writeFileSync(fp, xml);
}
console.log('[live-main-jsonld-dates] sitemap lastmod restored');

const scPath = path.join(ROOT, 'low-income-programs', 'snap', 'south-carolina', 'index.html');
const scBlockPath = path.join(__dirname, 'data', 'senior-sc-snap-local-guide.html');
if (fs.existsSync(scPath) && fs.existsSync(scBlockPath)) {
  let sc = fs.readFileSync(scPath, 'utf8');
  if (!sc.includes('<!-- sitewide-local-guide-start -->')) {
    const block = fs.readFileSync(scBlockPath, 'utf8').split('2026 Senior SNAP Benefits Summary — South Carolina').join('FY2027 Senior SNAP Benefits Summary — South Carolina');
    const marker = '<!-- wave4-local-help-start -->';
    if (!sc.includes(marker)) fail('south carolina snap insertion point missing');
    sc = sc.replace(marker, block + '\n' + marker);
    fs.writeFileSync(scPath, sc);
    console.log('[live-main-jsonld-dates] restored South Carolina SNAP local guide');
  }
}

const scLtc = path.join(ROOT, 'long-term-care', 'insurance', 'south-carolina', 'index.html');
if (fs.existsSync(scLtc)) {
  let html = fs.readFileSync(scLtc, 'utf8');
  const before = html;
  html = html.split('<title>South Carolina Long-Term Care Insurance</title>').join('<title>South Carolina Long-Term Care Insurance — Costs, Options &amp; Alternatives</title>');
  html = html.split('content="South Carolina Long-Term Care Insurance"').join('content="South Carolina Long-Term Care Insurance — Costs, Options &amp; Alternatives"');
  if (html !== before) fs.writeFileSync(scLtc, html);
}


// The three hub pages below already contained two identical visible FAQ sections on live main.
// Keep the final copy at the end of <main>, and leave the FAQPage JSON-LD and accordion script intact.
{
  const preexistingFaqDuplicates = [
    'long-term-care/medicaid-planning/index.html',
    'long-term-care/nursing-homes/index.html',
    'medicaid/application/index.html'
  ];
  let removed = 0;
  for (const rel of preexistingFaqDuplicates) {
    const file = path.join(ROOT, rel);
    if (!fs.existsSync(file)) fail('missing FAQ page ' + rel);
    let html = fs.readFileSync(file, 'utf8');
    const re = /[ \t]*<section class="section hub-faq-section">[\s\S]*?<\/section>/g;
    const matches = [...html.matchAll(re)];
    if (matches.length < 1) fail('missing FAQ section ' + rel);
    if (matches.length > 1) {
      const normalize = s => s.replace(/\s+/g, ' ').trim();
      const last = normalize(matches[matches.length - 1][0]);
      for (const m of matches) {
        if (normalize(m[0]) !== last) fail('differing FAQ sections on ' + rel);
      }
      for (let i = matches.length - 2; i >= 0; i--) {
        const m = matches[i];
        let end = m.index + m[0].length;
        while (html[end] === '\n') end++;
        html = html.slice(0, m.index) + html.slice(end);
        removed++;
      }
      fs.writeFileSync(file, html);
    }
  }

  // Fail the build if any page still renders duplicate hub FAQ sections.
  let remaining = 0;
  (function check(dir) {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      if (ent.name === '.git' || ent.name === 'node_modules') continue;
      const p = path.join(dir, ent.name);
      if (ent.isDirectory()) {
        if (dir === ROOT && (ent.name === 'scripts' || ent.name === 'engines')) continue;
        check(p);
      } else if (ent.isFile() && ent.name.endsWith('.html')) {
        const count = fs.readFileSync(p, 'utf8').split('<section class="section hub-faq-section">').length - 1;
        if (count > 1) {
          remaining++;
          console.error('[faq-dedupe] duplicate hub FAQ sections: ' + path.relative(ROOT, p));
        }
      }
    }
  })(ROOT);
  if (remaining) fail(remaining + ' pages still have duplicate hub FAQ sections');
  console.log('[faq-dedupe] removed ' + removed + ' preexisting duplicate FAQ sections; remaining duplicate hub FAQ pages: 0');
}

// Final pass: LIHEAP, remaining year labels, retroactive tense, and sitewide FAQ parity.
{
  const { applyFinalFixes } = require('./senior-110-final-fixes.cjs');
  let updated = 0;
  for (const file of walk(ROOT, [])) {
    const rel = path.relative(ROOT, file).split(path.sep).join('/');
    if (rel.startsWith('engines/') || rel.startsWith('scripts/')) continue;
    const orig = fs.readFileSync(file, 'utf8');
    let next;
    try {
      next = applyFinalFixes(orig, rel);
    } catch (e) {
      fail(rel + ': ' + e.message);
    }
    if (next !== orig) {
      fs.writeFileSync(file, next);
      updated++;
    }
  }
  console.log('[senior-110-final-fixes] updated ' + updated + ' HTML files');
}
