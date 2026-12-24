#!/usr/bin/env node
'use strict';
const fs = require('fs');
const path = require('path');

const REPO_ROOT = path.resolve(__dirname, '../..');

function updateSourcesMethodology() {
  const fp = path.join(REPO_ROOT, 'sources-methodology/index.html');
  if (!fs.existsSync(fp)) return;
  let html = fs.readFileSync(fp, 'utf8');
  html = html.replace(/<!-- wave4-cms-methodology-start -->[\s\S]*?<!-- wave4-cms-methodology-end -->\s*/g, '');
  html = html.replace(/Updated:\s*November 15, 2026/g, 'Updated: December 24, 2026');
  html = html.replace(/Updated\s+November 15, 2026/g, 'Updated December 24, 2026');

  const cmsSection = [
    '<!-- wave4-cms-methodology-start -->',
    '    <section class="content-section" id="cms-care-compare">',
    '      <h2>CMS Care Compare Provider Directory Data (Released Dec 2, 2026)</h2>',
    '      <p>Our nursing home, home health agency, and hospice provider directories are built directly from official Centers for Medicare &amp; Medicaid Services (CMS) Care Compare public datasets downloaded from <a href="https://data.cms.gov/provider-data/" target="_blank" rel="noopener noreferrer">data.cms.gov/provider-data</a> (released December 2, 2026; CMS processing date November 1, 2026):</p>',
    '      <div class="cms-table-wrap">',
    '        <table class="cms-table">',
    '          <caption>CMS Care Compare datasets used on Senior Benefits Care Finder</caption>',
    '          <thead><tr><th>Dataset</th><th>CMS Dataset ID</th><th>Records Included</th><th>Release</th></tr></thead>',
    '          <tbody>',
    '            <tr><td>Nursing Home Provider Information</td><td><code>4pq5-n9py</code></td><td>14,671 in 50 states + DC (14,681 incl. territories)</td><td>Released Dec 2, 2026</td></tr>',
    '            <tr><td>Nursing Home Health Deficiencies &amp; Penalties</td><td><code>r5ix-sfxw</code>, <code>g6vv-u9sr</code></td><td>417,779 citations &amp; 12,209 fines in 50 states + DC (418,221 total)</td><td>Released Dec 2, 2026</td></tr>',
    '            <tr><td>Home Health Care Agencies</td><td><code>6jpm-sxkc</code></td><td>12,360 in 50 states + DC (12,409 incl. territories)</td><td>Released Dec 2, 2026</td></tr>',
    '            <tr><td>Hospice General Information</td><td><code>yc9t-dgbk</code></td><td>6,422 in 50 states + DC (6,470 incl. territories)</td><td>Released Dec 2, 2026</td></tr>',
    '            <tr><td>CAHPS Hospice Survey (State &amp; National)</td><td><code>a55e-5b88</code>, <code>7cv8-v37d</code></td><td>7 caregiver experience measures (Jan 2024&ndash;Dec 2025)</td><td>Released Dec 2, 2026</td></tr>',
    '          </tbody>',
    '        </table>',
    '      </div>',
    '      <h3>How We Handle Ratings, Metro Suburbs, and Assisted Living</h3>',
    '      <ul>',
    '        <li><strong>No modified ratings:</strong> Overall 1&ndash;5 star ratings, health inspection stars, staffing stars, quality stars, certified bed counts, citation counts, fine totals, CAHPS Hospice Survey scores, and abuse icons are published exactly as reported by CMS without weighting or commercial adjustment.</li>',
    '        <li><strong>Metro-area suburb transparency:</strong> Where a suburban city page has zero CMS-certified nursing homes inside city limits (for example, Palmdale, CA or Cary, NC), we display facilities in the surrounding CMS-defined metropolitan area and clearly label the table as metro-area coverage rather than in-city listings.</li>',
    '        <li><strong>Assisted living &amp; memory care:</strong> CMS does not license or rate assisted living facilities. On those pages we pair 2025 CareScout state/metro median pricing benchmarks with plain official state <code>.gov</code> licensing, inspection, and Long-Term Care Ombudsman links.</li>',
    '        <li><strong>State &amp; local offices:</strong> Official SNAP, Medicaid, SHIP, and Area Agency on Aging contacts are sourced from USDA FNS, Medicaid.gov, SHIP Technical Assistance Center, and the Administration for Community Living (ACL) Eldercare Locator.</li>',
    '      </ul>',
    '      <p>Every facility row links directly to its official <a href="https://www.medicare.gov/care-compare/" target="_blank" rel="noopener noreferrer">Medicare.gov Care Compare</a> profile. If you spot a closed facility, phone number change, or broken government link, please <a href="/contact/">report a correction</a>.</p>',
    '    </section>',
    '<!-- wave4-cms-methodology-end -->',
  ].join('\n');

  if (/<section class="content-section">\s*<h2>Limits<\/h2>/.test(html)) {
    html = html.replace(/(<section class="content-section">\s*<h2>Limits<\/h2>)/, (_, m1) => cmsSection + '\n\n' + m1);
  } else if (/<section class="cta-section">/.test(html)) {
    html = html.replace(/(<section class="cta-section">)/, (_, m1) => cmsSection + '\n\n' + m1);
  } else if (/<\/main>/.test(html)) {
    html = html.replace(/<\/main>/, () => cmsSection + '\n</main>');
  }

  fs.writeFileSync(fp, html);
}

updateSourcesMethodology();
console.log('[wave4/apply-wave4-site] Updated /sources-methodology/ with CMS Care Compare methodology.');

function linkStudies() {
  const block = [
    '<!-- wave4-studies-start -->',
    '    <section class="content-section" id="original-studies">',
    '      <h2>Original Data Studies</h2>',
    '      <ul>',
    '        <li><a href="/studies/2026-nursing-home-inspection-index/">2026 State-by-State Nursing Home Inspection &amp; Quality Index</a> &ndash; state rankings of CMS star ratings, inspection citations, and federal fines.</li>',
    '        <li><a href="/studies/2026-medicaid-snap-senior-gap-report/">2026 Senior Medicaid &amp; SNAP Benefits Gap Report</a> &ndash; 2026 Medicaid spousal protections, FY2027 SNAP rules, and official state offices.</li>',
    '      </ul>',
    '    </section>',
    '<!-- wave4-studies-end -->',
  ].join('\n');
  for (const rel of ['sources-methodology/index.html', 'providers/index.html']) {
    const fp = path.join(REPO_ROOT, rel);
    if (!fs.existsSync(fp)) continue;
    let h = fs.readFileSync(fp, 'utf8');
    h = h.replace(/<!-- wave4-studies-start -->[\s\S]*?<!-- wave4-studies-end -->\s*/g, '');
    if (h.includes('<!-- wave4-cms-methodology-end -->')) {
      h = h.replace('<!-- wave4-cms-methodology-end -->', () => '<!-- wave4-cms-methodology-end -->\n' + block);
    } else if (h.includes('<!-- wave4-hub-note-end -->')) {
      h = h.replace('<!-- wave4-hub-note-end -->', () => '<!-- wave4-hub-note-end -->\n' + block);
    } else if (h.includes('</main>')) {
      h = h.replace('</main>', () => block + '\n</main>');
    }
    fs.writeFileSync(fp, h);
  }
  const sp = path.join(REPO_ROOT, 'sitemap-trust.xml');
  if (fs.existsSync(sp)) {
    let sm = fs.readFileSync(sp, 'utf8');
    for (const u of ['/care-matching/', '/studies/2026-nursing-home-inspection-index/', '/studies/2026-medicaid-snap-senior-gap-report/']) {
      if (!sm.includes('<loc>https://seniorbenefitscarefinder.com' + u + '</loc>')) {
        sm = sm.replace('</urlset>', () => '  <url><loc>https://seniorbenefitscarefinder.com' + u + '</loc><lastmod>2026-12-24</lastmod></url>\n</urlset>');
      }
    }
    fs.writeFileSync(sp, sm);
  }
  const spp = path.join(REPO_ROOT, 'sitemap-providers.xml');
  if (fs.existsSync(spp)) {
    let sm = fs.readFileSync(spp, 'utf8');
    const cats = [
      'nursing-homes', 'home-health-agencies', 'hospice-providers',
      'assisted-living-facilities', 'memory-care-facilities',
      'rehabilitation-centers', 'adult-day-care',
    ];
    for (const cat of cats) {
      const u = '/providers/' + cat + '/district-of-columbia/';
      if (fs.existsSync(path.join(REPO_ROOT, 'providers', cat, 'district-of-columbia', 'index.html'))) {
        if (!sm.includes('<loc>https://seniorbenefitscarefinder.com' + u + '</loc>')) {
          sm = sm.replace('</urlset>', () => '  <url><loc>https://seniorbenefitscarefinder.com' + u + '</loc><lastmod>2026-12-24</lastmod></url>\n</urlset>');
        }
      }
    }
    fs.writeFileSync(spp, sm);
  }
}
linkStudies();
console.log('[wave4/apply-wave4-site] Linked original data studies from /sources-methodology/, /providers/, sitemap-trust.xml, and DC pages in sitemap-providers.xml.');

// Ensure FAQ section on /providers/index.html sits strictly LAST inside <main>
(function moveProvidersFaqLast() {
  const fp = path.join(REPO_ROOT, 'providers', 'index.html');
  if (!fs.existsSync(fp)) return;
  let h = fs.readFileSync(fp, 'utf8');
  h = h.replace(/"dateModified"\s*:\s*"[^"]+"/g, '"dateModified": "2026-12-24"');
  const faqRe = /<section class="content-section"[^>]*>\s*<h2>Frequently Asked Questions<\/h2>[\s\S]*?<\/section>/;
  const m = h.match(faqRe);
  if (m && /<\/main>/.test(h)) {
    h = h.replace(faqRe, '');
    h = h.replace(/<\/main>/, () => '\n    ' + m[0] + '\n  </main>');
    fs.writeFileSync(fp, h);
  }
})();

// Keep /care-matching/ schema dateModified current (static page, not regenerated)
(function careMatchingDate() {
  const fp = path.join(REPO_ROOT, 'care-matching', 'index.html');
  if (!fs.existsSync(fp)) return;
  const h = fs.readFileSync(fp, 'utf8');
  const n = h.replace(/"dateModified"\s*:\s*"[^"]+"/g, () => '"dateModified": "2026-12-24"');
  if (n !== h) fs.writeFileSync(fp, n);
})();
