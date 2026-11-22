// 列出页面全部网络响应（url / status / content-type / size），用于侦察新平台通道
// 用法：node tools/net-list.mjs <url> [filterRegex]
import { chromium } from 'playwright-core';

const url = process.argv[2];
const filter = process.argv[3] ? new RegExp(process.argv[3], 'i') : null;

const browser = await chromium.launch({
  executablePath: 'C:\\Users\\Administrator\\AppData\\Local\\Google\\Chrome\\Application\\chrome.exe',
  headless: true,
  ignoreDefaultArgs: ['--no-sandbox', '--disable-blink-features=AutomationControlled'],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
const rows = [];
page.on('response', res => {
  const u = res.url();
  const ct = res.headers()['content-type'] || '';
  const len = Number(res.headers()['content-length'] || 0);
  if (filter && !filter.test(u)) return;
  rows.push(`${res.status()} ${ct.split(';')[0]} ${len} ${u}`);
});
await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 90000 }).catch(e => console.log('NAV', e.message.slice(0, 80)));
await page.waitForTimeout(20000);
const info = await page.evaluate('({ canvas: document.querySelectorAll("canvas").length, imgs: document.querySelectorAll("img").length, title: document.title, keys: Object.keys(window).filter(k => /app|work|project/i.test(k)).slice(0, 40) })');
console.log('PAGE', JSON.stringify(info));
for (const r of rows) console.log(r);
await browser.close();
