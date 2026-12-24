import csv, json, html, os
from collections import defaultdict
ROOT = "/workspace/AI-Senior-Benefites-Care-Finder"
SITE = "https://seniorbenefitscarefinder.com"
E = lambda s: html.escape(str("" if s is None else s), quote=True)
num = lambda n: f"{int(round(n or 0)):,}"
usd = lambda n: "$" + f"{int(round(float(n or 0))):,}"

# citation aggregates -> data/cms/study-citations.json
A = defaultdict(lambda: defaultdict(int))
for r in csv.DictReader(open("/workspace/edu-sites/senior-wave4-data/cms/nh_facilities_normalized.csv")):
    if r["state"] in ("PR", "GU"): continue
    a = A[r["state"]]
    a["citations"] += int(r["citation_rows_total"] or 0)
    a["harmOrIj"] += int(r["citations_harm_or_ij_G_to_L"] or 0)
    a["immediateJeopardy"] += int(r["citations_immediate_jeopardy_J_to_L"] or 0)
    a["finesCount"] += int(r["fines_count"] or 0)
json.dump({"source": "CMS Care Compare nursing home health deficiencies and penalties, released Dec 2, 2026", "scope": "50 states + DC", "states": {k: dict(v) for k, v in sorted(A.items())}}, open(f"{ROOT}/data/cms/study-citations.json", "w"), separators=(",", ":"))

offices = json.load(open(f"{ROOT}/data/offices/state-offices.json"))["states"]
sourced = json.load(open(f"{ROOT}/engines/data/sources/senior-benefits-sourced-2026.json"))
GA = """<script async src="https://www.googletagmanager.com/gtag/js?id=G-VPTSD1B3P0"></script><script>window.dataLayer=window.dataLayer||[];window.gtag=window.gtag||function(){dataLayer.push(arguments);};document.addEventListener('DOMContentLoaded',function(){if(!window.dataLayer.some(function(e){return e&&e[0]==='config'&&e[1]==='G-VPTSD1B3P0';})){gtag('js',new Date());gtag('config','G-VPTSD1B3P0');}});</script>"""
S1 = "/studies/2026-nursing-home-inspection-index/"
S2 = "/studies/2026-medicaid-snap-senior-gap-report/"

def page(title, h1, desc, url, crumb, answer, jsonld, body):
    ld = "\n  ".join('<script type="application/ld+json">' + json.dumps(j, ensure_ascii=False) + "</script>" for j in jsonld)
    return f"""<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>{E(title)}</title>
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta name="description" content="{E(desc)}" />
  <meta name="robots" content="index, follow" />
  <meta name="author" content="Paul Paradis" />
  <link rel="canonical" href="{SITE}{url}" />
  <meta property="og:title" content="{E(title)}" />
  <meta property="og:description" content="{E(desc)}" />
  <meta property="og:url" content="{SITE}{url}" />
  <meta property="og:type" content="article" />
  <meta property="og:site_name" content="Senior Benefits Care Finder" />
  <link rel="stylesheet" href="/style.css" />
  <link rel="stylesheet" href="/engine.css" />
  <style>
    .study-sort-btn {{ background: none; border: 0; color: inherit; font: inherit; font-weight: 600; cursor: pointer; padding: 0; white-space: nowrap; }}
    .study-sort-btn:hover {{ color: var(--accent); }}
    .study-cite-box {{ background: var(--bg-elevated); border: 1px solid var(--border-subtle); border-radius: 0.75rem; padding: 0.9rem 1rem; margin: 0.9rem 0; }}
    .study-cite-box textarea {{ width: 100%; box-sizing: border-box; min-height: 64px; background: #0f172a; color: var(--text-main); border: 1px solid #334155; border-radius: 0.5rem; padding: 0.5rem; font-size: 0.84rem; }}
    .cms-table td.num, .cms-table th.num {{ text-align: right; white-space: nowrap; }}
  </style>
  {ld}
  {GA}
</head>
<body class="site-body">
  <header class="site-header">
    <div class="logo-block">
      <div class="logo-icon">&#10022;</div>
      <a href="/" class="logo-text" style="text-decoration:none;color:inherit;">
        <span class="logo-title">Senior Benefits Care Finder</span>
        <span class="logo-subtitle">Trust-first guide for seniors &amp; caregivers</span>
      </a>
    </div>
    <div class="header-right">
      <a href="/chat" class="btn-ai-pill">Try our AI</a>
      <button class="hamburger-btn" id="hamburgerBtn" aria-label="Open menu" aria-expanded="false">
        <span class="hamburger-line"></span><span class="hamburger-line"></span><span class="hamburger-line"></span>
      </button>
    </div>
    <nav class="mobile-menu" id="mobileMenu">
      <a href="/" class="mobile-menu-link">Home</a>
      <a href="/providers/" class="mobile-menu-link">Find Providers</a>
      <a href="/sources-methodology/" class="mobile-menu-link">Sources &amp; Methodology</a>
      <a href="/contact/" class="mobile-menu-link">Contact</a>
    </nav>
  </header>
  <main class="engine-page">
    <nav aria-label="Breadcrumb"><ol class="breadcrumbs"><li><a href="/">Home</a></li><li><a href="/sources-methodology/">Sources &amp; Methodology</a></li><li><span class="current">{E(crumb)}</span></li></ol></nav>
    <section class="engine-hero">
      <h1>{E(h1)}</h1>
      <div class="hero-meta"><span>Original data study</span><span>By <a href="/author/paul-paradis/">Paul Paradis</a></span><span>Updated Dec 24, 2026</span></div>
      <div class="intro-text">{answer}</div>
    </section>
    <div class="page-disclaimer"><strong>Important:</strong> Senior Benefits Care Finder is an independent publisher, not affiliated with CMS, Medicaid, USDA, or any government agency. This study is general information, not medical, legal, financial, or benefits advice. Confirm details with the official agency.</div>
{body}
  </main>
  <footer class="site-footer">
    <div style="max-width:960px;margin:0 auto;">
      <div style="display:flex;flex-wrap:wrap;justify-content:center;gap:0.5rem 1.2rem;margin-bottom:0.8rem;font-size:0.82rem;">
        <a href="/providers/" style="color:var(--text-muted);text-decoration:none;">Find Providers</a>
        <a href="{S1}" style="color:var(--text-muted);text-decoration:none;">Nursing Home Inspection Index</a>
        <a href="{S2}" style="color:var(--text-muted);text-decoration:none;">Medicaid &amp; SNAP Gap Report</a>
        <a href="/care-matching/" style="color:var(--text-muted);text-decoration:none;">Ethical Care Matching</a>
        <a href="/sources-methodology/" style="color:var(--text-muted);text-decoration:none;">Sources &amp; Methodology</a>
        <a href="/privacy-policy/" style="color:var(--text-muted);text-decoration:none;">Privacy Policy</a>
      </div>
      <p class="footer-text">Information only &middot; Not financial, legal, tax, medical, or insurance advice.</p>
      <p class="footer-text small" style="margin-top:0.6rem;">&copy; 2026 Senior Benefits Care Finder.</p>
    </div>
  </footer>
  <script>
    document.addEventListener('DOMContentLoaded', function () {{
      var btn = document.getElementById('hamburgerBtn'), menu = document.getElementById('mobileMenu');
      if (btn && menu) btn.addEventListener('click', function () {{ var open = menu.classList.toggle('open'); btn.setAttribute('aria-expanded', open); }});
      var filter = document.getElementById('studyFilter');
      var table = document.getElementById('studyTable');
      if (filter && table) filter.addEventListener('input', function () {{
        var q = filter.value.trim().toLowerCase(), shown = 0;
        table.querySelectorAll('tbody tr').forEach(function (tr) {{ var ok = !q || tr.textContent.toLowerCase().indexOf(q) !== -1; tr.hidden = !ok; if (ok) shown++; }});
        var st = document.getElementById('studyFilterStatus'); if (st) st.textContent = 'Showing ' + shown + ' of ' + table.querySelectorAll('tbody tr').length + ' jurisdictions.';
      }});
      if (table) table.querySelectorAll('.study-sort-btn').forEach(function (b) {{
        b.addEventListener('click', function () {{
          var idx = Number(b.getAttribute('data-col')), type = b.getAttribute('data-type');
          var dir = b.getAttribute('data-dir') === 'asc' ? 'desc' : 'asc'; b.setAttribute('data-dir', dir);
          var tb = table.querySelector('tbody'), rows = Array.prototype.slice.call(tb.querySelectorAll('tr'));
          rows.sort(function (a, c) {{
            var x = a.children[idx].getAttribute('data-v'), y = c.children[idx].getAttribute('data-v');
            if (type === 'num') {{ x = x === '' ? -Infinity : Number(x); y = y === '' ? -Infinity : Number(y); return dir === 'asc' ? x - y : y - x; }}
            return dir === 'asc' ? x.localeCompare(y) : y.localeCompare(x);
          }});
          rows.forEach(function (r) {{ tb.appendChild(r); }});
        }});
      }});
      var copy = document.getElementById('studyCopyBtn');
      if (copy) copy.addEventListener('click', function () {{
        var t = document.getElementById('studyCiteText'); t.select();
        if (navigator.clipboard) navigator.clipboard.writeText(t.value).then(function () {{ copy.textContent = 'Copied'; setTimeout(function () {{ copy.textContent = 'Copy citation'; }}, 2500); }});
      }});
    }});
  </script>
</body>
</html>
"""

def crumbs(name, url):
    return {"@context": "https://schema.org", "@type": "BreadcrumbList", "itemListElement": [
        {"@type": "ListItem", "position": 1, "name": "Home", "item": SITE + "/"},
        {"@type": "ListItem", "position": 2, "name": "Sources & Methodology", "item": SITE + "/sources-methodology/"},
        {"@type": "ListItem", "position": 3, "name": name, "item": SITE + url}]}

def th(label, col, typ, cls=""):
    c = f' class="{cls}"' if cls else ""
    return f'<th{c}><button type="button" class="study-sort-btn" data-col="{col}" data-type="{typ}">{label}</button></th>'

# ---------- Study 1 ----------
rows = []
for o in offices.values():
    d = json.load(open(f"{ROOT}/data/cms/nh-{o['slug']}.json"))
    c = A.get(o["abbr"], {})
    rows.append(dict(abbr=o["abbr"], state=o["state"], slug=o["slug"], **d["summary"], cit=c.get("citations", 0), harm=c.get("harmOrIj", 0), ij=c.get("immediateJeopardy", 0), fineCount=c.get("finesCount", 0)))
ranked = sorted([r for r in rows if r["avgOverall"] is not None], key=lambda r: (-r["avgOverall"], r["state"]))
for i, r in enumerate(ranked): r["rank"] = i + 1
T = defaultdict(float)
for r in rows:
    for k in ["count", "beds", "fiveStar", "oneStar", "abuseFlagged", "totalFinesUsd", "cit", "harm", "ij", "fineCount", "medicaidCertified"]:
        T[k] += r.get(k) or 0
top, bottom = ranked[0], ranked[-1]
mostFines = max(rows, key=lambda r: r["totalFinesUsd"]); mostCit = max(rows, key=lambda r: r["cit"])
title = "2026 Nursing Home Inspection & Quality Index by State"
h1 = "2026 State-by-State Nursing Home Inspection & Quality Index"
desc = f"State rankings of {num(T['count'])} nursing homes across 50 states + DC from CMS Care Compare (Dec 2, 2026): star ratings, {num(T['cit'])} inspection citations and {usd(T['totalFinesUsd'])} in fines."
trs = "\n            ".join(
    f'<tr><td class="num" data-v="{r["rank"]}">{r["rank"]}</td><td data-v="{E(r["state"])}"><a href="/providers/nursing-homes/{r["slug"]}/">{E(r["state"])}</a></td>'
    f'<td class="num" data-v="{r["count"]}">{num(r["count"])}</td><td class="num" data-v="{r["beds"]}">{num(r["beds"])}</td>'
    f'<td class="num" data-v="{r["avgOverall"]}">{r["avgOverall"] if r["avgOverall"] is not None else "N/R"}</td>'
    f'<td class="num" data-v="{r["fiveStar"]}">{num(r["fiveStar"])}</td><td class="num" data-v="{r["oneStar"]}">{num(r["oneStar"])}</td><td class="num" data-v="{r["abuseFlagged"]}">{num(r["abuseFlagged"])}</td>'
    f'<td class="num" data-v="{r["cit"]}">{num(r["cit"])}</td><td class="num" data-v="{r["cit"]/r["count"]:.2f}">{r["cit"]/r["count"]:.1f}</td><td class="num" data-v="{r["harm"]}">{num(r["harm"])}</td>'
    f'<td class="num" data-v="{r["totalFinesUsd"]}">{usd(r["totalFinesUsd"])}</td></tr>'
    for r in sorted(rows, key=lambda r: r["rank"]))
answer = (f'<p><strong>Direct answer:</strong> Across the <strong>{num(T["count"])}</strong> Medicare/Medicaid-certified nursing homes in the 50 states and Washington, D.C., '
          f'<strong>{E(top["state"])}</strong> has the highest average overall CMS star rating (<strong>{top["avgOverall"]}</strong>) and <strong>{E(bottom["state"])}</strong> the lowest (<strong>{bottom["avgOverall"]}</strong>). '
          f'CMS records show <strong>{num(T["cit"])}</strong> health inspection citations and <strong>{usd(T["totalFinesUsd"])}</strong> in federal fines ({num(T["fineCount"])} fines) for these facilities; '
          f'<strong>{E(mostFines["state"])}</strong> has the largest fine total ({usd(mostFines["totalFinesUsd"])}) and <strong>{E(mostCit["state"])}</strong> the most citations ({num(mostCit["cit"])}). Data from CMS Care Compare, released Dec 2, 2026.</p>')
cite = f'Senior Benefits Care Finder, "2026 State-by-State Nursing Home Inspection & Quality Index," December 24, 2026, {SITE}{S1} (computed from CMS Care Compare nursing home data released December 2, 2026).'
body1 = f"""
    <section class="content-section" id="national-totals">
      <h2>National Totals (50 States + DC)</h2>
      <div class="cms-summary-grid">
        <div class="cms-stat-card"><span class="cms-stat-label">Certified Nursing Homes</span><span class="cms-stat-value">{num(T['count'])}</span></div>
        <div class="cms-stat-card"><span class="cms-stat-label">Certified Beds</span><span class="cms-stat-value">{num(T['beds'])}</span></div>
        <div class="cms-stat-card"><span class="cms-stat-label">Inspection Citations</span><span class="cms-stat-value">{num(T['cit'])}</span></div>
        <div class="cms-stat-card"><span class="cms-stat-label">Federal Fines</span><span class="cms-stat-value">{usd(T['totalFinesUsd'])}</span></div>
      </div>
      <ul>
        <li><strong>{num(T['fiveStar'])}</strong> facilities hold a 5-star overall rating and <strong>{num(T['oneStar'])}</strong> hold a 1-star rating.</li>
        <li><strong>{num(T['abuseFlagged'])}</strong> facilities carry the CMS abuse icon; <strong>{num(T['medicaidCertified'])}</strong> are certified for Medicaid.</li>
        <li><strong>{num(T['harm'])}</strong> citations were at scope/severity G&ndash;L (actual harm or immediate jeopardy), including <strong>{num(T['ij'])}</strong> immediate-jeopardy citations (J&ndash;L).</li>
      </ul>
    </section>

    <section class="content-section" id="rankings">
      <h2>State Rankings by Average Overall CMS Star Rating</h2>
      <p>Click any column heading to sort, or type a state name to filter. Each state links to its full CMS facility directory. Rank 1 is the highest average overall rating.</p>
      <div class="cms-filter-bar"><input type="search" id="studyFilter" placeholder="Filter by state..." aria-label="Filter states" /></div>
      <p class="cms-filter-status" id="studyFilterStatus">Showing {len(rows)} of {len(rows)} jurisdictions.</p>
      <div class="cms-table-wrap">
        <table class="cms-table" id="studyTable">
          <caption>Nursing home inspection and quality index, 50 states + DC. Data as of Dec 2, 2026 (CMS Care Compare; processing date Nov 1, 2026).</caption>
          <thead><tr>{th('Rank',0,'num','num')}{th('State',1,'text')}{th('Homes',2,'num','num')}{th('Beds',3,'num','num')}{th('Avg Overall &#9733;',4,'num','num')}{th('5-Star',5,'num','num')}{th('1-Star',6,'num','num')}{th('Abuse Icon',7,'num','num')}{th('Citations',8,'num','num')}{th('Citations / Home',9,'num','num')}{th('Harm / IJ (G&ndash;L)',10,'num','num')}{th('Fines ($)',11,'num','num')}</tr></thead>
          <tbody>
            {trs}
          </tbody>
        </table>
      </div>
    </section>

    <section class="content-section" id="cite">
      <h2>Cite or Share This Study</h2>
      <div class="study-cite-box">
        <textarea id="studyCiteText" readonly aria-label="Citation">{E(cite)}</textarea>
        <p><button type="button" class="cms-btn-more" id="studyCopyBtn">Copy citation</button></p>
        <ul>
          <li>{E(top['state'])} leads with an average overall rating of {top['avgOverall']}; {E(bottom['state'])} is lowest at {bottom['avgOverall']}.</li>
          <li>{num(T['cit'])} inspection citations and {usd(T['totalFinesUsd'])} in federal fines across {num(T['count'])} nursing homes.</li>
        </ul>
      </div>
    </section>

    <section class="content-section" id="methodology">
      <h2>Methodology &amp; Primary Sources</h2>
      <ul>
        <li><strong>Data:</strong> CMS Care Compare <em>Provider Information</em> (dataset <code>4pq5-n9py</code>), <em>Health Deficiencies</em> (<code>r5ix-sfxw</code>), and <em>Penalties</em> (<code>g6vv-u9sr</code>), released Dec 2, 2026 (processing date Nov 1, 2026).</li>
        <li><strong>Coverage:</strong> {num(T['count'])} facilities in the 50 states and DC. The full CMS file lists 14,681 facilities; 10 in Puerto Rico and Guam are excluded from this index. The full file has 418,221 citation rows, of which {num(T['cit'])} belong to the 50 states and DC.</li>
        <li><strong>Averages:</strong> the average overall rating is the unweighted mean of facility overall star ratings (facilities without a rating are excluded from the average).</li>
        <li><strong>Citations and fines</strong> are summed from CMS records for each facility's inspection history window as published by CMS; they are not limited to a single year.</li>
        <li><strong>Limits:</strong> star ratings follow CMS rules and can reflect survey differences between states. CMS does not publish private-pay prices or bed availability.</li>
        <li><strong>Sources:</strong> <a href="https://data.cms.gov/provider-data/" target="_blank" rel="noopener noreferrer">CMS Provider Data Catalog</a> and <a href="https://www.medicare.gov/care-compare/" target="_blank" rel="noopener noreferrer">Medicare.gov Care Compare</a>. See our <a href="/sources-methodology/#cms-care-compare">CMS data methodology</a>. Corrections: <a href="/contact/">contact us</a>.</li>
      </ul>
      <p>Related: <a href="{S2}">2026 Senior Medicaid &amp; SNAP Benefits Gap Report</a> &middot; <a href="/providers/nursing-homes/">Nursing home directories by state</a>.</p>
    </section>
"""
jl1 = [
  {"@context": "https://schema.org", "@type": "Dataset", "name": h1, "description": desc, "url": SITE + S1, "datePublished": "2026-12-24", "dateModified": "2026-12-24", "creator": {"@type": "Organization", "name": "Senior Benefits Care Finder", "url": SITE}, "isBasedOn": "https://data.cms.gov/provider-data/", "license": "https://www.usa.gov/government-copyright", "spatialCoverage": "United States (50 states and DC)", "temporalCoverage": "2026-11-01", "variableMeasured": ["Facilities", "Certified beds", "Average overall CMS star rating", "Inspection citations", "Federal fines (USD)"]},
  {"@context": "https://schema.org", "@type": "Article", "headline": h1, "description": desc, "url": SITE + S1, "datePublished": "2026-12-24", "dateModified": "2026-12-24", "author": {"@type": "Person", "name": "Paul Paradis", "url": SITE + "/author/paul-paradis/"}, "publisher": {"@type": "Organization", "name": "Senior Benefits Care Finder", "url": SITE}, "mainEntityOfPage": SITE + S1},
  crumbs(h1, S1)]
os.makedirs(f"{ROOT}{S1}", exist_ok=True)
open(f"{ROOT}{S1}index.html", "w").write(page(title, h1, desc, S1, "Nursing Home Inspection Index", answer, jl1, body1))

# ---------- Study 2 ----------
sp = sourced["federal"]["medicaidSpousal2026"]; snap = sourced["federal"]["snapFY2027"]
g = []
for o in offices.values():
    s = sourced["states"].get(o["abbr"], {})
    b = (s.get("snap") or {}).get("bbce") or {}
    g.append(dict(abbr=o["abbr"], state=o["state"], bbce=bool(b.get("uses")), gross=b.get("grossLimitPct") if b.get("uses") else None,
                  noAsset=bool(b.get("noAssetLimit")) if b.get("uses") else False, asset=b.get("assetLimit") or "",
                  expansion=bool((s.get("medicaidExpansion") or {}).get("expanded")), snapPhone=o["snap"].get("phone") or "",
                  medAgency=o["medicaid"].get("agency") or "", medUrl=o["medicaid"].get("website") or ""))
g.sort(key=lambda r: r["state"])
bbceN = sum(r["bbce"] for r in g); noAssetN = sum(1 for r in g if r["bbce"] and r["noAsset"])
nonBbce = [r["abbr"] for r in g if not r["bbce"]]; noExp = [r["abbr"] for r in g if not r["expansion"]]
title2 = "2026 Senior Medicaid & SNAP Benefits Gap Report"
desc2 = f"Compare senior Medicaid spousal protections (CSRA {usd(sp['csraMin'])}–{usd(sp['csraMax'])}) and FY2027 SNAP rules ({usd(snap['assetLimitElderlyDisabled'])} senior resource limit) across 50 states + DC, with official offices."
trs2 = []
for r in g:
    rule = f"BBCE, {r['gross']}% gross limit" if r["bbce"] else f"No BBCE (federal {usd(snap['assetLimitElderlyDisabled'])} limit)"
    asset = usd(snap["assetLimitElderlyDisabled"]) if not r["bbce"] else ("No asset test (BBCE)" if r["noAsset"] else E(r["asset"]))
    agency = f'<a href="{E(r["medUrl"])}" target="_blank" rel="noopener noreferrer">{E(r["medAgency"])}</a>' if r["medUrl"] else E(r["medAgency"])
    trs2.append(f'<tr><td data-v="{E(r["state"])}">{E(r["state"])}</td><td data-v="{int(r["expansion"])}">{"Expanded" if r["expansion"] else "Not expanded"}</td>'
                f'<td data-v="{int(r["bbce"])}">{E(rule)}</td><td data-v="{int(r["noAsset"])}">{asset}</td><td data-v="{E(r["snapPhone"])}">{E(r["snapPhone"] or "See state site")}</td>'
                f'<td data-v="{E(r["medAgency"])}">{agency}</td></tr>')
answer2 = (f'<p><strong>Direct answer:</strong> In 2026, when one spouse needs Medicaid nursing-home care, federal spousal-impoverishment rules protect between <strong>{usd(sp["csraMin"])}</strong> and <strong>{usd(sp["csraMax"])}</strong> of the couple&rsquo;s countable assets for the spouse at home (the Community Spouse Resource Allowance). '
           f'For FY2027 SNAP (Oct 1, 2026&ndash;Sep 30, 2027), the federal resource limit for households with a member age 60+ or disabled is <strong>{usd(snap["assetLimitElderlyDisabled"])}</strong>, but <strong>{bbceN}</strong> of {len(g)} jurisdictions use broad-based categorical eligibility (BBCE), and <strong>{noAssetN}</strong> of them apply no asset test. '
           f'<strong>{len(nonBbce)}</strong> states do not use BBCE ({", ".join(nonBbce)}), and <strong>{len(noExp)}</strong> states have not expanded Medicaid ({", ".join(noExp)}). The table below shows each state&rsquo;s rules and official SNAP and Medicaid offices.</p>')
body2 = f"""
    <section class="content-section" id="federal-baselines">
      <h2>2026 Federal Baselines Used in This Report</h2>
      <div class="cms-table-wrap">
        <table class="cms-table">
          <caption>Federal 2026 Medicaid spousal-impoverishment and FY2027 SNAP figures</caption>
          <thead><tr><th>Standard</th><th>2026 / FY2027 Value</th><th>Source</th></tr></thead>
          <tbody>
            <tr><td>Community Spouse Resource Allowance (CSRA), minimum / maximum</td><td>{usd(sp['csraMin'])} / {usd(sp['csraMax'])}</td><td><a href="https://www.medicaid.gov/medicaid/eligibility/" target="_blank" rel="noopener noreferrer">Medicaid.gov eligibility</a></td></tr>
            <tr><td>SNAP elderly/disabled resource limit (FY2027, federal rule)</td><td>{usd(snap['assetLimitElderlyDisabled'])}</td><td><a href="https://www.fns.usda.gov/snap/recipient/eligibility" target="_blank" rel="noopener noreferrer">USDA FNS SNAP eligibility</a></td></tr>
            <tr><td>SNAP net monthly income limit, 1 person (48 states + DC)</td><td>{usd(snap['netMonthlyIncome1'])}</td><td><a href="https://www.fns.usda.gov/snap/recipient/eligibility" target="_blank" rel="noopener noreferrer">USDA FNS SNAP eligibility</a></td></tr>
            <tr><td>SNAP maximum allotment, 1 person (48 states + DC)</td><td>{usd(snap['maxAllotment1'])}</td><td><a href="https://www.fns.usda.gov/snap/recipient/eligibility" target="_blank" rel="noopener noreferrer">USDA FNS SNAP eligibility</a></td></tr>
            <tr><td>Local aging help (Area Agency on Aging)</td><td>Eldercare Locator 1-800-677-1116</td><td><a href="https://eldercare.acl.gov/" target="_blank" rel="noopener noreferrer">ACL Eldercare Locator</a></td></tr>
          </tbody>
        </table>
      </div>
      <p>The &ldquo;gap&rdquo; in this report is the difference between the federal baseline and what a senior household actually faces in its state: whether BBCE removes or raises the SNAP asset test, whether the state expanded Medicaid, and which official office takes the application. Medicaid long-term-care rules for single applicants are set by each state; confirm them with the state Medicaid agency listed below.</p>
    </section>

    <section class="content-section" id="state-comparison">
      <h2>State-by-State Comparison (50 States + DC)</h2>
      <div class="cms-filter-bar"><input type="search" id="studyFilter" placeholder="Filter by state or rule..." aria-label="Filter states" /></div>
      <p class="cms-filter-status" id="studyFilterStatus">Showing {len(g)} of {len(g)} jurisdictions.</p>
      <div class="cms-table-wrap">
        <table class="cms-table" id="studyTable">
          <caption>Senior SNAP BBCE rules, Medicaid expansion status, and official state offices (verified Dec 24, 2026)</caption>
          <thead><tr>{th('State',0,'text')}{th('Medicaid Expansion',1,'num')}{th('SNAP BBCE Rule',2,'num')}{th('SNAP Asset Rule (60+/Disabled)',3,'num')}{th('SNAP Phone',4,'text')}{th('State Medicaid Agency',5,'text')}</tr></thead>
          <tbody>
            {chr(10).join('            ' + t for t in trs2)}
          </tbody>
        </table>
      </div>
    </section>

    <section class="content-section" id="cite">
      <h2>Cite or Share This Report</h2>
      <div class="study-cite-box">
        <textarea id="studyCiteText" readonly aria-label="Citation">Senior Benefits Care Finder, "2026 Senior Medicaid &amp; SNAP Benefits Gap Report," December 24, 2026, {SITE}{S2}.</textarea>
        <p><button type="button" class="cms-btn-more" id="studyCopyBtn">Copy citation</button></p>
      </div>
    </section>

    <section class="content-section" id="methodology">
      <h2>Methodology &amp; Primary Sources</h2>
      <ul>
        <li><strong>Medicaid spousal protections:</strong> 2026 CMS figures for the CSRA minimum ({usd(sp['csraMin'])}) and maximum ({usd(sp['csraMax'])}), via <a href="https://www.medicaid.gov/medicaid/eligibility/" target="_blank" rel="noopener noreferrer">Medicaid.gov</a>.</li>
        <li><strong>SNAP:</strong> USDA FNS FY2027 cost-of-living adjustments and the USDA BBCE state chart, via <a href="https://www.fns.usda.gov/snap/recipient/eligibility" target="_blank" rel="noopener noreferrer">USDA FNS</a>.</li>
        <li><strong>State offices:</strong> USDA FNS SNAP state directory and the Medicaid.gov state contacts list, checked Dec 24, 2026. Local help: <a href="https://eldercare.acl.gov/" target="_blank" rel="noopener noreferrer">ACL Eldercare Locator</a>.</li>
        <li><strong>Limits:</strong> state rules change during the year, and offices apply them to individual cases. Always confirm with the state agency before applying. Corrections: <a href="/contact/">contact us</a>.</li>
      </ul>
      <p>Related: <a href="/tools/benefits-screener/">Benefits &amp; Local Office Screener</a> &middot; <a href="{S1}">2026 Nursing Home Inspection Index</a> &middot; <a href="/sources-methodology/">Sources &amp; Methodology</a>.</p>
    </section>
"""
jl2 = [
  {"@context": "https://schema.org", "@type": "Dataset", "name": title2, "description": desc2, "url": SITE + S2, "datePublished": "2026-12-24", "dateModified": "2026-12-24", "creator": {"@type": "Organization", "name": "Senior Benefits Care Finder", "url": SITE}, "spatialCoverage": "United States (50 states and DC)", "isBasedOn": ["https://www.medicaid.gov/", "https://www.fns.usda.gov/snap/recipient/eligibility", "https://eldercare.acl.gov/"]},
  {"@context": "https://schema.org", "@type": "Article", "headline": title2, "description": desc2, "url": SITE + S2, "datePublished": "2026-12-24", "dateModified": "2026-12-24", "author": {"@type": "Person", "name": "Paul Paradis", "url": SITE + "/author/paul-paradis/"}, "publisher": {"@type": "Organization", "name": "Senior Benefits Care Finder", "url": SITE}, "mainEntityOfPage": SITE + S2},
  crumbs(title2, S2)]
os.makedirs(f"{ROOT}{S2}", exist_ok=True)
open(f"{ROOT}{S2}index.html", "w").write(page(title2, title2, desc2, S2, "Medicaid & SNAP Gap Report", answer2, jl2, body2))
print("studies written", len(rows), len(g), "top", top["state"], top["avgOverall"], "bottom", bottom["state"], bottom["avgOverall"], "cit", T["cit"], "fines", T["totalFinesUsd"], "bbce", bbceN, noAssetN)
print("titles", len(title), len(title2))
