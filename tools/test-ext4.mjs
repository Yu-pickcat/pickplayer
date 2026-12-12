// 打开 PICKCAT 作品页，验证扩展接管 + 作品真的在跑
import { chromium } from 'playwright-core';
import { resolve } from 'node:path';
const ext = resolve('ext');
const url = process.argv[2] ?? 'https://pickcat.dao3.fun/works/01a1e472-e59b-7187-86bd-911036810704';
const ctx = await chromium.launchPersistentContext('C:/Users/Administrator/AppData/Local/Temp/pp-edge-ext', {
  channel: 'msedge',
  headless: false,
  args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, '--no-first-run', '--no-default-browser-check'],
  viewport: { width: 1280, height: 900 },
});
const page = await ctx.newPage();
page.on('console', (m) => { const t = m.text(); if (/PickPlayer|Failed|Error/i.test(t)) console.log('CONSOLE', t.slice(0, 220)); });
page.on('pageerror', (e) => console.log('PAGEERR', e.message.slice(0, 160)));
await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 45000 }).catch((e) => console.log('goto', String(e).slice(0, 120)));
await page.waitForTimeout(9000);
const info = await page.evaluate(() => ({
  badge: document.querySelector('.pp-badge')?.textContent ?? null,
  iframes: [...document.querySelectorAll('iframe')].map((f) => f.src.slice(0, 100)),
}));
console.log(JSON.stringify(info, null, 1));
for (const f of page.frames()) {
  if (f === page.mainFrame()) continue;
  const st = await f.evaluate(() => {
    const w = globalThis.__pp?.world;
    return { url: location.href.slice(0, 80), ok: !!w, scene: w?.scene?.name ?? null, actors: w?.actors?.size ?? 0, fps: document.querySelector('#fps, .fps')?.textContent ?? '' };
  }).catch((e) => ({ err: String(e).slice(0, 90) }));
  console.log('FRAME', JSON.stringify(st));
}
await page.screenshot({ path: 'dist/ext-work.png' });
await ctx.close();