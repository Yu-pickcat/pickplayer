/** 按住鼠标 + 直接派发「新游戏」点击，验证 tap → 切屏这条链是否通 */
import { chromium } from 'playwright-core';

const browser = await chromium.launch({
  executablePath: 'C:/Users/Administrator/AppData/Local/Google/Chrome/Application/chrome.exe',
  headless: true,
});
const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
await page.goto('http://127.0.0.1:8787/?work=234387891', { waitUntil: 'load' });
await page.waitForTimeout(12000);

const pre = await page.evaluate(() => {
  const w = globalThis.__pp.world;
  const a = [...w.actors.values()].find((x) => x.name === '新游戏');
  return a ? { name: a.name, visible: a.visible, x: a.x, y: a.y, scale: a.scale } : null;
});
console.log('新游戏状态:', JSON.stringify(pre));

await page.mouse.move(600, 400);
await page.mouse.down();
await page.waitForTimeout(80);
await page.evaluate(() => {
  const w = globalThis.__pp.world;
  const a = [...w.actors.values()].find((x) => x.name === '新游戏');
  if (a) { a.visible = true; globalThis.__pp.scheduler.tapBest([a.id]); }
});
await page.waitForTimeout(1200);
const post = await page.evaluate(() => ({
  scene: globalThis.__pp.world.scene.name,
  sceneId: globalThis.__pp.world.scene.id,
  vis: [...globalThis.__pp.world.actors.values()].filter((a) => a.visible).length,
}));
await page.mouse.up();
console.log('点击后:', JSON.stringify(post));
await page.screenshot({ path: 'dist/newgame-tap.png' });
await browser.close();