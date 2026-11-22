// 通用抓取：给任意官方播放页 URL，hook JSON.parse 截获解密后的作品明文
// 用法：node tools/grab-url.mjs <playerUrl> <outFile>
import { writeFile, mkdir } from 'node:fs/promises';
import { chromium } from 'playwright-core';

const url = process.argv[2];
const out = process.argv[3] ?? 'works/grab.json';
if (!url) throw new Error('缺少 URL');
await mkdir(out.replace(/[\\/][^\\/]+$/, ''), { recursive: true });

const browser = await chromium.launch({
  executablePath: 'C:/Users/Administrator/AppData/Local/Google/Chrome/Application/chrome.exe',
  headless: true,
  ignoreDefaultArgs: ['--no-sandbox', '--disable-blink-features=AutomationControlled'],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
await page.addInitScript(() => {
  const orig = JSON.parse;
  window.__grabbed = [];
  JSON.parse = function (text, reviver) {
    const v = orig(text, reviver);
    try {
      if (v && typeof v === 'object' && !Array.isArray(v) && (v.actors || v.scenes || v.projectName || v.scene || v.nodes)) {
        window.__grabbed.push(v);
      }
    } catch {}
    return v;
  };
});
const errs = [];
page.on('pageerror', e => errs.push(String(e?.message || e).slice(0, 140)));
await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 90000 });
await page.waitForTimeout(15000);

const info = await page.evaluate(() => {
  const list = window.__grabbed || [];
  const summary = list.map((v, i) => ({
    i,
    keys: Object.keys(v).slice(0, 14),
    name: v.projectName ?? v.name ?? null,
    actors: v.actors ? Object.keys(v.actors.actorsDict ?? {}).length : null,
  }));
  return { count: list.length, summary, title: document.title, canvases: document.querySelectorAll('canvas').length };
});
console.log(JSON.stringify(info, null, 1));

if (info.count) {
  const json = await page.evaluate(() => {
    const seen = new WeakSet();
    const list = window.__grabbed || [];
    const target = list.length === 1 ? list[0] : list;
    return JSON.stringify(target, (k, v) => {
      if (typeof v === 'function') return undefined;
      if (v && typeof v === 'object') {
        if (seen.has(v)) return '[cycle]';
        seen.add(v);
      }
      return v;
    });
  });
  await writeFile(out, json, 'utf8');
  console.log('saved', out, (json.length / 1024).toFixed(1) + ' KB');
}
console.log('errs', errs.slice(0, 3));
await browser.close();


