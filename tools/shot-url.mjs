// 通用页面截图（无头 Chrome），用于抓官方播放页视觉基线
// 用法：node tools/shot-url.mjs <url> <outPng> [waitMs] [width] [height]
import { chromium } from 'playwright-core';
import { mkdir } from 'node:fs/promises';

const url = process.argv[2];
const out = process.argv[3] ?? 'dist/shot.png';
const wait = Number(process.argv[4] ?? 12000);
const W = Number(process.argv[5] ?? 900);
const H = Number(process.argv[6] ?? 900);
await mkdir('dist', { recursive: true });

const browser = await chromium.launch({
  executablePath: 'C:\\Users\\Administrator\\AppData\\Local\\Google\\Chrome\\Application\\chrome.exe',
  headless: true,
  ignoreDefaultArgs: ['--no-sandbox', '--disable-blink-features=AutomationControlled'],
});
const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 90000 }).catch(e => console.log('NAV', e.message.slice(0, 90)));
await page.waitForTimeout(wait);
console.log('TITLE', await page.title());
await page.screenshot({ path: out });
console.log('shot', out);
await browser.close();
