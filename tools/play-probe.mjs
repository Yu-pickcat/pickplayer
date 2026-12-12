/** 单页探针：加载作品 -> 截图 -> 点击舞台 -> 截图，比较是否真的进入游戏（用变量/状态变化与像素差判定） */
import { chromium } from 'playwright-core';
import fs from 'node:fs';

const url = process.argv[2];
const waitSec = Number(process.argv[3] ?? 20);
const tag = process.argv[4] ?? 'probe';

const browser = await chromium.launch({
  executablePath: 'C:/Users/Administrator/AppData/Local/Google/Chrome/Application/chrome.exe',
  headless: true,
  args: ['--js-flags=--max-old-space-size=4096'],
});
const page = await browser.newPage({ viewport: { width: 1360, height: 900 } });
const errs = [];
page.on('pageerror', (e) => errs.push(String(e?.message || e).slice(0, 200)));
page.on('console', (m) => {
  if (m.type() === 'error') errs.push('[c] ' + m.text().slice(0, 200));
});

await page.goto(url, { waitUntil: 'load', timeout: 60000 });
await page.waitForTimeout(waitSec * 1000);
await page.screenshot({ path: `dist/${tag}-1.png` });

const snap = async () =>
  page.evaluate(() => {
    const c = document.querySelector('canvas');
    const r = c?.getBoundingClientRect();
    const pp = globalThis.__pp;
    const vars = pp?.world ? Object.fromEntries(Object.entries(pp.world.vars.raw || {}).slice(0, 8)) : {};
    const txt = (document.getElementById('report')?.innerText || '').slice(0, 400).replace(/\n+/g, ' | ');
    return {
      box: r ? { x: r.x, y: r.y, w: r.width, h: r.height } : null,
      frames: pp?.world?.frame ?? null,
      vars,
      txt,
    };
  });

const before = await snap();
if (before.box) {
  const cx = before.box.x + before.box.w / 2;
  const cy = before.box.y + before.box.h * 0.6;
  for (const t of [0, 1200, 2400]) {
    await page.waitForTimeout(t);
    await page.mouse.move(cx, cy);
    await page.mouse.click(cx, cy);
  }
  await page.waitForTimeout(4000);
  // 再按一次空格（很多作品用空格开始）
  await page.keyboard.press('Space');
  await page.waitForTimeout(3000);
}
await page.screenshot({ path: `dist/${tag}-2.png` });
const after = await snap();

// 画面变化程度
function diff(a, b) {
  const A = fs.readFileSync(a);
  const B = fs.readFileSync(b);
  return A.length === B.length ? 'same-size' : `${A.length}->${B.length}`;
}

console.log(
  JSON.stringify(
    {
      before: before.box,
      framesBefore: before.frames,
      framesAfter: after.frames,
      varsBefore: before.vars,
      varsAfter: after.vars,
      reportBefore: before.txt,
      reportAfter: after.txt,
      png: diff(`dist/${tag}-1.png`, `dist/${tag}-2.png`),
      errs: errs.slice(0, 8),
    },
    null,
    1
  )
);
await browser.close();