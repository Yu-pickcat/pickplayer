/** 检查真实鼠标按下是否写入 pointerDown，以及等待鼠标按下的脚本是否推进 */
import { chromium } from 'playwright-core';

const browser = await chromium.launch({
  executablePath: 'C:/Users/Administrator/AppData/Local/Google/Chrome/Application/chrome.exe',
  headless: true,
});
const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
await page.goto('http://127.0.0.1:8787/?work=234387891', { waitUntil: 'load' });
await page.waitForTimeout(12000);

const box = await page.evaluate(() => {
  const c = document.querySelector('canvas');
  const r = c.getBoundingClientRect();
  return { x: r.x, y: r.y, w: r.width, h: r.height };
});
console.log('canvas box:', JSON.stringify(box));

await page.mouse.move(box.x + box.w / 2, box.y + box.h * 0.85);
await page.mouse.down();
await page.waitForTimeout(120);
console.log('down state:', JSON.stringify(await page.evaluate(() => ({ down: globalThis.__pp.world.pointerDown, phys: globalThis.__pp.world.pointerPhysicallyDown, x: globalThis.__pp.world.pointerX, y: globalThis.__pp.world.pointerY }))));
await page.waitForTimeout(400);
await page.mouse.up();
await page.waitForTimeout(1200);
const s = await page.evaluate(() => {
  const w = globalThis.__pp.world;
  return { vars: Object.entries(w.vars.raw).filter(([, v]) => v !== 0 && !Array.isArray(v)).slice(0, 8), vis: [...w.actors.values()].filter((a) => a.visible).length };
});
console.log('after:', JSON.stringify(s));
await browser.close();