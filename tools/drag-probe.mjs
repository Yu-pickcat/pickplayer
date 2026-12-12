/** 摇杆式拖动测试：在舞台若干位置按下拖动，看角色是否移动 */
import { chromium } from 'playwright-core';
const browser = await chromium.launch({ executablePath: 'C:/Users/Administrator/AppData/Local/Google/Chrome/Application/chrome.exe', headless: true });
const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
await page.goto('http://127.0.0.1:8787/?work=234387891', { waitUntil: 'load' });
await page.waitForTimeout(12000);
const rect = await page.evaluate(() => { const r = document.querySelector('canvas').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
await page.mouse.click(rect.x + rect.w / 2, rect.y + rect.h * 0.89);
await page.waitForTimeout(2500);

const pos = () => page.evaluate(() => [...globalThis.__pp.world.actors.values()].filter((a) => /刺客|影子|主角|碰撞/.test(a.name)).map((a) => `${a.name}@${Math.round(a.x)},${Math.round(a.y)}`).join(' '));
console.log('起始:', await pos());

const spots = [[0.15, 0.8], [0.85, 0.8], [0.2, 0.75], [0.5, 0.5]];
for (const [fx, fy] of spots) {
  const cx = rect.x + rect.w * fx;
  const cy = rect.y + rect.h * fy;
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  await page.mouse.move(cx + 90, cy, { steps: 6 });
  await page.waitForTimeout(900);
  const p = await pos();
  await page.mouse.up();
  await page.waitForTimeout(400);
  console.log(`拖 ${fx},${fy}:`, p);
}
await page.screenshot({ path: 'dist/joystick.png' });
await browser.close();