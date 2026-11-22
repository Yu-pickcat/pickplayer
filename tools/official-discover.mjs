// 发现官方运行时关键模块（BcmInstance / runtime manager / core）
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';

const raw = await readFile('reference/kn-online-main.js', 'utf8');
const marker = 'var __webpack_exports__=';
const body = raw.replace(marker, `window.__webpack_require__=__webpack_require__;${marker}`);
const projectText = await readFile('public/samples/official-bench/bench-string-ops.bcmkn', 'utf8');
const fakeUrl = 'https://kn.codemao.cn/__pp_bench__.bcmkn';

const browser = await chromium.launch({
  executablePath: 'C:/Users/Administrator/AppData/Local/Google/Chrome/Application/chrome.exe',
  headless: true,
  ignoreDefaultArgs: ['--no-sandbox', '--disable-blink-features=AutomationControlled'],
});
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
await page.route(/\/static\/js\/main\.[\w-]+\.js(\?.*)?$/, r =>
  r.fulfill({ status: 200, headers: { 'content-type': 'application/javascript' }, body }));
await page.route(fakeUrl, r =>
  r.fulfill({ status: 200, headers: { 'content-type': 'application/json' }, body: projectText }));
await page.goto(`https://kn.codemao.cn/editor?previewUrl=${encodeURIComponent(fakeUrl)}`, { waitUntil: 'domcontentloaded', timeout: 90000 });
await page.waitForTimeout(10000);

const info = await page.evaluate(() => {
  const req = window.__webpack_require__;
  const out = { features: {}, attempts: [] };
  const features = ['BcmInstance', 'get_runtime_manager', 'getHeart', 'OptiRunner', 'get_instance', 'run_mgr'];
  for (const f of features) {
    const ids = [];
    for (const id of Object.keys(req.m ?? {})) {
      let s = '';
      try { s = req.m[id].toString(); } catch { continue; }
      if (s.includes(f)) ids.push(id);
    }
    out.features[f] = { count: ids.length, ids: ids.slice(0, 12) };
  }
  // 对 BcmInstance 候选逐个尝试 require
  for (const id of (out.features.BcmInstance.ids ?? [])) {
    try {
      const ex = req(id);
      out.attempts.push({ id, keys: Object.keys(ex).slice(0, 12), hasBcmInstance: !!ex.BcmInstance });
    } catch (e) { out.attempts.push({ id, err: String(e).slice(0, 80) }); }
  }
  return out;
});
console.log('features:');
for (const [f, v] of Object.entries(info.features)) console.log(' ', f, v.count, JSON.stringify(v.ids));
console.log('bcm candidates:', JSON.stringify(info.attempts.filter(a => a.hasBcmInstance)));
console.log('attempt summary:', JSON.stringify(info.attempts.map(a => ({ id: a.id, first: (a.keys ?? [])[0] ?? a.err }))));
await browser.close();


