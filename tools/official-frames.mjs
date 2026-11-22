/** 官方播放器取帧：打开播放页 → 点播放 → 连续截图 → 报告是否真的出画面 */
import { chromium } from 'playwright-core';

const url = process.argv[2];
const tag = process.argv[3] || 'official';
const frames = Number(process.argv[4] ?? 3);

const browser = await chromium.launch({
  executablePath: 'C:/Users/Administrator/AppData/Local/Google/Chrome/Application/chrome.exe',
  headless: true,
  ignoreDefaultArgs: ['--no-sandbox', '--disable-blink-features=AutomationControlled'],
  args: ['--autoplay-policy=no-user-gesture-required'],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 960 } });
const errs = [];
page.on('pageerror', (e) => errs.push(String(e?.message || e).slice(0, 140)));
page.on('console', (m) => {
  if (m.type() === 'error') errs.push(String(m.text()).slice(0, 140));
});
await page.goto(url, { waitUntil: 'load', timeout: 60000 });
await page.waitForTimeout(4000);
await page.mouse.click(640, 480);   // 封面播放键
await page.waitForTimeout(6000);
await page.mouse.click(640, 480);   // 作品标题页「点击开始」
await page.waitForTimeout(1500);

const shots = [];
for (let i = 0; i < frames; i++) {
  await page.waitForTimeout(3000);
  const p = `dist/${tag}-f${i}.png`;
  await page.screenshot({ path: p });
  const px = await page.evaluate(() => {
    const c = document.querySelector('canvas');
    if (!c) return { canvas: false };
    const ctx = c.getContext('2d');
    if (!ctx) return { canvas: true, ctx: false, w: c.width, h: c.height };
    const d = ctx.getImageData(0, 0, Math.min(200, c.width), Math.min(200, c.height)).data;
    let sum = 0;
    for (let k = 0; k < d.length; k += 4) sum += d[k] + d[k + 1] + d[k + 2];
    return { canvas: true, ctx: true, w: c.width, h: c.height, sample: sum };
  });
  shots.push({ p, px });
}
const text = await page.evaluate(() => document.body.innerText.slice(0, 200));
console.log(JSON.stringify({ text, shots, errs: errs.slice(-5) }, null, 1));
await browser.close();
