// 带键盘长按的复测：方向键按住 2 秒，看坐标/角度是否连续变化
import { chromium } from 'playwright-core';
const file = process.argv[2];
const browser = await chromium.launch({ executablePath: 'C:/Users/Administrator/AppData/Local/Google/Chrome/Application/chrome.exe', headless: true });
const page = await browser.newPage({ viewport: { width: 1100, height: 820 } });
page.on('pageerror', (e) => console.log('PAGEERR', e.message));
await page.goto(`http://127.0.0.1:8787/?sample=/${file}&auto=1`, { waitUntil: 'load' });
await page.waitForFunction(() => !!globalThis.__pp?.world, null, { timeout: 20000 }).catch(() => {});
await page.waitForTimeout(1500);
const sig = () => page.evaluate(() => {
  const w = globalThis.__pp.world;
  return [...w.actors.values()].filter((a) => a.visible).map((a) => `${a.name}:${Math.round(a.x)},${Math.round(a.y)},${Math.round(a.rotation ?? 0)}`).sort().join('|');
});
const s0 = await sig();
console.log('before', s0.slice(0, 120));
for (const k of ['ArrowRight', 'ArrowLeft', 'ArrowUp', 'ArrowDown', 'd', 'a', 'w', 's']) {
  await page.keyboard.down(k);
  await page.waitForTimeout(700);
  await page.keyboard.up(k);
  const s = await sig();
  console.log(k, s !== s0 ? 'CHANGED' : 'same');
}
const s1 = await sig();
console.log('threads', await page.evaluate(() => globalThis.__pp.scheduler.threads.length));
console.log('keysDown', await page.evaluate(() => [...globalThis.__pp.world.keysDown]));
console.log(s1.slice(0, 120));
await browser.close();