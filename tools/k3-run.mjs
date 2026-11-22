// K3 作品交互验证：加载 → 截图 → 点击 → 再截图，比较是否在动
import { chromium } from 'playwright-core';

const url = process.argv[2];
const out = process.argv[3] || 'dist/k3-run.png';
const clickX = Number(process.argv[4] ?? 0.5);
const clickY = Number(process.argv[5] ?? 0.6);

const browser = await chromium.launch({
  executablePath: 'C:/Users/Administrator/AppData/Local/Google/Chrome/Application/chrome.exe',
  headless: true,
  ignoreDefaultArgs: ['--no-sandbox', '--disable-blink-features=AutomationControlled'],
});
const page = await browser.newPage({ viewport: { width: 1360, height: 860 } });
const errs = [];
page.on('pageerror', (e) => errs.push(String(e?.message || e).slice(0, 160)));
await page.goto(url, { waitUntil: 'load', timeout: 60000 });
await page.waitForTimeout(4000);
await page.screenshot({ path: out.replace('.png', '-a.png') });

const box = await page.evaluate(() => {
  const c = document.querySelector('canvas');
  if (!c) return null;
  const r = c.getBoundingClientRect();
  return { x: r.x, y: r.y, w: r.width, h: r.height };
});
if (box) {
  await page.mouse.click(box.x + box.w * clickX, box.y + box.h * clickY);
}
await page.waitForTimeout(6000);
await page.screenshot({ path: out.replace('.png', '-b.png') });

const status = await page.evaluate(() => document.querySelector('#status')?.innerText ?? document.querySelector('#statusbar')?.innerText ?? '');
console.log('status:', status.slice(0, 400));
console.log('shots:', out.replace('.png', '-a.png'), out.replace('.png', '-b.png'));
console.log('errors:', errs.slice(0, 3));
await browser.close();
