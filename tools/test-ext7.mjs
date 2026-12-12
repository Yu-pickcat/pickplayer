// 扩展实测：接管 + 素材缺失 + 点开始后的场景
import { chromium } from 'playwright-core';
import { resolve } from 'node:path';
const ext = resolve('ext');
const url = process.argv[2] ?? 'https://pickcat.dao3.fun/works/01a1e472-e59b-7187-86bd-911036810704';
const ctx = await chromium.launchPersistentContext(`C:/Users/Administrator/AppData/Local/Temp/pp-edge-${Date.now()}`, {
  channel: 'msedge',
  headless: true,
  args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, '--no-first-run'],
  viewport: { width: 1280, height: 900 },
});
const page = await ctx.newPage();
page.on('console', (m) => { const t = m.text(); if (/PickPlayer/.test(t)) console.log('CONSOLE', t.slice(0, 160)); });
await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 45000 }).catch(() => {});
await page.waitForTimeout(11000);
const host = await page.evaluate(() => {
  const f = [...document.querySelectorAll('iframe')].find((x) => x.src.startsWith('chrome-extension://'));
  const r = f?.getBoundingClientRect();
  return { badge: document.querySelector('.pp-badge')?.textContent ?? null, size: r ? [Math.round(r.width), Math.round(r.height)] : null, src: f?.src.slice(0, 90) ?? null };
});
console.log('host', JSON.stringify(host));
const f = page.frames().find((x) => x.url().includes('/index.html'));
let info = null;
if (f) info = await f.evaluate(() => {
  const w = globalThis.__pp.world;
  return { scene: w.scene.name, actors: w.actors.size, threads: globalThis.__pp.scheduler.threads.length, failed: [...w.pool.failed].length, fps: document.body.innerText.match(/FPS[:：]\s*(\d+)/)?.[1] ?? null };
}).catch((e) => ({ err: String(e).slice(0, 90) }));
console.log('frame', JSON.stringify(info));
await page.screenshot({ path: 'dist/ext-final.png' });
await ctx.close();