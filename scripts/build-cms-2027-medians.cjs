#!/usr/bin/env node
'use strict';
/**
 * Reproducibly computes state-level CY2027 Medicare Advantage (MA/MA-PD) and
 * stand-alone Part D (PDP) plan counts and median monthly premiums, plus
 * per-state plan-segment stats (Part D coverage, plan types, parent companies,
 * overall star ratings of 4+, median in-network MOOP, SNP segments by type) from the
 * official CMS CY2027 Landscape CSV:
 *   https://www.cms.gov/medicare/coverage/prescription-drug-coverage
 *   (CY2027 Landscape (202612) ZIP -> CY2027_Landscape_202612.csv)
 *
 * Usage:
 *   node scripts/build-cms-2027-medians.cjs /path/to/CY2027_Landscape_202612.csv
 */
const fs = require('fs');
const path = require('path');

const csvPath = process.argv[2];
if (!csvPath || !fs.existsSync(csvPath)) {
  console.error('Usage: node scripts/build-cms-2027-medians.cjs /path/to/CY2027_Landscape_202612.csv');
  process.exit(1);
}

function parseCsvLine(line) {
  const out = [];
  let cur = '';
  let inQ = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQ) {
      if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; }
      else if (ch === '"') inQ = false;
      else cur += ch;
    } else {
      if (ch === '"') inQ = true;
      else if (ch === ',') { out.push(cur); cur = ''; }
      else cur += ch;
    }
  }
  out.push(cur);
  return out;
}

function median(arr) {
  if (!arr.length) return null;
  const s = [...arr].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  const val = s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
  return Math.round(val * 100) / 100;
}

function parseMoney(raw) {
  const s = String(raw || '').replace(/[$,]/g, '').trim();
  if (!s || s === 'Not Applicable' || s === 'N/A') return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

const raw = fs.readFileSync(csvPath, 'utf8').replace(/^\uFEFF/, '');
const lines = raw.split(/\r?\n/);
const header = parseCsvLine(lines[0]);
const col = Object.fromEntries(header.map((h, i) => [h.trim(), i]));

const maPlans = {};
const pdpPlans = {};
const stateNames = {};
// Per-segment detail (one entry per Contract Plan Segment ID) for the 2027
// plan-stat sentences: Part D coverage, plan type, parent company, overall
// star rating, in-network MOOP, plus Special Needs Plan segments by SNP type.
const maDetail = {};
const snpDetail = {};

for (let i = 1; i < lines.length; i++) {
  if (!lines[i]) continue;
  const row = parseCsvLine(lines[i]);
  if (row[col['US Territory']] === 'Yes' || row[col['Sanctioned Plan']] === 'Yes') continue;
  const st = (row[col['State Territory Abbreviation']] || '').trim();
  if (!st) continue;
  stateNames[st] = (row[col['State Territory Name']] || '').trim();
  const cat = (row[col['Contract Category Type']] || '').trim();
  const pid = (row[col['Contract Plan Segment ID']] || '').trim();
  if (cat === 'PDP') {
    const p = parseMoney(row[col['Part D Total Premium']]);
    if (p !== null) (pdpPlans[st] ||= {})[pid] = p;
  } else if (cat === 'MA' || cat === 'MA-PD') {
    let p = parseMoney(row[col['Monthly Consolidated Premium (Part C + D)']]);
    if (p === null) p = parseMoney(row[col['Part C Premium']]);
    if (p !== null) (maPlans[st] ||= {})[pid] = p;
    ((maDetail[st] ||= {})[pid] ||= {
      cat,
      planType: (row[col['Plan Type']] || '').trim(),
      partD: (row[col['Part D Coverage Indicator']] || '').trim() === 'Yes',
      parent: (row[col['Parent Organization Name']] || '').trim(),
      star: (row[col['Overall Star Rating']] || '').trim(),
      moop: parseMoney(row[col['In-Network Maximum Out-of-Pocket (MOOP) Amount']])
    });
  } else if (cat === 'SNP') {
    ((snpDetail[st] ||= {})[pid] ||= (row[col['SNP Type']] || '').trim());
  }
}

const out = {
  _meta: {
    source: 'CMS CY2027 Landscape (202612)',
    sourceUrl: 'https://www.cms.gov/medicare/coverage/prescription-drug-coverage',
    file: 'CY2027_Landscape_202612.csv',
    pressReleaseUrl: 'https://www.cms.gov/newsroom/press-releases/medicare-advantage-medicare-prescription-drug-programs-expected-remain-stable-2027',
    nationalProjected2027: {
      maAverageMonthly: 12.0,
      pdpAverageMonthly: 36.0,
      mapdPartDAverageMonthly: 7.0
    }
  },
  states: {}
};

for (const st of Object.keys(stateNames).sort()) {
  const ma = Object.values(maPlans[st] || {});
  const pdp = Object.values(pdpPlans[st] || {});
  out.states[st] = {
    name: stateNames[st],
    maPlans: ma.length,
    maZeroPremium: ma.filter(x => x === 0).length,
    maMedianPremium: median(ma),
    pdpPlans: pdp.length,
    pdpMedianPremium: median(pdp),
    pdpLowestPremium: pdp.length ? Math.round(Math.min(...pdp) * 100) / 100 : null,
    ...segmentStats(st)
  };
}

// Counts are plan segments (Contract Plan Segment ID) offered anywhere in the
// state, excluding territories and sanctioned plans, the same unit as maPlans.
function segmentStats(st) {
  const segs = Object.values(maDetail[st] || {});
  const planTypes = {};
  for (const d of segs) {
    const t = d.planType === 'HMO-POS' ? 'HMO' : d.planType;
    planTypes[t] = (planTypes[t] || 0) + 1;
  }
  const stars = segs.map(d => Number(d.star)).filter((n, i) => d_numeric(segs[i].star) && Number.isFinite(n));
  const moops = segs.map(d => d.moop).filter(n => n !== null);
  const snp = { 'D-SNP': 0, 'C-SNP': 0, 'I-SNP': 0 };
  for (const t of Object.values(snpDetail[st] || {})) {
    if (t === 'Dual-Eligible') snp['D-SNP']++;
    else if (t === 'Chronic or Disabling Condition') snp['C-SNP']++;
    else if (t === 'Institutional') snp['I-SNP']++;
  }
  return {
    maSegments: segs.length,
    maWithPartD: segs.filter(d => d.partD).length,
    planTypes,
    orgs: new Set(segs.map(d => d.parent)).size,
    rated: stars.length,
    fourStarPlus: stars.filter(n => n >= 4).length,
    medianMoop: median(moops),
    snp,
    snpSegments: Object.keys(snpDetail[st] || {}).length
  };
}
function d_numeric(s) { return /^\d+(\.\d+)?$/.test(String(s || '').trim()); }

const dest = path.resolve(__dirname, 'data', 'cms-2027-state-medians.json');
fs.mkdirSync(path.dirname(dest), { recursive: true });
fs.writeFileSync(dest, JSON.stringify(out, null, 2) + '\n');
console.log('Wrote', Object.keys(out.states).length, 'states to', dest);
