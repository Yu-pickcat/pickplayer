// 长等待截图：验证素材加载后画面是否正常
import { chromium } from 'playwright-core';

const url = process.argv[2];
const out = process.argv[3] ?? 'dist/shot.png';
const wait = Number(process.argv[4] ?? 12000);
const browser = await chromium.launch({
  executablePath: 'C:/Users/Administrator/AppData/Local/Google/Chrome/Application/chrome.exe',
  headless: true,
  ignoreDefaultArgs: ['--no-sandbox', '--disable-blink-features=AutomationControlled'],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
const errs = [];
page.on('pageerror', e => errs.push(String(e?.message || e).slice(0, 120)));
await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForTimeout(wait);
const status = await page.evaluate(() => {
  const t = document.body.innerText || '';
  const line = t.split('\n').find(s => s.includes('素材') || s.includes('FPS')) ?? '';
  return { line: line.slice(0, 120) };
});
await page.screenshot({ path: out });
console.log(JSON.stringify({ status, errs: errs.slice(0, 3), out }));
await browser.close();


