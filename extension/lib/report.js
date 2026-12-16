/*
 * Labels, number formatting, reading-speed settings and the plain-text
 * report that the popup copies to the clipboard.
 */
(function (root, factory) {
  const stats = typeof module === 'object' && module.exports ? require('./stats.js') : root.WordStats;
  const api = factory(stats);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.WordReport = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (W) {
  'use strict';

  const SOURCE_LABELS = {
    selection: 'Selected text',
    article: 'Main article',
    main: 'Main content',
    block: 'Largest text block',
    page: 'Whole page',
    paste: 'Pasted text'
  };

  const SCRIPT_LABELS = {
    latin: 'Latin script',
    arabic: 'Urdu / Arabic script',
    mixed: 'Mixed scripts',
    other: 'Other script',
    none: 'No letters'
  };

  const WPM_LIMITS = { reading: [50, 1000], speaking: [50, 400] };

  const numberFormat = new Intl.NumberFormat('en-US');
  const formatNumber = (n) => numberFormat.format(n);

  function clampWpm(value, kind, fallback) {
    const [min, max] = WPM_LIMITS[kind];
    const n = Math.round(Number(value));
    return Number.isFinite(n) && n > 0 ? Math.min(max, Math.max(min, n)) : fallback;
  }

  function normalizeSettings(raw) {
    const input = raw && typeof raw === 'object' ? raw : {};
    return {
      readingWpm: clampWpm(input.readingWpm, 'reading', W.DEFAULT_READING_WPM),
      speakingWpm: clampWpm(input.speakingWpm, 'speaking', W.DEFAULT_SPEAKING_WPM)
    };
  }

  function formatPercent(value) {
    return `${(Math.round(value * 10) / 10).toFixed(1)}%`;
  }

  /**
   * Plain-text report. meta: { source, title, url }.
   */
  function formatReport(report, meta) {
    const info = meta || {};
    const lines = ['Word count report'];
    const source = SOURCE_LABELS[info.source] || 'Text';
    lines.push(`Source: ${source}${info.title ? ` of "${info.title}"` : ''}`);
    if (info.url) lines.push(`Page: ${info.url}`);
    lines.push(`Script: ${SCRIPT_LABELS[report.script] || report.script}`);
    lines.push('');
    lines.push(`Words: ${formatNumber(report.words)}`);
    lines.push(`Unique words: ${formatNumber(report.uniqueWords)}`);
    lines.push(`Characters: ${formatNumber(report.characters)}`);
    lines.push(`Characters without spaces: ${formatNumber(report.charactersNoSpaces)}`);
    lines.push(`Sentences: ${formatNumber(report.sentences)}`);
    lines.push(`Paragraphs: ${formatNumber(report.paragraphs)}`);
    lines.push(`Average sentence length: ${report.averageSentenceWords} words`);
    lines.push(`Long sentences (over ${W.LONG_SENTENCE_WORDS} words): ${formatNumber(report.longSentences)}`);
    lines.push(`Reading time: ${W.formatDuration(report.readingSeconds)} (at ${report.readingWpm} wpm)`);
    lines.push(`Speaking time: ${W.formatDuration(report.speakingSeconds)} (at ${report.speakingWpm} wpm)`);
    lines.push(
      report.flesch.score === null
        ? `Flesch reading ease: not available (${report.flesch.reason})`
        : `Flesch reading ease (estimate): ${report.flesch.score} - ${report.flesch.label}`
    );
    if (report.keywords.length) {
      lines.push('');
      lines.push(`Top ${report.keywords.length} keywords (stop words excluded):`);
      report.keywords.forEach((k, i) => {
        lines.push(`${String(i + 1).padStart(2, ' ')}. ${k.word} - ${k.count} (${formatPercent(k.density)})`);
      });
    }
    return lines.join('\n');
  }

  return { SOURCE_LABELS, SCRIPT_LABELS, WPM_LIMITS, formatNumber, formatPercent, normalizeSettings, formatReport };
});
