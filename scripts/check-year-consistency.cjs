#!/usr/bin/env node
'use strict';
// Check every built HTML page for conflicting years across its titles, H1,
// social titles, and JSON-LD names/headlines.
// Usage: node scripts/check-year-consistency.cjs [root] [--json out.json] [--all]
// Default: page titles and H1s, page-level JSON-LD names/headlines, and the
// current page's breadcrumb. FAQ questions and linked/provider entries are
// separate content: FAQ schema must match visible questions, which can cite
// historical periods or different programs. Use --all to include every
// JSON-LD name and headline.
// A conflict exists when two dated fields contain different sets of years.
// An accurate title naming two programs from different years is consistent
// when every social title repeats the same set (e.g. FY2027 SNAP and 2026 MSP).
const fs = require('fs');
const path = require('path');

const args = process.argv.slice(2);
const jsonIndex = args.indexOf('--json');
const jsonOut = jsonIndex >= 0 ? args[jsonIndex + 1] : null;
const positional = args.filter((a, i) => i !== jsonIndex && (jsonIndex < 0 || i !== jsonIndex + 1) && a !== '--all');
const ALL = args.includes('--all');
const ROOT = path.resolve(positional[0] || path.join(__dirname, '..'));
const SKIP = new Set(['.git', 'node_modules', 'netlify', 'scripts', 'engines']);

function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { if (!SKIP.has(e.name)) walk(p, out); }
    else if (e.name.endsWith('.html')) out.push(p);
  }
  return out;
}

function decode(s) {
  return String(s)
    .replace(/<[^>]*>/g, '')
    .replace(/&#(x[0-9a-f]+|\d+);/gi, (m, n) => {
      const c = n[0].toLowerCase() === 'x' ? parseInt(n.slice(1), 16) : parseInt(n, 10);
      try { return String.fromCodePoint(c); } catch { return m; }
    })
    .replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ').trim();
}

function years(s) {
  return [...new Set((String(s).match(/(?<!\d)20\d{2}(?!\d)/g)) || [])].sort();
}

const PAGE_TYPES = new Set(['Article', 'BlogPosting', 'NewsArticle', 'WebPage', 'MedicalWebPage',
  'CollectionPage', 'Dataset', 'ItemList', 'AboutPage', 'FAQPage', 'ContactPage']);

function normalizePath(v) {
  if (!v || typeof v !== 'string') return null;
  try {
    const u = new URL(v, 'https://seniorbenefitscarefinder.com');
    let p = u.pathname.replace(/index\.html$/, '');
    if (!p.endsWith('/') && !/\.[a-z0-9]+$/i.test(p)) p += '/';
    return p;
  } catch { return null; }
}

function extract(html, rel) {
  const fields = [];
  const excluded = [];
  const errors = [];
  for (const m of html.matchAll(/<title\b[^>]*>([\s\S]*?)<\/title>/gi)) fields.push({ field: 'title', value: decode(m[1]) });
  for (const m of html.matchAll(/<h1\b[^>]*>([\s\S]*?)<\/h1>/gi)) fields.push({ field: 'h1', value: decode(m[1]) });
  let canonical = null;
  for (const m of html.matchAll(/<link\b[^>]*>/gi)) {
    if (/\brel\s*=\s*["']canonical["']/i.test(m[0])) {
      const h = m[0].match(/\bhref\s*=\s*["']([^"']+)["']/i);
      if (h) canonical = normalizePath(decode(h[1]));
    }
  }
  for (const m of html.matchAll(/<meta\b[^>]*>/gi)) {
    const tag = m[0];
    const attrs = {};
    for (const a of tag.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) attrs[a[1].toLowerCase()] = a[2] !== undefined ? a[2] : a[3];
    const key = (attrs.property || attrs.name || '').toLowerCase();
    if (key === 'og:title' || key === 'twitter:title') fields.push({ field: key, value: decode(attrs.content || '') });
  }
  const current = rel ? normalizePath('/' + rel) : canonical;
  const labels = new Set(fields.map(f => f.value));
  const all = ALL || extract.includeAll;

  for (const m of html.matchAll(/<script\b[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    let data;
    try { data = JSON.parse(m[1]); }
    catch (e) { errors.push('Invalid JSON-LD: ' + e.message); continue; }
    const breadcrumbs = new Set();
    const mark = x => {
      if (Array.isArray(x)) { x.forEach(mark); return; }
      if (!x || typeof x !== 'object') return;
      if ([].concat(x['@type'] || []).includes('BreadcrumbList')) {
        const items = [].concat(x.itemListElement || []);
        items.forEach((item, i) => {
          if (!item || typeof item !== 'object') return;
          const link = typeof item.item === 'string' ? item.item
            : item.item && typeof item.item === 'object' ? (item.item['@id'] || item.item.url || '') : item.url;
          const p = normalizePath(link);
          if ((p && (p === current || p === canonical)) || (i === items.length - 1 && !link)) breadcrumbs.add(item);
        });
      }
      Object.values(x).forEach(v => { if (v && typeof v === 'object') mark(v); });
    };
    mark(data);

    const rec = (x, trail, type, top) => {
      if (Array.isArray(x)) { x.forEach((v, i) => rec(v, trail + '[' + i + ']', type, top)); return; }
      if (!x || typeof x !== 'object') return;
      const t = x['@type'] || type || '';
      const types = [].concat(t || []);
      for (const [k, v] of Object.entries(x)) {
        if ((k === 'name' || k === 'headline') && typeof v === 'string') {
          const f = { field: 'jsonld.' + k, type: Array.isArray(t) ? t.join(',') : String(t), trail, value: decode(v) };
          const faq = types.includes('Question') || types.includes('Answer') || /\?$/.test(f.value);
          const pageLevel = !faq && (
            k === 'headline' || types.some(q => PAGE_TYPES.has(q)) || breadcrumbs.has(x)
            || top || (types.includes('ListItem') && labels.has(f.value))
          );
          if (all || pageLevel) fields.push(f);
          else excluded.push(f);
        } else if (v && typeof v === 'object') {
          rec(v, trail + '.' + k, '', k === '@graph');
        }
      }
    };
    rec(data, '$', '', true);
  }
  return { fields, excluded, errors };
}

function checkHtml(html, rel) {
  const { fields, excluded, errors } = extract(html, rel);
  const dated = fields.map(f => ({ ...f, years: years(f.value) })).filter(f => f.years.length);
  const all = [...new Set(dated.flatMap(f => f.years))].sort();
  const sets = new Set(dated.map(f => f.years.join(',')));
  return { fields, excluded, years: all, conflict: sets.size > 1, errors };
}

function run() {
  const files = walk(ROOT);
  const failures = [];
  const jsonErrors = [];
  for (const file of files) {
    const rel = path.relative(ROOT, file).split(path.sep).join('/');
    const r = checkHtml(fs.readFileSync(file, 'utf8'), rel);
    if (r.conflict) failures.push({ file: rel, years: r.years, fields: r.fields });
    if (r.errors.length) jsonErrors.push({ file: rel, errors: r.errors });
  }
  const report = { pages: files.length, failures: failures.length, jsonErrors: jsonErrors.length, details: failures, errors: jsonErrors };
  if (jsonOut) fs.writeFileSync(jsonOut, JSON.stringify(report, null, 2));
  for (const f of failures.slice(0, 100)) {
    console.log('FAIL ' + f.file + ' [' + f.years.join(', ') + ']');
    for (const x of f.fields.filter(v => years(v.value).length)) console.log('  ' + x.field + (x.type ? ' (' + x.type + ')' : '') + ': ' + x.value);
  }
  if (failures.length > 100) console.log('... ' + (failures.length - 100) + ' more failures');
  console.log('[year-consistency] ' + files.length + ' pages checked, ' + failures.length + ' failures, ' + jsonErrors.length + ' pages with invalid JSON-LD');
  return report;
}

module.exports = { run, checkHtml, extract, years, walk, decode };
if (require.main === module) {
  const r = run();
  process.exitCode = r.failures ? 1 : 0;
}
