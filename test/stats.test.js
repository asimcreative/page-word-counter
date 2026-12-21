'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const W = require('../extension/lib/stats.js');

test('words: punctuation, contractions, numbers and hyphenated compounds', () => {
  assert.deepEqual(W.words("Don't stop: it's 3.14, well-known and state-of-the-art!"), [
    "Don't",
    'stop',
    "it's",
    '3.14',
    'well-known',
    'and',
    'state-of-the-art'
  ]);
});

test('words: dashes split, stray hyphens do not glue words', () => {
  assert.deepEqual(W.words('well—known'), ['well', 'known']);
  assert.deepEqual(W.words('one - two'), ['one', 'two']);
  assert.deepEqual(W.words('co‑op'), ['co‑op']);
});

test('words: Urdu text is segmented on word boundaries, punctuation excluded', () => {
  const text = 'پاکستان کا دارالحکومت اسلام آباد ہے۔ کیا آپ نے یہ کتاب پڑھی؟';
  const list = W.words(text, 'ur');
  assert.equal(list.length, 12);
  assert.equal(list[0], 'پاکستان');
  assert.ok(!list.some((w) => /[۔؟]/.test(w)));
});

test('words: zero-width non-joiner stays inside a word', () => {
  assert.deepEqual(W.words('کتاب‌ها خوب'), ['کتاب‌ها', 'خوب']);
});

test('characters count graphemes, with and without spaces', () => {
  assert.deepEqual(W.characters('Hi there'), { withSpaces: 8, withoutSpaces: 7 });
  assert.deepEqual(W.characters('é 👍🏽'), { withSpaces: 3, withoutSpaces: 2 });
  assert.deepEqual(W.characters('سلام دنیا'), { withSpaces: 9, withoutSpaces: 8 });
  assert.deepEqual(W.characters(''), { withSpaces: 0, withoutSpaces: 0 });
});

test('sentences: abbreviations and initials do not end a sentence', () => {
  const text = 'Mr. Smith met Dr. Jones at 9 a.m. today. J. K. Rowling wrote books, e.g. novels. Really? Yes!';
  assert.deepEqual(W.sentences(text), [
    'Mr. Smith met Dr. Jones at 9 a.m. today.',
    'J. K. Rowling wrote books, e.g. novels.',
    'Really?',
    'Yes!'
  ]);
});

test('sentences: "no." is an abbreviation only before a number', () => {
  assert.deepEqual(W.sentences('He said no. Then he left.'), ['He said no.', 'Then he left.']);
  assert.deepEqual(W.sentences('See No. 5 and fig. 2 here. Done.'), ['See No. 5 and fig. 2 here.', 'Done.']);
});

test('sentences: an abbreviation at the end of a line or paragraph ends the sentence', () => {
  assert.deepEqual(W.sentences('We work at Acme Inc.\n\nIt was founded in 1990.'), ['We work at Acme Inc.', 'It was founded in 1990.']);
  assert.deepEqual(W.sentences('Open until 5 p.m.\nClosed on Sunday.'), ['Open until 5 p.m.', 'Closed on Sunday.']);
  assert.deepEqual(W.sentences('Ask Dr. Khan first.'), ['Ask Dr. Khan first.']);
});

test('sentences: Urdu full stop and question mark', () => {
  assert.equal(W.sentences('یہ پہلا جملہ ہے۔ کیا یہ دوسرا ہے؟ ہاں').length, 3);
});

test('sentences: lines without letters are ignored', () => {
  assert.equal(W.sentences('Hello world. ... !!! ').length, 1);
  assert.equal(W.sentences('... !!! --').length, 0);
});

test('paragraphs: blank lines first, single line breaks otherwise', () => {
  assert.equal(W.paragraphs('One.\nStill one.\n\nTwo.\n  \nThree.').length, 3);
  assert.equal(W.paragraphs('One\nTwo\nThree').length, 3);
  assert.equal(W.paragraphs('\n\n  \n').length, 0);
});

test('reading and speaking time', () => {
  assert.equal(W.durationSeconds(238, 238), 60);
  assert.equal(W.durationSeconds(1000, 150), 400);
  assert.equal(W.formatDuration(0), '0 sec');
  assert.equal(W.formatDuration(45), '45 sec');
  assert.equal(W.formatDuration(120), '2 min');
  assert.equal(W.formatDuration(200), '3 min 20 sec');
  assert.equal(W.formatDuration(3900), '1 h 5 min');
  assert.equal(W.formatDuration(7170), '2 h', '1 h 59 min 30 sec rounds up to the next hour');
  assert.equal(W.formatDuration(3629), '1 h');
  assert.equal(W.formatDuration(3630), '1 h 1 min');
});

test('keyword density skips stop words, numbers and single letters', () => {
  const list = W.words("The extension counts words. Words matter, and the extension's counts matter too. 2026 a b Words");
  const top = W.keywordDensity(list, 3);
  assert.deepEqual(
    top.map((k) => [k.word, k.count]),
    [
      ['words', 3],
      ['counts', 2],
      ['extension', 2]
    ]
  );
  assert.equal(Math.round(top[0].density * 10) / 10, Math.round((3 / list.length) * 1000) / 10);
});

test('keyword density handles Urdu stop words', () => {
  const list = W.words('پاکستان کا شہر لاہور ہے اور لاہور پاکستان کا دل ہے۔ لاہور', 'ur');
  assert.deepEqual(W.keywordDensity(list, 2).map((k) => [k.word, k.count]), [
    ['لاہور', 3],
    ['پاکستان', 2]
  ]);
});

test('detectScript', () => {
  assert.equal(W.detectScript('Hello world'), 'latin');
  assert.equal(W.detectScript('یہ اردو ہے'), 'arabic');
  assert.equal(W.detectScript('Hello یہ اردو ہے dunya'), 'mixed');
  assert.equal(W.detectScript('12 34'), 'none');
});

test('syllable estimates for common words', () => {
  for (const [word, n] of [['cat', 1], ['the', 1], ['hello', 2], ['simple', 2], ['table', 2], ['makes', 1], ['jumped', 1], ['readability', 5]]) {
    assert.equal(W.syllables(word), n, word);
  }
});

test('Flesch reading ease: simple text scores higher than dense text', () => {
  const simple = 'The cat sat on the mat. The dog ran to the park. We had fun in the sun.';
  const dense =
    'Comprehensive organizational methodologies necessitate considerable interdisciplinary collaboration, particularly regarding infrastructural modernization initiatives.';
  const a = W.analyze(simple);
  const b = W.analyze(dense + ' ' + dense);
  assert.ok(a.flesch.score > 90, `simple ${a.flesch.score}`);
  assert.equal(a.flesch.label, 'Very easy');
  assert.ok(b.flesch.score < 10, `dense ${b.flesch.score}`);
  assert.equal(b.flesch.label, 'Very difficult');
});

test('Flesch is not given for Urdu, other languages or very short text', () => {
  assert.equal(W.analyze('یہ ایک سادہ جملہ ہے جو اردو میں لکھا گیا ہے اور کافی لمبا ہے۔').flesch.score, null);
  assert.equal(W.analyze('Das ist ein einfacher Satz mit genug Wörtern für den Test hier.', { lang: 'de' }).flesch.reason, 'English text only');
  assert.equal(W.analyze('Too short.').flesch.reason, 'Needs at least 10 words');
});

test('fleschLabel bands', () => {
  assert.equal(W.fleschLabel(95), 'Very easy');
  assert.equal(W.fleschLabel(65), 'Standard');
  assert.equal(W.fleschLabel(45), 'Difficult');
  assert.equal(W.fleschLabel(-20), 'Very difficult');
});

test('analyze puts it all together', () => {
  const text = 'Writing clear text helps readers.\n\nShort sentences work well. Long ones can too, with care.';
  const r = W.analyze(text, { readingWpm: 200, speakingWpm: 100 });
  assert.equal(r.words, 15);
  assert.equal(r.sentences, 3);
  assert.equal(r.paragraphs, 2);
  assert.equal(r.characters, text.length);
  assert.equal(r.readingSeconds, 5);
  assert.equal(r.speakingSeconds, 9);
  assert.equal(r.averageSentenceWords, 5);
  assert.equal(r.script, 'latin');
  assert.ok(r.keywords.length > 0);
});

test('unique words ignore case and possessive endings', () => {
  const r = W.analyze("The editor's edit. The Editor edits; the editor EDITS.");
  assert.equal(r.words, 9);
  assert.equal(r.uniqueWords, 4); // the, editor, edit, edits
});

test('long sentences are those over 25 words', () => {
  const long = Array.from({ length: 26 }, (_, i) => `Word${i}`).join(' ') + '.';
  const exact = Array.from({ length: 25 }, (_, i) => `Term${i}`).join(' ') + '.';
  const r = W.analyze(`${long} ${exact} Short one.`);
  assert.equal(r.sentences, 3);
  assert.equal(r.longSentences, 1);
  assert.equal(W.LONG_SENTENCE_WORDS, 25);
});
