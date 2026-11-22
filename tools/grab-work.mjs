// 从官方播放器内存里取出明文作品对象（作者本人作品，用于兼容性测试）
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { chromium } from 'playwright-core';

const workId = process.argv[2];
if (!workId) throw new Error('usage: node tools/grab-work.mjs <workId>');
const raw = await readFile('reference/kn-bundle.js', 'utf8');
const marker = 'var __webpack_exports__=';
if (raw.split(marker).length !== 2) throw new Error('marker changed');
const body = raw.replace(marker, 'window.__webpack_require__=__webpack_require__;' + marker);

const browser = await chromium.launch({
  executablePath: 'C:/Users/Administrator/AppData/Local/Google/Chrome/Application/chrome.exe',
  headless: true,
  ignoreDefaultArgs: ['--no-sandbox', '--disable-blink-features=AutomationControlled'],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
const errs = [];
page.on('pageerror', e => errs.push(String(e?.message || e).slice(0, 140)));
await page.route(/\/static\/js\/main\.[\w-]+\.js(\?.*)?$/, r =>
  r.fulfill({ status: 200, headers: { 'content-type': 'application/javascript' }, body }));

await page.goto(`https://kn.codemao.cn/player?type=2&workId=${workId}`, { waitUntil: 'domcontentloaded', timeout: 90000 });
await page.waitForTimeout(12000);

const probe = await page.evaluate(() => {
  const req = window.__webpack_require__;
  if (!req) return { ok: false, reason: 'no require' };
  const ids = Object.keys(req.m ?? {});
  const hits = [];
  for (const id of ids) {
    let s = '';
    try { s = req.m[id].toString(); } catch { continue; }
    if (s.includes('BcmInstance')) hits.push(id);
  }
  const detail = hits.slice(0, 6).map(id => {
    try { return { id, keys: Object.keys(req(id)).slice(0, 8) }; } catch (e) { return { id, err: String(e).slice(0, 60) }; }
  });
  return { ok: true, modules: ids.length, hits: hits.slice(0, 10), detail };
});
console.log('modules', probe.modules, 'bcmHits', JSON.stringify(probe.hits));
console.log(JSON.stringify(probe.detail?.filter(d => d.keys?.some(k => /Bcm/i.test(k))) ?? [], null, 1));
console.log('all detail', JSON.stringify(probe.detail));
console.log('errs', errs.slice(0, 3));
await browser.close();


