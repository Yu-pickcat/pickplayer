/** 按下时看线程/启动次数变化 + 角色详情 */
import { chromium } from 'playwright-core';
const browser = await chromium.launch({ executablePath: 'C:/Users/Administrator/AppData/Local/Google/Chrome/Application/chrome.exe', headless: true });
const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
await page.goto('http://127.0.0.1:8787/?work=234387891', { waitUntil: 'load' });
await page.waitForTimeout(12000);
const rect = await page.evaluate(() => { const r = document.querySelector('canvas').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
await page.mouse.click(rect.x + rect.w / 2, rect.y + rect.h * 0.89);
await page.waitForTimeout(2500);

const before = await page.evaluate(() => {
  const s = globalThis.__pp.scheduler, w = globalThis.__pp.world;
  return {
    launch: s.launchCount,
    threads: s.threadCount,
    actors: [...w.actors.values()].filter((a) => ['刺客', '影子', '主角'].some((n) => a.name.startsWith(n))).map((a) => ({ id: a.id.slice(0, 6), name: a.name, clone: a.isClone, parent: a.parentId?.slice(0, 6), x: Math.round(a.x), y: Math.round(a.y) })),
  };
});
console.log('before:', JSON.stringify(before));
await page.keyboard.down('d');
await page.waitForTimeout(600);
const during = await page.evaluate(() => ({ launch: globalThis.__pp.scheduler.launchCount, threads: globalThis.__pp.scheduler.threadCount, keys: [...globalThis.__pp.world.keysDown], err: globalThis.__pp.scheduler.lastError }));
console.log('during:', JSON.stringify(during));
await page.keyboard.up('d');
console.log('err:', during.err?.slice(0, 200));
await browser.close();