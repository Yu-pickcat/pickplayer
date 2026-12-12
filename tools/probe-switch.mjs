// 切到指定场景 id，之后 3 秒内每 300ms 记录当前场景
import { chromium } from 'playwright-core';
const file = process.argv[2];
const sceneName = process.argv[3];
const browser = await chromium.launch({ executablePath: 'C:/Users/Administrator/AppData/Local/Google/Chrome/Application/chrome.exe', headless: true });
const page = await browser.newPage({ viewport: { width: 1100, height: 760 } });
await page.goto(`http://127.0.0.1:8787/?sample=/${file}&auto=1`, { waitUntil: 'load' });
await page.waitForFunction(() => !!globalThis.__pp?.world, null, { timeout: 20000 }).catch(() => {});
await page.waitForTimeout(2500);
console.log('scenes', JSON.stringify(await page.evaluate(() => globalThis.__pp.world.project.scenes.map((s) => `${s.name}|${s.id.slice(0, 8)}`))));
console.log('now', await page.evaluate(() => globalThis.__pp.world.scene.name));
await page.evaluate((n) => globalThis.__pp.world.switchScreen(n), sceneName);
for (let i = 0; i < 10; i += 1) {
  await page.waitForTimeout(300);
  const s = await page.evaluate(() => `${globalThis.__pp.world.scene.name}|${globalThis.__pp.scheduler.threads.length}`);
  console.log(i, s);
}
await browser.close();