#!/usr/bin/env node
/**
 * Idempotent build-time script: ensures every built HTML page includes
 * <a href="/disclaimer/">Disclaimer</a> next to Terms of Use in the footer.
 * Runs during Netlify build (see netlify.toml) so all 12,900+ static pages
 * carry the /disclaimer/ footer link without polluting git with mass diffs.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const EXCLUDED = new Set(['.git', '.netlify', 'node_modules', 'engines', 'scripts', 'netlify']);

let scanned = 0;
let updated = 0;

function walk(dir) {
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch (e) {
    return;
  }
  for (const entry of entries) {
    if (entry.isDirectory()) {
      if (EXCLUDED.has(entry.name) || entry.name.startsWith('.')) continue;
      walk(path.join(dir, entry.name));
    } else if (entry.isFile() && entry.name.endsWith('.html')) {
      const filePath = path.join(dir, entry.name);
      scanned++;
      const html = fs.readFileSync(filePath, 'utf8');
      const footerIdx = html.lastIndexOf('<footer');
      if (footerIdx === -1) continue;
      const footer = html.slice(footerIdx);
      if (footer.includes('href="/disclaimer/"')) continue;

      let newFooter = footer;
      // Pattern A: styled link in generated / root pages
      const styledRe = /(<a\s+href="\/terms-of-use\/"\s+style="[^"]*">Terms of Use<\/a>)/;
      // Pattern B: plain link in hand-authored static pages
      const plainRe = /(<a\s+href="\/terms-of-use\/">Terms of Use<\/a>)/;

      if (styledRe.test(newFooter)) {
        newFooter = newFooter.replace(
          styledRe,
          '$1\n        <a href="/disclaimer/" style="color:var(--text-muted);text-decoration:none;">Disclaimer</a>'
        );
      } else if (plainRe.test(newFooter)) {
        newFooter = newFooter.replace(
          plainRe,
          '$1\n      <a href="/disclaimer/">Disclaimer</a>'
        );
      } else {
        continue;
      }

      fs.writeFileSync(filePath, html.slice(0, footerIdx) + newFooter, 'utf8');
      updated++;
    }
  }
}

walk(ROOT);
console.log(`add-disclaimer-footer: scanned ${scanned} HTML files, updated ${updated}`);
