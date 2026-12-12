/** 打开一个样本，截三张图：初始、按键后、再等 2 秒 */
import { chromium } from 'playwright-core';
const file = process.argv[2];
const browser = await chromium.launch({ executablePath: 'C:/Users/Administrator/AppData/Local/Google/Chrome/Application/chrome.exe', headless: true });
const page = await browser.newPage({ viewport: { width: 1100, height: 760 } });
await page.goto(`http://127.0.0.1:8787/?sample=/${file}&auto=1`, { waitUntil: 'load' });
await page.waitForTimeout(7000);
const tag = file.replace(/[^\w-]/g, '_');
await page.screenshot({ path: `dist/shot-${tag}-1.png` });
const rect = await page.evaluate(() => { const r = document.querySelector('canvas').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
await page.mouse.click(rect.x + rect.w / 2, rect.y + rect.h / 2);
await page.keyboard.down('ArrowRight');
await page.waitForTimeout(1200);
await page.keyboard.up('ArrowRight');
await page.screenshot({ path: `dist/shot-${tag}-2.png` });
await page.waitForTimeout(1500);
await page.screenshot({ path: `dist/shot-${tag}-3.png` });
console.log(await page.evaluate(() => {
  const w = globalThis.__pp.world;
  return `${w.scene.name} actors=${[...w.actors.values()].filter((a) => a.visible).length} fps=${Math.round(globalThis.__pp.fps?.value ?? 0)}`;
}));
await browser.close();