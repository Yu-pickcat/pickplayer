// 直接调 dispatch('开始抽奖')，看能否启动线程；同时打印监听脚本的 hatInputs
import { chromium } from 'playwright-core';
const file = process.argv[2];
const msg = process.argv[3] ?? '开始抽奖';
const browser = await chromium.launch({ executablePath: 'C:/Users/Administrator/AppData/Local/Google/Chrome/Application/chrome.exe', headless: true });
const page = await browser.newPage({ viewport: { width: 1200, height: 820 } });
page.on('pageerror', (e) => console.log('PAGEERR', e.message));
await page.goto(`http://127.0.0.1:8787/?sample=/${file}&auto=1`, { waitUntil: 'load' });
await page.waitForFunction(() => !!globalThis.__pp?.world, null, { timeout: 20000 }).catch(() => {});
await page.waitForTimeout(1800);
console.log('before', await page.evaluate(() => globalThis.__pp.scheduler.threads.length));
console.log('listeners', JSON.stringify(await page.evaluate(() => {
  const out = [];
  for (const [id, a] of globalThis.__pp.world.actors) {
    const p = globalThis.__pp.world.project.actorMap.get(id);
    for (const s of p?.scripts ?? []) if (String(s.hat).includes('listen')) out.push([a.name, s.hat, s.hatInputs]);
  }
  return out;
})));
console.log('after', await page.evaluate((m) => {
  globalThis.__pp.world.dispatch(m);
  return globalThis.__pp.scheduler.threads.length;
}, msg));
await page.waitForTimeout(1200);
console.log('scene', await page.evaluate(() => `${globalThis.__pp.world.scene.name} threads=${globalThis.__pp.scheduler.threads.length} err=${globalThis.__pp.scheduler.lastError}`));
await browser.close();