/** A/B：静置 2 秒不动 → 按方向键 → 看谁动了，排除自走动画 */
import { chromium } from 'playwright-core';
const file = process.argv[2] ?? 'works/k4-261870154.json';
const browser = await chromium.launch({ executablePath: 'C:/Users/Administrator/AppData/Local/Google/Chrome/Application/chrome.exe', headless: true });
const page = await browser.newPage({ viewport: { width: 1100, height: 760 } });
await page.goto(`http://127.0.0.1:8787/?sample=/${file}&auto=1`, { waitUntil: 'load' });
await page.waitForTimeout(7000);
const r = await page.evaluate(() => { const c = document.querySelector('canvas').getBoundingClientRect(); return { x: c.x, y: c.y, w: c.width, h: c.height }; });
await page.mouse.click(r.x + r.w / 2, r.y + r.h / 2);
await page.waitForTimeout(1200);
const snap = () => page.evaluate(() => {
  const w = globalThis.__pp.world;
  const m = {};
  for (const a of w.actors.values()) if (a.visible) m[a.name] = `${Math.round(a.x)},${Math.round(a.y)}`;
  return m;
});
const s0 = await snap();
await page.waitForTimeout(2000);
const s1 = await snap();
const s2 = await (async () => {
  for (const k of ['a','d','w','s']) { await page.keyboard.down(k); await page.waitForTimeout(600); }
  for (const k of ['a','d','w','s']) await page.keyboard.up(k);
  await page.waitForTimeout(400);
  return snap();
})();
const diff = (a, b) => Object.keys(a).filter((n) => a[n] !== b[n]).map((n) => `${n} ${a[n]}→${b[n]}`);
console.log('静置变化:', diff(s0, s1).slice(0, 4).join(' | ') || '无');
console.log('按键变化:', diff(s1, s2).slice(0, 6).join(' | ') || '无');
await browser.close();
