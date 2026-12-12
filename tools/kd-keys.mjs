/** 战斗场景里检查按键是否进入运行时、主角朝向是否变化 */
import { chromium } from 'playwright-core';

const browser = await chromium.launch({ executablePath: 'C:/Users/Administrator/AppData/Local/Google/Chrome/Application/chrome.exe', headless: true });
const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
await page.goto('http://127.0.0.1:8787/?work=234387891', { waitUntil: 'load' });
await page.waitForTimeout(10000);
await page.mouse.click(600, 481);
await page.waitForTimeout(2000);
await page.evaluate(() => globalThis.__pp.world.switchScreen('b5e60282-a2d1-478b-802d-a30e77d67e6b'));
await page.waitForTimeout(1800);

const dump = async (tag) => {
  const s = await page.evaluate(() => {
    const w = globalThis.__pp.world;
    const heroes = [...w.actors.values()].filter((a) => /^主角/.test(a.name)).map((a) => `${a.id.slice(0, 6)}@${Math.round(a.x)},${Math.round(a.y)},rot${Math.round(a.rotation)}`);
    return { keys: [...w.keysDown], key87: w.keyDown('87'), key65: w.keyDown('65'), heroes };
  });
  console.log(tag, JSON.stringify(s));
};

await dump('初始');
await page.keyboard.down('KeyW');
await page.waitForTimeout(400);
await dump('按住W');
await page.keyboard.up('KeyW');
await page.keyboard.down('KeyA');
await page.waitForTimeout(400);
await dump('按住A');
await page.keyboard.up('KeyA');
await browser.close();