// 诊断启动：点击开始后 UI 变化与舞台是否重绘
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';

const raw = await readFile('reference/kn-online-main.js', 'utf8');
const body = raw.replace('var __webpack_exports__=', 'window.__webpack_require__=__webpack_require__;var __webpack_exports__=');
const projectText = await readFile('public/samples/official-bench/bench-string-ops.bcmkn', 'utf8');
const fakeUrl = 'https://kn.codemao.cn/__pp_bench__.bcmkn';

const browser = await chromium.launch({
  executablePath: 'C:/Users/Administrator/AppData/Local/Google/Chrome/Application/chrome.exe',
  headless: true,
  ignoreDefaultArgs: ['--no-sandbox', '--disable-blink-features=AutomationControlled'],
});
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
const errs = [];
page.on('pageerror', e => errs.push(String(e?.message || e).slice(0, 150)));
page.on('console', m => { if (m.type() === 'error') errs.push('C ' + m.text().slice(0, 150)); });
await page.route(/\/static\/js\/main\.[\w-]+\.js(\?.*)?$/, r => r.fulfill({ status: 200, headers: { 'content-type': 'application/javascript' }, body }));
await page.route(fakeUrl, r => r.fulfill({ status: 200, headers: { 'content-type': 'application/json' }, body: projectText }));
await page.goto(`https://kn.codemao.cn/editor?previewUrl=${encodeURIComponent(fakeUrl)}`, { waitUntil: 'domcontentloaded', timeout: 90000 });
await page.waitForTimeout(9000);

const before = await page.screenshot();
await page.screenshot().then(s => s.save?.('reference/diag-before.png')).catch(() => {});

// 找所有文本为“开始”的元素，打印其标签与位置
const candidates = await page.evaluate(() => [...document.querySelectorAll('*')]
  .filter(n => (n.textContent || '').trim() === '开始' && n.children.length === 0)
  .map(n => { const r = n.getBoundingClientRect(); return { tag: n.tagName, cls: n.className?.toString().slice(0, 60), x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height), clickable: !!(n.closest('button,[role=button],div[class*=btn]')) }; }));
console.log('start nodes:', JSON.stringify(candidates));

// 用 dispatchEvent 直接触发
const fired = await page.evaluate(() => {
  const nodes = [...document.querySelectorAll('*')].filter(n => (n.textContent || '').trim() === '开始' && n.children.length === 0);
  let count = 0;
  for (const n of nodes) {
    const target = n.closest('button,[role=button],div[class*=btn]') || n;
    target.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    count++;
  }
  return count;
});
console.log('fired:', fired);
await page.waitForTimeout(3000);

const after = await page.evaluate(() => ({
  text: document.body.innerText.slice(0, 400),
  hasStop: /停止|暂停/.test(document.body.innerText),
  canvases: document.querySelectorAll('canvas').length,
}));
console.log('after:', JSON.stringify(after));
console.log('canvas changed:', !before.equals(await page.screenshot()));
await page.screenshot().catch(() => {});
console.log('errors:', errs.slice(0, 5));
await browser.close();


