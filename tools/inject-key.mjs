/** 绕过 DOM 事件，直接注入按键状态，验证按键驱动逻辑本身 */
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
  const m = [...w.actors.values()].find((a) => a.name.startsWith('刺客'));
  return { rot: m ? Math.round(m.rotation) : null, pos: m ? `${Math.round(m.x)},${Math.round(m.y)}` : null, sx: w.vars.raw['2bcf5eed-1151-48c9-9343-8c7e10a5a640'], sy: w.vars.raw['a1a1ef54-4447-4d17-9cd1-d08039b7793c'], kd: w.keyDown('68') };
});
console.log('注入前:', JSON.stringify(await read()));
await page.evaluate(() => globalThis.__pp.world.keysDown.add('68'));
await page.waitForTimeout(900);
console.log('注入后:', JSON.stringify(await read()));
await page.evaluate(() => globalThis.__pp.world.keysDown.delete('68'));
await browser.close();