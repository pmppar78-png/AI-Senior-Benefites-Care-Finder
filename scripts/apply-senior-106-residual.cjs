#!/usr/bin/env node
'use strict';
// One-time bridge for Senior PR #106.
// Applies the residual patch that the generators do not yet reproduce.
// Replace this step by baking these fixes into the generators, then remove it.
// The nine extra build files (favicon.ico, binder cover, and DC provider pages)
// are intentionally kept; their deletion hunks are skipped.

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const B64 = path.join(ROOT, 'scripts', 'data', 'senior-106-residual.patch.gz.b64');

function fail(msg) {
  console.error('[senior-106-residual] FAILED: ' + msg);
  process.exit(1);
}

if (!fs.existsSync(B64)) fail('missing ' + B64);

let patchText;
try {
  const b64 = fs.readFileSync(B64, 'utf8').replace(/\s+/g, '');
  patchText = zlib.gunzipSync(Buffer.from(b64, 'base64')).toString('utf8');
} catch (e) {
  fail('could not decode residual patch: ' + e.message);
}

patchText = patchText.split('Live 2026 Directory').join('Live Directory');

const parts = patchText.split(/(?=^diff --git )/m);
const kept = [];
let skippedDeletes = 0;
for (const part of parts) {
  if (/^deleted file mode /m.test(part)) {
    skippedDeletes++;
    continue;
  }
  kept.push(part);
}
const filtered = kept.join('');
const fileCount = (filtered.match(/^diff --git /gm) || []).length;

const tmp = path.join(ROOT, '.senior-106-residual.patch');
fs.writeFileSync(tmp, filtered);

function run(cmd, args) {
  return spawnSync(cmd, args, { cwd: ROOT, encoding: 'utf8' });
}

let method = 'git apply';
let res = run('git', ['apply', '--whitespace=nowarn', tmp]);
if (res.status !== 0) {
  const gitErr = (res.stderr || res.stdout || '').trim();
  method = 'patch -p1 --forward';
  res = run('patch', ['-p1', '--forward', '--no-backup-if-mismatch', '-i', tmp]);
  if (res.status !== 0) {
    try { fs.unlinkSync(tmp); } catch (e) {}
    fail('git apply failed (' + gitErr.slice(0, 500) + '); patch failed (' + ((res.stderr || res.stdout || '') + '').trim().slice(0, 500) + ')');
  }
}
try { fs.unlinkSync(tmp); } catch (e) {}
console.log('[senior-106-residual] applied ' + fileCount + ' files via ' + method + '; skipped ' + skippedDeletes + ' deletions');
