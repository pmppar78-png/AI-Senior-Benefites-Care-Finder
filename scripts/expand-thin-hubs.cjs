#!/usr/bin/env node
/**
 * expand-thin-hubs.cjs
 * Injects bespoke 2026 E-E-A-T editorial guides (direct answer, 2026 table,
 * unique analysis, FAQ + FAQPage JSON-LD, primary .gov sources) into all 38
 * thin state-directory hub pages while preserving all 50 state links.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const part1 = JSON.parse(fs.readFileSync(path.join(ROOT, 'engines/data/hub-guides-part1.json'), 'utf8'));
const part2 = JSON.parse(fs.readFileSync(path.join(ROOT, 'engines/data/hub-guides-part2.json'), 'utf8'));
const allGuides = { ...part1, ...part2 };

// Render the nursing home hub costs and citation from the sourced national data.
const sourcedFacts = JSON.parse(fs.readFileSync(path.join(ROOT, 'engines/data/sources/senior-benefits-sourced-2026.json'), 'utf8'));
const nursingCosts = sourcedFacts.federal.careCostsNational2025;
const nursingSource = sourcedFacts.sources[nursingCosts.source[0]];
{
  const money = n => '$' + n.toLocaleString('en-US');
  const guide = allGuides['/long-term-care/nursing-homes/'];
  guide.answer = guide.answer.replace(
    /CareScout 2025 national median private-pay rates of \$[\d,]+ per month for a semi-private room and \$[\d,]+ per month for a private room/,
    'CareScout 2025 national median private-pay rates of ' + money(nursingCosts.monthly.nursing_home_semi_private)
      + ' per month for a semi-private room and ' + money(nursingCosts.monthly.nursing_home_private) + ' per month for a private room');
}
const HUB_DATE_MODIFIED = '2026-12-24';
const HUB_DATE_OVERRIDES = { '/medicaid/application/': { iso: '2026-12-29', label: 'December 29, 2026' }, '/long-term-care/nursing-homes/': { iso: '2026-12-29', label: 'December 29, 2026' }, '/long-term-care/medicaid-planning/': { iso: '2026-12-29', label: 'December 29, 2026' } };

function esc(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function buildGuideHtml(urlPath, g) {
  const faqSchema = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: g.faqs.map(f => ({
      '@type': 'Question',
      name: f.q,
      acceptedAnswer: { '@type': 'Answer', text: f.a }
    }))
  };

  const rowsHtml = g.rows.map(r =>
    '          <tr>' + r.map(c => '<td>' + esc(c) + '</td>').join('') + '</tr>'
  ).join('\n');

  const sectionsHtml = g.sections.map(sec =>
    '      <section class="section hub-guide-section">\n' +
    '        <h2>' + esc(sec.h2) + '</h2>\n' +
    sec.p.map(p => '        <p>' + esc(p) + '</p>').join('\n') + '\n' +
    '      </section>'
  ).join('\n');

  const faqsHtml = g.faqs.map(f =>
    '        <div class="faq-item">\n' +
    '          <button type="button" class="faq-question" aria-expanded="false">' + esc(f.q) + '</button>\n' +
    '          <div class="faq-answer"><p>' + esc(f.a) + '</p></div>\n' +
    '        </div>'
  ).join('\n');

  const sourcesHtml = g.sources.map(s =>
    '          <li><a href="' + esc(s.url) + '" target="_blank" rel="noopener noreferrer" style="color:var(--accent);">' + esc(s.name) + '</a></li>'
  ).join('\n');

  return `<!-- WAVE1_HUB_GUIDE_START -->
    <section class="section hub-direct-answer" style="background:rgba(15,23,42,0.92);border:1px solid #334155;border-radius:0.85rem;padding:1.15rem 1.25rem;margin:1rem 0 1.4rem;">
      <p style="margin:0;font-size:0.98rem;line-height:1.65;"><strong>2026 Quick Answer:</strong> ${esc(g.answer)}</p>${urlPath === '/long-term-care/nursing-homes/' ? '<p class="cost-source" style="margin:0.65rem 0 0;font-size:0.9rem;line-height:1.5;">Cost source: <a href="' + esc(nursingSource.url) + '" target="_blank" rel="noopener noreferrer" style="color:var(--accent);">' + esc(nursingSource.title) + '</a>, national monthly medians.</p>' : ''}
    </section>

    <section class="section hub-table-section">
      <h2>${esc(g.tableCaption)}</h2>
      <div style="overflow-x:auto;">
        <table class="data-table" style="width:100%;border-collapse:collapse;font-size:0.9rem;">
          <thead>
            <tr>${g.headers.map(h => '<th style="text-align:left;padding:0.65rem;border-bottom:1px solid #334155;color:var(--accent);">' + esc(h) + '</th>').join('')}</tr>
          </thead>
          <tbody>
${rowsHtml}
          </tbody>
        </table>
      </div>
    </section>

${sectionsHtml}

    <section class="section hub-sources-section">
      <h2>Official Primary Sources</h2>
      <ul style="line-height:1.7;">
${sourcesHtml}
      </ul>
    </section>

    <section class="section hub-faq-section">
      <h2>Frequently Asked Questions</h2>
      <div class="faq-list">
${faqsHtml}
      </div>
    </section>

    <script type="application/ld+json">${JSON.stringify(faqSchema)}</script>
    <!-- ESG146_FAQ_ACCORDION -->
    <script>
    (function() {
      document.querySelectorAll('.hub-faq-section .faq-question').forEach(function(btn) {
        if (btn.getAttribute('data-faq-bound') === '1') return;
        btn.setAttribute('data-faq-bound', '1');
        if (!btn.hasAttribute('aria-expanded')) btn.setAttribute('aria-expanded', 'false');
        btn.addEventListener('click', function() {
          var item = btn.closest('.faq-item');
          if (!item) return;
          var open = item.classList.toggle('open');
          btn.setAttribute('aria-expanded', open ? 'true' : 'false');
        });
      });
    })();
    </script>
    <!-- WAVE1_HUB_GUIDE_END -->`;
}

let updated = 0;
for (const [urlPath, guide] of Object.entries(allGuides)) {
  const filePath = path.join(ROOT, urlPath.replace(/^\//, ''), 'index.html');
  if (!fs.existsSync(filePath)) {
    console.warn('Missing hub file:', filePath);
    continue;
  }
  let html = fs.readFileSync(filePath, 'utf8');
  // Remove prior injection if re-running
  html = html.replace(/<!-- WAVE1_HUB_GUIDE_START -->[\s\S]*?<!-- WAVE1_HUB_GUIDE_END -->\s*/g, '');
  const block = buildGuideHtml(urlPath, guide);

  // Insert right before the state-directory <section class="section">
  const anchor = '<section class="section">';
  const idx = html.indexOf(anchor);
  if (idx !== -1) {
    html = html.slice(0, idx) + block + '\n\n    ' + html.slice(idx);
  } else {
    html = html.replace('</main>', block + '\n  </main>');
  }
  const hubDate = HUB_DATE_OVERRIDES[urlPath] || { iso: HUB_DATE_MODIFIED, label: 'December 24, 2026' };
  // Refresh stale byline date to match the latest hub update
  html = html.replace(/(<p class="page-byline"[^>]*>[\s\S]*?Updated\s*<time\s+datetime=")[^"]*("[^>]*>)[^<]*(<\/time>)/g, '$1' + hubDate.iso + '$2' + hubDate.label + '$3');
  // ESG-146: keep schema dateModified current on the 38 expanded hubs
  html = html.replace(/("dateModified":\s*")\d{4}-\d{2}-\d{2}(")/g, '$1' + hubDate.iso + '$2');
  fs.writeFileSync(filePath, html, 'utf8');
  updated++;
}

// Verify word counts & quote-normalized 9+ word repeated editorial <p> sentences
const sentMap = new Map();
let minWc = Infinity;
for (const urlPath of Object.keys(allGuides)) {
  const filePath = path.join(ROOT, urlPath.replace(/^\//, ''), 'index.html');
  const html = fs.readFileSync(filePath, 'utf8');
  const m = html.match(/<main[^>]*>([\s\S]*?)<\/main>/i);
  const mainHtml = m ? m[1] : html;
  const txt = mainHtml.replace(/<script[\s\S]*?<\/script>/gi,'').replace(/<style[\s\S]*?<\/style>/gi,'').replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim();
  const wc = txt.split(' ').length;
  if (wc < minWc) minWc = wc;

  // Extract <p> editorial sentences
  const pMatches = mainHtml.matchAll(/<p[^>]*>([\s\S]*?)<\/p>/gi);
  for (const pm of pMatches) {
    const pTxt = pm[1].replace(/<[^>]+>/g, ' ').replace(/&[a-z#0-9]+;/gi, ' ').replace(/[\u2018\u2019\u201c\u201d"']/g, "'").replace(/\s+/g, ' ').trim();
    if (/^Select your state to explore/i.test(pTxt)) continue;
    const sents = pTxt.split(/(?<=[.!?])\s+/);
    for (const s of sents) {
      const words = s.toLowerCase().replace(/[^a-z0-9'$%\s-]/g, '').trim().split(/\s+/).filter(Boolean);
      if (words.length >= 9) {
        const key = words.join(' ');
        if (!sentMap.has(key)) sentMap.set(key, new Set());
        sentMap.get(key).add(urlPath);
      }
    }
  }
}

const dups = [...sentMap.entries()].filter(([, pages]) => pages.size > 1);
console.log(JSON.stringify({ updated, minWordCount: minWc, duplicateEditorialSentences: dups.length, sampleDups: dups.slice(0, 5).map(([s,p]) => ({ s, pages: [...p] })) }, null, 2));
