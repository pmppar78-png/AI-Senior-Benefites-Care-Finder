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

// ===== HONEST BOT re-audit fixes (Dec 24, 2026) =====
(function honestReauditPass() {
  const CATS = {
    'nursing-homes': 'nursing home',
    'home-health-agencies': 'home health agency',
    'hospice-providers': 'hospice',
    'assisted-living-facilities': 'assisted living facility',
    'memory-care-facilities': 'memory care facility',
    'rehabilitation-centers': 'rehabilitation center',
    'adult-day-care': 'adult day care',
  };
  function walkHtml(dir, out) {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (e.name === 'node_modules' || e.name.startsWith('.')) continue;
      const fp = path.join(dir, e.name);
      if (e.isDirectory()) walkHtml(fp, out);
      else if (e.isFile() && e.name.endsWith('.html')) out.push(fp);
    }
    return out;
  }
  let phFixed = 0;
  for (const fp of walkHtml(REPO_ROOT, [])) {
    let h = fs.readFileSync(fp, 'utf8');
    if (!/\[facility type\]/i.test(h)) continue;
    const rel = path.relative(REPO_ROOT, fp).split(path.sep);
    const label = (rel[0] === 'providers' && CATS[rel[1]]) ? CATS[rel[1]] : 'licensed care facility';
    h = h.replace(/\[facility type\]/gi, () => label);
    fs.writeFileSync(fp, h);
    phFixed++;
  }
  let dates = 0;
  const targets = walkHtml(path.join(REPO_ROOT, 'providers'), []);
  const smp = path.join(REPO_ROOT, 'sources-methodology', 'index.html');
  if (fs.existsSync(smp)) targets.push(smp);
  for (const fp of targets) {
    const h = fs.readFileSync(fp, 'utf8');
    let n = h.replace(/"dateModified"\s*:\s*"(?:2026-05-09|2026-11-15|May 9, 2026|November 15, 2026)"/g, () => '"dateModified": "2026-12-24"');
    n = n.replace(/<time datetime="2026-(?:05-09|11-15)">(?:May 9|November 15), 2026<\/time>/g, () => '<time datetime="2026-12-24">December 24, 2026</time>');
    n = n.replace(/Updated:?\s*(?:May 9|November 15), 2026/g, (m) => m.includes(':') ? 'Updated: December 24, 2026' : 'Updated December 24, 2026');
    if (n !== h) { fs.writeFileSync(fp, n); dates++; }
  }
  let caps = 0, capId = 0;
  for (const fp of walkHtml(REPO_ROOT, [])) {
    const h = fs.readFileSync(fp, 'utf8');
    if (!/<caption/i.test(h)) continue;
    capId = 0;
    const parts = h.split(/(<script\b[\s\S]*?<\/script>)/gi);
    const n2 = parts.map((seg) => /^<script\b/i.test(seg) ? seg : seg.replace(/(<div[^>]*class="[^"]*(?:cms-table-wrap|data-table-wrap)[^"]*"[^>]*>\s*)?<table([^>]*class="[^"]*(?:cms-table|data-table)[^"]*"[^>]*)>\s*<caption([^>]*)>([\s\S]*?)<\/caption>/gi,
      (m, wrap, tattrs, cattrs, inner) => {
        capId++;
        const id = 'cms-tbl-title-' + path.relative(REPO_ROOT, fp).replace(/[^a-z0-9]+/gi, '-').replace(/-index-html$/, '') + '-' + capId;
        const title = '<div class="cms-table-title" id="' + id + '">' + inner.trim() + '</div>';
        const table = '<table' + tattrs.replace(/\saria-labelledby="[^"]*"/, '') + ' aria-labelledby="' + id + '">';
        return title + (wrap || '') + table;
      })).join('');
    if (n2 !== h) { fs.writeFileSync(fp, n2); caps++; }
  }
  const NON_DIR = new Set(['assisted-living-facilities', 'memory-care-facilities', 'rehabilitation-centers', 'adult-day-care']);
  const CMS_DIR = new Set(['nursing-homes', 'home-health-agencies', 'hospice-providers']);
  const GSC_PROTECTED = new Set(JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'engines', 'data', 'gsc-protected-paths.json'), 'utf8')).map((u) => (u.endsWith('/') ? u : u + '/')));
  const protectedProviderUrls = new Set();
  let gscKept = 0;
  const noindexUrls = new Set();
  let niCount = 0;
  const provRoot = path.join(REPO_ROOT, 'providers');
  for (const fp of walkHtml(provRoot, [])) {
    const rel = path.relative(provRoot, fp).split(path.sep);
    if (rel.length !== 4 || rel[3] !== 'index.html') continue;
    const cat = rel[0];
    let h = fs.readFileSync(fp, 'utf8');
    const urlPath = '/providers/' + rel[0] + '/' + rel[1] + '/' + rel[2] + '/';
    let makeNoindex = NON_DIR.has(cat);
    if (CMS_DIR.has(cat)) {
      const links = new Set((h.match(/care-compare\/details\/[^"\s]+/g) || []));
      makeNoindex = links.size === 0;
    }
    if (GSC_PROTECTED.has(urlPath)) {
      // Never noindex a Search Console protected URL; restore index if a previous pass noindexed it
      if (/<meta\s+name=["']robots["'][^>]*noindex[^>]*>/i.test(h)) {
        h = h.replace(/<meta\s+name=["']robots["'][^>]*>/i, '<meta name="robots" content="index, follow" />');
        fs.writeFileSync(fp, h);
      }
      if (makeNoindex) gscKept++;
      protectedProviderUrls.add('https://seniorbenefitscarefinder.com' + urlPath);
      continue;
    }
    if (!makeNoindex) continue;
    if (/<meta\s+name=["']robots["'][^>]*>/i.test(h)) {
      h = h.replace(/<meta\s+name=["']robots["'][^>]*>/i, '<meta name="robots" content="noindex, follow" />');
    } else {
      h = h.replace(/<\/head>/i, () => '  <meta name="robots" content="noindex, follow" />\n</head>');
    }
    fs.writeFileSync(fp, h);
    noindexUrls.add('https://seniorbenefitscarefinder.com/providers/' + rel[0] + '/' + rel[1] + '/' + rel[2] + '/');
    niCount++;
  }
  let pruned = 0;
  for (const f of fs.readdirSync(REPO_ROOT)) {
    if (!/^sitemap.*\.xml$/.test(f)) continue;
    const sp = path.join(REPO_ROOT, f);
    const x = fs.readFileSync(sp, 'utf8');
    const y = x.replace(/[ \t]*<url>\s*<loc>([^<]+)<\/loc>[\s\S]*?<\/url>\n?/g, (m, loc) => {
      if (noindexUrls.has(loc.trim())) { pruned++; return ''; }
      return m;
    });
    if (y !== x) fs.writeFileSync(sp, y);
  }
  const spp = path.join(REPO_ROOT, 'sitemap-providers.xml');
  if (fs.existsSync(spp)) {
    let sm = fs.readFileSync(spp, 'utf8');
    let added = 0;
    for (const u of [...protectedProviderUrls].sort()) {
      if (noindexUrls.has(u)) continue;
      if (!sm.includes('<loc>' + u + '</loc>')) {
        sm = sm.replace('</urlset>', () => '  <url><loc>' + u + '</loc><lastmod>2026-12-24</lastmod></url>\n</urlset>');
        added++;
      }
    }
    fs.writeFileSync(spp, sm);
    console.log('[wave4/honest-reaudit] GSC-protected provider city pages kept indexable: ' + gscKept + '; re-added to sitemap-providers.xml: ' + added);
  }
  console.log('[wave4/honest-reaudit] placeholders fixed on ' + phFixed + ' files; date fixes ' + dates + '; caption files ' + caps + '; noindexed non-directory city pages ' + niCount + '; sitemap entries pruned ' + pruned);
})();

(function categoryIndexGuides() {
  const CAT_GUIDES = {
    'nursing-homes': [
      ['How to Use the Nursing Home Directory', [
        'Start with the state you are considering, then open the city page if you already know where your parent or spouse wants to live. Each directory row comes from the CMS Care Compare nursing home data released December 2, 2026, and shows the overall star rating alongside the separate health inspection, staffing, and quality ratings. A single overall star can hide a weak inspection record, so compare the three parts before you rule a home in or out.',
        'Look closely at the inspection column. It counts deficiencies found during state surveys and complaint investigations, and it lists federal fines. One isolated problem is common; repeated serious citations, especially for abuse, neglect, or infection control, deserve direct questions. Staffing hours per resident per day, including registered nurse hours, tell you how much hands-on care residents actually receive.',
      ]],
      ['Paying for a Nursing Home Stay', [
        'Medicare Part A can pay for a short skilled nursing stay after a qualifying inpatient hospital stay, but it does not pay for long-term custodial care. Long stays are usually paid by Medicaid for people who meet their state\'s income and asset rules, by long-term care insurance, or privately. Ask each home which payment sources it accepts and what happens if a resident later switches from private pay to Medicaid.',
      ]],
      ['Questions Worth Asking on a Tour', [
        'Ask how many residents each nursing assistant cares for on evenings and weekends, how often the same staff members work with each resident, and how the home handles falls and pressure injuries. Request the most recent state inspection report, which the home must make available. Your state Long-Term Care Ombudsman can share complaint history and help resolve problems after move-in. The state pages linked above list ombudsman and licensing contacts.',
      ]],
    ],
    'home-health-agencies': [
      ['Who Qualifies for Medicare Home Health', [
        'Medicare covers home health care when a doctor certifies that the patient is homebound and needs skilled nursing, physical therapy, speech-language pathology, or continued occupational therapy. The care must be part of a plan of care that the doctor reviews regularly. When those conditions are met, Medicare beneficiaries generally pay nothing for covered home health visits, though a 20% coinsurance can apply to durable medical equipment.',
        'Home health is different from non-medical home care. Aides who help only with bathing, dressing, or housekeeping, without a skilled need, are usually paid privately or through Medicaid home and community-based programs.',
      ]],
      ['Comparing Agencies in Your Area', [
        'City pages list Medicare-certified agencies with their CMS quality of patient care star rating and patient survey results. The quality rating reflects outcomes such as improvement in walking, managing medications, and avoiding hospital readmissions. The survey score reflects how patients and caregivers rated communication and responsiveness. An agency that scores well on both is a stronger starting point than one that scores well on only one.',
      ]],
      ['Before You Choose an Agency', [
        'Confirm the agency is Medicare-certified, ask how quickly it can start visits after a hospital discharge, and ask who to call after hours. Find out whether the same nurses and therapists will visit each time, and ask for the written plan of care. If a hospital discharge planner recommends an agency, you still have the right to choose any Medicare-certified agency that serves your area.',
      ]],
    ],
    'hospice-providers': [
      ['When Hospice Is an Option', [
        'The Medicare hospice benefit is for people with a terminal illness whose doctor certifies a life expectancy of six months or less if the illness runs its normal course. The focus shifts from curing the illness to comfort, symptom relief, and support for the family. Choosing hospice does not mean giving up all care; it means care is organized around comfort, and a patient can leave hospice and return to curative treatment later.',
        'Hospice can be provided at home, in a nursing home, in an assisted living residence, or in a hospice facility. The hospice team usually includes nurses, aides, social workers, chaplains, and volunteers, with a doctor overseeing the plan.',
      ]],
      ['Reading Hospice Quality Scores', [
        'State hospice pages include results from the CMS CAHPS Hospice Survey, which asks family caregivers about their experience after the patient\'s death. The measures cover communication, getting timely help, treating the patient with respect, emotional and spiritual support, and managing pain and symptoms. Compare a provider\'s scores with the national and state averages shown in the table rather than reading a single number alone.',
      ]],
      ['Questions for a Hospice Provider', [
        'Ask how quickly a nurse can come to the home in a crisis, including nights and weekends, and whether the provider offers inpatient respite care so family caregivers can rest. Ask which medications, supplies, and equipment are included, and whether the provider serves your specific town or facility. Your doctor, hospital discharge planner, or state hospice association can help you compare options.',
      ]],
    ],
    'assisted-living-facilities': [
      ['What Assisted Living Usually Includes', [
        'Assisted living is for older adults who need help with daily activities such as bathing, dressing, medication reminders, and meals, but who do not need the round-the-clock skilled nursing care of a nursing home. Unlike nursing homes, assisted living is licensed by each state rather than certified by Medicare, so the rules, staffing expectations, and inspection practices differ from state to state.',
        'Medicare does not pay for room and board in assisted living. Many residents pay privately, some use long-term care insurance, and many states offer Medicaid home and community-based waivers that can help cover care services for eligible residents.',
      ]],
      ['Checking a State License and Inspection History', [
        'Each state page links to the official state licensing agency, where you can look up a residence\'s license status and inspection reports, and to the state Long-Term Care Ombudsman, who advocates for residents. Ask the residence for its most recent inspection results and any enforcement actions. A pattern of repeat violations about medication management or staffing is a warning sign worth raising.',
      ]],
      ['Understanding Assisted Living Costs', [
        'State and metro pages show CareScout 2025 median monthly and annual costs for assisted living. Many residences charge a base rent plus added fees for higher levels of care, so ask for a written fee schedule, how care levels are assessed, and how often rates increase. Compare what is included, such as meals, housekeeping, transportation, and activities, before comparing prices.',
      ]],
    ],
    'memory-care-facilities': [
      ['How Memory Care Differs from Assisted Living', [
        'Memory care is specialized care for people living with Alzheimer\'s disease or another dementia. It is often offered in a separate wing or a stand-alone residence, with staff trained in dementia care, structured daily routines, and secured areas designed to reduce the risk of wandering. Some states license memory care separately, while others regulate it as a type of assisted living.',
        'Because CMS does not publish a national directory of memory care residences, our state pages point you to the official state licensing agency and inspection lookup, plus the state Long-Term Care Ombudsman who can help with complaints.',
      ]],
      ['Signs It May Be Time for Memory Care', [
        'Families often start looking after wandering, falls, missed medications, unsafe cooking, or caregiver exhaustion. A doctor\'s assessment can help clarify how much supervision is needed. Visiting at different times of day shows how staff respond to residents who become anxious or confused in the late afternoon.',
      ]],
      ['Costs and Payment Options for Memory Care', [
        'Memory care usually costs more than standard assisted living because of higher staffing. State pages show CareScout 2025 median costs for comparison. Ask whether the quoted price includes dementia care or adds fees as needs increase. Medicaid waivers, veterans benefits such as Aid and Attendance for eligible veterans and surviving spouses, and long-term care insurance may help with costs.',
      ]],
    ],
    'rehabilitation-centers': [
      ['Inpatient Rehab After a Hospital Stay', [
        'Rehabilitation after a stroke, joint replacement, fracture, or serious illness may happen in a skilled nursing facility, an inpatient rehabilitation facility, or at home with home health therapy. Inpatient rehab facilities provide intensive therapy, often several hours a day, while skilled nursing facilities provide therapy at a lower intensity along with nursing care.',
        'Many rehab pages on this site draw on CMS nursing home data, because a large share of short-term rehab for Medicare patients takes place in skilled nursing facilities. Where CMS reports it, you can see short-stay quality measures and staffing.',
      ]],
      ['Medicare Coverage for Skilled Nursing Rehab', [
        'Medicare Part A covers skilled nursing facility care after a qualifying inpatient hospital stay when skilled care is needed daily. In 2026, days 1 through 20 are covered in full after the Part A deductible, and days 21 through 100 require a daily coinsurance. Coverage depends on continued medical need, not on a fixed number of days.',
      ]],
      ['Choosing a Rehab Setting', [
        'Ask the hospital discharge planner which settings fit the patient\'s needs, then compare nearby options on therapy staffing, discharge-to-community results, and inspection history. Ask how many therapy days per week are planned, whether family caregivers are trained for the return home, and how progress is shared with the family.',
      ]],
    ],
    'adult-day-care': [
      ['What Adult Day Centers Provide', [
        'Adult day centers offer supervised daytime programs for older adults who need help or companionship during the day while family caregivers work or rest. Programs typically include meals, activities, social interaction, and health monitoring. Adult day health centers add nursing services, therapy, or medication management.',
        'Adult day services are regulated by states, and licensing rules vary. Your local Area Agency on Aging can tell you which centers operate nearby and whether any public funding is available.',
      ]],
      ['Who Benefits from Adult Day Care', [
        'Adult day programs can help people with dementia stay engaged and give caregivers reliable breaks. They can also help older adults who live alone and are becoming isolated. Ask whether a center has staff trained to support people with memory loss, and whether it can manage specific medical needs.',
      ]],
      ['Paying for Adult Day Services', [
        'Many families pay privately. Medicaid home and community-based waivers cover adult day services in many states for eligible people, some centers use sliding-scale fees, and eligible veterans may receive adult day health care through VA programs. Ask each center about transportation, hours, and whether meals are included.',
      ]],
    ],
  };
  let guides = 0;
  for (const [slug, sections] of Object.entries(CAT_GUIDES)) {
    const fp = path.join(REPO_ROOT, 'providers', slug, 'index.html');
    if (!fs.existsSync(fp)) continue;
    let h = fs.readFileSync(fp, 'utf8');
    h = h.replace(/<!-- wave4-cat-guide-start -->[\s\S]*?<!-- wave4-cat-guide-end -->\s*/g, '');
    const block = '<!-- wave4-cat-guide-start -->\n' + sections.map(([hd, ps]) =>
      '      <h3>' + hd + '</h3>\n' + ps.map((t) => '      <p>' + t + '</p>').join('\n')).join('\n') + '\n<!-- wave4-cat-guide-end -->\n\n      ';
    if (h.includes('<h3>Frequently Asked Questions</h3>')) {
      h = h.replace('<h3>Frequently Asked Questions</h3>', () => block + '<h3>Frequently Asked Questions</h3>');
      fs.writeFileSync(fp, h);
      guides++;
    }
  }
  console.log('[wave4/honest-reaudit] category index guides added: ' + guides);
})();

// ===== Sitewide polish: title fixes (Dec 24, 2026) =====
(function sitewideTitleFixes() {
  const SPECIAL = {
    '/medicaid/eligibility/illinois/aurora-il/': 'Illinois Medicaid (HFS) Eligibility in Aurora, IL (2026)',
    '/medicaid/eligibility/illinois/joliet/': 'Illinois Medicaid (HFS) Eligibility in Joliet, IL (2026)',
    '/medicaid/eligibility/oregon/eugene/': 'Oregon Health Plan (OHP) Medicaid in Eugene, OR (2026)',
  };
  function walk(dir, out) {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (e.name === 'node_modules' || e.name.startsWith('.')) continue;
      const fp = path.join(dir, e.name);
      if (e.isDirectory()) walk(fp, out);
      else if (e.isFile() && e.name.endsWith('.html')) out.push(fp);
    }
    return out;
  }
  const decode = (s) => s.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');
  const encode = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  function shorten(t) {
    if (SPECIAL_TEXT[t]) return SPECIAL_TEXT[t];
    const m = t.match(/^(.*?)\s[–—]\s.*$/);
    if (m && m[1].length <= 70 && m[1].length >= 25) return m[1];
    const c = t.match(/^(.*?):\s.*$/);
    if (c && c[1].length <= 70 && c[1].length >= 25) return c[1];
    let x = t.replace(/^How to Find /, '').replace(/ \(2026 Guide\)$/, ' (2026)');
    x = x.replace(/\s*\((Chronic Obstructive Pulmonary Disease)\)/, '');
    if (x.length > 70) x = x.replace(/\s*[–—]\s*.*$/, '');
    return x;
  }
  const SPECIAL_TEXT = {
    'Benefits for Seniors with COPD (Chronic Obstructive Pulmonary Disease) (2026) — Financial Help & Programs': 'Benefits for Seniors with COPD (2026): Financial Help & Programs',
    '2027 Senior Benefits, SNAP & Medicaid Application Binder ($24 Printable PDF)': '2027 Senior Benefits, SNAP & Medicaid Application Binder ($24 PDF)',
    'Delaware Rx Help 2026: Delaware Prescription Assistance Program (DPAP) + Extra Help': 'Delaware Rx Help 2026: DPAP & Extra Help for Seniors',
    'Maine Rx Help 2026: Low Cost Drugs for the Elderly or Disabled (DEL) + Extra Help': 'Maine Rx Help 2026: DEL Program & Extra Help for Seniors',
    'Maryland Rx Help 2026: Senior Prescription Drug Assistance Program (SPDAP) + Extra Help': 'Maryland Rx Help 2026: SPDAP & Extra Help for Seniors',
    'New York Rx Help 2026: EPIC (Elderly Pharmaceutical Insurance Coverage) + Extra Help': 'New York Rx Help 2026: EPIC Program & Extra Help for Seniors',
  };
  let changed = 0;
  for (const fp of walk(REPO_ROOT, [])) {
    let h = fs.readFileSync(fp, 'utf8');
    if (/<meta\s+name=["']robots["'][^>]*noindex/i.test(h)) continue;
    const tm = h.match(/<title>([\s\S]*?)<\/title>/i);
    if (!tm) continue;
    const urlPath = '/' + path.relative(REPO_ROOT, fp).split(path.sep).join('/').replace(/index\.html$/, '');
    const cur = decode(tm[1].trim());
    let next = SPECIAL[urlPath] || cur;
    if (!SPECIAL[urlPath] && cur.length > 70) next = shorten(cur);
    if (next === cur) {
      // keep social titles in sync when <title> itself is fine
      const ogM = h.match(/<meta\s+property="og:title"\s+content="([^"]*)"/i) || h.match(/<meta\s+property='og:title'\s+content='([^']*)'/i);
      const twM = h.match(/<meta\s+name="twitter:title"\s+content="([^"]*)"/i) || h.match(/<meta\s+name='twitter:title'\s+content='([^']*)'/i);
      const off = [ogM, twM].some((x) => x && decode(x[1].trim()) !== cur);
      if (!off) continue;
    }
    const enc = encode(next);
    h = h.replace(/<title>[\s\S]*?<\/title>/i, () => '<title>' + enc + '</title>');
    h = h.replace(/(<meta\s+property="og:title"\s+content=")[^"]*(")/i, (_, a, b) => a + enc + b);
    h = h.replace(/(<meta\s+property='og:title'\s+content=')[^']*(')/i, (_, a, b) => a + enc + b);
    h = h.replace(/(<meta\s+name="twitter:title"\s+content=")[^"]*(")/i, (_, a, b) => a + enc + b);
    h = h.replace(/(<meta\s+name='twitter:title'\s+content=')[^']*(')/i, (_, a, b) => a + enc + b);
    fs.writeFileSync(fp, h);
    changed++;
  }
  console.log('[sitewide-polish] titles updated: ' + changed);
})();

// ===== Sitewide polish: monetization placements (Dec 24, 2026) =====
(function sitewideMonetization() {
  function walk(dir, out) {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (e.name === 'node_modules' || e.name.startsWith('.')) continue;
      const fp = path.join(dir, e.name);
      if (e.isDirectory()) walk(fp, out);
      else if (e.isFile() && e.name.endsWith('.html')) out.push(fp);
    }
    return out;
  }
  const BINDER = '<!-- sitewide-binder-cta-start -->\n    <aside class="binder-callout sitewide-binder-cta" aria-label="Printable senior benefits application binder"><h3>Keep Your Benefit Applications Organized in One Folder</h3><p>Our <strong>2027 Senior Benefits, SNAP &amp; Medicaid Application Binder ($24 printable PDF)</strong> includes income and asset checklists, a SNAP medical deduction worksheet, caseworker call logs, and a Fair Hearing appeal letter template.</p><a class="binder-cta" href="/senior-benefits-binder/">Preview the 17-Page 2027 Application Binder &rarr;</a></aside>\n<!-- sitewide-binder-cta-end -->\n';
  const CARE = '<!-- sitewide-care-matching-start -->\n    <p class="sitewide-care-matching" style="margin:1rem 0;"><a href="/care-matching/">Compare free official care-matching options &rarr;</a></p>\n<!-- sitewide-care-matching-end -->\n';
  let aff = 0, binder = 0, care = 0;
  for (const fp of walk(REPO_ROOT, [])) {
    let h = fs.readFileSync(fp, 'utf8');
    const urlPath = '/' + path.relative(REPO_ROOT, fp).split(path.sep).join('/').replace(/index\.html$/, '');
    const orig = h;
      h = h.replace(/Agency on Aging Area 4/g, 'Area 4 Agency on Aging');
    const noMain = !/<\/main>/i.test(h);
    if (noMain) continue;
    // affiliates.js
    const wantAff = urlPath.startsWith('/low-income-programs/snap/') ||
      urlPath.startsWith('/assisted-living/') ||
      /^\/providers\/[^/]+\/$/.test(urlPath) ||
      urlPath.startsWith('/studies/') ||
      urlPath.startsWith('/tools/') ||
      urlPath.startsWith('/disability-benefits/') ||
      urlPath.startsWith('/medicare/') ||
      urlPath.startsWith('/prescription-assistance/');
    if (wantAff && !/src=["']\/affiliates\.js["']/.test(h) && /<\/body>/i.test(h)) {
      h = h.replace(/<\/body>/i, () => '<script src="/affiliates.js" defer><\/script>\n</body>');
      aff++;
    }
    // binder CTA
    const wantBinder = urlPath === '/' ||
      urlPath.startsWith('/providers/') ||
      urlPath.startsWith('/medicaid/') ||
      urlPath.startsWith('/medicare/') ||
      urlPath.startsWith('/veterans-benefits/') ||
      urlPath.startsWith('/assisted-living/cost/') ||
      urlPath.startsWith('/studies/');
    h = h.replace(/<!-- sitewide-binder-cta-start -->[\s\S]*?<!-- sitewide-binder-cta-end -->\n?/g, '');
    if (wantBinder && !h.includes('binder-callout')) {
      h = h.replace(/<\/main>/i, () => BINDER + '  </main>');
      binder++;
    }
    // care-matching links
    const isCatIdx = /^\/providers\/[^/]+\/$/.test(urlPath);
    const wantCare = urlPath === '/providers/' || isCatIdx || urlPath.startsWith('/assisted-living/') || urlPath.startsWith('/tools/');
    h = h.replace(/<!-- sitewide-care-matching-start -->[\s\S]*?<!-- sitewide-care-matching-end -->\n?/g, '');
    if (wantCare && !h.includes('href="/care-matching/"')) {
      h = h.replace(/<\/main>/i, () => CARE + '  </main>');
      care++;
    }
    if (h !== orig) fs.writeFileSync(fp, h);
  }
  console.log('[sitewide-polish] affiliates.js added: ' + aff + '; binder CTAs added: ' + binder + '; care-matching links added: ' + care);
})();

// ===== Sitewide polish: stale "Updated" dates on every built page (Dec 24, 2026) =====
(function sitewideDateRefresh() {
  let n = 0;
  function walkAll(dir, out) {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (e.name === 'node_modules' || e.name.startsWith('.')) continue;
      const fp = path.join(dir, e.name);
      if (e.isDirectory()) walkAll(fp, out);
      else if (e.isFile() && e.name.endsWith('.html')) out.push(fp);
    }
    return out;
  }
  for (const fp of walkAll(REPO_ROOT, [])) {
    const h = fs.readFileSync(fp, 'utf8');
    let x = h.replace(/"dateModified"\s*:\s*"(?:2026-05-09|2026-11-15|May 9, 2026|November 15, 2026)"/g, () => '"dateModified": "2026-12-24"');
    x = x.replace(/<time datetime="2026-(?:05-09|11-15)">(?:May 9|November 15), 2026<\/time>/g, () => '<time datetime="2026-12-24">December 24, 2026</time>');
    x = x.replace(/Updated:?\s*(?:May 9|November 15), 2026/g, (m) => m.includes(':') ? 'Updated: December 24, 2026' : 'Updated December 24, 2026');
    if (x !== h) { fs.writeFileSync(fp, x); n++; }
  }
  console.log('[sitewide-polish] stale dates refreshed sitewide: ' + n);
})();


// ===== Protect GSC-protected VA redirect targets (/veterans-benefits/health-care/*) =====
(function protectVaRedirectTargets() {
  const targets = [
    '/veterans-benefits/health-care/florida/miami/',
    '/veterans-benefits/health-care/maryland/baltimore/',
    '/veterans-benefits/health-care/tennessee/chattanooga/',
  ];
  let restored = 0;
  let smAdded = 0;
  const smPath = path.join(REPO_ROOT, 'sitemap-veterans.xml');
  let sm = fs.existsSync(smPath) ? fs.readFileSync(smPath, 'utf8') : null;
  for (const urlPath of targets) {
    const fp = path.join(REPO_ROOT, urlPath.replace(/^\//, ''), 'index.html');
    if (!fs.existsSync(fp)) continue;
    let h = fs.readFileSync(fp, 'utf8');
    if (/<meta\s+name=["']robots["'][^>]*noindex/i.test(h)) {
      h = h.replace(/<meta\s+name=["']robots["'][^>]*>/i, () => '<meta name="robots" content="index, follow" />');
      fs.writeFileSync(fp, h);
      restored++;
    } else if (!/<meta\s+name=["']robots["']/i.test(h)) {
      h = h.replace(/<\/head>/i, () => '  <meta name="robots" content="index, follow" />\n</head>');
      fs.writeFileSync(fp, h);
      restored++;
    }
    const fullUrl = 'https://seniorbenefitscarefinder.com' + urlPath;
    if (sm && !sm.includes('<loc>' + fullUrl + '</loc>')) {
      sm = sm.replace('</urlset>', () => '  <url><loc>' + fullUrl + '</loc><lastmod>2026-12-24</lastmod></url>\n</urlset>');
      smAdded++;
    }
  }
  if (sm && smAdded > 0) fs.writeFileSync(smPath, sm);
  console.log('[sitewide-polish] VA redirect targets kept indexable: ' + restored + '; added to sitemap-veterans.xml: ' + smAdded);
})();

require('./apply-sitewide-polish.cjs');

// ===== Sitewide grammar polish: fix "a <vowel-state>" and "a SSI" (Dec 24, 2026) =====
(function sitewideGrammarFix() {
  function walkAll(dir, out) {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (e.name === 'node_modules' || e.name.startsWith('.')) continue;
      const fp = path.join(dir, e.name);
      if (e.isDirectory()) walkAll(fp, out);
      else if (e.isFile() && e.name.endsWith('.html')) out.push(fp);
    }
    return out;
  }
  let fixed = 0;
  for (const fp of walkAll(REPO_ROOT, [])) {
    const h = fs.readFileSync(fp, 'utf8');
    let x = h.replace(/\ba (Alabama|Alaska|Arizona|Arkansas|Idaho|Illinois|Indiana|Iowa|Ohio|Oklahoma|Oregon)\b/g, 'an $1');
    x = x.replace(/\bA (Alabama|Alaska|Arizona|Arkansas|Idaho|Illinois|Indiana|Iowa|Ohio|Oklahoma|Oregon)\b/g, 'An $1');
    x = x.replace(/\ba (SSI|SSDI|HMO)\b/g, 'an $1');
    x = x.replace(/\ba (Aurora|Austin|Atlanta|Anchorage|Anaheim|Arlington|Akron|Albuquerque|Allentown|Amarillo|Ann Arbor|Asheville|Athens|Augusta|Oceanside|Oakland|Omaha|Orlando|Overland Park|Ontario|Oxnard|El Paso|Elk Grove|Eugene|Evansville|Erie|Escondido|Indianapolis|Irvine|Irving|Independence|Inglewood|Assisted|Adult|Area|Aging|Eldercare|Office|Olathe)\b/g, 'an $1');
    x = x.replace(/\bA (Aurora|Austin|Atlanta|Anchorage|Anaheim|Arlington|Akron|Albuquerque|Allentown|Amarillo|Ann Arbor|Asheville|Athens|Augusta|Oceanside|Oakland|Omaha|Orlando|Overland Park|Ontario|Oxnard|El Paso|Elk Grove|Eugene|Evansville|Erie|Escondido|Indianapolis|Irvine|Irving|Independence|Inglewood)\b/g, 'An $1');
    if (x !== h) { fs.writeFileSync(fp, x); fixed++; }
  }
  console.log('[sitewide-polish] grammar fixes applied to files: ' + fixed);
})();




// ===== PR #77: assisted-living cost pages — replace repeated generic boilerplate with local data =====
(function differentiateAssistedLivingCostPages() {
  const ln = require('../../engines/lib/local-narratives.js');
  const base = path.join(REPO_ROOT, 'assisted-living', 'cost');
  if (!fs.existsSync(base)) return;
  const esc = ln.escHtml;
  const usd = (n) => (typeof n === 'number' && Number.isFinite(n)) ? '$' + Math.round(n).toLocaleString('en-US') : null;
  let changed = 0;

  function localTable(stateSlug, citySlug) {
    const ctx = ln.getLocationContext(stateSlug, citySlug, 'assisted-living', 'cost');
    const isDcMetro = stateSlug === 'virginia' && citySlug === 'washington-dc';
    const place = isDcMetro ? 'Washington, DC' : (ctx.cityName ? (ctx.cityName + ', ' + ctx.abbr) : ctx.stateName);
    const cc = ctx.cc || {};
    const st = ctx.ccState || {};
    const nat = ln.NAT_COSTS || {};
    const rows = [];
    const areaLabel = ctx.cityName ? (ctx.ccCity ? ctx.costArea : (ctx.stateName + ' (statewide)')) : ctx.stateName;
    if (cc.assistedLiving) rows.push(['Assisted living, ' + areaLabel, usd(cc.assistedLiving) + '/month' + (nat.assisted_living ? ' (national median ' + usd(nat.assisted_living) + ')' : '')]);
    if (ctx.cityName && ctx.ccCity && st.assistedLiving) rows.push(['Assisted living, ' + ctx.stateName + ' statewide', usd(st.assistedLiving) + '/month']);
    if (cc.nursingHomeSemiPrivate) rows.push(['Nursing home, semi-private room', usd(cc.nursingHomeSemiPrivate) + '/month']);
    if (cc.nursingHomePrivate) rows.push(['Nursing home, private room', usd(cc.nursingHomePrivate) + '/month']);
    if (cc.homeCareMonthly) rows.push(['Home care, 44 hours/week', usd(cc.homeCareMonthly) + '/month' + (cc.homeCareHourly ? ' ($' + cc.homeCareHourly + '/hour)' : '')]);
    if (cc.adultDayMonthly) rows.push(['Adult day care', usd(cc.adultDayMonthly) + '/month']);
    const alr = ctx.alr || {};
    if (alr.licensing_agency) {
      const link = alr.inspection_lookup_url ? '<a href="' + esc(alr.inspection_lookup_url) + '" target="_blank" rel="noopener noreferrer" style="color:#38bdf8;">' + esc(alr.licensing_agency) + '</a>' : esc(alr.licensing_agency);
      rows.push(['Licensing and inspection records', link, true]);
    }
    if (alr.ombudsman_program_name) rows.push(['Long-term care ombudsman', esc(alr.ombudsman_program_name) + (alr.ombudsman_phone ? ' (' + esc(ln.cleanPhone(alr.ombudsman_phone, alr.ombudsman_phone)) + ')' : ''), true]);
    const waiver = ln.getWaiverName(ctx);
    if (waiver) rows.push(['Medicaid long-term care program', esc((ctx.medicaidProgram || ctx.stateName + ' Medicaid') + ': ' + waiver), true]);
    if (ctx.localOffice) rows.push(['Free local aging counseling', esc(ctx.localOffice), true]);
    const nh = ctx.cms && ctx.cms.nh;
    if (nh && nh.scopeCount) {
      const where = nh.isCityMatch && ctx.cityName ? ctx.cityName : ctx.stateName;
      rows.push(['CMS-certified nursing homes in ' + where, nh.scopeCount.toLocaleString('en-US') + (nh.avg ? ' (average overall rating ' + nh.avg + ' of 5)' : '')]);
    }
    return [
      '<!-- al-cost-local-start -->',
      '      <h3>Local Costs, Licensing and Help in ' + esc(place) + '</h3>',
      '      <div class="cms-table-wrap">',
      '        <table class="cms-table">',
      '          <caption>CareScout 2025 medians and official ' + esc(ctx.stateName) + ' contacts for assisted living decisions</caption>',
      '          <thead><tr><th>Item</th><th>Verified detail</th></tr></thead>',
      '          <tbody>',
      ...rows.map(([k, v, raw]) => '            <tr><td data-label="Item"><strong>' + esc(k) + '</strong></td><td data-label="Verified detail">' + (raw ? v : esc(v)) + '</td></tr>'),
      '          </tbody>',
      '        </table>',
      '      </div>',
      '<!-- al-cost-local-end -->',
    ].join('\n');
  }

  function processFile(fp, stateSlug, citySlug) {
    let h = fs.readFileSync(fp, 'utf8');
    const orig = h;
    h = h.replace(/\s*<!-- al-cost-local-start -->[\s\S]*?<!-- al-cost-local-end -->/g, '');
    if (!/id="eligibility-tips"/.test(h)) return;
    h = h.replace(/<p>Memory care is a specialized form of assisted living designed for individuals[\s\S]*?<\/p>\s*/, '');
    for (const t of ['Consider shared rooms', 'Negotiate rates directly', 'Choose all-inclusive pricing', 'Use long-term care insurance', 'Compare home care as an alternative']) {
      const re = new RegExp('\\s*<li>\\s*<div class="step-content">\\s*<h4>' + t + '<\\/h4>[\\s\\S]*?<\\/li>');
      h = h.replace(re, '');
    }
    h = h.replace(/<p>Understanding how [^<]*assisted living costs compare to the national average helps families budget accurately and evaluate whether relocating could save money\.<\/p>\s*/, '');
    h = h.replace(/<h3>Key Cost Factors in [^<]*<\/h3>\s*<ul>[\s\S]*?<\/ul>\s*/, '');
    const tbl = localTable(stateSlug, citySlug);
    h = h.replace(/<section class="content-section" id="eligibility-tips">[\s\S]*?<\/section>/, () =>
      '<section class="content-section sitewide-local-guide" id="eligibility-tips">\n      <h2>Local Costs, Licensing and Payment Help</h2>\n' + tbl + '\n    </section>');
    if (h !== orig) { fs.writeFileSync(fp, h); changed++; }
  }

  for (const st of fs.readdirSync(base)) {
    const sd = path.join(base, st);
    if (!fs.statSync(sd).isDirectory()) continue;
    const stHtml = path.join(sd, 'index.html');
    if (fs.existsSync(stHtml)) processFile(stHtml, st, null);
    for (const c of fs.readdirSync(sd)) {
      const cd = path.join(sd, c);
      if (!fs.statSync(cd).isDirectory()) continue;
      const cHtml = path.join(cd, 'index.html');
      if (fs.existsSync(cHtml)) processFile(cHtml, st, c);
    }
  }
  console.log('[pr77] assisted-living cost pages differentiated with local data: ' + changed);
})();


// ===== PR #77: fix slug-style city labels ("Wilmington De, DE") and "Washington, VA" for the DC-metro page =====
(function fixSlugStyleCityLabels() {
  const SUF = 'al|ak|az|ar|ca|co|ct|de|dc|fl|ga|hi|id|il|in|ia|ks|ky|la|me|md|ma|mi|mn|ms|mo|mt|ne|nv|nh|nj|nm|ny|nc|nd|oh|ok|or|pa|ri|sc|sd|tn|tx|ut|vt|va|wa|wv|wi|wy';
  const sufRe = new RegExp('-(' + SUF + ')$');
  const names = new Map();
  try {
    const cities = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'engines/data/top-cities.json'), 'utf8'));
    for (const c of cities) if (c.slug && sufRe.test(c.slug)) names.set(c.stateSlug + '/' + c.slug, c.name);
  } catch (_) {}
  try {
    const src = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'engines/data/sources/senior-benefits-sourced-2026.json'), 'utf8'));
    for (const [k, v] of Object.entries(src.staticCityCare || {})) if (sufRe.test(k.split('/')[1] || '') && v && v.city) names.set(k, v.city);
    for (const [k, v] of Object.entries(src.cities || {})) if (sufRe.test(k.split('/')[1] || '') && v && v.city) names.set(k, v.city);
  } catch (_) {}
  const titleCase = (slug) => require('../../engines/lib/place-location').formatPlaceName(slug.split('-').filter(Boolean).map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' '));
  const rules = [];
  for (const [key, clean] of names) {
    const slug = key.split('/')[1];
    if (/-dc$/i.test(slug)) continue;
    const full = titleCase(slug);
    const suffix = slug.match(sufRe)[1];
    const upper = full.slice(0, full.length - suffix.length) + suffix.toUpperCase();
    for (const bad of new Set([full, upper])) {
      if (bad !== clean) rules.push([new RegExp('\\b' + bad.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b', 'g'), clean]);
    }
  }
  function walk(dir, out) {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (e.name === 'node_modules' || e.name.startsWith('.') || e.name === 'engines' || e.name === 'scripts' || e.name === 'netlify' || e.name === 'data') continue;
      const fp = path.join(dir, e.name);
      if (e.isDirectory()) walk(fp, out);
      else if (e.isFile() && e.name.endsWith('.html')) out.push(fp);
    }
    return out;
  }
  let fixed = 0;
  for (const fp of walk(REPO_ROOT, [])) {
    const h = fs.readFileSync(fp, 'utf8');
    let x = h;
    for (const [re, clean] of rules) x = x.replace(re, clean);
    x = x.replace(/(href="\/[^"]*\/virginia\/washington-dc\/"[^>]*>)Washington, (?:VA|Virginia)</g, '$1Washington, DC<');
    const rel = '/' + path.relative(REPO_ROOT, fp).split(path.sep).join('/');
    if (/\/virginia\/washington-dc\/index\.html$/.test(rel)) {
      x = x.replace(/\bWashington, VA\b/g, 'Washington, DC').replace(/\bWashington, Virginia\b/g, 'Washington, DC');
    }
    if (x !== h) { fs.writeFileSync(fp, x); fixed++; }
  }
  console.log('[pr77] slug-style city labels / Washington DC labels fixed in files: ' + fixed + ' (rules: ' + rules.length + ')');
})();

// Hard build-time check: fail if template leaks appear anywhere in the full HTML of any built page.
(function assertNoTemplateLeaks() {
  const bad = [];
  function walk(dir) {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (e.name === 'node_modules' || e.name.startsWith('.') || e.name === 'engines' || e.name === 'scripts' || e.name === 'netlify' || e.name === 'data') continue;
      const fp = path.join(dir, e.name);
      if (e.isDirectory()) walk(fp);
      else if (e.isFile() && e.name.endsWith('.html')) {
        const h = fs.readFileSync(fp, 'utf8');
        // Full document except executable JS/CSS bodies; JSON-LD blocks stay included.
        const full = h.replace(/<script\b(?![^>]*application\/ld\+json)[^>]*>[\s\S]*?<\/script>/gi, ' ').replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ');
        const visible = full.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ').replace(/<[^>]+>/g, ' ');
        const title = (h.match(/<title>([\s\S]*?)<\/title>/i) || ['', ''])[1];
        const metas = [...h.matchAll(/<meta\b[^>]*\bcontent="([^"]*)"/gi)].map(m => m[1]).join(' ');
        const reasons = [];
        if (/\bundefined\b/i.test(full)) reasons.push('undefined');
        if (/\bnan\b/i.test(full)) reasons.push('NaN');
        if (/\[object Object\]/i.test(full)) reasons.push('[object Object]');
        if (/\{\{[^}]*\}\}/.test(full)) reasons.push('{{token}}');
        if (/\bnull\b/i.test(visible + ' ' + title + ' ' + metas)) reasons.push('null');
        if (reasons.length) bad.push(path.relative(REPO_ROOT, fp) + ' (' + reasons.join(', ') + ')');
      }
    }
  }
  walk(REPO_ROOT);
  if (bad.length) {
    console.error('[build-check] template leaks in full HTML on ' + bad.length + ' pages');
    for (const f of bad.slice(0, 20)) console.error('  ' + f);
    process.exit(1);
  }
  console.log('[build-check] 0 undefined/NaN/[object Object]/null/{{tokens}} in full HTML');
})();
