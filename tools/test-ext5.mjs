// 扩展环境里点「点击开始」，确认场景切换（真能玩）
import { chromium } from 'playwright-core';
import { resolve } from 'node:path';
const ext = resolve('ext');
const url = process.argv[2] ?? 'https://pickcat.dao3.fun/works/01a1e472-e59b-7187-86bd-911036810704';
const ctx = await chromium.launchPersistentContext('C:/Users/Administrator/AppData/Local/Temp/pp-edge-ext2', {
  channel: 'msedge',
  headless: false,
  args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, '--no-first-run', '--no-default-browser-check'],
  viewport: { width: 1280, height: 900 },
});
const page = await ctx.newPage();
await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 45000 }).catch(() => {});
await page.waitForTimeout(9000);
const frame = page.frames().find((f) => f.url().includes('/index.html')) ?? page.frames().find((f) => f !== page.mainFrame() && f !== page.frames()[1]);
const target = page.frames().find((f) => f.url().includes('index.html'));
if (!target) { console.log('没有找到播放 iframe'); await ctx.close(); process.exit(1); }
const info = await target.evaluate(() => {
  const w = globalThis.__pp.world;
  const c = document.querySelector('canvas');
  const r = c.getBoundingClientRect();
  const btn = [...w.actors.values()].find((a) => a.visible && a.name.includes('点击开始'));
  return {
    scene: w.scene.name, actors: w.actors.size, threads: globalThis.__pp.scheduler.threads.length,
    canvas: { x: r.x, y: r.y, w: r.width, h: r.height }, stage: [w.stageWidth(), w.stageHeight()],
    btn: btn ? { x: btn.x, y: btn.y } : null,
  };
});
const box = await page.evaluate(() => {
  const f = [...document.querySelectorAll('iframe')].find((x) => x.src.includes('player.html'));
  const r = f.getBoundingClientRect();
  return { x: r.x, y: r.y };
});
console.log('before', JSON.stringify(info));
if (info.btn) {
  const cx = box.x + info.canvas.x + ((info.stage[0] / 2 + info.btn.x) / info.stage[0]) * info.canvas.w;
  const cy = box.y + info.canvas.y + ((info.stage[1] / 2 - info.btn.y) / info.stage[1]) * info.canvas.h;
  await page.mouse.click(cx, cy);
  await page.waitForTimeout(2500);
  const after = await target.evaluate(() => ({ scene: globalThis.__pp.world.scene.name, threads: globalThis.__pp.scheduler.threads.length }));
  console.log('after', JSON.stringify(after));
}
await page.screenshot({ path: 'dist/ext-play.png' });
await ctx.close();