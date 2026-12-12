/** 直接切场景，看游戏场景本身能不能跑起来（绕开标题点击链路） */
import { chromium } from 'playwright-core';

const work = process.argv[2] ?? '234387891';
const scene = process.argv[3];

const browser = await chromium.launch({
  executablePath: 'C:/Users/Administrator/AppData/Local/Google/Chrome/Application/chrome.exe',
  headless: true,
});
const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
await page.goto(`http://127.0.0.1:8787/?work=${work}`, { waitUntil: 'load' });
await page.waitForTimeout(15000);

const names = await page.evaluate(() => [...(globalThis.__pp?.world?.project?.scenes?.keys?.() ?? [])]);
console.log('scenes:', JSON.stringify(names.slice(0, 8)));

if (scene) {
  const r = await page.evaluate((s) => {
    const w = globalThis.__pp.world;
    const before = w.scene?.name;
    w.switchScreen(s);
    return { before, after: w.scene?.name };
  }, scene);
  console.log('switch:', JSON.stringify(r));
  await page.waitForTimeout(6000);
  const info = await page.evaluate(() => {
    const w = globalThis.__pp.world;
    return {
      scene: w.scene?.name,
      visible: [...w.actors.values()].filter((a) => a.visible).length,
      threads: globalThis.__pp.scheduler?.threadCount,
      actors: [...w.actors.values()].filter((a) => a.visible).slice(0, 6).map((a) => `${a.name}@${Math.round(a.x)},${Math.round(a.y)}`),
    };
  });
  console.log('after:', JSON.stringify(info));
  await page.screenshot({ path: 'dist/scene-switch.png' });
}
await browser.close();