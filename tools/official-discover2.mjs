// 深入候选模块：打印导出键、类型与关键函数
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
await page.route(/\/static\/js\/main\.[\w-]+\.js(\?.*)?$/, r => r.fulfill({ status: 200, headers: { 'content-type': 'application/javascript' }, body }));
await page.route(fakeUrl, r => r.fulfill({ status: 200, headers: { 'content-type': 'application/json' }, body: projectText }));
await page.goto(`https://kn.codemao.cn/editor?previewUrl=${encodeURIComponent(fakeUrl)}`, { waitUntil: 'domcontentloaded', timeout: 90000 });
await page.waitForTimeout(10000);

const out = await page.evaluate(() => {
  const req = window.__webpack_require__;
  const wanted = ['2840', '14861', '27325', '36262', '60185', '2677', '32280', '34838', '52788', '56477', '86016', '89390'];
  const rows = [];
  for (const id of wanted) {
    try {
      const ex = req(id);
      const keys = Object.keys(ex || {});
      const detail = keys.map(k => {
        const v = ex[k];
        return k + ':' + (typeof v) + (typeof v === 'function' ? '(' + (v.name || '?') + ')' : '');
      });
      rows.push({ id, keys: keys.length, detail: detail.slice(0, 14) });
    } catch (e) { rows.push({ id, err: String(e).slice(0, 60) }); }
  }
  return rows;
});
for (const r of out) console.log(JSON.stringify(r));
await browser.close();


