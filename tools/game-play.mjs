/** 进入游戏后测按键移动 + 读 FPS */
import { chromium } from 'playwright-core';

const browser = await chromium.launch({ executablePath: 'C:/Users/Administrator/AppData/Local/Google/Chrome/Application/chrome.exe', headless: true });
const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
await page.goto('http://127.0.0.1:8787/?work=234387891', { waitUntil: 'load' });
await page.waitForTimeout(12000);

const rect = await page.evaluate(() => {
  const c = document.querySelector('canvas');
  const r = c.getBoundingClientRect();
  return { x: r.x, y: r.y, w: r.width, h: r.height };
});
await page.mouse.click(rect.x + rect.w / 2, rect.y + rect.h * 0.89);
await page.waitForTimeout(2500);

const snap = () => page.evaluate(() => {
  const w = globalThis.__pp.world;
  const list = [...w.actors.values()].filter((a) => a.visible).slice(0, 12).map((a) => `${a.name}@${Math.round(a.x)},${Math.round(a.y)}`);
  return { scene: w.scene.name, actors: list, keys: [...w.keysDown], threads: globalThis.__pp.scheduler?.debugThreads?.().length };
});
console.log('进入后:', JSON.stringify(await snap()));

await page.keyboard.down('d');
await page.waitForTimeout(900);
await page.keyboard.up('d');
await page.waitForTimeout(300);
console.log('按 d 后:', JSON.stringify(await snap()));

await page.keyboard.down('ArrowLeft');
await page.waitForTimeout(900);
await page.keyboard.up('ArrowLeft');
await page.waitForTimeout(300);
console.log('按左后:', JSON.stringify(await snap()));

await page.waitForTimeout(2000);
const fps = await page.evaluate(() => document.body.innerText.match(/FPS[:：]\s*(\d+)/)?.[1] ?? null);
console.log('FPS:', fps);
await page.screenshot({ path: 'dist/game-move.png' });
await browser.close();