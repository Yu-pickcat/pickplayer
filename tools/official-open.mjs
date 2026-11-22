/** 打开任意官方播放页，记录失败请求与控制台错误，并截图（用于判断是登录卡点还是资源/播放器问题） */
import { chromium } from 'playwright-core';

const url = process.argv[2];
const out = process.argv[3] || 'dist/official-open.png';
const wait = Number(process.argv[4] ?? 12);

const browser = await chromium.launch({
  executablePath: 'C:/Users/Administrator/AppData/Local/Google/Chrome/Application/chrome.exe',
  headless: true,
  ignoreDefaultArgs: ['--no-sandbox', '--disable-blink-features=AutomationControlled'],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
const errs = [];
const failed = [];
page.on('pageerror', (e) => errs.push(String(e?.message || e).slice(0, 160)));
page.on('console', (m) => {
  if (m.type() === 'error') errs.push(String(m.text()).slice(0, 160));
});
page.on('requestfailed', (r) => failed.push(`${r.url().slice(0, 110)} -> ${r.failure()?.errorText ?? ''}`));

await page.goto(url, { waitUntil: 'load', timeout: 60000 });
await page.waitForTimeout(wait * 1000);
const text = await page.evaluate(() => document.body.innerText.slice(0, 300));
await page.screenshot({ path: out });
console.log(JSON.stringify({ text, errs: errs.slice(-6), failed: failed.slice(-10), shot: out }, null, 1));
await browser.close();
