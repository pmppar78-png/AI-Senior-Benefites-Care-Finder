#!/usr/bin/env node
'use strict';
// Final build step for Senior PR #106.
// Restores JSON-LD datePublished and dateModified to the values on the published main site.
// The map is taken from a full Netlify-command build of main, not from committed HTML.
// Runs after the residual patch so later steps cannot leave the dates changed.

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const MAP = path.join(__dirname, 'data', 'senior-live-main-jsonld-dates.json');
const FIELDS = ['datePublished', 'dateModified'];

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
