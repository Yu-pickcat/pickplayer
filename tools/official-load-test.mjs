// 阶段测试：同版本注入 + previewUrl 是否被官方编辑器接受
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';

const raw = await readFile('reference/kn-online-main.js', 'utf8');
const marker = 'var __webpack_exports__=';
if (raw.split(marker).length !== 2) throw new Error('marker changed');
const body = raw.replace(marker, `window.__webpack_require__=__webpack_require__;${marker}`);

const PROJECT = process.argv[2] || 'public/samples/official-bench/bench-string-ops.bcmkn';
const projectText = await readFile(PROJECT, 'utf8');
const projectName = JSON.parse(projectText).projectName;
const fakeUrl = 'https://kn.codemao.cn/__pp_bench__.bcmkn';

const browser = await chromium.launch({
  executablePath: 'C:/Users/Administrator/AppData/Local/Google/Chrome/Application/chrome.exe',
  headless: true,
  ignoreDefaultArgs: ['--no-sandbox', '--disable-blink-features=AutomationControlled'],
});
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
const log = [];
page.on('pageerror', e => log.push('PAGEERROR ' + String(e?.message || e).slice(0, 160)));

await page.route(/\/static\/js\/main\.[\w-]+\.js(\?.*)?$/, route =>
  route.fulfill({ status: 200, headers: { 'content-type': 'application/javascript' }, body }));
await page.route(fakeUrl, route =>
  route.fulfill({ status: 200, headers: { 'content-type': 'application/json' }, body: projectText }));

await page.goto(`https://kn.codemao.cn/editor?previewUrl=${encodeURIComponent(fakeUrl)}`, { waitUntil: 'domcontentloaded', timeout: 90000 });
await page.waitForTimeout(12000);

const state = await page.evaluate(() => {
  const req = window.__webpack_require__;
  if (!req) return { hasRequire: false };
  const ids = Object.keys(req.m ?? {});
  let bcmId = null;
  for (const id of ids) {
    let s = '';
    try { s = req.m[id].toString(); } catch { continue; }
    if (s.includes('e.BcmInstance=')) { bcmId = id; break; }
  }
  let projectName = null, err = null;
  if (bcmId) {
    try { projectName = req(bcmId).BcmInstance.getBcm().projectName; } catch (e) { err = String(e).slice(0, 120); }
  }
  return { hasRequire: true, moduleCount: ids.length, bcmId, projectName, err,
    href: location.href, canvases: document.querySelectorAll('canvas').length,
    text: (document.body?.innerText || '').slice(0, 160) };
});
console.log('expect projectName:', projectName);
console.log(JSON.stringify(state, null, 2));
console.log('log:', log.slice(0, 4));
await browser.close();


