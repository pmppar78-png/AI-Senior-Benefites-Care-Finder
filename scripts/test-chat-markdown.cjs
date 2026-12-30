
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

const src = fs.readFileSync(path.join(__dirname, '..', 'script.js'), 'utf8');
const start = src.indexOf('const NON_SPONSORED_HOSTS');
const end = src.indexOf('async function sendMessage');
assert(start >= 0 && end > start, 'Chat renderer found');
const context = { URL };
vm.createContext(context);
vm.runInContext(src.slice(start, end) + '\nthis.linkify = linkify; this.renderMarkdown = renderMarkdown;', context);
const render = context.linkify;

const samples = [
  ['Markdown label', '[Check Medicaid](https://www.medicaid.gov/)',
    (h) => /<a href="https:\/\/www\.medicaid\.gov\/" target="_blank" rel="noopener noreferrer"[^>]*>Check Medicaid<\/a>/.test(h)],
  ['HTTP Markdown link', '[CMS](http://www.cms.gov/)',
    (h) => h.includes('href="http://www.cms.gov/"') && h.includes('>CMS</a>')],
  ['Bare URL query string', 'See https://www.medicaid.gov/search?a=1&b=2&c=3.',
    (h) => h.includes('href="https://www.medicaid.gov/search?a=1&amp;b=2&amp;c=3"') && h.endsWith('</a>.</p>')],
  ['Markdown URL query string', '[Search](https://www.medicaid.gov/search?a=1&b=two_three)',
    (h) => h.includes('href="https://www.medicaid.gov/search?a=1&amp;b=two_three"') && h.includes('>Search</a>')],
  ['JavaScript link', '[Unsafe](javascript:alert(1))',
    (h) => h === '<p>Unsafe</p>'],
  ['Other non-HTTP links', '[Data](data:text/html,test) [File](file:///tmp/a) [Relative](/medicaid/)',
    (h) => h.startsWith('<p>Data File <a href="/medicaid/"') && h.includes('>Relative</a>') && !h.includes('data:text') && !h.includes('file:///')],
  ['Unsafe destination containing a URL', '[Hidden](javascript:https://www.cms.gov/)',
    (h) => h === '<p>Hidden</p>'],
  ['Escaped label', '[<img src=x onerror=alert(1)>](https://www.cms.gov/)',
    (h) => h.includes('&lt;img src=x onerror=alert(1)&gt;') && !h.includes('<img')],
  ['Italic', 'This is *important* information.',
    (h) => h === '<p>This is <em>important</em> information.</p>'],
  ['Bold and italic', '**Bold text** and *italic text*.',
    (h) => h === '<p><strong>Bold text</strong> and <em>italic text</em>.</p>'],
  ['Lists, headings and paragraphs', '### Heading\n\n- **First** item\n- Second item\n\nNext paragraph.',
    (h) => h === '<h4>Heading</h4><ul><li><strong>First</strong> item</li><li>Second item</li></ul><p>Next paragraph.</p>'],
  ['Escaped HTML', '<script>alert(1)<\/script>',
    (h) => h === '<p>&lt;script&gt;alert(1)&lt;/script&gt;</p>'],
  ['Attribute quote', '[Quoted](https://www.cms.gov/?q="test")',
    (h) => !h.includes('?q="test') && h.includes('&quot;test&quot;')]
];
for (const [name, input, check] of samples) {
  const output = render(input);
  assert(check(output), name + '\nInput: ' + input + '\nOutput: ' + output);
  console.log('PASS ' + name + ': ' + output);
}
console.log(samples.length + ' chat Markdown samples passed.');
