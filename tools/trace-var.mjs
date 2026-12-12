/** 追踪 y 速度变量被谁写成什么 */
import { chromium } from 'playwright-core';
const browser = await chromium.launch({ executablePath: 'C:/Users/Administrator/AppData/Local/Google/Chrome/Application/chrome.exe', headless: true });
const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
await page.goto('http://127.0.0.1:8787/?work=234387891', { waitUntil: 'load' });
await page.waitForTimeout(10000);
await page.mouse.click(600, 481);
await page.waitForTimeout(1500);
await page.evaluate(() => {
  const w = globalThis.__pp.world;
  globalThis.__log = [];
  const orig = w.setVar.bind(w);
  const id = 'a1a1ef54-4447-4d17-9cd1-d08039b7793c';
  w.setVar = (k, v) => {
    if (k === id) { const st = new Error().stack.split('\n')[2] ?? ''; globalThis.__log.push(`${v} @ ${st.trim().slice(0, 90)}`); if (globalThis.__log.length > 400) globalThis.__log.shift(); }
    return orig(k, v);
  };
  w.switchScreen('b5e60282-a2d1-478b-802d-a30e77d67e6b');
});
await page.waitForTimeout(1500);
const log = await page.evaluate(() => globalThis.__log.slice(-25));
console.log(log.join('\n'));
await browser.close();