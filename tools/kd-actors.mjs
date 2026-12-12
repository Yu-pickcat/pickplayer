/** 元气骑士：进入选人场景后，列出可见角色并逐个点击，观察是否切到战斗场景 */
import { chromium } from 'playwright-core';

const browser = await chromium.launch({ executablePath: 'C:/Users/Administrator/AppData/Local/Google/Chrome/Application/chrome.exe', headless: true });
const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
await page.goto('http://127.0.0.1:8787/?work=234387891', { waitUntil: 'load' });
await page.waitForTimeout(12000);

const rect = await page.evaluate(() => { const r = document.querySelector('canvas').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
// 点底部"点击开始"
await page.mouse.click(rect.x + rect.w / 2, rect.y + rect.h * 0.89);
await page.waitForTimeout(3500);

const info = await page.evaluate(() => {
  const w = globalThis.__pp.world;
  const list = [];
  for (const a of w.actors.values()) {
    if (!a.visible) continue;
    list.push({ name: a.name, x: Math.round(a.x), y: Math.round(a.y), w: Math.round(a.width || 0), h: Math.round(a.height || 0) });
  }
  return { scene: w.scene.name, sceneId: w.scene.id, stage: { w: w.stageWidth, h: w.stageHeight }, actors: list };
});
console.log('场景:', info.scene, info.sceneId?.slice(0, 8), '角色数:', info.actors.length);
console.log(info.actors.slice(0, 25).map((a) => `${a.name}@${a.x},${a.y}`).join(' | '));
await browser.close();