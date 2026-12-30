'use strict';
const fs = require('fs');
const path = require('path');

// Apply display punctuation to legacy pages that the generators do not rewrite.
// The dictionary contains only city, county, facility, and office name fields.
function formatLegacyPlaceNames(ROOT, walk) {
  const known = new Set(['Petersburg', 'Paul', 'Lucie', 'Francis', 'Augustine', 'John', 'Catherine', 'Joseph', 'George', 'Mary', 'Croix', 'Luke']);
  function add(value) {
    if (typeof value !== 'string' || /^(?:https?:\/\/|\/)/.test(value)) return;
    for (const m of value.matchAll(/(?<![A-Za-z0-9_])St\.?\s+([A-Z][A-Za-z]*)/g)) known.add(m[1]);
  }
  function read(file) {
    return JSON.parse(fs.readFileSync(path.join(ROOT, file), 'utf8'));
  }
  for (const f of fs.readdirSync(path.join(ROOT, 'data/cms'))) {
    if (!/^(nh|hh|hospice)-.*\.json$/.test(f)) continue;
    const d = read('data/cms/' + f);
    for (const key of ['facilities', 'agencies', 'providers']) {
      for (const rec of (Array.isArray(d[key]) ? d[key] : [])) {
        for (const field of ['n', 'c', 'co']) add(rec[field]);
      }
    }
  }
  function collect(v) {
    if (Array.isArray(v)) { v.forEach(collect); return; }
    if (!v || typeof v !== 'object') return;
    for (const [k, value] of Object.entries(v)) {
      if (['city', 'county', 'metro', 'name'].includes(k) && typeof value === 'string') add(value);
      else if (value && typeof value === 'object') collect(value);
    }
  }
  collect(read('engines/data/top-cities.json'));
  collect(read('data/offices/state-offices.json'));

  const alternatives = [...known].sort((a, b) => b.length - a.length).join('|');
  const re = new RegExp('(^|[^A-Za-z0-9_])St (?=(?:' + alternatives + ')(?![A-Za-z0-9_]))', 'g');
  function text(s) {
    if (!s.includes('St ')) return s;
    // Keep any literal URLs embedded in text unchanged.
    return s.split(/(https?:\/\/[^\s<>"']+)/g).map((part, i) => i % 2 ? part : part.replace(re, '$1St. ')).join('');
  }
  function json(v, key = '') {
    if (typeof v === 'string') {
      if (/^(url|item|@id|sameAs|href|contentUrl|mainEntityOfPage|image|logo)$/i.test(key)) return v;
      return text(v);
    }
    if (Array.isArray(v)) return v.map(x => json(x, key));
    if (v && typeof v === 'object') {
      const out = {};
      for (const [k, x] of Object.entries(v)) out[k] = json(x, k);
      return out;
    }
    return v;
  }
  function render(html) {
    if (!html.includes('St ')) return html;
    return html.split(/(<!--[\s\S]*?-->|<script\b[^>]*>[\s\S]*?<\/script>|<style\b[^>]*>[\s\S]*?<\/style>|<[^>]+>)/gi).map((part, i) => {
      if (i % 2 === 0) return text(part);
      const ld = part.match(/^(<script\b[^>]*type=["']application\/ld\+json["'][^>]*>)([\s\S]*?)(<\/script>)$/i);
      if (ld) {
        if (!ld[2].includes('St ')) return part;
        try {
          const before = JSON.parse(ld[2]);
          const after = json(before);
          if (JSON.stringify(before) === JSON.stringify(after)) return part;
          // Patch only serialized string values whose formatted value changed, preserving JSON layout.
          const oldStrings = [];
          const newStrings = [];
          function pairs(a, b) {
            if (typeof a === 'string') { if (a !== b) { oldStrings.push(a); newStrings.push(b); } }
            else if (a && typeof a === 'object') for (const k of Object.keys(a)) pairs(a[k], b[k]);
          }
          pairs(before, after);
          const changed = new Map(oldStrings.map((s, idx) => [s, newStrings[idx]]));
          const body = ld[2].replace(/"(?:[^"\\]|\\.)*"/g, token => {
            const value = JSON.parse(token);
            if (!changed.has(value)) return token;
            const replacement = changed.get(value);
            const direct = text(token);
            try { if (JSON.parse(direct) === replacement) return direct; } catch (_) {}
            return JSON.stringify(replacement).replace(/</g, '\\u003c');
          });
          return ld[1] + body + ld[3];
        } catch (_) { return part; }
      }
      if (/^<(?:script|style|!--)/i.test(part)) return part;
      return part.replace(/(\s(?:title|alt|aria-label|placeholder|data-cms-city|content)\s*=\s*)(["'])(.*?)\2/gi,
        (all, prefix, quote, value) => prefix + quote + (/^(?:https?:\/\/|\/)/.test(value) ? value : text(value)) + quote);
    }).join('');
  }
  const files = [];
  walk(ROOT, files);
  let changed = 0;
  for (const f of files) {
    const h = fs.readFileSync(f, 'utf8');
    const n = render(h);
    if (n !== h) { fs.writeFileSync(f, n); changed++; }
  }
  console.log('[audit] display names formatted on', changed, 'pages');
}
module.exports = { formatLegacyPlaceNames };
