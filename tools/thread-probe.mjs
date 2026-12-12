/** 打印线程表 + 关键语义自测 */
import { chromium } from 'playwright-core';

const work = process.argv[2] ?? '234387891';

const browser = await chromium.launch({
  executablePath: 'C:/Users/Administrator/AppData/Local/Google/Chrome/Application/chrome.exe',
  headless: true,
});
const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
await page.goto(`http://127.0.0.1:8787/?work=${work}`, { waitUntil: 'load' });
await page.waitForTimeout(12000);

const info = await page.evaluate(() => {
  const w = globalThis.__pp.world;
  const s = globalThis.__pp.scheduler;
  return {
    sceneId: w.scene.id,
    sceneName: w.scene.name,
    isTitleScene: w.sceneIdIs('1b01f748-2d41-497e-862b-b0d7947f387d'),
    isGameScene: w.sceneIdIs('b5e60282-a2d1-478b-802d-a30e77d67e6b'),
    threads: s.debugThreads?.() ?? null,
  };
});
console.log(JSON.stringify(info, null, 1).slice(0, 2500));
await browser.close();