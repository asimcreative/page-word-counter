'use strict';

// End-to-end smoke test: loads the unpacked extension in Chromium, opens an
// English and an Urdu article and checks the popup's numbers against the
// same modules run in Node with jsdom, then tests selection, paste mode,
// reading speed, the copied report and a page extensions may not read.
// Usage: npm run smoke   (SMOKE_SCREENSHOTS=<dir> saves screenshots, HEADED=1 shows the browser)
//
// Playwright cannot click the toolbar button, so the activeTab grant that a
// real click gives is replaced, in a temporary copy of the extension only,
// by a host permission for http://127.0.0.1/*. The shipped manifest is not
// changed.

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { JSDOM } = require('jsdom');
const PageText = require('../extension/lib/extract.js');
const WordStats = require('../extension/lib/stats.js');

const root = path.resolve(__dirname, '..');
const fixtures = path.join(root, 'test', 'fixtures');
const shotDir = process.env.SMOKE_SCREENSHOTS || '';

function startServer() {
  const server = http.createServer((req, res) => {
    const file = path.join(fixtures, path.basename(new URL(req.url, 'http://x').pathname));
    if (!file.endsWith('.html') || !fs.existsSync(file)) {
      res.writeHead(404);
      return res.end();
    }
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    res.end(fs.readFileSync(file));
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)));
}

function prepareExtension() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pwc-ext-'));
  fs.cpSync(path.join(root, 'extension'), dir, { recursive: true });
  const manifestPath = path.join(dir, 'manifest.json');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  manifest.host_permissions = ['http://127.0.0.1/*'];
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));
  return { dir, name: manifest.name };
}

/** Playwright's own Chromium if installed, else any Playwright-managed build on this machine. */
function findChromium() {
  if (process.env.CHROMIUM_PATH) return process.env.CHROMIUM_PATH;
  try {
    if (fs.existsSync(chromium.executablePath())) return undefined;
  } catch (e) {
    /* fall through */
  }
  const cache =
    process.env.PLAYWRIGHT_BROWSERS_PATH ||
    (process.platform === 'win32'
      ? path.join(process.env.LOCALAPPDATA || '', 'ms-playwright')
      : path.join(os.homedir(), process.platform === 'darwin' ? 'Library/Caches/ms-playwright' : '.cache/ms-playwright'));
  if (!fs.existsSync(cache)) return undefined;
  const builds = fs
    .readdirSync(cache)
    .filter((name) => /^chromium-\d+$/.test(name))
    .sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]));
  for (const build of builds) {
    const hit = [
      path.join(cache, build, 'chrome-win64', 'chrome.exe'),
      path.join(cache, build, 'chrome-win', 'chrome.exe'),
      path.join(cache, build, 'chrome-linux', 'chrome'),
      path.join(cache, build, 'chrome-linux64', 'chrome'),
      path.join(cache, build, 'chrome-mac', 'Chromium.app', 'Contents', 'MacOS', 'Chromium')
    ].find((p) => fs.existsSync(p));
    if (hit) return hit;
  }
  return undefined;
}

/** Word count of a fixture computed in Node, to compare with the browser. */
function expectedWords(file, lang) {
  const dom = new JSDOM(fs.readFileSync(path.join(fixtures, file), 'utf8'), { url: 'http://127.0.0.1/' + file });
  const main = PageText.extractPage(dom.window).main;
  const report = WordStats.analyze(main.text, { lang });
  return { source: main.source, words: report.words, sentences: report.sentences };
}

async function shot(page, name) {
  if (!shotDir) return;
  fs.mkdirSync(shotDir, { recursive: true });
  await page.bringToFront();
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(shotDir, name), fullPage: true });
}

const num = async (page, id) => Number((await page.textContent(`#${id}`)).replace(/,/g, ''));

async function main() {
  const server = await startServer();
  const base = `http://127.0.0.1:${server.address().port}/`;
  const ext = prepareExtension();
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'pwc-profile-'));
  const executablePath = findChromium();

  const context = await chromium.launchPersistentContext(profile, {
    headless: !process.env.HEADED,
    executablePath,
    args: [`--disable-extensions-except=${ext.dir}`, `--load-extension=${ext.dir}`]
  });

  try {
    console.log(`browser: Chromium ${context.browser() ? context.browser().version() : ''} (${executablePath || 'playwright default'})`);
    const extensionId = await findExtensionId(context, ext.name);
    console.log(`extension id: ${extensionId}`);
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);

    const article = await context.newPage();
    await article.goto(base + 'article.html');
    const urdu = await context.newPage();
    await urdu.goto(base + 'urdu.html');
    const blocked = await context.newPage();
    await blocked.goto('chrome://version/');

    const helper = await context.newPage();
    await helper.goto(`chrome-extension://${extensionId}/popup/popup.html?tabId=${(await context.pages()).length}`);
    const ids = await helper.evaluate(async () => {
      const tabs = await chrome.tabs.query({});
      const find = (part) => (tabs.find((t) => (t.url || '').includes(part)) || {}).id;
      const urduTab = tabs.find((t) => (t.url || '').includes('urdu.html'));
      // chrome:// URLs are hidden from extensions without the tabs permission; it is the next tab.
      const blockedTab = urduTab && tabs.find((t) => t.windowId === urduTab.windowId && t.index === urduTab.index + 1);
      return { article: find('article.html'), urdu: urduTab && urduTab.id, blocked: blockedTab && blockedTab.id };
    });
    await helper.close();
    assert.ok(ids.article && ids.urdu && ids.blocked, 'tab ids');

    const shortcut = await (async () => {
      const page = await context.newPage();
      await page.goto(`chrome-extension://${extensionId}/popup/popup.html?tabId=${ids.article}`);
      const cmds = await page.evaluate(() => chrome.commands.getAll());
      await page.close();
      return cmds.find((c) => c.name === '_execute_action').shortcut;
    })();
    assert.ok(shortcut, 'popup shortcut registered');
    console.log(`shortcut: ${shortcut}`);

    // English article: main content
    const popup = await context.newPage();
    await popup.setViewportSize({ width: 410, height: 900 });
    const open = async (tabId) => {
      await popup.goto(`chrome-extension://${extensionId}/popup/popup.html?tabId=${tabId}`);
      await popup.waitForSelector('body[data-ready="true"]');
    };
    await open(ids.article);
    const expected = expectedWords('article.html', 'en');
    assert.equal(await popup.inputValue('input[name="mode"]:checked'), 'page');
    assert.match(await popup.textContent('#source'), /^Main article · Writing for the Web$/);
    assert.equal(expected.source, 'article');
    assert.equal(await num(popup, 'words'), expected.words, 'browser and jsdom agree on the word count');
    assert.equal(await num(popup, 'paragraphs'), 6);
    assert.equal(await num(popup, 'sentences'), 9);
    assert.equal(expected.sentences, 9);
    const flesch = await popup.textContent('#flesch-score');
    assert.match(flesch, /^-?\d+(\.\d)?$/);
    const keywords = await popup.$$eval('#keywords .kw-word', (els) => els.map((e) => e.textContent));
    assert.ok(keywords.includes('word') || keywords.includes('words'), keywords.join(','));
    console.log(`article: ${expected.words} words, 9 sentences, 6 paragraphs, Flesch ${flesch} (${await popup.textContent('#flesch-label')}), keywords: ${keywords.slice(0, 5).join(', ')}`);
    await shot(popup, 'popup-light.png');

    // Reading speed setting
    const before = await popup.textContent('#reading');
    await popup.click('.settings summary');
    await popup.fill('#reading-wpm', '60');
    await popup.press('#reading-wpm', 'Enter');
    await popup.locator('#reading-wpm').blur();
    await popup.waitForFunction((t) => document.getElementById('reading').textContent !== t, before);
    assert.equal(await popup.textContent('#reading'), WordStats.formatDuration(Math.round((expected.words / 60) * 60)));
    await popup.click('#reset-wpm');
    console.log(`reading time: ${before} at 238 wpm, changes with the setting`);

    // Selection
    await article.evaluate(() => {
      const range = document.createRange();
      range.selectNodeContents(document.getElementById('intro'));
      getSelection().removeAllRanges();
      getSelection().addRange(range);
    });
    await open(ids.article);
    assert.equal(await popup.inputValue('input[name="mode"]:checked'), 'selection');
    assert.equal(await num(popup, 'words'), 20);
    assert.equal(await num(popup, 'sentences'), 2);
    await popup.click('#copy');
    await popup.waitForSelector('#status:has-text("Report copied.")');
    const clip = (await popup.evaluate(() => navigator.clipboard.readText())).replace(/\r\n/g, '\n');
    assert.match(clip, /^Word count report\nSource: Selected text of "Writing for the Web"\nPage: http:\/\/127\.0\.0\.1:\d+\/article\.html\n/);
    assert.match(clip, /\nWords: 20\n/);
    console.log('selection: 20 words, 2 sentences; report copied to the clipboard');

    // Urdu article
    await open(ids.urdu);
    const expectedUrdu = expectedWords('urdu.html', 'ur');
    assert.equal(await num(popup, 'words'), expectedUrdu.words);
    assert.equal(await num(popup, 'sentences'), 7);
    assert.equal(expectedUrdu.sentences, 7);
    assert.equal(await popup.textContent('#script'), 'Urdu / Arabic script');
    assert.equal(await popup.textContent('#flesch-score'), '–');
    const urduKeywords = await popup.$$eval('#keywords .kw-word', (els) => els.map((e) => e.textContent));
    assert.equal(urduKeywords[0], 'لاہور');
    console.log(`urdu: ${expectedUrdu.words} words, 7 sentences, top keyword ${urduKeywords[0]}, Flesch not applied`);
    await shot(popup, 'popup-urdu.png');

    // A page extensions may not script falls back to paste mode
    await open(ids.blocked);
    assert.equal(await popup.inputValue('input[name="mode"]:checked'), 'paste');
    assert.match(await popup.textContent('#source'), /can't be read/);
    await popup.click('input[name="mode"][value="paste"]', { force: true });
    await popup.fill('#paste', 'One two three. Four five!\n\nSix seven eight nine ten eleven.');
    await popup.waitForFunction(() => document.getElementById('words').textContent === '11');
    assert.equal(await num(popup, 'paragraphs'), 2);
    assert.equal(await num(popup, 'sentences'), 3);
    console.log('restricted page: paste mode offered; pasted text counted (11 words, 3 sentences, 2 paragraphs)');

    // Dark theme
    await open(ids.article);
    await popup.click('#theme');
    await popup.click('#theme');
    assert.equal(await popup.getAttribute('html', 'data-theme'), 'dark');
    await shot(popup, 'popup-dark.png');

    console.log('smoke test passed');
  } finally {
    await Promise.race([context.close(), new Promise((resolve) => setTimeout(resolve, 5000))]);
    server.close();
    fs.rmSync(ext.dir, { recursive: true, force: true });
    try {
      fs.rmSync(profile, { recursive: true, force: true, maxRetries: 3 });
    } catch (e) {
      /* Chromium may still hold files on Windows; the OS temp cleanup removes them */
    }
  }
}

/** The extension has no service worker, so read its id from the extensions page. */
async function findExtensionId(context, name) {
  const page = await context.newPage();
  await page.goto('chrome://extensions/');
  const id = await page.evaluate(async (extName) => {
    const items = await new Promise((resolve) => chrome.management.getAll(resolve));
    const ext = items.find((e) => e.name === extName);
    return ext ? ext.id : null;
  }, name);
  await page.close();
  assert.ok(id, 'extension id');
  return id;
}

main().then(
  () => process.exit(0),
  (err) => {
    console.error(err);
    process.exit(1);
  }
);
