'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { JSDOM } = require('jsdom');
const P = require('../extension/lib/extract.js');

const LOREM =
  'Reading time estimates help writers plan articles and help readers decide when to read them. ' +
  'This paragraph is long enough to count as real content for the heuristics used by the extension.';

function page(body, lang = 'en') {
  return new JSDOM(`<!doctype html><html lang="${lang}"><head><title>Test page</title></head><body>${body}</body></html>`, {
    url: 'https://example.com/post'
  }).window;
}

test('collectParagraphs makes one paragraph per block and skips scripts, forms and hidden nodes', () => {
  const win = page(`<div id="r">
    <h1>Title</h1>
    <p>First <b>bold</b> line<br>after break</p>
    <ul><li>One</li><li>Two</li></ul>
    <script>var x = 1;</script><style>p{}</style>
    <form><label>Name</label><input value="x"></form>
    <p hidden>secret</p><p style="display:none">gone</p><p aria-hidden="true">icon</p>
    <table><tr><td>a</td><td>b</td></tr></table>
    <pre>code   keeps
lines</pre>
  </div>`);
  const paragraphs = P.collectParagraphs(win.document.getElementById('r'), win, true);
  assert.deepEqual(paragraphs, ['Title', 'First bold line after break', 'One', 'Two', 'a b', 'code keeps lines']);
});

test('main content prefers the largest <article>', () => {
  const win = page(`
    <header><h1>Site name</h1><nav><a href="/">Home</a></nav></header>
    <article><h2>Small teaser</h2><p>Short.</p></article>
    <article><h1>Real post</h1><p>${LOREM}</p><p>${LOREM}</p><footer>Tags: a, b</footer></article>
    <footer>Copyright</footer>`);
  const main = P.mainContent(win.document, win);
  assert.equal(main.source, 'article');
  assert.equal(main.paragraphs[0], 'Real post');
  assert.equal(main.paragraphs.length, 3, 'article footer is left out');
});

test('falls back to <main> when articles are too short', () => {
  const win = page(`<article><p>Tiny.</p></article><main><h1>Docs</h1><p>${LOREM}</p><p>${LOREM}</p><aside>Related links</aside></main>`);
  const main = P.mainContent(win.document, win);
  assert.equal(main.source, 'main');
  assert.ok(!main.paragraphs.includes('Related links'));
});

test('falls back to the element with the most paragraph text', () => {
  const win = page(`
    <div class="menu"><p><a href="/a">A link that is long enough to be scored</a> <a href="/b">Another long menu link</a></p></div>
    <div class="layout"><div class="content"><p>${LOREM}</p><p>${LOREM}</p><p>${LOREM}</p></div><div class="side"><p>Short side note that is here.</p></div></div>`);
  const main = P.mainContent(win.document, win);
  assert.equal(main.source, 'block');
  assert.equal(main.paragraphs.length, 3);
  assert.equal(P.largestTextBlock(win.document).className, 'content');
});

test('uses the whole page, minus navigation and footers, when nothing stands out', () => {
  const win = page('<header>Brand</header><nav>Menu</nav><div>Hello there</div><footer>Bye</footer>');
  assert.deepEqual(P.mainContent(win.document, win), { source: 'page', paragraphs: ['Hello there'] });
});

test('a form that wraps the whole page is content, a form to fill in is not', () => {
  const win = page(`<form id="aspnetForm">
    <header>Site name</header><nav><a href="/">Home</a></nav>
    <div>Opening hours are nine to five.</div>
    <div>Closed on Sunday.</div>
    <footer>Copyright</footer>
  </form>
  <form><p>Subscribe to our newsletter</p><label>Email</label><input></form>`);
  assert.deepEqual(P.mainContent(win.document, win), {
    source: 'page',
    paragraphs: ['Opening hours are nine to five.', 'Closed on Sunday.']
  });
});

test('selection: paragraphs of the selected range', () => {
  const win = page(`<p id="a">Alpha beta.</p><p id="b">Gamma delta.</p><p id="c">Not selected.</p>`);
  const doc = win.document;
  const range = doc.createRange();
  range.setStart(doc.getElementById('a').firstChild, 6);
  range.setEnd(doc.getElementById('b').firstChild, 5);
  win.getSelection().addRange(range);
  assert.deepEqual(P.selectionContent(win), { source: 'selection', paragraphs: ['beta.', 'Gamma'] });
});

test('selection: nothing selected gives null; text fields use their own selection', () => {
  const win = page('<p>Text</p><textarea id="t">one two\n\nthree</textarea>');
  assert.equal(P.selectionContent(win), null);
  const ta = win.document.getElementById('t');
  ta.focus();
  ta.setSelectionRange(4, 14);
  assert.deepEqual(P.selectionContent(win), { source: 'selection', paragraphs: ['two', 'three'] });
});

test('extractPage returns title, URL, language, selection and main content', () => {
  const win = page(`<article><h1>Post</h1><p>${LOREM}</p><p>${LOREM}</p></article>`, 'en-GB');
  const data = P.extractPage(win);
  assert.equal(data.title, 'Test page');
  assert.equal(data.url, 'https://example.com/post');
  assert.equal(data.lang, 'en-GB');
  assert.equal(data.selection, null);
  assert.equal(data.main.source, 'article');
  assert.equal(data.main.text.split('\n\n').length, 3);
});

test('Urdu article text is extracted intact', () => {
  const urdu = 'لاہور پاکستان کا دوسرا سب سے بڑا شہر ہے اور اپنی تاریخ، باغات اور کھانوں کے لیے مشہور ہے۔ '.repeat(4);
  const win = page(`<article dir="rtl"><h1>لاہور</h1><p>${urdu}</p></article>`, 'ur');
  const data = P.extractPage(win);
  assert.equal(data.lang, 'ur');
  assert.equal(data.main.source, 'article');
  assert.ok(data.main.text.startsWith('لاہور\n\nلاہور پاکستان'));
});
