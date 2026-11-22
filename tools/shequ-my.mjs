// 探测 shequ.codemao.cn/my 的登录态与作品列表入口
import { chromium } from 'playwright-core';

const browser = await chromium.launch({
  executablePath: 'C:/Users/Administrator/AppData/Local/Google/Chrome/Application/chrome.exe',
  headless: true,
  ignoreDefaultArgs: ['--no-sandbox', '--disable-blink-features=AutomationControlled'],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
const apis = [];
page.on('response', res => {
  const u = res.url();
  if (u.includes('/api/')) apis.push(`${res.status()} ${u.slice(0, 150)}`);
});
await page.goto('https://shequ.codemao.cn/my', { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForTimeout(6000);
const info = await page.evaluate(() => ({
  url: location.href,
  title: document.title,
  text: (document.body.innerText || '').replace(/\n{2,}/g, '\n').slice(0, 700),
  hasLogin: /登录|登入|login/i.test(document.body.innerText || ''),
  links: [...document.querySelectorAll('a[href*="work"], a[href*="/player"]')].map(a => a.href).slice(0, 12),
}));
console.log(JSON.stringify(info, null, 1).slice(0, 1500));
console.log('apis', JSON.stringify(apis.slice(0, 12), null, 1));
await page.screenshot({ path: 'dist/shequ-my.png' });
await browser.close();


