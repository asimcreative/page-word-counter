# Changelog

All notable changes to this project are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses [Semantic Versioning](https://semver.org/).

## [1.0.1] - 2026-12-21

### Fixed

- Reading and speaking times between 1 h 59 min 30 sec and the next full hour showed as "1 h 60 min" (or "2 h 60 min"). Minutes are now rounded before the hours are worked out, so they show as "2 h".
- Sentences: a paragraph ending with an abbreviation (`Acme Inc.`, `5 p.m.`) was joined to the next paragraph and counted as one sentence, and so was every sentence ending with "no.". A line break now always ends a sentence, and "No." or "fig." is an abbreviation only before a number.
- Pages whose whole body sits inside one `<form>`, as ASP.NET Web Forms makes them, could show 0 words, because forms are skipped. A form that contains the page's own navigation, header, footer, `<main>` or `<article>` is now read as content.

## [1.0.0] - 2026-12-16

### Added

- Count words, unique words, characters (with and without spaces), sentences and paragraphs for the selection, the main content or pasted text.
- Main content detection: largest `<article>`, `<main>`, the element with the most paragraph text, then the whole page without navigation, headers, sidebars and footers.
- Reading and speaking time with adjustable words-per-minute.
- Keyword density (top 10) with English and Urdu stop words.
- Flesch reading ease for English, labelled as an estimate; average sentence length and long-sentence count.
- Unicode-aware counting with `Intl.Segmenter` for Urdu (Arabic script), emoji and combining marks.
- Copyable plain-text report, light/dark/system theme and <kbd>Alt</kbd>+<kbd>Shift</kbd>+<kbd>U</kbd> to open the popup.
- Unit tests, a Playwright smoke test and a dependency-free `npm run zip`.
