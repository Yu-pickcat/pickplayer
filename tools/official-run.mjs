// 官方引擎墙钟基线：加载作品→点开始→轮询变量面板直到出现目标值
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';

const projectArg = process.argv[2] || 'public/samples/official-bench/bench-string-ops.bcmkn';
const expectArg = process.argv[3] || '2000000';
const raw = await readFile('reference/kn-online-main.js', 'utf8');
const body = raw.replace('var __webpack_exports__=', 'window.__webpack_require__=__webpack_require__;var __webpack_exports__=');
const projectText = await readFile(projectArg, 'utf8');
const fakeUrl = 'https://kn.codemao.cn/__pp_bench__.bcmkn';

const browser = await chromium.launch({
  executablePath: 'C:/Users/Administrator/AppData/Local/Google/Chrome/Application/chrome.exe',
  headless: true,
  ignoreDefaultArgs: ['--no-sandbox', '--disable-blink-features=AutomationControlled'],
});
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
const errs = [];
page.on('pageerror', e => errs.push(String(e?.message || e).slice(0, 120)));
await page.route(/\/static\/js\/main\.[\w-]+\.js(\?.*)?$/, r => r.fulfill({ status: 200, headers: { 'content-type': 'application/javascript' }, body }));
await page.route(fakeUrl, r => r.fulfill({ status: 200, headers: { 'content-type': 'application/json' }, body: projectText }));
await page.goto(`https://kn.codemao.cn/editor?previewUrl=${encodeURIComponent(fakeUrl)}`, { waitUntil: 'domcontentloaded', timeout: 90000 });
await page.waitForTimeout(9000);

// 关掉可能遮挡的弹窗
await page.evaluate(() => { const d = document.querySelector('#DialogContainer'); if (d) d.style.display = 'none'; });

const startBtn = page.getByText(/^开始$/).last();
console.log('start visible:', await startBtn.isVisible().catch(() => false));
const t0 = Date.now();
await startBtn.click({ timeout: 20000 });

let found = false, elapsed = 0, snapshot = '';
for (let i = 0; i < 1200; i++) {
  await page.waitForTimeout(100);
  const text = await page.evaluate(() => document.body.innerText);
  if (text.includes(expectArg)) {
    found = true; elapsed = Date.now() - t0; snapshot = text.slice(0, 600); break;
  }
  if (i % 50 === 0) {
    const vars = await page.evaluate(() => {
      const nodes = [...document.querySelectorAll('*')].filter(n => n.children.length === 0 && /^[0-9]+$/.test((n.textContent || '').trim()));
      return nodes.map(n => n.textContent.trim()).slice(0, 20);
    });
    console.log(`t=${(Date.now() - t0)}ms numbers:`, vars.join(','));
  }
}
console.log('found:', found, 'elapsed_ms:', elapsed);
console.log('snapshot:', JSON.stringify(snapshot.slice(0, 300)));
console.log('errors:', errs.slice(0, 3));
await browser.close();


