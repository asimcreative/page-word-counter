'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const W = require('../extension/lib/stats.js');
const R = require('../extension/lib/report.js');

test('settings default to 238 and 150 wpm and are clamped to sane ranges', () => {
  assert.deepEqual(R.normalizeSettings(undefined), { readingWpm: 238, speakingWpm: 150 });
  assert.deepEqual(R.normalizeSettings({ readingWpm: '300', speakingWpm: 130.6 }), { readingWpm: 300, speakingWpm: 131 });
  assert.deepEqual(R.normalizeSettings({ readingWpm: 5000, speakingWpm: 1 }), { readingWpm: 1000, speakingWpm: 50 });
  assert.deepEqual(R.normalizeSettings({ readingWpm: 'fast', speakingWpm: -5 }), { readingWpm: 238, speakingWpm: 150 });
});

test('number and percent formatting', () => {
  assert.equal(R.formatNumber(1234567), '1,234,567');
  assert.equal(R.formatPercent(2), '2.0%');
  assert.equal(R.formatPercent(0.04999), '0.0%');
  assert.equal(R.formatPercent(12.345), '12.3%');
});

test('formatReport lists every figure, the Flesch estimate and keywords', () => {
  const text =
    'Good writing is clear writing. Clear writing uses short words and short sentences. Readers enjoy clear writing.';
  const report = W.analyze(text, { readingWpm: 200, speakingWpm: 100 });
  const out = R.formatReport(report, { source: 'article', title: 'Style guide', url: 'https://example.com/style' });
  const lines = out.split('\n');
  assert.equal(lines[0], 'Word count report');
  assert.equal(lines[1], 'Source: Main article of "Style guide"');
  assert.equal(lines[2], 'Page: https://example.com/style');
  assert.equal(lines[3], 'Script: Latin script');
  assert.ok(lines.includes(`Words: ${report.words}`));
  assert.ok(lines.includes('Sentences: 3'));
  assert.ok(lines.includes('Paragraphs: 1'));
  assert.ok(lines.includes('Unique words: 11'));
  assert.ok(lines.includes('Long sentences (over 25 words): 0'));
  assert.ok(lines.includes(`Reading time: ${W.formatDuration(report.readingSeconds)} (at 200 wpm)`));
  assert.ok(lines.some((l) => /^Flesch reading ease \(estimate\): -?\d+(\.\d)? - [A-Z]/.test(l)));
  assert.ok(lines.includes('Top 9 keywords (stop words excluded):'));
  assert.equal(lines[lines.indexOf('Top 9 keywords (stop words excluded):') + 1], ' 1. writing - 4 (23.5%)');
});

test('formatReport explains when Flesch does not apply', () => {
  const report = W.analyze('یہ اردو کا ایک جملہ ہے۔');
  const out = R.formatReport(report, { source: 'paste' });
  assert.match(out, /Source: Pasted text\n/);
  assert.match(out, /Script: Urdu \/ Arabic script/);
  assert.match(out, /Flesch reading ease: not available \(English text only\)/);
});
