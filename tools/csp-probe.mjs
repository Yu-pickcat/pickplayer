/** 在本地页面上强制加 CSP（禁 eval），复现扩展页环境，读出体检面板文本 */
import { chromium } from 'playwright-core';

const url = process.argv[2];
const wait = Number(process.argv[3] ?? 18);

const browser = await chromium.launch({
  executablePath: 'C:/Users/Administrator/AppData/Local/Google/Chrome/Application/chrome.exe',
  headless: true,
});
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
const errs = [];
page.on('pageerror', (e) => errs.push(String(e?.message || e).slice(0, 200)));
page.on('console', (m) => {
  if (m.type() === 'error') errs.push('[console] ' + m.text().slice(0, 200));
});

await page.route('**/*', async (route) => {
  const resp = await route.fetch();
  const headers = { ...resp.headers(), 'content-security-policy': "script-src 'self' 'unsafe-inline';" };
  await route.fulfill({ response: resp, headers });
});

await page.goto(url, { waitUntil: 'load', timeout: 60000 });
await page.waitForTimeout(wait * 1000);
const text = await page.evaluate(() => document.body.innerText.slice(0, 4000));
console.log('=== TEXT ===\n' + text);
console.log('=== ERRS ===\n' + JSON.stringify(errs.slice(0, 15), null, 1));
await page.screenshot({ path: 'dist/csp-probe.png' });
await browser.close();
