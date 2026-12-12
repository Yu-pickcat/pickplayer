/** 找出舞台中心点到底被哪个元素挡住 */
import { chromium } from 'playwright-core';
const browser = await chromium.launch({ executablePath: 'C:/Users/Administrator/AppData/Local/Google/Chrome/Application/chrome.exe', headless: true });
const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
await page.goto('http://127.0.0.1:8787/?work=234387891', { waitUntil: 'load' });
await page.waitForTimeout(9000);
const r = await page.evaluate(() => {
  const c = document.querySelector('canvas');
  const b = c.getBoundingClientRect();
  const pts = [[b.x + b.width / 2, b.y + b.height * 0.3], [b.x + b.width / 2, b.y + b.height * 0.85], [b.x + b.width / 2, b.y + b.height / 2]];
  return pts.map(([x, y]) => {
    const el = document.elementFromPoint(x, y);
    return { x: Math.round(x), y: Math.round(y), tag: el?.tagName, cls: el?.className, id: el?.id, pe: el ? getComputedStyle(el).pointerEvents : null };
  });
});
console.log(JSON.stringify(r, null, 1));
await browser.close();