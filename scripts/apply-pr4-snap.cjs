#!/usr/bin/env node
// PR 4: improve search snippets and opening answers on selected SNAP state pages.
// Figures come only from the repository's sourced data. Existing page content is preserved.
'use strict';
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const read = p => fs.readFileSync(path.join(ROOT, p), 'utf8');
const json = p => JSON.parse(read(p));
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const money = n => {
  if (typeof n !== 'number' || !Number.isFinite(n)) throw new Error('[pr4-snap] Missing sourced SNAP amount');
  return '$' + n.toLocaleString('en-US');
};
const fail = m => { throw new Error('[pr4-snap] ' + m); };

function run() {
  const cfg = json('data/pr4-snap-pages.json');
  const data = json('engines/data/sources/senior-benefits-sourced-2026.json');
  const states = json('engines/data/states.json');
  const fed = data.federal.snapFY2027;
  const product = json('data/binder-product.json');
  const price = String(product.priceNote || '').replace(/\s*printable PDF\s*$/i, '');
  const pr2 = new Set(json('data/pr2-binder-card-pages.json').pages);
  const src = id => data.sources[id] || fail('Missing source ' + id);
  const cite = (id, label) => '<a href="' + esc(src(id).url) + '" rel="noopener">' + esc(label) + '</a>';
  const period = src('usda_snap_fy27').title.match(/Oct 1, 2026 to Sept 30, 2027/);
  if (!period) fail('Unexpected SNAP fiscal-year source period');

  const writes = new Map();
  const dated = [];
  const backlinks = [];

  function updateDates(html, url) {
    let found = false;
    html = html.replace(/(<script\b[^>]*type=["']application\/ld\+json["'][^>]*>)([\s\S]*?)(<\/script>)/gi, (all, open, body, close) => {
      const doc = JSON.parse(body);
      // Only change dates on the page's own Article or WebPage object.
      const roots = Array.isArray(doc) ? doc : (doc['@graph'] || [doc]);
      let changed = false;
      for (const obj of roots) {
        if (obj && ['Article', 'WebPage'].includes(obj['@type']) && obj.dateModified) {
          found = true;
          if (obj.dateModified < cfg.date) { obj.dateModified = cfg.date; changed = true; }
        }
      }
      return changed ? open + JSON.stringify(doc) + close : all;
    });
    if (!found) fail('No page date schema on ' + url);
    const byline = /<p class="page-byline"[\s\S]*?<\/p>/;
    if (!byline.test(html)) fail('No byline on ' + url);
    html = html.replace(byline, b => b.replace(/<time datetime="(\d{4}-\d{2}-\d{2})">[^<]*<\/time>/, (all, old) =>
      old < cfg.date ? '<time datetime="' + cfg.date + '">' + cfg.dateLabel + '</time>' : all));
    dated.push(url);
    return html;
  }

  function setMeta(html, key, value) {
    let count = 0;
    html = html.replace(/<meta\b[^>]*>/gi, tag => {
      const k = tag.match(/\b(?:name|property)=["']([^"']+)["']/i);
      if (!k || k[1].toLowerCase() !== key) return tag;
      count++;
      if (!/\bcontent=(?:"[^"]*"|'[^']*')/i.test(tag)) fail('Meta tag without content: ' + key);
      return tag.replace(/\bcontent=(?:"[^"]*"|'[^']*')/i, () => 'content="' + esc(value) + '"');
    });
    if (count !== 1) fail('Expected one ' + key + ' meta tag, found ' + count);
    return html;
  }

  for (const p of cfg.pages) {
    const st = states.find(s => s.slug === p.state) || fail('Unknown state ' + p.state);
    const url = '/low-income-programs/snap/' + p.state + '/';
    const file = url.slice(1) + 'index.html';
    let html = read(file);
    backlinks.push({url, label: st.name + ' SNAP for Seniors' + (p.program !== 'SNAP' ? ' (' + p.program + ')' : '')});
    if (html.includes('<!-- pr4-snap-start -->')) continue;
    const sn = data.states[st.abbr] && data.states[st.abbr].snap;
    if (!sn || !Array.isArray(sn.source) || !sn.source.includes('usda_snap_fy27_ies')) fail('Missing sourced SNAP data for ' + st.name);
    let bb = sn.bbce || {};
    const senior = sn.elderlyDisabledIncome || null;
    if (senior) {
      // Use the state's published limit for older or disabled households.
      bb = Object.assign({}, bb, { grossLimitPct: senior.grossLimitPct, grossLimit: senior.grossLimit });
    }
    const hasGross = bb.uses && bb.grossLimit && typeof bb.grossLimit['1'] === 'number';
    const v = {
      net: money(sn.netIncomeLimit['1']), net2: money(sn.netIncomeLimit['2']),
      max: money(sn.maxAllotment['1']), max2: money(sn.maxAllotment['2'])
    };
    if (hasGross) { v.gross = money(bb.grossLimit['1']); v.gross2 = money(bb.grossLimit['2']); }
    v.pct = bb.grossLimitPct ? String(bb.grossLimitPct) : '0';
    v.assets = money(fed.assetLimitElderlyDisabled);
    const fill = s => s.replace(/\{(\w+)\}/g, (_, k) => v[k] || fail('Unknown token ' + k));

    if (!p.preserveMetadata) {
      const title = fill(p.title || fail('Missing title ' + url));
      const desc = fill(p.description || fail('Missing description ' + url));
      if (title.length > 60) fail('Title too long: ' + title);
      if (desc.length < 140 || desc.length > 160) fail('Description length ' + desc.length + ': ' + desc);
      if (!/<title>[\s\S]*?<\/title>/i.test(html)) fail('Missing title tag ' + url);
      html = html.replace(/<title>[\s\S]*?<\/title>/i, () => '<title>' + esc(title) + '</title>');
      for (const k of ['og:title', 'twitter:title']) html = setMeta(html, k, title);
      for (const k of ['description', 'og:description', 'twitter:description']) html = setMeta(html, k, desc);

      // Keep Article descriptions consistent with the new search description.
      html = html.replace(/(<script\b[^>]*type=["']application\/ld\+json["'][^>]*>)([\s\S]*?)(<\/script>)/gi, (all, open, body, close) => {
        const doc = JSON.parse(body);
        if (doc && doc['@type'] === 'Article' && typeof doc.description === 'string') {
          doc.description = desc;
          return open + JSON.stringify(doc) + close;
        }
        return all;
      });
    }

    const answer = 'For FY2027 (October 1, 2026 through September 30, 2027), the federal SNAP net monthly income limit in ' + st.name +
      ' is ' + v.net + ' for one person and ' + v.net2 + ' for two. ' +
      fill(p.netIncomeRule || fail('Missing net income rule ' + url)) + ' ' +
      'The maximum monthly benefit is ' + v.max + ' for one person and ' + v.max2 + ' for two.';

    let asset;
    if (hasGross) {
      asset = 'Under broad-based categorical eligibility (BBCE), ' + st.name + ' has a gross monthly income limit of ' + v.gross + ' for one person and ' + v.gross2 + ' for two (' + bb.grossLimitPct + '% of the federal poverty level). ' +
        (bb.noAssetLimit ? 'There is no asset limit under that state rule.' :
          bb.assetLimit ? 'The asset limit under that state rule is ' + bb.assetLimit + '.' : '');
    } else {
      asset = st.name + ' does not use broad-based categorical eligibility. The federal FY2027 asset limit is ' + money(fed.assetLimitElderlyDisabled) + ' for households with an older or disabled member.';
    }

    if (senior) {
      asset = 'For households with a member age 60 or older or with a disability, IDHS uses a gross monthly income limit of ' + v.gross +
        ' for one person and ' + v.gross2 + ' for two (' + senior.grossLimitPct + '% of the federal poverty level), effective October 2026. ' +
        'The ' + senior.otherHouseholdGrossLimitPct + '% limit applies to households without an older or disabled member: ' +
        money(senior.otherHouseholdGrossLimit['1']) + ' for one person and ' + money(senior.otherHouseholdGrossLimit['2']) + ' for two. ' +
        (bb.noAssetLimit ? 'USDA reports no asset limit for Illinois under broad-based categorical eligibility.' : '');
    }

    const th = 'style="white-space:normal;text-transform:none;letter-spacing:normal;padding:0.55rem 0.5rem;"';
    const td = 'style="padding:0.55rem 0.5rem;"';
    const metric = (label, values) => '<tr><th scope="row" ' + th + '>' + label + '</th><td ' + td + '>' + money(values['1']) + '</td><td ' + td + '>' + money(values['2']) + '</td></tr>';

    let binder = '';
    const main = (html.match(/<main\b[^>]*>([\s\S]*?)<\/main\s*>/i) || [])[1] || fail('Missing main ' + url);
    const existingBinder = /href=["']\/senior-benefits-binder\/?(?:[#?][^"']*)?["']/.test(main);
    if (!pr2.has(url) && !existingBinder) {
      binder = '\n    <aside class="binder-callout pr4-snap-binder" aria-label="Printable senior benefits application binder" style="margin:1.25rem 0;">' +
        '<h3>Organize Your ' + esc(st.name) + ' SNAP Medical Expenses</h3>' +
        '<p>Our ' + esc(product.name) + ' (' + esc(price) + ' printable PDF) includes a SNAP medical deduction worksheet. ' +
        '<a href="/senior-benefits-binder/#snap-medical-deduction-kit">See the SNAP medical deduction kit in the binder</a>.</p>' +
        '<a class="binder-cta" href="/senior-benefits-binder/">See What\'s Inside the ' + esc(price) + ' Binder &rarr;</a></aside>';
    }

    const screen = fill(p.screenerText || fail('Missing screener text ' + url));
    const screenParts = screen.split(/\[\[|\]\]/);
    if (screenParts.length !== 3) fail('Invalid screener link text ' + url);
    const screenHtml = esc(screenParts[0]) + '<a href="/tools/benefits-screener/">' + esc(screenParts[1]) + '</a>' + esc(screenParts[2]);

    const block = '<!-- pr4-snap-start -->\n' +
      '    <p>' + esc(answer) + '</p>\n' +
      '    <div class="data-table-wrap"><table class="data-table" style="width:100%;"><caption style="text-align:left;padding:0.55rem 0.5rem;">' + esc(st.name + ' ' + (p.program === 'SNAP' ? 'SNAP' : p.program) + ': FY2027 monthly limits and benefits') + '</caption>' +
      '<thead><tr><th scope="col" ' + th + '>FY2027</th><th scope="col" ' + th + '>1 person</th><th scope="col" ' + th + '>2 people</th></tr></thead><tbody>' +
      metric('Federal net monthly income limit', sn.netIncomeLimit) +
      (hasGross ? metric(senior ? 'IDHS gross monthly income limit (60+ or disabled, ' + senior.grossLimitPct + '%)' : 'State BBCE gross monthly income limit', bb.grossLimit) +
      (senior ? metric('IDHS gross monthly income limit (other households, ' + senior.otherHouseholdGrossLimitPct + '%)', senior.otherHouseholdGrossLimit) : '') : '') +
      metric('Maximum monthly benefit', sn.maxAllotment) +
      '</tbody></table></div>\n' +
      '    <p>' + esc(asset.trim()) + ' Sources: ' + cite('usda_snap_fy27_ies', 'USDA FY2027 SNAP income eligibility standards') + ', ' +
      cite('usda_snap_fy27_allot', 'USDA FY2027 maximum allotments') + ' and ' + (senior ? cite('idhs_snap_mr_26_26', 'IDHS Manual Release #26.26') + ', ' + cite('idhs_snap_dhs_124_1026', 'IDHS DHS 124 SNAP card (October 2026)') : cite('usda_bbce_nov2026', 'USDA broad-based categorical eligibility chart (November 2026)')) + '.</p>\n' +
      '    <p>' + screenHtml + '</p>\n' +
      '<!-- pr4-snap-end -->\n';

    const intro = html.indexOf('<p class="engine-intro"');
    if (intro < 0 || html.indexOf('<p class="engine-intro"', intro + 1) >= 0) fail('Expected one intro on ' + url);
    html = html.slice(0, intro) + block + '      ' + html.slice(intro);

    if (senior) {
      // Replace the earlier explanation that IDHS had not published FY2027 amounts.
      const paras = html.match(/<p>The <a href="https:\/\/www\.dhs\.state\.il\.us\/page\.aspx\?item=30357">IDHS SNAP page<\/a>[\s\S]*?<\/p>/g) || [];
      if (paras.length !== 1 || !paras[0].includes('IDHS had not posted FY2027 figures')) fail('Illinois IDHS section not found');
      const updated = '<p>IDHS published its FY2027 figures in ' + cite('idhs_snap_mr_26_26', 'Manual Release #26.26') +
        ', effective with October 2026 issuances. Its 200% FPL gross monthly income limits for qualifying households with an older or disabled member are ' +
        v.gross + ' for one person and ' + v.gross2 + ' for two, as also shown on the ' +
        cite('idhs_snap_dhs_124_1026', 'DHS 124 SNAP card') + '. For households without an older or disabled member, the 165% FPL limits are ' +
        money(senior.otherHouseholdGrossLimit['1']) + ' for one person and ' + money(senior.otherHouseholdGrossLimit['2']) +
        ' for two.</p>';
      html = html.replace(paras[0], () => updated);
      const cola = src('usda_snap_fy27_cola').url;
      if (!html.includes('href="' + esc(cola) + '"')) fail('USDA COLA source missing on Illinois page');
      const usdaLabel = cite('usda_snap_fy27_cola', 'USDA FY2027 federal standard deduction');
      const federalDeduction = money(fed.standardDeduction1to3);
      const once = (a, b) => {
        if (html.split(a).length !== 2) fail('Expected one Illinois text match: ' + a);
        html = html.replace(a, () => b);
      };
      once('<td>Deduction IDHS takes for households up to three</td><td>' + federalDeduction + '</td>',
        '<td>' + usdaLabel + ' (households up to three)</td><td>' + federalDeduction + '</td>');
      once('<td>IDHS uses the federal ' + federalDeduction + ' allowance here</td>',
        '<td>' + usdaLabel + ' (' + federalDeduction + ')</td>');
      const deductionTable = html.indexOf('<td>' + usdaLabel + ' (households up to three)');
      const tableEnd = html.indexOf('</table></div>', deductionTable);
      if (deductionTable < 0 || tableEnd < 0) fail('Illinois deduction table missing');
      const insertAt = tableEnd + '</table></div>'.length;
      const note = '<p>IDHS\'s ' + cite('idhs_snap_mr_26_26', 'Manual Release #26.26') +
        ' lists ' + money(senior.idhsStandardDeduction1to3) + ' as the standard deduction for households of one to three people.</p>';
      html = html.slice(0, insertAt) + note + html.slice(insertAt);

      const oldFaq = 'USDA lists 165% of poverty for Illinois BBCE, and IDHS also publishes a 200% table for households with a member 60 or older or disabled. A household above both can still be evaluated on net income under federal rules.';
      const newFaq = 'The ' + senior.grossLimitPct + '% FPL gross income limit (' + v.gross +
        ' for one person) applies to households with a member age 60 or older or with a disability. The ' +
        senior.otherHouseholdGrossLimitPct + '% FPL gross income limit (' + money(senior.otherHouseholdGrossLimit['1']) +
        ' for one person) applies to other households. A household above both can still be evaluated on net income under federal rules.';
      // One visible answer and one FAQPage JSON-LD answer.
      if (html.split(oldFaq).length !== 3 || !html.includes('<p>' + oldFaq + '</p>') ||
          !html.includes(JSON.stringify(oldFaq))) fail('Illinois FAQ text or JSON-LD missing');
      html = html.split('<p>' + oldFaq + '</p>').join('<p>' + esc(newFaq) + '</p>');
      html = html.split('"text": ' + JSON.stringify(oldFaq)).join('"text": ' + JSON.stringify(newFaq));
      if (html.includes(oldFaq)) fail('Illinois FAQ JSON-LD was not updated');
      once("lists Illinois as extending broad-based categorical eligibility to all households at 165% of poverty with no asset limit. For FY2027 that works out to ",
        "lists Illinois broad-based categorical eligibility at 165% of poverty with no asset limit. Under IDHS rules, 165% applies only to households without an older or disabled member. For FY2027 that is ");

      const oldSources = cite('usda_snap_fy27_allot', 'USDA FY2027 maximum allotments') + ' and ' +
        cite('idhs_snap_mr_26_26', 'IDHS Manual Release #26.26') + ', ' +
        cite('idhs_snap_dhs_124_1026', 'IDHS DHS 124 SNAP card (October 2026)') + '.</p>';
      const newSources = cite('usda_snap_fy27_allot', 'USDA FY2027 maximum allotments') + ', ' +
        cite('idhs_snap_mr_26_26', 'IDHS Manual Release #26.26') + ', ' +
        cite('idhs_snap_dhs_124_1026', 'IDHS DHS 124 SNAP card (October 2026)') + ' and ' +
        '<a href="' + esc(sn.agencyUrl) + '" rel="noopener">IDHS SNAP page</a>.</p>';
      once(oldSources, newSources);
    }

    if (binder) {
      // Place the binder card after the first content section so the answer stays first.
      const h1 = html.indexOf('</h1>');
      const start = html.indexOf('<section', h1);
      if (start < 0) fail('No content section on ' + url);
      const re = /<\/?section\b[^>]*>/gi;
      re.lastIndex = start;
      let depth = 0, end = -1, m;
      while ((m = re.exec(html))) {
        if (/^<\//.test(m[0])) depth--; else depth++;
        if (depth === 0) { end = re.lastIndex; break; }
      }
      if (end < 0) fail('Unclosed content section on ' + url);
      html = html.slice(0, end) + binder + html.slice(end);
    }
    writes.set(file, updateDates(html, url));
  }

  const screenerFile = 'tools/benefits-screener/index.html';
  let screener = read(screenerFile);
  if (!screener.includes('<!-- pr4-snap-screener-start -->')) {
    const at = screener.search(/<section class="info-block">\s*<h2>Official references<\/h2>/);
    if (at < 0) fail('Screener insertion point missing');
    const section = '<!-- pr4-snap-screener-start -->\n<section class="info-block"><h2>State SNAP guides for seniors</h2>' +
      '<p>For state-specific rules and application steps, see these SNAP guides:</p><ul>' +
      backlinks.map(b => '<li><a href="' + b.url + '">' + esc(b.label) + '</a></li>').join('') +
      '</ul></section>\n<!-- pr4-snap-screener-end -->\n      ';
    screener = screener.slice(0, at) + section + screener.slice(at);
    {
      const il = data.states.IL.snap.elderlyDisabledIncome || fail('Missing Illinois screener data');
      const chart = {
        senior: { pct: il.grossLimitPct, limits: [0] },
        other: { pct: il.otherHouseholdGrossLimitPct, limits: [0] },
        source: src('idhs_snap_mr_26_26').url
      };
      for (let n = 1; n <= 4; n++) {
        money(il.grossLimit[String(n)]);
        money(il.otherHouseholdGrossLimit[String(n)]);
        chart.senior.limits.push(il.grossLimit[String(n)]);
        chart.other.limits.push(il.otherHouseholdGrossLimit[String(n)]);
      }
      const screenerChanges = [
              [
                      "              <option value=\"60\">60–64 (SNAP senior rules)</option>\n              </select>\n            </div>\n",
                      "              <option value=\"60\">60–64 (SNAP senior rules)</option>\n              </select>\n            </div>\n            <div class=\"tool-field\" id=\"scIllinoisField\" style=\"display:none;\">\n              <label for=\"scIllinois\">Illinois SNAP household type</label>\n              <select id=\"scIllinois\" name=\"illinoisHousehold\">\n                <option value=\"senior\">Has a member age 60+ or with a disability (200% FPL)</option>\n                <option value=\"other\">No member age 60+ or with a disability (165% FPL)</option>\n              </select>\n            </div>\n"
              ],
              [
                      "    function evaluate(stateCode, age, hh, inc, med) {",
                      "    var ILLINOIS_SNAP = __ILLINOIS_DATA__;\n    function evaluate(stateCode, age, hh, inc, med, illinoisHousehold) {"
              ],
              [
                      "      var bbceGross = bbcePct > 0 ? Math.round(netLimit * (bbcePct / 100)) : 0;",
                      "      var bbceGross = bbcePct > 0 ? Math.round(netLimit * (bbcePct / 100)) : 0;\n      var illinois = null;\n      if (st[0] === \"IL\") {\n        var illinoisSenior = illinoisHousehold === \"senior\" ? true : illinoisHousehold === \"other\" ? false : Number(age) >= 60;\n        illinois = illinoisSenior ? ILLINOIS_SNAP.senior : ILLINOIS_SNAP.other;\n        bbcePct = illinois.pct;\n        bbceGross = illinois.limits[hhIdx];\n      }"
              ],
              [
                      "      var estNetSnap = Math.max(0, inc - stdDed - medDed);",
                      "      if (illinois && illinois === ILLINOIS_SNAP.other) {\n        medDed = 0;\n        medNote = \"Medical expenses are not deducted because this household has no member age 60+ or with a disability.\";\n      }\n      var estNetSnap = Math.max(0, inc - stdDed - medDed);"
              ],
              [
                      "      snapText += (bbcePct > 0 ?",
                      "      if (illinois) {\n        if (illinois === ILLINOIS_SNAP.other) {\n          if (inc > bbceGross) {\n            snapStatus = \"pill-info\";\n            snapLabel = \"Above Illinois Gross Income Limit\";\n            snapText = \"Gross income of \" + fmt(inc) + \"/mo is above the Illinois limit of \" + fmt(bbceGross) + \"/mo for this household. \";\n          } else if (snapLabel === \"Possible with Shelter Costs\") {\n            snapText = \"Gross income is at or below the Illinois limit. Estimated net income is \" + fmt(estNetSnap) + \"/mo vs. the \" + fmt(netLimit) + \"/mo net ceiling; check with IDHS about other allowable deductions. \";\n          }\n          snapText += \"Illinois uses \" + bbcePct + \"% FPL for households without a member age 60+ or with a disability: gross income limit \" + fmt(bbceGross) + \"/mo. \";\n        } else {\n          snapText += \"Illinois uses \" + bbcePct + \"% FPL for households with a member age 60+ or with a disability: gross income limit \" + fmt(bbceGross) + \"/mo. \";\n        }\n        snapText += '<a href=\"' + ILLINOIS_SNAP.source + '\" rel=\"noopener\">IDHS Manual Release #26.26</a>. ' + medNote;\n      } else snapText += (bbcePct > 0 ?"
              ],
              [
                      "      var res = evaluate(stateCode, age, hh, inc, med);",
                      "      var illinoisField = document.getElementById('scIllinoisField');\n      var illinoisSelect = document.getElementById('scIllinois');\n      illinoisField.style.display = stateCode === 'IL' ? '' : 'none';\n      var res = evaluate(stateCode, age, hh, inc, med, stateCode === 'IL' ? illinoisSelect.value : undefined);"
              ],
              [
                      "(locVal ? \"&loc=\" + encodeURIComponent(locVal) : \"\");",
                      "(locVal ? \"&loc=\" + encodeURIComponent(locVal) : \"\") + (stateCode === \"IL\" && illinoisSelect.value === \"other\" ? \"&ilhh=other\" : \"\");"
              ],
              [
                      "      if (params.get(\"loc\") && document.getElementById('scLoc')) {",
                      "      document.getElementById('scIllinois').value = params.get('state') === 'IL' && params.get('ilhh') === 'other' ? 'other' : 'senior';\n      if (params.get(\"loc\") && document.getElementById('scLoc')) {"
              ],
              [
                      "['scState','scAge','scHh','scInc','scMed','scLoc']",
                      "['scState','scAge','scIllinois','scHh','scInc','scMed','scLoc']"
              ]
      ];
      for (const [before, replacement] of screenerChanges) {
        if (screener.split(before).length !== 2) fail('Expected one screener text match: ' + before);
        const after = replacement.replace('__ILLINOIS_DATA__', () => JSON.stringify(chart))
          .replace('(200% FPL)</option>', '(' + il.grossLimitPct + '% FPL)</option>')
          .replace('(165% FPL)</option>', '(' + il.otherHouseholdGrossLimitPct + '% FPL)</option>');
        screener = screener.replace(before, () => after);
      }
    }
    writes.set(screenerFile, updateDates(screener, '/tools/benefits-screener/'));
  }

  const binderFile = 'senior-benefits-binder/index.html';
  let binderPage = read(binderFile);
  if (!binderPage.includes('id="snap-medical-deduction-kit"')) {
    const heading = '<h3>Pages 4–6: SNAP Senior Medical Deduction Kit</h3>';
    if (binderPage.split(heading).length !== 2) fail('Binder SNAP section missing');
    binderPage = binderPage.replace(heading, '<h3 id="snap-medical-deduction-kit" style="scroll-margin-top:140px;">Pages 4–6: SNAP Senior Medical Deduction Kit</h3>');
    writes.set(binderFile, binderPage);
  }

  for (const name of fs.readdirSync(ROOT).filter(n => /^sitemap.*\.xml$/.test(n))) {
    const before = read(name);
    let after = before;
    for (const url of dated) {
      const loc = '<loc>https://seniorbenefitscarefinder.com' + url + '</loc>';
      after = after.replace(/<url>[\s\S]*?<\/url>/g, entry => {
        if (!entry.includes(loc)) return entry;
        return entry.replace(/<lastmod>([^<]+)<\/lastmod>/, (all, old) => old < cfg.date ? '<lastmod>' + cfg.date + '</lastmod>' : all);
      });
    }
    if (after !== before) writes.set(name, after);
  }

  for (const [file, content] of writes) fs.writeFileSync(path.join(ROOT, file), content);
  console.log('[pr4-snap] updated ' + cfg.pages.length + ' SNAP state pages; wrote ' + writes.size + ' files');
}

run();
