/** 官方播放页 vs PickPlayer：同一作品、同一次点击，比较是否进入游戏 */
import { chromium } from 'playwright-core';
import fs from 'node:fs';

const ID = process.argv[2] || '234387891';
const SHOT_WAIT = Number(process.argv[3] ?? 18);

async function probe(browser, label, url, out) {
  const page = await browser.newPage({ viewport: { width: 1360, height: 900 } });
  const errs = [];
  page.on('pageerror', (e) => errs.push(String(e?.message || e).slice(0, 120)));
  await page.goto(url, { waitUntil: 'load', timeout: 60000 });
  await page.waitForTimeout(SHOT_WAIT * 1000);

  const box = await page.evaluate(() => {
    const c = document.querySelector('canvas');
    if (!c) return null;
    const r = c.getBoundingClientRect();
    return { x: r.x, y: r.y, w: r.width, h: r.height };
  });
  await page.screenshot({ path: `${out}-before.png` });

  if (box) {
    await page.mouse.click(box.x + box.w / 2, box.y + box.h * 0.62);
    await page.waitForTimeout(500);
    await page.mouse.click(box.x + box.w / 2, box.y + box.h * 0.62);
    await page.waitForTimeout(6000);
  }
  await page.screenshot({ path: `${out}-after.png` });
  const text = await page.evaluate(() => document.body.innerText.slice(0, 260).replace(/\n+/g, ' | '));
  console.log(`[${label}] canvas=${JSON.stringify(box)} errs=${JSON.stringify(errs.slice(0, 4))}`);
  console.log(`[${label}] text=${text}`);
  await page.close();
}

const browser = await chromium.launch({
  executablePath: 'C:/Users/Administrator/AppData/Local/Google/Chrome/Application/chrome.exe',
  headless: true,
});
await probe(browser, 'official', `https://player.codemao.cn/new/${ID}`, 'dist/cmp-official');
await probe(browser, 'pickplayer', `http://127.0.0.1:8787/?work=${ID}&auto=1`, 'dist/cmp-ours');
await browser.close();
