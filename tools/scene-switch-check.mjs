/** 只測 switchScreen：有没有报错、场景去没去 */
import { chromium } from 'playwright-core';
const browser = await chromium.launch({ executablePath: 'C:/Users/Administrator/AppData/Local/Google/Chrome/Application/chrome.exe', headless: true });
const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
page.on('pageerror', (e) => console.log('PAGEERR', String(e.message).slice(0, 200)));
page.on('console', (m) => { if (m.type() === 'error') console.log('CONSOLE', m.text().slice(0, 160)); });
await page.goto('http://127.0.0.1:8787/?work=234387891', { waitUntil: 'load' });
await page.waitForTimeout(11000);
for (let i = 0; i < 2; i++) { await page.mouse.click(600, 481); await page.waitForTimeout(900); }
console.log('点完场景:', await page.evaluate(() => globalThis.__pp.world.scene.name));
const r = await page.evaluate(() => {
  const w = globalThis.__pp.world;
  const ids = [...w.project.scenes.keys()];
  try { w.switchScreen('b5e60282-a2d1-478b-802d-a30e77d67e6b'); return { ok: true, ids, after: w.scene.name }; }
  catch (e) { return { ok: false, err: String(e).slice(0, 160), ids }; }
});
console.log(JSON.stringify(r));
await page.waitForTimeout(1200);
console.log('之后场景:', await page.evaluate(() => globalThis.__pp.world.scene.name));
await browser.close();