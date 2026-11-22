// headless 打开社区发现页，抓作品列表接口与作品链接（不弹窗）
import { chromium } from 'playwright-core';
import { writeFile } from 'node:fs/promises';

const browser = await chromium.launch({
  executablePath: 'C:\\Users\\Administrator\\AppData\\Local\\Google\\Chrome\\Application\\chrome.exe',
  headless: true,
  ignoreDefaultArgs: ['--no-sandbox', '--disable-blink-features=AutomationControlled'],
});
const page = await browser.newPage({ viewport: { width: 1360, height: 950 } });
const apis = [];
page.on('response', res => {
  const u = res.url();
  if (!u.includes('/api')) return;
  if (!/work|creation|feed|recommend|discover|topic/iu.test(u)) return;
  apis.push(`${res.status()} ${u}`);
});
await page.goto('https://shequ.codemao.cn/discover', { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForTimeout(7000);
for (let i = 0; i < 5; i++) { await page.mouse.wheel(0, 1500); await page.waitForTimeout(1800); }
const info = await page.evaluate(() => {
  const links = [...document.querySelectorAll('a')].map(a => a.href).filter(h => /work|player/i.test(h));
  return { url: location.href, title: document.title, links: [...new Set(links)].slice(0, 80), text: (document.body.innerText || '').slice(0, 500) };
});
await writeFile('works/shequ-discover.json', JSON.stringify({ info, apis: [...new Set(apis)] }, null, 1), 'utf8');
await page.screenshot({ path: 'dist/shequ-discover.png' });
console.log('LINKS', JSON.stringify(info.links.slice(0, 25), null, 1));
console.log('APIS', JSON.stringify([...new Set(apis)].slice(0, 20), null, 1));
await browser.close();
