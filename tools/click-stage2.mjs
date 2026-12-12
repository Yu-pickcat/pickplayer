/** 按舞台坐标真实点击（含按住），观察场景是否切换 */
import { chromium } from 'playwright-core';

const pts = (process.argv[2] ?? '640,640').split(';');
const browser = await chromium.launch({ executablePath: 'C:/Users/Administrator/AppData/Local/Google/Chrome/Application/chrome.exe', headless: true });
const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
await page.goto('http://127.0.0.1:8787/?work=234387891', { waitUntil: 'load' });
await page.waitForTimeout(12000);

const rect = await page.evaluate(() => {
  const c = document.querySelector('canvas');
  const r = c.getBoundingClientRect();
  return { x: r.x, y: r.y, w: r.width, h: r.height, sw: globalThis.__pp.world.stageWidth(), sh: globalThis.__pp.world.stageHeight() };
});
console.log('rect:', JSON.stringify(rect));

for (const p of pts) {
  const [sx, sy] = p.split(',').map(Number);
  const cx = rect.x + (sx / rect.sw) * rect.w;
  const cy = rect.y + (sy / rect.sh) * rect.h;
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  await page.waitForTimeout(180);
  await page.mouse.up();
  await page.waitForTimeout(1500);
  const st = await page.evaluate(() => ({ scene: globalThis.__pp.world.scene.name, vis: [...globalThis.__pp.world.actors.values()].filter((a) => a.visible).length }));
  console.log(`click stage(${sx},${sy}) ->`, JSON.stringify(st));
}
await page.screenshot({ path: 'dist/play-title.png' });
await browser.close();