'use strict';
// Final PR #110 parity and currency fixes. Runs after all other HTML changes.

const stateData = [
 ['Alabama','AL'],['Alaska','AK'],['Arizona','AZ'],['Arkansas','AR'],['California','CA'],
 ['Colorado','CO'],['Connecticut','CT'],['Delaware','DE'],['District of Columbia','DC'],['Florida','FL'],
 ['Georgia','GA'],['Hawaii','HI'],['Idaho','ID'],['Illinois','IL'],['Indiana','IN'],
 ['Iowa','IA'],['Kansas','KS'],['Kentucky','KY'],['Louisiana','LA'],['Maine','ME'],
 ['Maryland','MD'],['Massachusetts','MA'],['Michigan','MI'],['Minnesota','MN'],['Mississippi','MS'],
 ['Missouri','MO'],['Montana','MT'],['Nebraska','NE'],['Nevada','NV'],['New Hampshire','NH'],
 ['New Jersey','NJ'],['New Mexico','NM'],['New York','NY'],['North Carolina','NC'],['North Dakota','ND'],
 ['Ohio','OH'],['Oklahoma','OK'],['Oregon','OR'],['Pennsylvania','PA'],['Rhode Island','RI'],
 ['South Carolina','SC'],['South Dakota','SD'],['Tennessee','TN'],['Texas','TX'],['Utah','UT'],
 ['Vermont','VT'],['Virginia','VA'],['Washington','WA'],['West Virginia','WV'],['Wisconsin','WI'],['Wyoming','WY']
];
const states = new Map(stateData.map(([name, abbr]) => [name.toLowerCase().split(' ').join('-'), { name, abbr }]));
const DIRECTORY = 'https://liheapch.acf.gov/stateplans.htm';
const INDIANA = 'https://www.in.gov/ihcda/homeowners-and-renters/low-income-home-energy-assistance-program-liheap/';

const named = {
 amp:'&', lt:'<', gt:'>', quot:'"', apos:"'", nbsp:' ', sect:'§', ndash:'–', mdash:'—',
 lsquo:'‘', rsquo:'’', ldquo:'“', rdquo:'”', hellip:'…', middot:'·', bull:'•',
 copy:'©', reg:'®', trade:'™', times:'×', divide:'÷', le:'≤', ge:'≥', ne:'≠',
 deg:'°', plusmn:'±', frac12:'½', frac14:'¼', frac34:'¾', sup1:'¹', sup2:'²', sup3:'³',
 rarr:'→', larr:'←', harr:'↔', check:'✓', cents:'¢', cent:'¢', pound:'£', euro:'€',
 eacute:'é', Eacute:'É', egrave:'è', aacute:'á', iacute:'í', oacute:'ó', uacute:'ú',
 ntilde:'ñ', Ntilde:'Ñ', ccedil:'ç', uuml:'ü', ouml:'ö', auml:'ä', iuml:'ï', euml:'ë',
 Agrave:'À', agrave:'à', acirc:'â', shy:'', ensp:' ', emsp:' ', thinsp:' ', zwj:'', zwnj:'',
 para:'¶', dagger:'†', Dagger:'‡', laquo:'«', raquo:'»', permil:'‰', percnt:'%',
 minus:'−', asymp:'≈', infin:'∞', prime:'′', Prime:'″', hearts:'♥', star:'☆',
 iexcl:'¡', iquest:'¿', ordf:'ª', ordm:'º', micro:'µ', brvbar:'¦', uml:'¨',
};
function decode(s) {
 return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z][a-z0-9]+);?/gi, (all, e) => {
   if (e[0] === '#') {
     const n = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
     return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : all;
   }
   if (!all.endsWith(';')) return e === 'amp' || e === 'nbsp' ? named[e] : all;
   if (Object.prototype.hasOwnProperty.call(named, e)) return named[e];
   throw new Error('Unknown HTML entity in FAQ: ' + all);
 });
}
const normalize = s => s.replace(/\s+/g, ' ').trim();
function plain(s) {
 return normalize(decode(s
   .replace(/<!--[\s\S]*?-->/g, '')
   .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, '')
   .replace(/<\/?(?:p|div|li|ul|ol|br|h[1-6]|section|tr|td|th|table|details|summary|button)\b[^>]*>/gi, ' ')
   .replace(/<[^>]+>/g, '')));
}

function elements(s, tags, className) {
 const found = [];
 const re = /<\/?([a-z][a-z0-9]*)\b[^>]*>/gi;
 const stack = [];
 let m;
 while ((m = re.exec(s))) {
   const tag = m[1].toLowerCase();
   if (!tags.includes(tag)) continue;
   if (m[0][1] !== '/') {
     const cm = /\bclass\s*=\s*["']([^"']*)["']/i.exec(m[0]);
     const match = className === null || (cm && cm[1].split(/\s+/).includes(className));
     stack.push({ tag, start:m.index, inner:re.lastIndex, match });
   } else {
     for (let i = stack.length - 1; i >= 0; i--) {
       if (stack[i].tag !== tag) continue;
       const el = stack[i];
       stack.length = i;
       if (el.match) found.push({ tag, start:el.start, end:re.lastIndex, inner:s.slice(el.inner,m.index) });
       break;
     }
   }
 }
 return found.sort((a,b) => a.start-b.start);
}

function visibleFaqs(html) {
 const out = [];
 for (const item of elements(html, ['div'], 'faq-item')) {
   const q = elements(item.inner, ['button'], 'faq-question');
   const a = elements(item.inner, ['div'], 'faq-answer');
   if (q.length && a.length) out.push({ q:plain(q[0].inner), a:plain(a[0].inner) });
 }
 for (const m of html.matchAll(/<details\b[^>]*>([\s\S]*?)<\/details\s*>/gi)) {
   const sm = /<summary\b[^>]*>([\s\S]*?)<\/summary\s*>/i.exec(m[1]);
   if (sm) out.push({ q:plain(sm[1]), a:plain(m[1].slice(0,sm.index) + ' ' + m[1].slice(sm.index+sm[0].length)) });
 }
 // Fallback headings used by some FAQ sections.
 const headings=[...html.matchAll(/<h([2-4])\b[^>]*>([\s\S]*?)<\/h\1\s*>/gi)];
 for (let i=0;i<headings.length;i++) {
   const h=headings[i];
   const begin=h.index+h[0].length;
   let segment=html.slice(begin,i+1<headings.length?headings[i+1].index:html.length);
   segment=segment.split(/<\/(?:section|article|main)>|<h[1-6]\b/i)[0];
   const answer=/^\s*((?:(?:<p\b[^>]*>[\s\S]*?<\/p>|<ul\b[^>]*>[\s\S]*?<\/ul>|<ol\b[^>]*>[\s\S]*?<\/ol>)\s*)+)/i.exec(segment);
   if(answer) out.push({q:plain(h[2]),a:plain(answer[1]),fallback:true});
 }
 return out;
}
const qkey = s => normalize(String(s || '')).toLowerCase();

function syncFaqs(html, rel) {
 if (!html.includes('FAQPage')) return html;
 const bodyIndex = html.search(/<body\b/i);
 const visible = visibleFaqs(bodyIndex >= 0 ? html.slice(bodyIndex) : html);
 const byQ = new Map();
 for (const f of visible) {
   const k = qkey(f.q);
   if (!byQ.has(k)) byQ.set(k, []);
   byQ.get(k).push(f);
 }
 return html.replace(/(<script\b[^>]*application\/ld\+json[^>]*>)([\s\S]*?)(<\/script\s*>)/gi, (all, open, body, close) => {
   if (!body.includes('FAQPage')) return all;
   const data = JSON.parse(body);
   const changes = [];
   function walk(o) {
     if (!o || typeof o !== 'object') return;
     if (Array.isArray(o)) { o.forEach(walk); return; }
     if (o['@type'] === 'FAQPage' || (Array.isArray(o['@type']) && o['@type'].includes('FAQPage'))) {
       const entries = Array.isArray(o.mainEntity) ? o.mainEntity : (o.mainEntity ? [o.mainEntity] : []);
       for (const q of entries) {
         const options = byQ.get(qkey(q.name)) || [];
         const primary = options.filter(x => !x.fallback);
         const candidates = primary.length ? primary : options;
         if (!candidates.length) throw new Error('FAQ without visible answer on ' + rel + ': ' + q.name);
         const answers = Array.isArray(q.acceptedAnswer) ? q.acceptedAnswer : [q.acceptedAnswer];
         for (const a of answers) {
           if (!a || typeof a !== 'object') throw new Error('Invalid FAQ answer on ' + rel);
           const chosen = candidates.find(x => x.a === a.text) || candidates[0];
           if (!chosen.a) throw new Error('Empty FAQ answer on ' + rel + ': ' + q.name);
           if (a.text !== chosen.a) {
             changes.push({ a, old:a.text, next:chosen.a });
             a.text = chosen.a;
           }
         }
         if (q.name !== candidates[0].q) {
           const chosen = candidates[0].q;
           changes.push({ a:q, key:'name', old:q.name, next:chosen });
           q.name = chosen;
         }
       }
     }
     for (const [k,v] of Object.entries(o)) {
       if (k === 'mainEntity' && o['@type'] === 'FAQPage') continue;
       if (v && typeof v === 'object') walk(v);
     }
   }
   walk(data);
   if (!changes.length) return all;
   let encoded = JSON.stringify(data, /\n/.test(body.trim()) ? 2 : undefined);
   encoded = encoded.replace(/</g, '\\u003c');
   return open + (body.startsWith('\n') ? '\n' : '') + encoded + (body.endsWith('\n') ? '\n' : '') + close;
 });
}

function stateFor(html, rel) {
 for (const p of rel.split('/')) if (states.has(p)) return states.get(p);
 const title = /<h1\b[^>]*>([\s\S]*?)<\/h1>/i.exec(html);
 if (title) {
   const t = plain(title[1]);
   for (const st of [...states.values()].sort((a,b) => b.name.length-a.name.length)) {
     if (t.includes(st.name)) {
       // "Washington, DC" is not used as a separate page here.
       return st;
     }
   }
 }
 return null;
}

function liheapTarget(html, rel) {
 const st = stateFor(html, rel);
 if (!st) return { url:DIRECTORY, label:'state LIHEAP plans', generic:true };
 const url = st.abbr === 'IN' ? INDIANA : 'https://liheapch.acf.gov/docs/2027/state-plans/' + st.abbr + '_Plan_2027.pdf';
 // Reuse a state-specific LIHEAP plan or office already linked on this page.
 for (const m of html.matchAll(/<a\b[^>]*\bhref=["'](https?:\/\/[^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
   const href = decode(m[1]);
   if (href === url) return {url:href,label:st.name+' LIHEAP'};
   if (/^https?:\/\/liheapch\.acf\.(?:gov|hhs\.gov)\/profiles\//i.test(href)) {
     const profile = href.split('/').pop().toLowerCase();
     if (profile.replace(/[^a-z]/g,'').replace(/htm$/,'') === st.name.toLowerCase().replace(/[^a-z]/g,''))
       return {url:href,label:st.name+' LIHEAP'};
   }
   const indiana = st.abbr === 'IN' && href.includes('in.gov/ihcda');
   const pa = st.abbr === 'PA' && /(?:^|\/\/|\.)pa\.gov\//i.test(href) && /liheap/i.test(href);
   if (indiana || pa) return {url:href,label:st.name+' LIHEAP'};
 }
 return {url,label:st.name+' LIHEAP'};
}

function escAttr(s) { return s.split('&').join('&amp;').split('"').join('&quot;'); }

function applyFinalFixes(html, rel) {
 let s = html;
 const hasLiheap = /liheap|heating assistance|low.income home energy/i.test(s);
 let target = null;
 const getTarget = () => target || (target = liheapTarget(html, rel));

 function content(text, mode) {
   let t = text;
   if (hasLiheap || /Typical heating assistance ranges from \$200/.test(t)) {
     const replacement = () => {
       const dest = getTarget();
       const label = mode === 'html'
         ? '<a href="' + escAttr(dest.url) + '" target="_blank" rel="noopener noreferrer">' + dest.label + '</a>'
         : dest.label;
       const long = 'Benefit amounts vary by state; see ' + dest.label + '.';
       return long.split(/\s+/).length < 9
         ? 'Benefit amounts vary by state; see ' + label + '.'
         : 'Benefits vary: see ' + label + '.';
     };
     t = t.replace(/(?:Typical heating assistance ranges from|Typical heating assistance is|Heating assistance typically ranges from)\s+\$200\s*(?:to|–|-|&ndash;)\s*(?:over\s*)?\$1,000\s+per season(?:\s*\([^)<]*\))?\.?/gi, () => replacement());
     t = t.replace(/LIHEAP pays a one-time cash grant, from \$200 to \$1,000 depending on household size, income and fuel type, straight to the utility or fuel dealer, and it does not have to be repaid\./g,
       () => 'LIHEAP pays a one-time cash grant straight to the utility or fuel dealer, and it does not have to be repaid. ' + replacement());
     t = t.replace(/Benefits vary by state but can range from \$200 to over \$1,000\./gi, () => replacement());
   }

   const simples = [
     ['(2027 resources; 2026 income limits)', '(2027 resources; latest published (2026) income limits)'],
     ['MSP (2027 resources; 2026 income)', 'MSP (2027 resources; latest published (2026) income limits)'],
     ['Medicare Savings Programs (2027 resources; 2026 income)', 'Medicare Savings Programs (2027 resources; latest published (2026) income)'],
     ['Income fits inside the 2026 HHS FPL federal QMB baseline', 'Income fits inside the latest published (2026) HHS FPL federal QMB baseline'],
     ['Income fits inside the 2026 HHS FPL SLMB baseline', 'Income fits inside the latest published (2026) HHS FPL SLMB baseline'],
     ['Income fits inside the 2026 HHS FPL QI baseline', 'Income fits inside the latest published (2026) HHS FPL QI baseline'],
     ['through Dec 31, 2026 allow up to 3 prior calendar months', 'before Jan 1, 2027 allowed up to 3 prior calendar months'],
     ['Part D Extra Help (LIS) Limits (2026 HHS FPL income limits)', 'Part D Extra Help (LIS) Limits (latest published 2026 HHS FPL income limits)']
   ];
   for (const [a,b] of simples) t = t.split(a).join(b);

   t = t.replace(/(Federal Medicare Extra Help|Extra Help) is open to single people with income under \(2026 HHS FPL\) (\$[\d,]+)\./g,
     (_, prefix, amount) => prefix + ': single-person income limit ' + amount + '. Based on latest published (2026) HHS FPL.');

   if (rel.startsWith('medicaid/') || rel.startsWith('long-term-care/')) {
     t = t.replace(/If you apply for long-term care Medicaid in ([^<>"]+?) before Jan(?:uary)? 1, 2027/g, (_, place) => 'If you applied for long-term care Medicaid in ' + place + ' before Jan 1, 2027');
     t = t.replace(/((?:before Jan(?:uary)?\.?\s*1,? 2027|through Dec(?:ember)?\.?\s*31,? 2026)(?:<\/strong>)?,\s+)federal law (allows|permits)\b/gi,
       (_, prefix, verb) => prefix + 'federal law ' + (verb.toLowerCase()==='allows'?'allowed':'permitted'));
     // Only sentences describing the expired pre-2027 retroactive-coverage rule.
     t = t.replace(/\bfederal law allows\b[^"<>]*?(?:<[^>]+>[^"<>]*?)*?(?=\.|<\/li>|"|$)/gi, sentence => {
       if (/(?:before Jan(?:uary)?\.?\s*1,? 2027|through Dec(?:ember)?\.?\s*31,? 2026|by Dec(?:ember)?\.?\s*31,? 2026)/i.test(sentence) && /(?:3|three)\s+(?:<[^>]+>)*\s*(?:calendar )?months/i.test(sentence)) {
         return sentence.replace(/^federal law allows/i, x => x.slice(0,-6) + 'allowed');
       }
       return sentence;
     });
   }
   return t;
 }

 // Process scripts separately so HTML links are never inserted into structured data.
 let out = '';
 let pos = 0;
 for (const m of s.matchAll(/<script\b([^>]*)>[\s\S]*?<\/script\s*>|<meta\b(?:"[^"]*"|'[^']*'|[^'">])*>/gi)) {
   out += content(s.slice(pos,m.index), 'html');
   let block = m[0];
  if (/^<meta/i.test(block)) {
    block = content(block, "text");
  } else if (/application\/ld\+json/i.test(m[1])) {
     block = block.replace(/^(<script\b[^>]*>)([\s\S]*?)(<\/script\s*>)$/i, (all,open,body,close) => {
       // Avoid reserializing unaffected blocks.
       const test = content(body,'text');
       if (test === body) return all;
       const data = JSON.parse(body);
       function rec(o) {
         if (typeof o === 'string') return content(o,'text');
         if (Array.isArray(o)) return o.map(rec);
         if (o && typeof o === 'object') {
           for (const k of Object.keys(o)) o[k] = rec(o[k]);
         }
         return o;
       }
       return open + JSON.stringify(rec(data)).replace(/</g,'\\u003c') + close;
     });
   } else {
     block = content(block,'text');
   }
   out += block;
   pos = m.index + m[0].length;
 }
 out += content(s.slice(pos),'html');

 return syncFaqs(out,rel);
}

module.exports = { applyFinalFixes, plain, visibleFaqs, elements };
