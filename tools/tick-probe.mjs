/** 诊断：舞台区域连续截图是否变化 + 线程/坐标推进情况 */
import { chromium } from 'playwright-core';

const sample = process.argv[2];
const browser = await chromium.launch({
  executablePath: 'C:/Users/Administrator/AppData/Local/Google/Chrome/Application/chrome.exe',
  headless: true,
});
const page = await browser.newPage({ viewport: { width: 1000, height: 760 } });
page.on('pageerror', (e) => console.log('ERR', String(e?.message || e).slice(0, 120)));
await page.goto(`http://localhost:4173/?sample=${encodeURIComponent(sample)}&auto=1`, { waitUntil: 'load' });
await page.waitForTimeout(10000);

const box = await page.evaluate(() => {
  const r = document.querySelector('canvas')?.getBoundingClientRect();
  return r ? { x: Math.round(r.x), y: Math.round(r.y), width: Math.round(r.width), height: Math.round(r.height) } : null;
});
console.log('stage box', JSON.stringify(box));

const shots = [];
for (let i = 0; i < 3; i++) {
  const buf = await page.screenshot({ clip: box });
  shots.push(buf);
  await page.screenshot({ path: `dist/tick-${i}.png`, clip: box });
  await page.waitForTimeout(1500);
}
const sizes = shots.map((b) => b.length);
const same01 = Buffer.compare(shots[0], shots[1]) === 0;
const same12 = Buffer.compare(shots[1], shots[2]) === 0;
const state = await page.evaluate(() => {
  const w = globalThis.__pp?.world;
  if (!w) return null;
  return {
    threads: globalThis.__pp.scheduler?.debugThreads?.() ?? [],
    actors: [...w.actors.values()].slice(0, 5).map((a) => `${a.name}@${Math.round(a.x)},${Math.round(a.y)}`),
  };
});
console.log(JSON.stringify({ sizes, same01, same12, state }, null, 1));
await browser.close();