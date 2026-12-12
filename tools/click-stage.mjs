/** 按舞台坐标点指定位置，观察场景/变量是否推进（验证点击链路修复） */
import { chromium } from 'playwright-core';

const work = process.argv[2] ?? '234387891';
const points = (process.argv[3] ?? '640,140;640,360;640,600').split(';').map((s) => s.split(',').map(Number));

const browser = await chromium.launch({
  executablePath: 'C:/Users/Administrator/AppData/Local/Google/Chrome/Application/chrome.exe',
  headless: true,
});
const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
await page.goto(`http://127.0.0.1:8787/?work=${work}`, { waitUntil: 'load' });
await page.waitForTimeout(16000);

const state = () =>
  page.evaluate(() => {
    const w = globalThis.__pp?.world;
    if (!w) return null;
    return {
      scene: w.scene?.name ?? w.scene?.id,
      threads: globalThis.__pp.scheduler?.threadCount,
      vars: Object.entries(w.vars.raw || {}).slice(0, 6).map(([k, v]) => `${k.slice(0, 6)}=${JSON.stringify(v).slice(0, 24)}`),
      actors: [...w.actors.values()].filter((a) => a.visible).length,
    };
  });

const before = await state();
const box = await page.evaluate(() => {
  const r = document.querySelector('canvas').getBoundingClientRect();
  return { x: r.x, y: r.y, w: r.width, h: r.height, W: r.width, H: r.height };
});
const stageW = 1280;
const stageH = 720;
for (const [sx, sy] of points) {
  const cx = box.x + (sx / stageW) * box.w;
  const cy = box.y + (sy / stageH) * box.h;
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  await page.waitForTimeout(120);
  await page.mouse.up();
  await page.waitForTimeout(2500);
  console.log(`click stage(${sx},${sy}) ->`, JSON.stringify(await state()));
}
await page.screenshot({ path: 'dist/click-result.png' });
console.log('before:', JSON.stringify(before));
await browser.close();