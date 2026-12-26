#!/usr/bin/env node
/**
 * add-event-tracking.cjs
 * Build-time step (runs last): adds <script src="/sb-events.js" defer></script>
 * before </body> on every published HTML page that loads GA4, so GA4 interaction
 * events (quick_pill_click, binder_cta_click, calculator_use, cta_click,
 * outbound_click) are tracked sitewide without editing thousands of source files.
 * Idempotent. Does not touch the GA4 snippet or the Grow by Mediavine script.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const EXCLUDED = new Set(['.git', '.netlify', 'node_modules', 'engines', 'scripts', 'netlify', 'data']);
const TAG = '<script src="/sb-events.js" defer></script>';

function walk(dir, out) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.isDirectory()) {
      if (dir === ROOT && EXCLUDED.has(e.name)) continue;
      walk(path.join(dir, e.name), out);
    } else if (e.isFile() && e.name.endsWith('.html')) {
      out.push(path.join(dir, e.name));
    }
  }
  return out;
}

let scanned = 0, added = 0, noGa = 0, noBody = 0;
for (const fp of walk(ROOT, [])) {
  scanned++;
  const h = fs.readFileSync(fp, 'utf8');
  if (h.includes('/sb-events.js')) continue;
  if (!h.includes('googletagmanager.com/gtag/js')) { noGa++; continue; }
  const idx = h.lastIndexOf('</body>');
  if (idx === -1) { noBody++; continue; }
  fs.writeFileSync(fp, h.slice(0, idx) + TAG + '\n' + h.slice(idx));
  added++;
}
console.log('[add-event-tracking] scanned ' + scanned + ' html files; sb-events.js added: ' + added + '; without GA4: ' + noGa + '; without </body>: ' + noBody);
