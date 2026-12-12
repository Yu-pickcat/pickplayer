/** 战斗场景：看摇杆指针位置与速度变量，再拖摇杆测试是否走动 */
import { chromium } from 'playwright-core';

const browser = await chromium.launch({ executablePath: 'C:/Users/Administrator/AppData/Local/Google/Chrome/Application/chrome.exe', headless: true });
const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
await page.goto('http://127.0.0.1:8787/?work=234387891', { waitUntil: 'load' });
await page.waitForTimeout(12000);
await page.evaluate(() => globalThis.__pp.world.switchScreen('b5e60282-a2d1-478b-802d-a30e77d67e6b'));
await page.waitForTimeout(3500);

const info = await page.evaluate(() => {
  const w = globalThis.__pp.world;
  const joy = [...w.actors.values()].filter((a) => /技能|摇杆|指针/.test(a.name)).map((a) => `${a.name}@${Math.round(a.x)},${Math.round(a.y)} vis=${a.visible}`);
  return {
    scene: w.scene.name,
    joy,
    ptrX: w.actorProp('243a7316-bcad-4d03-b315-73e80e555429', 0),
    ptrY: w.actorProp('243a7316-bcad-4d03-b315-73e80e555429', 1),
    speed: [w.getVar('2bcf5eed-1151-48c9-9343-8c7e10a5a640'), w.getVar('a1a1ef54-4447-4d17-9cd1-d08039b7793c')],
  };
});
console.log(JSON.stringify(info));
await browser.close();