/** 统计 2 秒内每个角色的 setY 调用次数与总位移，找出数值暴涨的来源 */
import { chromium } from 'playwright-core';
const file = process.argv[2] ?? 'works/k4-272733785.json';
const browser = await chromium.launch({ executablePath: 'C:/Users/Administrator/AppData/Local/Google/Chrome/Application/chrome.exe', headless: true });
const page = await browser.newPage({ viewport: { width: 1100, height: 760 } });
await page.goto(`http://127.0.0.1:8787/?sample=/${file}&auto=1`, { waitUntil: 'load' });
await page.waitForTimeout(6000);
await page.evaluate(() => {
  const w = globalThis.__pp.world;
  globalThis.__stat = {};
  const names = ['setY', 'setX', 'moveTo', 'changePosition', 'goForward', 'moveSpecify', 'setPosition', 'changeX', 'changeY'];
  for (const name of names) {
    const orig = w[name];
    if (typeof orig !== 'function') continue;
    w[name] = function (...args) {
      const a = w.current;
      const bx = a ? a.x : 0, by = a ? a.y : 0;
      const r = orig.apply(this, args);
      if (a) {
        const s = (globalThis.__stat[a.name] ??= { n: 0, sum: 0, max: 0, by: {} });
        const d = Math.hypot(a.x - bx, a.y - by);
        s.n++; s.sum += d; s.max = Math.max(s.max, d);
        s.by[name] = (s.by[name] ?? 0) + 1;
      }
      return r;
    };
  }
});
await page.waitForTimeout(2000);
const stat = await page.evaluate(() => Object.entries(globalThis.__stat).sort((a, b) => b[1].sum - a[1].sum).slice(0, 6));
for (const [n, s] of stat) console.log(`${n}: 调用${s.n}次 累计位移${Math.round(s.sum)} 单次最大${Math.round(s.max)}`);
await browser.close();