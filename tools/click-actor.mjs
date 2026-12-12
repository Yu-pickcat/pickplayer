/** 按角色名点击（舞台坐标 → 屏幕坐标），并回报场景/线程/体检 */
import { chromium } from 'playwright-core';

const work = process.argv[2] ?? '234387891';
const names = (process.argv[3] ?? '点击开始').split(',');
const browser = await chromium.launch({ executablePath: 'C:/Users/Administrator/AppData/Local/Google/Chrome/Application/chrome.exe', headless: true });
const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
await page.goto(`http://127.0.0.1:8787/?work=${work}`, { waitUntil: 'load' });
await page.waitForTimeout(10000);

for (const name of names) {
  const pt = await page.evaluate((n) => {
    const w = globalThis.__pp.world;
    const c = document.querySelector('canvas').getBoundingClientRect();
    const a = [...w.actors.values()].find((x) => x.name === n && x.visible);
    if (!a) return null;
    const sw = w.stageWidth();
    const sh = w.stageHeight();
    return { x: c.x + ((a.x + sw / 2) / sw) * c.width, y: c.y + ((sh / 2 - a.y) / sh) * c.height, ax: a.x, ay: a.y, sw, sh };
  }, name);
  if (!pt) { console.log(`未找到角色 ${name}`); continue; }
  console.log(`点 ${name} @舞台(${pt.ax},${pt.ay}) → 屏幕(${Math.round(pt.x)},${Math.round(pt.y)}) 舞台${pt.sw}x${pt.sh}`);
  await page.mouse.click(pt.x, pt.y);
  await page.waitForTimeout(2500);
}

const st = await page.evaluate(() => {
  const w = globalThis.__pp.world;
  const s = globalThis.__pp.scheduler;
  const txt = document.querySelector('.audit-summary')?.parentElement?.innerText ?? '';
  return { scene: w.scene.name, threads: s.threadCount, panel: txt.replace(/\n+/g, ' | ').slice(0, 260) };
});
console.log('场景:', st.scene, '线程:', st.threads);
console.log('体检:', st.panel);
await browser.close();