// 钩住 dispatch/launch，点按钮看调用链
import { chromium } from 'playwright-core';
const browser = await chromium.launch({ executablePath: 'C:/Users/Administrator/AppData/Local/Google/Chrome/Application/chrome.exe', headless: true });
const page = await browser.newPage({ viewport: { width: 1200, height: 820 } });
page.on('pageerror', (e) => console.log('PAGEERR', e.message));
await page.goto('http://127.0.0.1:8787/?sample=/works/k4-248522855.json&auto=1', { waitUntil: 'load' });
await page.waitForFunction(() => !!globalThis.__pp?.world, null, { timeout: 20000 }).catch(() => {});
await page.waitForTimeout(1200);
await page.evaluate(() => {
  const sc = globalThis.__pp.scheduler;
  globalThis.__log = [];
  const od = sc.dispatch.bind(sc);
  sc.dispatch = (n) => { globalThis.__log.push('dispatch:' + n); return od(n); };
  const ol = sc.launch.bind(sc);
  sc.launch = (a, s) => { globalThis.__log.push('launch:' + (a?.name ?? '?') + '/' + s.hat); return ol(a, s); };
  const w = globalThis.__pp.world;
  const ow = w.dispatch.bind(w);
  w.dispatch = (n) => { globalThis.__log.push('world.dispatch:' + n); return ow(n); };
});
const rect = await page.evaluate(() => { const c = document.querySelector('canvas'); const r = c.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
const st = await page.evaluate(() => ({ w: globalThis.__pp.world.stageWidth(), h: globalThis.__pp.world.stageHeight() }));
const btn = await page.evaluate(() => { const w = globalThis.__pp.world; for (const a of w.actors.values()) if (a.name === '开始按钮') return { x: a.x, y: a.y, w: a.width, h: a.height }; return null; });
const cx = rect.x + ((st.w / 2 + btn.x) / st.w) * rect.w;
const cy = rect.y + ((st.h / 2 - btn.y) / st.h) * rect.h;
await page.mouse.click(cx, cy);
await page.waitForTimeout(600);
console.log(await page.evaluate(() => JSON.stringify({ log: globalThis.__log, rot: Math.round([...globalThis.__pp.world.actors.values()].find((x) => x.name.includes('抽奖盘'))?.rotation ?? -999), v: globalThis.__pp.world.vars.raw['d1795d93-5a90-4e02-aa1b-75d21296505d'] })));
await browser.close();