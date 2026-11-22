// 在 headless Edge 中用本地官方 bundle 起 KN 编辑器，动态发现关键模块
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';

const BUNDLE = 'reference/kn-bundle.js';
const editorUrl = 'https://kn.codemao.cn/editor';

const raw = await readFile(BUNDLE, 'utf8');
const marker = 'var __webpack_exports__=';
if (raw.split(marker).length !== 2) throw new Error('webpack marker changed');
const body = raw.replace(marker, `window.__webpack_require__=__webpack_require__;${marker}`);

const browser = await chromium.launch({
  executablePath: 'C:/Users/Administrator/AppData/Local/Google/Chrome/Application/chrome.exe',
  headless: true,
  ignoreDefaultArgs: ['--no-sandbox', '--disable-blink-features=AutomationControlled'],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
const errors = [];
page.on('pageerror', e => errors.push(String(e?.stack || e).slice(0, 300)));
page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text().slice(0, 200)); });

let servedLocal = false;
await page.route(/\/static\/js\/main\.[\w-]+\.js(\?.*)?$/, async route => {
  servedLocal = true;
  await route.fulfill({ status: 200, headers: { 'content-type': 'application/javascript' }, body });
});

const t0 = Date.now();
await page.goto(editorUrl, { waitUntil: 'domcontentloaded', timeout: 90000 });
await page.waitForFunction(() => !!window.__webpack_require__ && !!document.querySelector('canvas'), null, { timeout: 90000 });
console.log('editor up in', Date.now() - t0, 'ms; local bundle served:', servedLocal);

const probe = await page.evaluate(() => {
  const req = window.__webpack_require__;
  const ids = Object.keys(req.m);
  const byFeature = {};
  const features = ['BcmInstance', 'get_runtime_manager', 'get_instance', 'OptiRunner', 'BcmRuntime'];
  for (const f of features) byFeature[f] = [];
  for (const id of ids) {
    let src = '';
    try { src = req.m[id].toString(); } catch { continue; }
    for (const f of features) if (src.includes(f)) byFeature[f].push(id);
  }
  const bcm = byFeature.BcmInstance.length ? req(byFeature.BcmInstance[0]) : null;
  const bcmKeys = bcm ? Object.keys(bcm) : [];
  return { moduleCount: ids.length, byFeature, bcmKeys };
});
console.log(JSON.stringify(probe, null, 2));
console.log('errors:', errors.slice(0, 5));
await browser.close();


