// 监听 PICKCAT 页面实际发出的 /api/v1/ 请求，拿到列表接口真实参数
import { chromium } from 'playwright-core';

const urls = (process.argv[2] ?? 'https://pickcat.dao3.fun/').split(',');
const browser = await chromium.launch({
  executablePath: 'C:/Users/Administrator/AppData/Local/Google/Chrome/Application/chrome.exe',
  headless: true,
  ignoreDefaultArgs: ['--no-sandbox', '--disable-blink-features=AutomationControlled'],
});
const page = await browser.newPage();
const hits = [];
page.on('response', async res => {
  const u = res.url();
  if (!u.includes('/api/')) return;
  hits.push({ u, status: res.status() });
});
for (const u of urls) {
  try {
    await page.goto(u, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForTimeout(6000);
    await page.mouse.wheel(0, 1200);
    await page.waitForTimeout(3000);
  } catch (e) {
    console.log('goto fail', u, String(e).slice(0, 80));
  }
}
for (const h of hits.slice(0, 25)) console.log(h.status, h.u.slice(0, 160));
console.log('total', hits.length);
await browser.close();


