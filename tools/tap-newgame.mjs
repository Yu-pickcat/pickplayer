/** 直接对「新游戏」派发点击事件，检验点击派发链路 + 游戏场景能否真正跑起来 */
import { chromium } from 'playwright-core';

const work = process.argv[2] ?? '234387891';

const browser = await chromium.launch({
  executablePath: 'C:/Users/Administrator/AppData/Local/Google/Chrome/Application/chrome.exe',
  headless: true,
});
const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
await page.goto(`http://127.0.0.1:8787/?work=${work}`, { waitUntil: 'load' });
await page.waitForTimeout(12000);

const r1 = await page.evaluate(() => {
  const w = globalThis.__pp.world;
  const s = globalThis.__pp.scheduler;
  const target = [...w.actors.values()].find((a) => a.name === '新游戏');
  if (!target) return { err: 'no actor' };
  s.tapBest([target.id]);
  return { id: target.id };
});
console.log('tap:', JSON.stringify(r1));
await page.waitForTimeout(3000);
let state = await page.evaluate(() => {
  const w = globalThis.__pp.world;
  return { scene: w.scene.name, actors: [...w.actors.values()].filter((a) => a.visible).length, threads: globalThis.__pp.scheduler?.debugThreads?.().length };
});
console.log('after tap:', JSON.stringify(state));
await page.screenshot({ path: 'dist/after-tap.png' });
await browser.close();