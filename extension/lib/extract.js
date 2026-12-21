/*
 * Finds the text to count on a page: the user's selection, or the main
 * content found with simple readability heuristics (<article>, <main>, the
 * element holding the most paragraph text, then the whole page).
 * Injected into the page with chrome.scripting; also runs under jsdom in tests.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.PageText = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const MIN_CONTENT_CHARS = 250;
  const MAX_CHARS = 2000000;

  const BLOCK_TAGS = new Set([
    'address', 'article', 'aside', 'blockquote', 'dd', 'details', 'div', 'dl', 'dt', 'figcaption', 'figure', 'footer',
    'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'header', 'hr', 'li', 'main', 'ol', 'p', 'pre', 'section', 'summary', 'table',
    'tbody', 'thead', 'tfoot', 'tr', 'ul', 'caption', 'form'
  ]);
  const CELL_TAGS = new Set(['td', 'th']);
  const SKIP_TAGS = new Set([
    'script', 'style', 'noscript', 'template', 'svg', 'math', 'canvas', 'iframe', 'object', 'embed', 'video', 'audio',
    'button', 'select', 'option', 'textarea', 'input', 'nav', 'head', 'title', 'meta', 'link'
  ]);
  // Page furniture that is not part of the content when counting a whole page or a container.
  const CHROME_SELECTOR =
    'nav, aside, footer, body > header, body > form > header, [role="navigation"], [role="banner"], [role="contentinfo"], [role="complementary"], [role="search"]';

  // A form holding any of these wraps the whole page (ASP.NET Web Forms does
  // that), so its text is content and not a form to fill in.
  const PAGE_PARTS = 'main, article, nav, header, footer, [role="main"], [role="navigation"], [role="banner"], [role="contentinfo"]';

  function tagOf(node) {
    return node && node.nodeType === 1 ? String(node.localName || node.nodeName).toLowerCase() : '';
  }

  function isHidden(el, win) {
    if (el.hasAttribute('hidden') || el.getAttribute('aria-hidden') === 'true') return true;
    if (!win || !win.getComputedStyle || !el.isConnected) return false;
    try {
      const style = win.getComputedStyle(el);
      return style.display === 'none' || style.visibility === 'hidden';
    } catch (e) {
      return false;
    }
  }

  /**
   * Splits the text under a node into paragraphs, one per block element.
   * Skips scripts, forms, navigation, hidden elements and (unless
   * keepChrome) asides and footers.
   */
  function collectParagraphs(rootNode, win, keepChrome) {
    const paragraphs = [];
    let buffer = '';
    let total = 0;
    const flush = () => {
      const text = buffer.replace(/\s+/g, ' ').trim();
      if (text) {
        paragraphs.push(text);
        total += text.length;
      }
      buffer = '';
    };
    const walk = (node) => {
      for (const child of node.childNodes) {
        if (total > MAX_CHARS) return;
        if (child.nodeType === 3) {
          buffer += child.nodeValue;
          continue;
        }
        if (child.nodeType !== 1) continue;
        const tag = tagOf(child);
        if (tag === 'form' ? !child.querySelector(PAGE_PARTS) : SKIP_TAGS.has(tag)) continue;
        if (isHidden(child, win)) continue;
        if (!keepChrome && child.matches && child.matches(CHROME_SELECTOR)) continue;
        if (tag === 'br') {
          buffer += ' ';
        } else if (tag === 'pre') {
          flush();
          buffer = child.textContent;
          flush();
        } else if (CELL_TAGS.has(tag)) {
          buffer += ' ';
          walk(child);
          buffer += ' ';
        } else if (BLOCK_TAGS.has(tag)) {
          flush();
          walk(child);
          flush();
        } else {
          walk(child);
        }
      }
    };
    if (rootNode.nodeType === 3) buffer = rootNode.nodeValue;
    else walk(rootNode);
    flush();
    return paragraphs;
  }

  function textLength(paragraphs) {
    return paragraphs.reduce((sum, p) => sum + p.length, 0);
  }

  function linkTextLength(el) {
    let n = 0;
    for (const a of el.querySelectorAll('a')) n += a.textContent.replace(/\s+/g, ' ').trim().length;
    return n;
  }

  /**
   * The element that holds the most paragraph text. Each <p> adds its length
   * to its parent and half of it to its grandparent; link-heavy paragraphs
   * (menus, tag clouds) are ignored.
   */
  function largestTextBlock(doc) {
    const scores = new Map();
    for (const p of doc.querySelectorAll('p, pre, blockquote')) {
      if (p.closest(CHROME_SELECTOR)) continue;
      const length = p.textContent.replace(/\s+/g, ' ').trim().length;
      if (length < 25 || linkTextLength(p) / length > 0.5) continue;
      const parent = p.parentElement;
      if (!parent) continue;
      scores.set(parent, (scores.get(parent) || 0) + length);
      const grand = parent.parentElement;
      if (grand && grand !== doc.documentElement) scores.set(grand, (scores.get(grand) || 0) + length / 2);
    }
    let best = null;
    let bestScore = 0;
    for (const [el, score] of scores) {
      if (score > bestScore) {
        best = el;
        bestScore = score;
      }
    }
    return best;
  }

  /** { source, paragraphs } for the main content of a document. */
  function mainContent(doc, win) {
    let best = null;
    for (const article of doc.querySelectorAll('article')) {
      if (isHidden(article, win)) continue;
      const paragraphs = collectParagraphs(article, win, false);
      if (!best || textLength(paragraphs) > textLength(best.paragraphs)) best = { source: 'article', paragraphs };
    }
    if (best && textLength(best.paragraphs) >= MIN_CONTENT_CHARS) return best;

    const main = doc.querySelector('main, [role="main"]');
    if (main) {
      const paragraphs = collectParagraphs(main, win, false);
      if (textLength(paragraphs) >= MIN_CONTENT_CHARS) return { source: 'main', paragraphs };
    }

    const block = largestTextBlock(doc);
    if (block) {
      const paragraphs = collectParagraphs(block, win, false);
      if (textLength(paragraphs) >= MIN_CONTENT_CHARS) return { source: 'block', paragraphs };
    }

    return { source: 'page', paragraphs: doc.body ? collectParagraphs(doc.body, win, false) : [] };
  }

  function shell(original, child) {
    const copy = original.cloneNode(false);
    copy.appendChild(child);
    return copy;
  }

  /** Paragraphs of the current selection, or null when nothing is selected. */
  function selectionContent(win) {
    const doc = win.document;
    const active = doc.activeElement;
    const activeTag = tagOf(active);
    if (activeTag === 'textarea' || activeTag === 'input') {
      try {
        const { selectionStart: start, selectionEnd: end } = active;
        if (typeof start === 'number' && end > start) {
          return { source: 'selection', paragraphs: splitPlain(active.value.slice(start, end)) };
        }
      } catch (e) {
        /* input types without a text selection */
      }
    }
    const selection = win.getSelection();
    if (!selection || selection.isCollapsed || !selection.rangeCount || !selection.toString().trim()) return null;
    const container = doc.createElement('div');
    for (let i = 0; i < selection.rangeCount; i++) {
      const range = selection.getRangeAt(i);
      let fragment = range.cloneContents();
      let anc = range.commonAncestorContainer;
      if (anc.nodeType !== 1) anc = anc.parentNode;
      // Keep a selection inside one block as its own paragraph.
      if (anc && BLOCK_TAGS.has(tagOf(anc))) fragment = shell(anc, fragment);
      container.appendChild(fragment);
    }
    let paragraphs = collectParagraphs(container, null, true);
    if (!paragraphs.length) paragraphs = splitPlain(selection.toString());
    return { source: 'selection', paragraphs };
  }

  function splitPlain(text) {
    const value = String(text || '');
    const parts = /\n[ \t]*\n/.test(value) ? value.split(/\n[ \t]*\n/) : value.split(/\n+/);
    return parts.map((p) => p.replace(/\s+/g, ' ').trim()).filter(Boolean);
  }

  /**
   * Everything the popup needs from a page. Paragraphs are joined with blank
   * lines so the statistics module sees the same paragraph breaks.
   */
  function extractPage(win) {
    const doc = win.document;
    const pack = (content) =>
      content ? { source: content.source, text: content.paragraphs.join('\n\n').slice(0, MAX_CHARS) } : null;
    return {
      title: doc.title || '',
      url: String(win.location && win.location.href),
      lang: (doc.documentElement && doc.documentElement.getAttribute('lang')) || '',
      selection: pack(selectionContent(win)),
      main: pack(mainContent(doc, win))
    };
  }

  return { collectParagraphs, largestTextBlock, mainContent, selectionContent, extractPage, MIN_CONTENT_CHARS };
});
