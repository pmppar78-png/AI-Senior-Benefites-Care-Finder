#!/usr/bin/env node
// PR 2: add one $24 binder card to the top landing pages (by real GA4 + Search Console traffic,
// last 28 days) that do not already show a binder card. Runs last in the Netlify build so no
// earlier step moves or removes the card. Idempotent. Only inserts; never edits existing text.
'use strict';
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');

const TARGETS = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/pr2-binder-card-pages.json'), 'utf8')).pages;
const product = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/binder-product.json'), 'utf8'));
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const price = String(product.priceNote || '$24 printable PDF').replace(/\s*printable PDF\s*$/i, '');

const CARD = '<!-- pr2-binder-card-start -->\n' +
  '    <aside class="binder-callout pr2-binder-card" aria-label="Printable senior benefits application binder" style="margin:1.25rem 0;">\n' +
  '      <h3>Keep Your Benefit Applications Organized in One Folder</h3>\n' +
  '      <p>Our <a href="/senior-benefits-binder/">' + esc(product.name) + ' (' + esc(price) + ' printable PDF)</a> includes income and asset checklists, a SNAP medical deduction worksheet, caseworker call logs, and a Fair Hearing appeal letter template.</p>\n' +
  '      <a class="binder-cta" href="/senior-benefits-binder/">See What\'s Inside the ' + esc(price) + ' Binder &rarr;</a>\n' +
  '    </aside>\n' +
  '<!-- pr2-binder-card-end -->\n';

function hasBinderCard(html) {
  const tags = html.match(/<(?:aside|section|div)\b[^>]*class="[^"]*binder[^"]*"[^>]*>/g) || [];
  if (tags.some((t) => !/care-matching/.test(t))) return true;
  const main = html.match(/<main\b[^>]*>([\s\S]*?)<\/main\s*>/i);
  return !!(main && /href="\/senior-benefits-binder\/?"/.test(main[1]));
}

function sectionEnd(html, start) {
  // start points at "<section"; find the matching </section>
  const re = /<section\b|<\/section\s*>/gi;
  re.lastIndex = start;
  let depth = 0, m;
  while ((m = re.exec(html))) {
    if (m[0][1] === '/') { depth--; if (depth === 0) return m.index + m[0].length; }
    else depth++;
  }
  return -1;
}

function insertAt(html) {
  const mainM = /<main\b[^>]*>/i.exec(html);
  if (!mainM) return -1;
  const mainStart = mainM.index;
  const mainEnd = html.lastIndexOf('</main>');
  const h1 = html.indexOf('<h1', mainStart);
  if (h1 < 0) return -1;

  // 1) Engine pages: after the intro (direct answer), its source note and any 2027 Medicaid note.
  const intro = html.indexOf('<p class="engine-intro"', h1);
  const firstSection = html.indexOf('<section', h1);
  if (intro >= 0 && (firstSection < 0 || intro < firstSection)) {
    let at = html.indexOf('</p>', intro) + 4;
    for (;;) {
      const rest = html.slice(at);
      const m = /^\s*(<p class="engine-updated"[\s\S]*?<\/p>|<aside\b[^>]*data-medicaid-2027-callout[\s\S]*?<\/aside>)/.exec(rest);
      if (!m) break;
      at += m[0].length;
    }
    return at;
  }

  // 2) Guide pages: after the overview / first content section that follows the hero.
  const hero = html.indexOf('<section class="engine-hero"', mainStart);
  let sec = -1;
  const ov = html.indexOf('id="overview"', h1);
  if (ov >= 0) sec = html.lastIndexOf('<section', ov);
  if (sec < 0) {
    const re = /<section\b[^>]*class="[^"]*content-section[^"]*"/gi;
    re.lastIndex = hero >= 0 ? hero + 1 : h1;
    const m = re.exec(html);
    if (m) sec = m.index;
  }
  if (sec >= 0 && sec < mainEnd) {
    const end = sectionEnd(html, sec);
    if (end > 0 && end <= mainEnd) return end;
  }
  return -1;
}

let added = 0; const skipped = [];
for (const url of TARGETS) {
  const fp = path.join(ROOT, url.replace(/^\//, ''), 'index.html');
  if (!fs.existsSync(fp)) { skipped.push(url + ' (missing)'); continue; }
  const html = fs.readFileSync(fp, 'utf8');
  if (html.includes('<!-- pr2-binder-card-start -->')) continue;
  if (hasBinderCard(html)) { skipped.push(url + ' (already has a binder card)'); continue; }
  const at = insertAt(html);
  if (at < 0) { skipped.push(url + ' (no safe insertion point)'); continue; }
  fs.writeFileSync(fp, html.slice(0, at) + '\n' + CARD + html.slice(at));
  added++;
}
console.log('[pr2-binder-cards] cards added: ' + added + ' of ' + TARGETS.length + (skipped.length ? '; skipped: ' + skipped.join(', ') : ''));
if (skipped.length) process.exitCode = 1;
