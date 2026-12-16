'use strict';

(function () {
  const W = window.WordStats;
  const R = window.WordReport;
  const Theme = window.CounterTheme;

  const $ = (id) => document.getElementById(id);
  const SETTINGS_KEY = 'page-word-counter-settings';
  const PASTE_KEY = 'page-word-counter-paste';

  const state = {
    page: null, // result of PageText.extractPage in the tab
    pageError: '',
    mode: 'page',
    settings: R.normalizeSettings(readJson(SETTINGS_KEY)),
    report: null,
    meta: null
  };
  let pasteTimer = 0;

  function readJson(key) {
    try {
      return JSON.parse(localStorage.getItem(key) || 'null');
    } catch (e) {
      return null;
    }
  }

  function writeLocal(key, value) {
    try {
      localStorage.setItem(key, value);
    } catch (e) {
      /* storage full or unavailable */
    }
  }

  /** The tab to count. ?tabId= lets the popup be opened as a page in tests. */
  async function targetTab() {
    const param = new URLSearchParams(location.search).get('tabId');
    if (param) return chrome.tabs.get(Number(param));
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    return tab;
  }

  async function readPage(tab) {
    const target = { tabId: tab.id };
    await chrome.scripting.executeScript({ target, files: ['lib/extract.js'] });
    const [result] = await chrome.scripting.executeScript({ target, func: () => self.PageText.extractPage(window) });
    if (!result || !result.result) throw new Error('The page did not answer.');
    return result.result;
  }

  // -------------------------------------------------------------------------
  // Rendering
  // -------------------------------------------------------------------------

  function currentInput() {
    if (state.mode === 'paste') return { text: $('paste').value, source: 'paste', lang: '' };
    if (!state.page) return { text: '', source: state.mode, lang: '' };
    const content = state.mode === 'selection' ? state.page.selection : state.page.main;
    return { text: content ? content.text : '', source: content ? content.source : state.mode, lang: state.page.lang };
  }

  function sourceText(input) {
    if (state.pageError) return state.pageError;
    if (state.mode === 'paste') return 'Counting the text below.';
    if (!state.page) return 'Reading the page…';
    const label = R.SOURCE_LABELS[input.source] || 'Page';
    return state.page.title ? `${label} · ${state.page.title}` : label;
  }

  function render() {
    const input = currentInput();
    const report = W.analyze(input.text, {
      lang: input.lang,
      readingWpm: state.settings.readingWpm,
      speakingWpm: state.settings.speakingWpm
    });
    state.report = report;
    state.meta = {
      source: input.source,
      title: state.mode === 'paste' || !state.page ? '' : state.page.title,
      url: state.mode === 'paste' || !state.page ? '' : state.page.url
    };

    const source = $('source');
    source.textContent = sourceText(input);
    source.title = source.textContent;
    source.className = 'source' + (state.pageError ? ' error' : '');
    $('paste-box').hidden = state.mode !== 'paste';

    $('words').textContent = R.formatNumber(report.words);
    $('unique').textContent = report.words ? `· ${R.formatNumber(report.uniqueWords)} unique` : '';
    $('reading').textContent = W.formatDuration(report.readingSeconds);
    $('speaking').textContent = W.formatDuration(report.speakingSeconds);
    $('characters').textContent = R.formatNumber(report.characters);
    $('characters-no-spaces').textContent = R.formatNumber(report.charactersNoSpaces);
    $('sentences').textContent = R.formatNumber(report.sentences);
    $('paragraphs').textContent = R.formatNumber(report.paragraphs);

    if (report.flesch.score === null) {
      $('flesch-score').textContent = '–';
      $('flesch-label').textContent = `Not available: ${report.flesch.reason}`;
      $('flesch-bar').style.width = '0';
    } else {
      $('flesch-score').textContent = String(report.flesch.score);
      $('flesch-label').textContent = report.flesch.label;
      $('flesch-bar').style.width = `${Math.max(0, Math.min(100, report.flesch.score))}%`;
    }
    $('script').textContent = R.SCRIPT_LABELS[report.script];
    $('avg-sentence').textContent = `${report.averageSentenceWords} words per sentence`;
    const long = $('long-sentences');
    long.textContent = `${report.longSentences} long sentence${report.longSentences === 1 ? '' : 's'}`;
    long.title = `Sentences with more than ${W.LONG_SENTENCE_WORDS} words`;

    const body = $('keywords');
    const top = report.keywords.length ? report.keywords[0].count : 1;
    body.replaceChildren(
      ...report.keywords.map((k) => {
        const tr = document.createElement('tr');
        const word = document.createElement('td');
        const wrap = document.createElement('div');
        wrap.className = 'kw';
        const label = document.createElement('span');
        label.className = 'kw-word';
        label.dir = 'auto';
        label.textContent = k.word;
        const bar = document.createElement('span');
        bar.className = 'kw-bar';
        bar.setAttribute('aria-hidden', 'true');
        const fill = document.createElement('span');
        fill.style.width = `${Math.round((k.count / top) * 100)}%`;
        bar.append(fill);
        wrap.append(label, bar);
        word.append(wrap);
        const count = document.createElement('td');
        count.className = 'num';
        count.textContent = R.formatNumber(k.count);
        const density = document.createElement('td');
        density.className = 'num';
        density.textContent = R.formatPercent(k.density);
        tr.append(word, count, density);
        return tr;
      })
    );
    $('no-keywords').hidden = report.keywords.length > 0;
    document.querySelector('.keywords').hidden = report.keywords.length === 0;
    $('copy').disabled = report.words === 0;
  }

  function setMode(mode) {
    state.mode = mode;
    const radio = document.querySelector(`input[name="mode"][value="${mode}"]`);
    if (radio) radio.checked = true;
    $('status').textContent = '';
    render();
    if (mode === 'paste') $('paste').focus();
  }

  // -------------------------------------------------------------------------
  // Actions
  // -------------------------------------------------------------------------

  async function copyReport() {
    const status = $('status');
    const text = R.formatReport(state.report, state.meta);
    try {
      await navigator.clipboard.writeText(text);
    } catch (e) {
      const area = document.createElement('textarea');
      area.value = text;
      document.body.append(area);
      area.select();
      const ok = document.execCommand('copy');
      area.remove();
      if (!ok) {
        status.textContent = 'Copy failed.';
        status.className = 'status error';
        return;
      }
    }
    status.textContent = 'Report copied.';
    status.className = 'status';
  }

  function saveSettings() {
    state.settings = R.normalizeSettings({ readingWpm: $('reading-wpm').value, speakingWpm: $('speaking-wpm').value });
    writeLocal(SETTINGS_KEY, JSON.stringify(state.settings));
    render();
  }

  function fillSettings() {
    $('reading-wpm').value = String(state.settings.readingWpm);
    $('speaking-wpm').value = String(state.settings.speakingWpm);
  }

  function updateThemeButton(choice) {
    const label = `Theme: ${choice}`;
    $('theme').title = label;
    $('theme').setAttribute('aria-label', label);
  }

  function bind() {
    for (const radio of document.querySelectorAll('input[name="mode"]')) {
      radio.addEventListener('change', () => setMode(radio.value));
    }
    $('paste').addEventListener('input', () => {
      clearTimeout(pasteTimer);
      pasteTimer = setTimeout(() => {
        writeLocal(PASTE_KEY, $('paste').value.slice(0, 200000));
        render();
      }, 120);
    });
    $('copy').addEventListener('click', copyReport);
    $('reading-wpm').addEventListener('change', () => {
      saveSettings();
      fillSettings();
    });
    $('speaking-wpm').addEventListener('change', () => {
      saveSettings();
      fillSettings();
    });
    $('reset-wpm').addEventListener('click', () => {
      state.settings = R.normalizeSettings({});
      writeLocal(SETTINGS_KEY, JSON.stringify(state.settings));
      fillSettings();
      render();
    });
    $('theme').addEventListener('click', () => updateThemeButton(Theme.next()));
  }

  async function init() {
    updateThemeButton(Theme.get());
    fillSettings();
    $('paste').value = localStorage.getItem(PASTE_KEY) || '';
    bind();
    render();
    try {
      const tab = await targetTab();
      state.page = await readPage(tab);
    } catch (error) {
      // Browser pages, the web store and some viewers cannot be scripted.
      state.pageError = "This page can't be read by extensions. Paste the text instead.";
    }
    const hasSelection = !!(state.page && state.page.selection && state.page.selection.text.trim());
    document.querySelector('input[name="mode"][value="selection"]').disabled = !hasSelection;
    document.querySelector('input[name="mode"][value="page"]').disabled = !state.page;
    setMode(state.pageError ? 'paste' : hasSelection ? 'selection' : 'page');
    document.body.dataset.ready = 'true';
  }

  init();
})();
