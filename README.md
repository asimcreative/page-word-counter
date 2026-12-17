# Page Word Counter: word count, reading time and readability extension for Chrome

Page Word Counter is a free, open-source Chrome extension for writers, editors, students and SEO work that counts the words on any web page or selection and shows reading time, keyword density and a readability estimate, in English and Urdu. Built by [Muhammad Asim Saleem](https://www.asimsaleem.dev).

**Install:** `git clone https://github.com/asimcreative/page-word-counter.git`, then load the `extension` folder unpacked ([steps below](#install)). It is not on the Chrome Web Store yet.

[![CI](https://github.com/asimcreative/page-word-counter/actions/workflows/ci.yml/badge.svg)](https://github.com/asimcreative/page-word-counter/actions/workflows/ci.yml)
![Manifest V3](https://img.shields.io/badge/manifest-v3-00a67d)
![License: MIT](https://img.shields.io/badge/license-MIT-00a67d)
![No tracking](https://img.shields.io/badge/tracking-none-00a67d)

Writers, editors, students and SEO folks: click the icon and see how long that article really is, without copying it into a separate tool. Menus, sidebars and footers are left out automatically.

| Article | Dark mode | Urdu |
| --- | --- | --- |
| ![Page Word Counter popup with word, character, sentence and paragraph counts, reading time and keyword density for an English article](docs/popup-light.png) | ![Page Word Counter popup in dark mode counting a text selection](docs/popup-dark.png) | ![Page Word Counter popup counting an Urdu article](docs/popup-urdu.png) |

## Features

- **Selection or main content.** If you selected text, that is what gets counted. Otherwise the extension looks for the main content: the largest `<article>`, then `<main>`, then the element holding the most paragraph text, and finally the whole page minus navigation, headers, sidebars and footers.
- **Paste mode** for anything else, including browser pages that extensions may not read.
- **Words** (plus unique words), **characters** with and without spaces, **sentences**, **paragraphs**, average sentence length and **long sentences** (over 25 words).
- **Reading time** (default 238 words per minute) and **speaking time** (default 150 wpm), both adjustable.
- **Keyword density**: top 10 words with count and share, English and Urdu stop words excluded.
- **Flesch reading ease** for English text, clearly labelled as an estimate (syllables are counted with a heuristic). It is not shown for other languages.
- **Urdu and other scripts**: words, sentences and characters are counted with the browser's Unicode-aware `Intl.Segmenter`, so Urdu (`۔` and `؟` end sentences), emoji and accented letters are handled properly.
- **Copy report** as plain text, ready to paste into a doc, ticket or chat.
- Light, dark or system theme, keyboard accessible. Open with <kbd>Alt</kbd>+<kbd>Shift</kbd>+<kbd>U</kbd>.

### How words are counted

- Hyphenated compounds such as *well-known* count as one word, like most word processors. Dashes (*well—known*) separate words.
- Contractions (*don't*) and numbers (*3.14*) are one word each.
- Sentences are split by the browser's sentence rules, with fixes for abbreviations (*Mr.*, *Dr.*, *e.g.*) and initials (*J. K.*).
- Characters are user-perceived characters (grapheme clusters): 👍🏽 and *é* count as one.

## Install

The extension is not in a store yet. Load it unpacked:

1. Download or clone this repository.
2. Open `chrome://extensions` (Edge: `edge://extensions`, Brave: `brave://extensions`).
3. Turn on **Developer mode**.
4. Click **Load unpacked** and pick the `extension` folder.
5. Pin **Page Word Counter** to the toolbar.

## Permissions

| Permission | Why it is needed |
| --- | --- |
| `activeTab` | Read the page you are on, only when you click the icon or press the shortcut. No access to any other tab or site, and nothing runs in the background. |
| `scripting` | Run the small text extractor in that page to get your selection or the main content. |

That is all: no host permissions, no storage permission (your reading speeds and pasted text are kept in the popup's own local storage), no background worker, no remote code and no network requests.

## Privacy

Text is counted inside your browser and never leaves it. See [PRIVACY.md](PRIVACY.md).

## FAQ

### How do I count the words on a web page in Chrome?

Click the Page Word Counter icon or press <kbd>Alt</kbd>+<kbd>Shift</kbd>+<kbd>U</kbd>. If you selected text, the selection is counted; otherwise the extension finds the main article and leaves out menus, sidebars and footers.

### What data does the extension read, and does it send anything?

It reads the selection or the main text of the current tab, only when you click the icon or press the shortcut. Text is counted inside your browser and never leaves it: no network requests, no analytics and no background worker.

### How do I install it from GitHub?

It is not on the Chrome Web Store yet. Clone or download this repository, open `chrome://extensions`, turn on **Developer mode**, click **Load unpacked** and choose the `extension` folder. Full steps are in [Install](#install).

### Is there a keyboard shortcut?

<kbd>Alt</kbd>+<kbd>Shift</kbd>+<kbd>U</kbd> opens the popup and counts the page. Change it at `chrome://extensions/shortcuts`.

### Which browsers are supported?

Chrome, Edge and Brave version 102 or newer (Manifest V3). Firefox and Safari are not supported.

### Does it count Urdu words correctly?

Yes. Words, sentences and characters are counted with the browser's Unicode-aware `Intl.Segmenter`, and `۔` and `؟` end Urdu sentences. The Flesch readability estimate is shown only for English.

## Development

Requires Node.js 22 or newer.

```bash
npm install
npm test        # unit tests (node:test + jsdom) for statistics, text extraction and the report
npm run smoke   # loads the extension in Chromium with Playwright and checks the popup against jsdom
npm run zip     # packs extension/ into dist/page-word-counter-1.0.0.zip
npm run icons   # re-renders the PNG icons from assets/icon.svg
```

The smoke test uses Playwright's Chromium (`npx playwright install chromium`) or any Chromium set with `CHROMIUM_PATH`. Branded Chrome no longer loads unpacked extensions from the command line. `SMOKE_SCREENSHOTS=.smoke npm run smoke` also saves screenshots.

### Project layout

```
extension/
  manifest.json
  lib/stats.js      words, characters, sentences, paragraphs, times, keywords, Flesch (pure, tested)
  lib/extract.js    selection and main-content extraction, injected into the page (tested with jsdom)
  lib/report.js     labels, settings and the copyable report (tested)
  popup/            toolbar popup
  ui/               shared theme script and styles
scripts/            icon build, zip packer, smoke test
test/               unit tests and smoke-test fixtures (English and Urdu)
```

## Roadmap

- Highlight long sentences on the page
- Per-heading breakdown (words per section)
- Export the report as CSV or Markdown
- More stop word lists (Arabic, Hindi, Spanish)
- Firefox build

## License

[MIT](LICENSE) © 2026 Muhammad Asim Saleem

Developed by [Asim Saleem](https://www.asimsaleem.dev).
