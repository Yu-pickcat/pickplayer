// 直接调 tapStage 看是否启动线程，并输出错误
import { chromium } from 'playwright-core';
const file = process.argv[2];
const browser = await chromium.launch({ executablePath: 'C:/Users/Administrator/AppData/Local/Google/Chrome/Application/chrome.exe', headless: true });
const page = await browser.newPage({ viewport: { width: 1100, height: 760 } });
page.on('pageerror', (e) => console.log('PAGEERR', e.message));
page.on('console', (m) => console.log('LOG', m.type(), m.text().slice(0, 200)));
await page.goto(`http://127.0.0.1:8787/?sample=/${file}&auto=1`, { waitUntil: 'load' });
await page.waitForTimeout(3500);
console.log('call', JSON.stringify(await page.evaluate(() => {
  const s = globalThis.__pp.scheduler;
  try { s.tapStage(); } catch (e) { return { err: String(e) }; }
  return { threads: s.threads.length, launches: s.launchCount, err: s.lastError };
})));
await page.waitForTimeout(2000);
console.log('after', JSON.stringify(await page.evaluate(() => {
  const pp = globalThis.__pp;
  return { threads: pp.scheduler.threads.length, scene: pp.world.scene.name, err: pp.scheduler.lastError };
})));
await browser.close();