/** 进入游戏场后统计编译/解释与报错原因 */
import { chromium } from 'playwright-core';
const browser = await chromium.launch({ executablePath: 'C:/Users/Administrator/AppData/Local/Google/Chrome/Application/chrome.exe', headless: true });
const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
await page.goto('http://127.0.0.1:8787/?work=234387891', { waitUntil: 'load' });
await page.waitForTimeout(12000);
const rect = await page.evaluate(() => { const r = document.querySelector('canvas').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
await page.mouse.click(rect.x + rect.w / 2, rect.y + rect.h * 0.89);
await page.waitForTimeout(2500);
const d = await page.evaluate(() => {
  const s = globalThis.__pp.scheduler;
  const reasons = {};
  for (const r of s.reports) {
    const k = r.mode === 'compiled' ? 'compiled' : (r.reason ?? 'no-reason');
    reasons[k] = (reasons[k] ?? 0) + 1;
  }
  return {
    total: s.reports.length,
    reasons,
    issues: s.issueList.slice(0, 6),
    codes: s.codes.size,
    actors: globalThis.__pp.world.actors.size,
  };
});
console.log(JSON.stringify(d, null, 1).slice(0, 1800));
await browser.close();