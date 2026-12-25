#!/usr/bin/env node
/**
 * Writes senior-benefits-binder/binder-cover.png at build time from the
 * plain base64 text in senior-benefits-binder/binder-cover.png.b64.
 * Same reason as scripts/make-favicon.cjs: the repository is updated through
 * a text-only API that cannot commit binary files.
 * Source PNG: 1200x630, SHA-256 a04076e2724c40040b64c656edc87b48fd695ca54394bbf760d2362ecad4a51a
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const dir = path.resolve(__dirname, '..', 'senior-benefits-binder');
const src = path.join(dir, 'binder-cover.png.b64');
const out = path.join(dir, 'binder-cover.png');
const EXPECTED = 'a04076e2724c40040b64c656edc87b48fd695ca54394bbf760d2362ecad4a51a';

const b64 = fs.readFileSync(src, 'utf8').replace(/\s+/g, '');
const buf = Buffer.from(b64, 'base64');
const hash = crypto.createHash('sha256').update(buf).digest('hex');
if (hash !== EXPECTED) {
  console.error('write-binder-cover-png: SHA-256 mismatch ' + hash);
  process.exit(1);
}
if (!fs.existsSync(out) || !fs.readFileSync(out).equals(buf)) {
  fs.writeFileSync(out, buf);
}
console.log('binder-cover.png written (' + buf.length + ' bytes, sha256 ' + hash + ')');
