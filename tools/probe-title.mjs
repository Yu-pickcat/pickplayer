// 点标题页，看场景脚本帽子类型与线程变化
import { chromium } from 'playwright-core';
const file = process.argv[2];
const browser = await chromium.launch({ executablePath: 'C:/Users/Administrator/AppData/Local/Google/Chrome/Application/chrome.exe', headless: true });
const page = await browser.newPage({ viewport: { width: 1100, height: 760 } });
page.on('pageerror', (e) => console.log('PAGEERR', e.message));
await page.goto(`http://127.0.0.1:8787/?sample=/${file}&auto=1`, { waitUntil: 'load' });
await page.waitForTimeout(4000);
const before = await page.evaluate(() => {
  const pp = globalThis.__pp;
  const scene = pp.world.project.scenes.find((s) => s.id === pp.world.scene.id);
  return {
    sceneId: pp.world.scene.id, sceneName: pp.world.scene.name,
    sceneScripts: scene ? scene.scripts.length : -1,
    hats: scene ? [...new Set(scene.scripts.map((s) => s.hat))] : [],
    threads: pp.scheduler.threads.length, actors: pp.world.actors.size,
  };
});
console.log('before', JSON.stringify(before));
const rect = await page.evaluate(() => { const r = document.querySelector('canvas').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
await page.mouse.click(rect.x + rect.w / 2, rect.y + rect.h * 0.85);
await page.waitForTimeout(1500);
console.log('after', JSON.stringify(await page.evaluate(() => {
  const pp = globalThis.__pp;
  return { threads: pp.scheduler.threads.length, scene: pp.world.scene.name, tap: pp.scheduler.lastTap };
})));
await browser.close();