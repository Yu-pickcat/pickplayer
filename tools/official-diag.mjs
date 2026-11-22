// 诊断：为何 headless 里编辑器没起来
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';

const raw = await readFile('reference/kn-bundle.js', 'utf8');
const marker = 'var __webpack_exports__=';
const body = raw.replace(marker, `window.__webpack_require__=__webpack_require__;${marker}`);

const browser = await chromium.launch({
  executablePath: 'C:/Users/Administrator/AppData/Local/Google/Chrome/Application/chrome.exe',
  headless: true,
  ignoreDefaultArgs: ['--no-sandbox', '--disable-blink-features=AutomationControlled'],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
const log = [];
page.on('pageerror', e => log.push('PAGEERROR ' + String(e?.message || e).slice(0, 200)));
page.on('console', m => { if (m.type() === 'error') log.push('CONSOLE ' + m.text().slice(0, 200)); });
page.on('requestfailed', r => log.push('REQFAIL ' + r.url().slice(0, 120) + ' ' + (r.failure()?.errorText || '')));

const seen = [];
await page.route('**/*', async route => {
  const url = route.request().url();
  const path = new URL(url).pathname;
  if (/\/static\/js\/main\.[\w-]+\.js$/.test(path)) {
    seen.push('LOCAL ' + path);
    return route.fulfill({ status: 200, headers: { 'content-type': 'application/javascript' }, body });
  }
  if (/\/static\/js\//.test(path)) seen.push('NET   ' + path);
  if (path === '/editor' || path === '/editor/') seen.push('EDITOR ' + url);
  return route.continue();
});

await page.goto('https://kn.codemao.cn/editor/?stageType=1', { waitUntil: 'domcontentloaded', timeout: 90000 });
await page.waitForTimeout(20000);

const state = await page.evaluate(() => ({
  href: location.href,
  title: document.title,
  hasRequire: !!window.__webpack_require__,
  canvases: document.querySelectorAll('canvas').length,
  text: (document.body?.innerText || '').slice(0, 500),
}));
console.log('URL:', state.href);
console.log('TITLE:', state.title);
console.log('hasRequire:', state.hasRequire, 'canvases:', state.canvases);
console.log('TEXT:', JSON.stringify(state.text));
console.log('requests:', seen.slice(0, 40));
console.log('log:', log.slice(0, 12));
await browser.close();


