/** 元气骑士：点角色后再按键，看速度变量与坐标是否变化 */
import { chromium } from 'playwright-core';

const browser = await chromium.launch({ executablePath: 'C:/Users/Administrator/AppData/Local/Google/Chrome/Application/chrome.exe', headless: true });
const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
await page.goto('http://127.0.0.1:8787/?work=234387891', { waitUntil: 'load' });
await page.waitForTimeout(12000);
const rect = await page.evaluate(() => { const r = document.querySelector('canvas').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
await page.mouse.click(rect.x + rect.w / 2, rect.y + rect.h * 0.89);
await page.waitForTimeout(3500);

const snap = () => page.evaluate(() => {
  const w = globalThis.__pp.world;
  const pick = {};
  for (const a of w.actors.values()) if (['刺客', '角色操作碰撞判断', '碰撞箱1(1)'].includes(a.name)) pick[a.name] = `${Math.round(a.x)},${Math.round(a.y)}`;
  const vars = {};
  for (const [id, v] of Array.from(w.vars.entries())) if (v !== 0 && v !== false) vars[id.slice(0, 8)] = v;
  return { scene: w.scene.name, pick, vars, threads: globalThis.__pp.scheduler?.threadCount };
});
const a0 = await snap();
console.log('前:', JSON.stringify(a0.pick), '线程', a0.threads);

// 点角色本体
await page.mouse.click(rect.x + rect.w / 2, rect.y + rect.h / 2);
await page.waitForTimeout(800);
for (const k of ['ArrowRight', 'd', 'ArrowUp', 'w']) {
  await page.keyboard.down(k);
  await page.waitForTimeout(500);
  await page.keyboard.up(k);
  await page.waitForTimeout(100);
}
await page.waitForTimeout(800);
const a1 = await snap();
console.log('后:', JSON.stringify(a1.pick), '线程', a1.threads);
console.log('变量(前):', JSON.stringify(a0.vars));
console.log('变量(后):', JSON.stringify(a1.vars));
await page.screenshot({ path: 'dist/kd-after-click.png' });
await browser.close();