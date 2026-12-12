// 抽奖机：不点击，观察轮盘是否自己转（self_listen 启动脚本应自跑）
import { chromium } from 'playwright-core';
const browser = await chromium.launch({ executablePath: 'C:/Users/Administrator/AppData/Local/Google/Chrome/Application/chrome.exe', headless: true });
const page = await browser.newPage({ viewport: { width: 1200, height: 820 } });
page.on('pageerror', (e) => console.log('PAGEERR', e.message));
await page.goto('http://127.0.0.1:8787/?sample=/works/k4-248522855.json&auto=1', { waitUntil: 'load' });
await page.waitForFunction(() => !!globalThis.__pp?.world, null, { timeout: 20000 }).catch(() => {});
for (let i = 0; i < 10; i += 1) {
  await page.waitForTimeout(300);
  const s = await page.evaluate(() => {
    const w = globalThis.__pp.world;
    const a = [...w.actors.values()].find((x) => x.name.includes('抽奖盘'));
    return { rot: Math.round(a?.rotation ?? -999), th: globalThis.__pp.scheduler.threads.length, v: w.vars.raw['d1795d93-5a90-4e02-aa1b-75d21296505d'], err: globalThis.__pp.scheduler.lastError };
  });
  console.log(i, JSON.stringify(s));
}
await browser.close();