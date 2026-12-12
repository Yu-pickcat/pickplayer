/** 模拟真实按住：置 pointerDown 一段时间，看标题页脚本是否推进 */
import { chromium } from 'playwright-core';

const work = process.argv[2] ?? '234387891';

const browser = await chromium.launch({
  executablePath: 'C:/Users/Administrator/AppData/Local/Google/Chrome/Application/chrome.exe',
  headless: true,
});
const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
await page.goto(`http://127.0.0.1:8787/?work=${work}`, { waitUntil: 'load' });
await page.waitForTimeout(12000);

const snap = () => page.evaluate(() => {
  const w = globalThis.__pp.world;
  return {
    scene: w.scene.name,
    vars: Object.fromEntries(Object.entries(w.vars.raw).map(([k, v]) => [k.slice(0, 6), typeof v === 'object' ? JSON.stringify(v).slice(0, 30) : v])),
    vis: [...w.actors.values()].filter((a) => a.visible).map((a) => a.name),
  };
});
console.log('before:', JSON.stringify(await snap()));

// 真实点击一下舞台（按住 200ms）
await page.mouse.move(640, 620);
await page.mouse.down();
await page.waitForTimeout(200);
await page.mouse.up();
await page.waitForTimeout(1500);
console.log('after1:', JSON.stringify(await snap()));

await page.mouse.down();
await page.waitForTimeout(200);
await page.mouse.up();
await page.waitForTimeout(3000);
console.log('after2:', JSON.stringify(await snap()));
await page.screenshot({ path: 'dist/title-after-click.png' });
await browser.close();