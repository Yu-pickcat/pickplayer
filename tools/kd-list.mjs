/** 列出当前场景全部角色（含隐藏），标注是否有点击脚本 */
import { chromium } from 'playwright-core';

const browser = await chromium.launch({ executablePath: 'C:/Users/Administrator/AppData/Local/Google/Chrome/Application/chrome.exe', headless: true });
const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
await page.goto('http://127.0.0.1:8787/?work=234387891', { waitUntil: 'load' });
await page.waitForTimeout(11000);
await page.mouse.click(600, 481);
await page.waitForTimeout(3000);

const list = await page.evaluate(() => {
  const w = globalThis.__pp.world;
  const out = [];
  for (const a of w.actors.values()) {
    out.push({
      name: a.name, vis: a.visible ? 1 : 0,
      x: Math.round(a.x), y: Math.round(a.y),
      s: Math.round((a.scale ?? 1) * 100),
      taps: globalThis.__pp.scheduler.actorHasTap ? globalThis.__pp.scheduler.actorHasTap(a.id) : null,
    });
  }
  return { scene: w.scene.name, out };
});
console.log(list.scene, '角色', list.out.length);
for (const a of list.out) console.log(`${a.vis ? '显' : '隐'} ${a.name} @${a.x},${a.y} s${a.s} tap=${a.taps}`);
await browser.close();