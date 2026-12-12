// 点开始按钮：记录线程名、轮盘角度、变量、派发
import { chromium } from 'playwright-core';
const browser = await chromium.launch({ executablePath: 'C:/Users/Administrator/AppData/Local/Google/Chrome/Application/chrome.exe', headless: true });
const page = await browser.newPage({ viewport: { width: 1200, height: 820 } });
page.on('pageerror', (e) => console.log('PAGEERR', e.message));
await page.goto('http://127.0.0.1:8787/?sample=/works/k4-248522855.json&auto=1', { waitUntil: 'load' });
await page.waitForFunction(() => !!globalThis.__pp?.world, null, { timeout: 20000 }).catch(() => {});
await page.waitForTimeout(1200);
const rect = await page.evaluate(() => { const c = document.querySelector('canvas'); const r = c.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
const st = await page.evaluate(() => ({ w: globalThis.__pp.world.stageWidth(), h: globalThis.__pp.world.stageHeight() }));
const btn = await page.evaluate(() => { const w = globalThis.__pp.world; for (const a of w.actors.values()) if (a.name === '开始按钮') return { x: a.x, y: a.y, w: a.width, h: a.height }; return null; });
const cx = rect.x + ((st.w / 2 + btn.x) / st.w) * rect.w;
const cy = rect.y + ((st.h / 2 - btn.y) / st.h) * rect.h;
console.log('click', Math.round(cx), Math.round(cy), JSON.stringify(btn));
await page.mouse.click(cx, cy);
for (let i = 0; i < 10; i += 1) {
  await page.waitForTimeout(250);
  const s = await page.evaluate(() => {
    const pp = globalThis.__pp; const w = pp.world;
    const a = [...w.actors.values()].find((x) => x.name.includes('抽奖盘'));
    return { rot: Math.round(a?.rotation ?? -999), th: pp.scheduler.threads.length, names: pp.scheduler.threads.map((t) => t.actor.name), v: w.vars.raw['d1795d93-5a90-4e02-aa1b-75d21296505d'], tap: pp.scheduler.lastTap, err: pp.scheduler.lastError };
  });
  console.log(i, JSON.stringify(s));
}
await browser.close();