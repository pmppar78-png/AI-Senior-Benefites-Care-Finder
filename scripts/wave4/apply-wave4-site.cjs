'use strict';
const fs = require('fs');
const path = require('path');

const REPO_ROOT = path.resolve(__dirname, '..', '..');

function updateSourcesMethodology() {
  const fp = path.join(REPO_ROOT, 'sources-methodology', 'index.html');
  if (!fs.existsSync(fp)) return;
  let html = fs.readFileSync(fp, 'utf8');
  html = html.replace(/<!-- wave4-cms-methodology-start -->[\s\S]*?<!-- wave4-cms-methodology-end -->\s*/g, '');

  const cmsSection = `<!-- wave4-cms-methodology-start -->
    <section class="content-section" id="cms-care-compare">
      <h2>CMS Care Compare Data Methodology (Dec 2, 2026 Release)</h2>
      <p>Our <a href="/providers/" style="color:var(--accent);">Senior Care Provider Directory</a> publishes facility-level tables extracted directly from official Centers for Medicare &amp; Medicaid Services (CMS) Care Compare public datasets:</p>
      <div class="cms-table-wrap">
        <table class="cms-table">
          <caption>CMS Care Compare datasets used on Senior Benefits Care Finder</caption>
          <thead><tr><th>Dataset</th><th>CMS Dataset ID</th><th>Records Included</th><th>Release / Processing Date</th></tr></thead>
          <tbody>
            <tr><td>Nursing Home Provider Information</td><td><code>4pq5-n9py</code></td><td>14,681 total (14,671 in 50 states + DC)</td><td>Released Dec 2, 2026 (processed Nov 1, 2026)</td></tr>
            <tr><td>Nursing Home Health Deficiencies &amp; Penalties</td><td><code>r5ix-sfxw</code>, <code>g6vv-u9sr</code>, <code>tbry-pc2d</code></td><td>418,221 citation rows; 14,540 penalty rows</td><td>Released Dec 2, 2026</td></tr>
            <tr><td>Home Health Care Agencies</td><td><code>6jpm-sxkc</code></td><td>12,409 total (12,360 in 50 states + DC)</td><td>Released Dec 2, 2026</td></tr>
            <tr><td>Hospice General Information</td><td><code>yc9t-dji3</code></td><td>6,470 total (6,422 in 50 states + DC)</td><td>Released Dec 2, 2026</td></tr>
          </tbody>
        </table>
      </div>
      <ul>
        <li><strong>City &amp; Metro Mapping:</strong> City directory pages list facilities whose CMS street city matches that city. On the 5 suburban city pages where CMS lists 0 nursing homes inside city limits (Palmdale, CA; Rancho Cucamonga, CA; Santa Clarita, CA; Coral Springs, FL; and Miramar, FL), we map facilities by official OMB Core-Based Statistical Area (CBSA) code and label the table explicitly as <strong>metro-area</strong> facilities rather than in-city facilities.</li>
        <li><strong>What CMS Does Not Publish:</strong> CMS Care Compare does <em>not</em> publish private-pay monthly room prices, real-time Medicaid bed openings, or national registries for state-licensed assisted living, memory care, or adult day care facilities. We never invent facilities or unlisted prices.</li>
        <li><strong>Updates &amp; Corrections:</strong> CMS refreshes nursing home files monthly. Every facility table displays its <em>Data as of</em> date and links each provider directly to its live Medicare.gov Care Compare record. To report an outdated detail or correction, email <a href="mailto:contact@seniorbenefitscarefinder.com" style="color:var(--accent);">contact@seniorbenefitscarefinder.com</a> or use our <a href="/contact/" style="color:var(--accent);">Contact page</a>.</li>
      </ul>
    </section>
<!-- wave4-cms-methodology-end -->`;

  if (/<section class="content-section">\s*<h2>Limits<\/h2>/.test(html)) {
    html = html.replace(/(<section class="content-section">\s*<h2>Limits<\/h2>)/, `${cmsSection}\n\n$1`);
  } else {
    html = html.replace(/(<section class="cta-section">)/, `${cmsSection}\n\n$1`);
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
    if (h.includes('<!-- wave4-cms-methodology-end -->')) h = h.replace('<!-- wave4-cms-methodology-end -->', '<!-- wave4-cms-methodology-end -->\n' + block);
    else if (h.includes('<!-- wave4-hub-note-end -->')) h = h.replace('<!-- wave4-hub-note-end -->', '<!-- wave4-hub-note-end -->\n' + block);
    else h = h.replace(/<footer class="site-footer">/, block + '\n<footer class="site-footer">');
    fs.writeFileSync(fp, h);
  }
  const sp = path.join(REPO_ROOT, 'sitemap-trust.xml');
  if (fs.existsSync(sp)) {
    let sm = fs.readFileSync(sp, 'utf8');
    for (const u of ['/care-matching/', '/studies/2026-nursing-home-inspection-index/', '/studies/2026-medicaid-snap-senior-gap-report/']) {
      if (!sm.includes('<loc>https://seniorbenefitscarefinder.com' + u + '</loc>')) {
        sm = sm.replace('</urlset>', '  <url><loc>https://seniorbenefitscarefinder.com' + u + '</loc><lastmod>2026-12-24</lastmod></url>\n</urlset>');
      }
    }
    fs.writeFileSync(sp, sm);
  }
}
linkStudies();
console.log('[wave4/apply-wave4-site] Linked original data studies from /sources-methodology/, /providers/, and sitemap-trust.xml.');
