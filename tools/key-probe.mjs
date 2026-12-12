/** 键盘测试：按住方向键看主角坐标是否变化（验证移动链路） */
import { chromium } from 'playwright-core';

const work = process.argv[2] ?? '234387891';
const key = process.argv[3] ?? 'd';

const browser = await chromium.launch({
  executablePath: 'C:/Users/Administrator/AppData/Local/Google/Chrome/Application/chrome.exe',
  headless: true,
});
const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
await page.goto(`http://127.0.0.1:8787/?work=${work}`, { waitUntil: 'load' });
await page.waitForTimeout(15000);

const hero = () =>
  page.evaluate(() => {
    const w = globalThis.__pp?.world;
    if (!w) return null;
    const a = [...w.actors.values()].find((x) => x.name === '主角') ?? [...w.actors.values()][0];
    return { name: a?.name, x: Math.round(a?.x ?? 0), y: Math.round(a?.y ?? 0), keys: [...(w.keysDown ?? [])] };
  });

const before = await hero();
await page.keyboard.down(key);
await page.waitForTimeout(1500);
const during = await hero();
await page.keyboard.up(key);
await page.waitForTimeout(500);
const after = await hero();
console.log(JSON.stringify({ before, during, after }, null, 1));
await page.screenshot({ path: 'dist/keys.png' });
await browser.close();