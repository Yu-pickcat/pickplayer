// 让浏览器自然加载，记录每个 chunk 的真实状态与类型
import { chromium } from 'playwright-core';
import { writeFile } from 'node:fs/promises';

const browser = await chromium.launch({
  executablePath: 'C:/Users/Administrator/AppData/Local/Google/Chrome/Application/chrome.exe',
  headless: true,
  ignoreDefaultArgs: ['--no-sandbox', '--disable-blink-features=AutomationControlled'],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
const rows = [];
page.on('response', async r => {
  const u = r.url();
  if (!/\/static\/js\//.test(u)) return;
  let size = 0, head = '', buf = null;
  try {
    buf = await r.body();
    size = buf.length;
    head = buf.subarray(0, 40).toString('utf8').replace(/\s+/g, ' ');
  } catch (e) { head = 'body-error ' + String(e?.message || e).slice(0, 60); }
  rows.push({ file: new URL(u).pathname.split('/').pop(), status: r.status(), type: r.headers()['content-type'], size, head });
  if (/main\.[\w-]+\.js$/.test(new URL(u).pathname)) await writeFile('reference/kn-online-main.js', buf);
});
await page.goto('https://kn.codemao.cn/editor/?stageType=1', { waitUntil: 'domcontentloaded', timeout: 90000 });
await page.waitForTimeout(15000);
console.log(JSON.stringify(rows, null, 2));
const st = await page.evaluate(() => ({ text: (document.body?.innerText || '').slice(0, 200), canvases: document.querySelectorAll('canvas').length }));
console.log('STATE', JSON.stringify(st));
await browser.close();


