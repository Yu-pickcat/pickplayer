// 验证体检报告 UI：打开页面 → 等 #audit 出现 → 打印四档与明细 → 截图
import { chromium } from 'playwright-core';

const url = process.argv[2];
const out = process.argv[3] || 'dist/audit-check.png';

const browser = await chromium.launch({
  executablePath: 'C:/Users/Administrator/AppData/Local/Google/Chrome/Application/chrome.exe',
  headless: true,
  ignoreDefaultArgs: ['--no-sandbox', '--disable-blink-features=AutomationControlled'],
});
const page = await browser.newPage({ viewport: { width: 1360, height: 860 } });
const errs = [];
page.on('pageerror', e => errs.push(String(e?.message || e).slice(0, 160)));
await page.goto(url, { waitUntil: 'load', timeout: 60000 });
try {
  await page.waitForFunction(() => { const a = document.querySelector('#audit'); return a && a.hidden === false; }, null, { timeout: 30000 });
} catch {
  console.log('audit panel did not appear');
}
const info = await page.evaluate(() => {
  const a = document.querySelector('#audit');
  return a ? { tier: a.dataset.tier, text: a.innerText, hidden: a.hidden } : null;
});
console.log(JSON.stringify(info, null, 2));
await page.evaluate(() => document.querySelector('#audit')?.scrollIntoView({ block: 'center' }));
await page.waitForTimeout(300);
await page.screenshot({ path: out });
console.log('shot:', out);
console.log('errors:', errs.slice(0, 4));
await browser.close();


