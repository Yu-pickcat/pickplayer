// 直接调用 dispatch，检查线程与角度
import { chromium } from 'playwright-core';
const browser = await chromium.launch({ executablePath: 'C:/Users/Administrator/AppData/Local/Google/Chrome/Application/chrome.exe', headless: true });
const page = await browser.newPage({ viewport: { width: 1200, height: 820 } });
page.on('pageerror', (e) => console.log('PAGEERR', e.message));
await page.goto('http://127.0.0.1:8787/?sample=/works/k4-248522855.json&auto=1', { waitUntil: 'load' });
await page.waitForFunction(() => !!globalThis.__pp?.world, null, { timeout: 20000 }).catch(() => {});
await page.waitForTimeout(1200);
const r = await page.evaluate(() => {
  const pp = globalThis.__pp; const sc = pp.scheduler;
  const before = sc.threads.length;
  pp.world.dispatch('开始抽奖');
  const after = sc.threads.length;
  return { before, after, names: sc.threads.map((t) => t.actor?.name) };
});
console.log(JSON.stringify(r));
for (let i = 0; i < 8; i += 1) {
  await page.waitForTimeout(250);
  const s = await page.evaluate(() => {
    const pp = globalThis.__pp; const w = pp.world;
    const a = [...w.actors.values()].find((x) => x.name.includes('抽奖盘'));
    return { rot: Math.round(a?.rotation ?? -999), th: pp.scheduler.threads.length, v: w.vars.raw['d1795d93-5a90-4e02-aa1b-75d21296505d'], err: pp.scheduler.lastError };
  });
  console.log(i, JSON.stringify(s));
}
await browser.close();