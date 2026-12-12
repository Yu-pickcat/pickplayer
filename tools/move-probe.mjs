/** 按住时采样移动：看角色坐标是否变化 */
import { chromium } from 'playwright-core';

const browser = await chromium.launch({ executablePath: 'C:/Users/Administrator/AppData/Local/Google/Chrome/Application/chrome.exe', headless: true });
const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
await page.goto('http://127.0.0.1:8787/?work=234387891', { waitUntil: 'load' });
await page.waitForTimeout(12000);
const rect = await page.evaluate(() => { const r = document.querySelector('canvas').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
await page.mouse.click(rect.x + rect.w / 2, rect.y + rect.h * 0.89);
await page.waitForTimeout(2500);

await page.keyboard.down('d');
for (let i = 0; i < 4; i++) {
  await page.waitForTimeout(250);
  const s = await page.evaluate(() => {
    const w = globalThis.__pp.world;
    const pick = ['刺客', '主角', '影子', '角色操作碰撞判断'];
    return {
      keys: [...w.keysDown],
      pos: [...w.actors.values()].filter((a) => pick.some((n) => a.name.startsWith(n))).map((a) => `${a.name}@${Math.round(a.x)},${Math.round(a.y)}`),
    };
  });
  console.log(i, JSON.stringify(s));
}
await page.keyboard.up('d');
await browser.close();