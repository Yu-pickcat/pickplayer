// 扩展里点开始 → 进选人场景（真能玩）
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
await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 45000 }).catch(() => {});
await page.waitForTimeout(11000);
const f = page.frames().find((x) => x.url().includes('/index.html'));
const geo = await f.evaluate(() => {
  const w = globalThis.__pp.world;
  const c = document.querySelector('canvas');
  const r = c.getBoundingClientRect();
  const btn = [...w.actors.values()].find((a) => a.visible && a.name.includes('点击开始'));
  return { scene: w.scene.name, canvas: [r.x, r.y, r.width, r.height], stage: [w.stageWidth(), w.stageHeight()], btn: btn ? [btn.x, btn.y] : null };
});
const box = await page.evaluate(() => {
  const el = [...document.querySelectorAll('iframe')].find((x) => x.src.startsWith('chrome-extension://'));
  const r = el.getBoundingClientRect();
  return [r.x, r.y];
});
console.log('geo', JSON.stringify(geo));
if (geo.btn) {
  const cx = box[0] + geo.canvas[0] + ((geo.stage[0] / 2 + geo.btn[0]) / geo.stage[0]) * geo.canvas[2];
  const cy = box[1] + geo.canvas[1] + ((geo.stage[1] / 2 - geo.btn[1]) / geo.stage[1]) * geo.canvas[3];
  await page.mouse.click(cx, cy);
  await page.waitForTimeout(3000);
  const after = await f.evaluate(() => ({ scene: globalThis.__pp.world.scene.name, actors: globalThis.__pp.world.actors.size, threads: globalThis.__pp.scheduler.threads.length }));
  console.log('after', JSON.stringify(after));
}
// 方向键推一下
await page.keyboard.down('ArrowRight');
await page.waitForTimeout(1200);
await page.keyboard.up('ArrowRight');
console.log('keys', JSON.stringify(await f.evaluate(() => [...globalThis.__pp.world.keysDown])));
await page.screenshot({ path: 'dist/ext-final.png' });
await ctx.close();