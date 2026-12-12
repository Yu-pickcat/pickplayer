/** 按住 d 时看速度变量与主角坐标 */
import { chromium } from 'playwright-core';
const browser = await chromium.launch({ executablePath: 'C:/Users/Administrator/AppData/Local/Google/Chrome/Application/chrome.exe', headless: true });
const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
await page.goto('http://127.0.0.1:8787/?work=234387891', { waitUntil: 'load' });
await page.waitForTimeout(12000);
const rect = await page.evaluate(() => { const r = document.querySelector('canvas').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
await page.mouse.click(rect.x + rect.w / 2, rect.y + rect.h * 0.89);
await page.waitForTimeout(2500);

const read = () => page.evaluate(() => {
  const w = globalThis.__pp.world;
  const v = w.vars.raw;
  const main = [...w.actors.values()].find((a) => a.name === '刺客' || a.name.startsWith('刺客'));
  return {
    speedY: v['a1a1ef54-4447-4d17-9cd1-d08039b7793c'],
    speedX: v['2bcf5eed-1151-48c9-9343-8c7e10a5a640'],
    rot: main ? Math.round(main.rotation) : null,
    pos: main ? `${Math.round(main.x)},${Math.round(main.y)}` : null,
    threads: globalThis.__pp.scheduler.threadCount,
  };
});
console.log('静止:', JSON.stringify(await read()));
await page.keyboard.down('d');
for (let i = 0; i < 3; i++) { await page.waitForTimeout(400); console.log('按住d:', JSON.stringify(await read())); }
await page.keyboard.up('d');
await browser.close();