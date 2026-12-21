/*
 * Text statistics: words, characters, sentences, paragraphs, reading and
 * speaking time, keyword density and Flesch reading ease. Pure functions,
 * Unicode-aware through Intl.Segmenter (with a regex fallback), so English
 * and Urdu (Arabic script) text are both counted correctly.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.WordStats = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const HAS_SEGMENTER = typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function';
  const DEFAULT_READING_WPM = 238; // average silent reading speed for adult non-fiction
  const DEFAULT_SPEAKING_WPM = 150; // comfortable presentation pace
  const HYPHENS = new Set(['-', '\u2010', '\u2011']);
  const LONG_SENTENCE_WORDS = 25; // a common plain-language guideline

  // prettier-ignore
  const STOPWORDS_EN = new Set([
    'a', 'about', 'above', 'after', 'again', 'against', 'all', 'also', 'am', 'an', 'and', 'any', 'are', 'aren\'t', 'as', 'at',
    'be', 'because', 'been', 'before', 'being', 'below', 'between', 'both', 'but', 'by', 'can', 'can\'t', 'cannot', 'could',
    'couldn\'t', 'did', 'didn\'t', 'do', 'does', 'doesn\'t', 'doing', 'don\'t', 'down', 'during', 'each', 'even', 'ever', 'every',
    'few', 'for', 'from', 'further', 'get', 'gets', 'got', 'had', 'hadn\'t', 'has', 'hasn\'t', 'have', 'haven\'t', 'having', 'he',
    'he\'d', 'he\'ll', 'he\'s', 'her', 'here', 'here\'s', 'hers', 'herself', 'him', 'himself', 'his', 'how', 'how\'s', 'however',
    'i', 'i\'d', 'i\'ll', 'i\'m', 'i\'ve', 'if', 'in', 'into', 'is', 'isn\'t', 'it', 'it\'s', 'its', 'itself', 'just', 'let\'s',
    'like', 'many', 'may', 'me', 'might', 'more', 'most', 'much', 'must', 'mustn\'t', 'my', 'myself', 'no', 'nor', 'not', 'now',
    'of', 'off', 'on', 'once', 'one', 'only', 'or', 'other', 'ought', 'our', 'ours', 'ourselves', 'out', 'over', 'own', 'same',
    'shall', 'shan\'t', 'she', 'she\'d', 'she\'ll', 'she\'s', 'should', 'shouldn\'t', 'so', 'some', 'such', 'than', 'that',
    'that\'s', 'the', 'their', 'theirs', 'them', 'themselves', 'then', 'there', 'there\'s', 'these', 'they', 'they\'d',
    'they\'ll', 'they\'re', 'they\'ve', 'this', 'those', 'though', 'through', 'to', 'too', 'under', 'until', 'up', 'upon', 'us',
    'very', 'was', 'wasn\'t', 'we', 'we\'d', 'we\'ll', 'we\'re', 'we\'ve', 'were', 'weren\'t', 'what', 'what\'s', 'when',
    'when\'s', 'where', 'where\'s', 'whether', 'which', 'while', 'who', 'who\'s', 'whom', 'whose', 'why', 'why\'s', 'will',
    'with', 'within', 'without', 'won\'t', 'would', 'wouldn\'t', 'yet', 'you', 'you\'d', 'you\'ll', 'you\'re', 'you\'ve',
    'your', 'yours', 'yourself', 'yourselves'
  ]);

  // Common Urdu function words (postpositions, auxiliaries, pronouns, conjunctions).
  // prettier-ignore
  const STOPWORDS_UR = new Set([
    'کا', 'کی', 'کے', 'کو', 'سے', 'میں', 'نے', 'پر', 'تک', 'اور', 'یا', 'لیکن', 'مگر', 'کہ', 'تو', 'بھی', 'ہی', 'نہ', 'نہیں',
    'ہے', 'ہیں', 'تھا', 'تھی', 'تھے', 'تھیں', 'ہو', 'ہوں', 'ہوا', 'ہوئی', 'ہوئے', 'ہوتا', 'ہوتی', 'ہوتے', 'گا', 'گی', 'گے',
    'رہا', 'رہی', 'رہے', 'کر', 'کرنا', 'کرتے', 'کیا', 'گیا', 'گئی', 'گئے', 'یہ', 'وہ', 'اس', 'ان', 'اُس', 'اِس', 'اُن',
    'جو', 'جس', 'جن', 'جب', 'اب', 'پھر', 'ایک', 'ہم', 'آپ', 'تم', 'مجھے', 'ہمیں', 'اپنے', 'اپنی', 'اپنا', 'لیے', 'لئے',
    'آتا', 'آتی', 'آتے', 'ساتھ', 'بعد', 'پہلے', 'والا', 'والی', 'والے', 'چاہیے', 'سکتا', 'سکتی', 'سکتے', 'دیا', 'دی', 'دیے', 'لیا', 'جا', 'جاتا',
    'جاتی', 'جاتے', 'ہر', 'کچھ', 'کوئی', 'کیونکہ', 'اگر', 'بہت', 'سب', 'یہاں', 'وہاں'
  ]);

  // Abbreviations that end with a period but rarely end a sentence.
  const ABBREVIATIONS = new Set([
    'mr', 'mrs', 'ms', 'dr', 'prof', 'sr', 'jr', 'st', 'vs', 'e.g', 'i.e', 'inc', 'ltd', 'co', 'approx', 'dept',
    'est', 'mt', 'u.s', 'u.k', 'a.m', 'p.m', 'jan', 'feb', 'mar', 'apr', 'jun', 'jul', 'aug', 'sep', 'sept', 'oct', 'nov', 'dec'
  ]);

  // Ordinary words that are abbreviations only in front of a number: "No. 5", "fig. 2".
  const ABBREVIATIONS_BEFORE_NUMBER = new Set(['no', 'nos', 'fig', 'figs', 'vol', 'p', 'pp', 'ch', 'sec']);

  // -------------------------------------------------------------------------
  // Counting
  // -------------------------------------------------------------------------

  function segmenter(locale, granularity) {
    try {
      return new Intl.Segmenter(locale || undefined, { granularity });
    } catch (e) {
      return new Intl.Segmenter(undefined, { granularity });
    }
  }

  /**
   * Words in reading order. Hyphenated compounds ("well-known") count as one
   * word, like most word processors; dashes ("well—known") split words.
   */
  function words(text, locale) {
    const source = String(text || '');
    if (!HAS_SEGMENTER) {
      return source.match(/[\p{L}\p{M}\p{N}]+(?:['’‐‑-][\p{L}\p{M}\p{N}]+)*/gu) || [];
    }
    const out = [];
    let joinNext = false;
    let lastEnd = -1;
    for (const part of segmenter(locale, 'word').segment(source)) {
      if (part.isWordLike) {
        if (joinNext && part.index === lastEnd) out[out.length - 1] += source.slice(lastEnd - 1, part.index) + part.segment;
        else out.push(part.segment);
        joinNext = false;
        lastEnd = part.index + part.segment.length;
      } else if (HYPHENS.has(part.segment) && out.length && part.index === lastEnd) {
        joinNext = true;
        lastEnd = part.index + part.segment.length;
      } else {
        joinNext = false;
      }
    }
    return out;
  }

  /** User-perceived characters (grapheme clusters): an emoji or "é" counts once. */
  function graphemes(text) {
    const source = String(text || '');
    if (!HAS_SEGMENTER) return Array.from(source);
    return Array.from(segmenter(undefined, 'grapheme').segment(source), (s) => s.segment);
  }

  function characters(text) {
    const all = graphemes(text);
    return { withSpaces: all.length, withoutSpaces: all.filter((g) => !/^\s+$/u.test(g)).length };
  }

  /** True when `segment` stops at an abbreviation, so `next` continues the sentence. */
  function endsWithAbbreviation(segment, next) {
    // A line break ends the sentence, whatever stands before it.
    const m = /(?:^|[\s(])([\p{L}.]+)\.[^\S\r\n]*$/u.exec(segment);
    if (!m) return false;
    const token = m[1].toLowerCase();
    if (ABBREVIATIONS.has(token)) return true;
    if (ABBREVIATIONS_BEFORE_NUMBER.has(token) && /^\s*\p{N}/u.test(next)) return true;
    return /^\p{Lu}$/u.test(m[1]); // an initial such as "J."
  }

  /** Sentences, with fixes for abbreviations like "Dr." and initials like "J. K.". */
  function sentences(text, locale) {
    const source = String(text || '');
    let parts;
    if (HAS_SEGMENTER) parts = Array.from(segmenter(locale, 'sentence').segment(source), (s) => s.segment);
    else parts = source.split(/(?<=[.!?۔؟])\s+/u);
    const merged = [];
    for (const part of parts) {
      const prev = merged[merged.length - 1];
      if (prev !== undefined && endsWithAbbreviation(prev, part)) merged[merged.length - 1] = prev + part;
      else merged.push(part);
    }
    return merged.map((s) => s.trim()).filter((s) => /[\p{L}\p{N}]/u.test(s));
  }

  /** Paragraphs are separated by blank lines; text without blank lines splits on line breaks. */
  function paragraphs(text) {
    const source = String(text || '');
    const parts = /\n[ \t]*\n/.test(source) ? source.split(/\n[ \t]*\n/) : source.split(/\n+/);
    return parts.map((p) => p.trim()).filter((p) => /[\p{L}\p{N}]/u.test(p));
  }

  // -------------------------------------------------------------------------
  // Time
  // -------------------------------------------------------------------------

  function durationSeconds(wordCount, wpm) {
    const rate = Number(wpm) > 0 ? Number(wpm) : 1;
    return Math.round((wordCount / rate) * 60);
  }

  /** "45 sec", "3 min 20 sec", "1 h 5 min". */
  function formatDuration(seconds) {
    const s = Math.max(0, Math.round(seconds));
    if (s < 60) return `${s} sec`;
    if (s < 3600) {
      const min = Math.floor(s / 60);
      const sec = s % 60;
      return sec ? `${min} min ${sec} sec` : `${min} min`;
    }
    // Round to whole minutes first, so 1 h 59 min 30 sec becomes "2 h", not "1 h 60 min".
    const totalMin = Math.round(s / 60);
    const h = Math.floor(totalMin / 60);
    const min = totalMin % 60;
    return min ? `${h} h ${min} min` : `${h} h`;
  }

  // -------------------------------------------------------------------------
  // Keywords
  // -------------------------------------------------------------------------

  function normalizeWord(word) {
    return word
      .toLocaleLowerCase()
      .replace(/’/g, "'")
      .replace(/'s$/, '');
  }

  function isStopword(word) {
    return STOPWORDS_EN.has(word) || STOPWORDS_UR.has(word);
  }

  /**
   * Most frequent words, without stop words, numbers and one-letter words.
   * Density is the share of all words in the text, in percent.
   */
  function keywordDensity(wordList, limit) {
    const total = wordList.length;
    const counts = new Map();
    for (const raw of wordList) {
      const word = normalizeWord(raw);
      if (isStopword(word) || /^[\p{N}.,:]+$/u.test(word) || Array.from(word).length < 2) continue;
      counts.set(word, (counts.get(word) || 0) + 1);
    }
    return Array.from(counts, ([word, count]) => ({ word, count, density: total ? (count / total) * 100 : 0 }))
      .sort((a, b) => b.count - a.count || a.word.localeCompare(b.word))
      .slice(0, limit || 10);
  }

  // -------------------------------------------------------------------------
  // Script and readability
  // -------------------------------------------------------------------------

  /** 'latin', 'arabic' (Urdu and other Arabic-script languages), 'mixed', 'other' or 'none'. */
  function detectScript(text) {
    let latin = 0;
    let arabic = 0;
    let other = 0;
    for (const ch of String(text || '')) {
      if (/\p{Script=Latin}/u.test(ch)) latin++;
      else if (/\p{Script=Arabic}/u.test(ch)) arabic++;
      else if (/\p{L}/u.test(ch)) other++;
    }
    const letters = latin + arabic + other;
    if (!letters) return 'none';
    if (latin / letters >= 0.8) return 'latin';
    if (arabic / letters >= 0.8) return 'arabic';
    if (other / letters >= 0.8) return 'other';
    return 'mixed';
  }

  /** English syllable estimate (vowel groups with common silent endings removed). */
  function syllables(word) {
    let w = String(word).toLowerCase().replace(/[^a-z]/g, '');
    if (!w) return 0;
    if (w.length <= 3) return 1;
    w = w.replace(/(?:[^laeiouy]es|[^laeiouy]ed|[^laeiouy]e)$/, '').replace(/^y/, '');
    const groups = w.match(/[aeiouy]{1,2}/g);
    return Math.max(1, groups ? groups.length : 0);
  }

  const FLESCH_BANDS = [
    [90, 'Very easy'],
    [80, 'Easy'],
    [70, 'Fairly easy'],
    [60, 'Standard'],
    [50, 'Fairly difficult'],
    [30, 'Difficult'],
    [-Infinity, 'Very difficult']
  ];

  function fleschLabel(score) {
    return FLESCH_BANDS.find(([min]) => score >= min)[1];
  }

  /**
   * Flesch reading ease for English text. Returns { score, label } or
   * { score: null, reason } when the formula does not apply.
   */
  function fleschReadingEase(wordList, sentenceCount, script, lang) {
    if (script !== 'latin' || (lang && !/^en\b/i.test(lang))) return { score: null, reason: 'English text only' };
    if (wordList.length < 10 || !sentenceCount) return { score: null, reason: 'Needs at least 10 words' };
    const syl = wordList.reduce((sum, w) => sum + syllables(w), 0);
    const score = 206.835 - 1.015 * (wordList.length / sentenceCount) - 84.6 * (syl / wordList.length);
    const rounded = Math.round(score * 10) / 10;
    return { score: rounded, label: fleschLabel(rounded) };
  }

  // -------------------------------------------------------------------------
  // Everything at once
  // -------------------------------------------------------------------------

  /**
   * Full report for a text. Options: readingWpm, speakingWpm, lang (BCP 47,
   * used for segmentation and to decide whether Flesch applies), keywords.
   */
  function analyze(text, options) {
    const opts = Object.assign({ readingWpm: DEFAULT_READING_WPM, speakingWpm: DEFAULT_SPEAKING_WPM, lang: '', keywords: 10 }, options || {});
    const source = String(text || '');
    const wordList = words(source, opts.lang);
    const chars = characters(source);
    const sentenceList = sentences(source, opts.lang);
    const script = detectScript(source);
    const unique = new Set(wordList.map(normalizeWord));
    const longSentences = sentenceList.filter((s) => words(s, opts.lang).length > LONG_SENTENCE_WORDS).length;
    return {
      words: wordList.length,
      uniqueWords: unique.size,
      characters: chars.withSpaces,
      charactersNoSpaces: chars.withoutSpaces,
      sentences: sentenceList.length,
      paragraphs: paragraphs(source).length,
      readingSeconds: durationSeconds(wordList.length, opts.readingWpm),
      speakingSeconds: durationSeconds(wordList.length, opts.speakingWpm),
      readingWpm: opts.readingWpm,
      speakingWpm: opts.speakingWpm,
      averageSentenceWords: sentenceList.length ? Math.round((wordList.length / sentenceList.length) * 10) / 10 : 0,
      longSentences,
      script,
      flesch: fleschReadingEase(wordList, sentenceList.length, script, opts.lang),
      keywords: keywordDensity(wordList, opts.keywords)
    };
  }

  return {
    DEFAULT_READING_WPM,
    DEFAULT_SPEAKING_WPM,
    LONG_SENTENCE_WORDS,
    words,
    graphemes,
    characters,
    sentences,
    paragraphs,
    durationSeconds,
    formatDuration,
    keywordDensity,
    isStopword,
    detectScript,
    syllables,
    fleschLabel,
    fleschReadingEase,
    analyze
  };
});
