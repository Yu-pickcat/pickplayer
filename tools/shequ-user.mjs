// headless 打开社区用户主页，抓作品列表接口与作品链接（不弹窗）
import { chromium } from 'playwright-core';
import { writeFile } from 'node:fs/promises';

const uid = process.argv[2] ?? '11078267';
const browser = await chromium.launch({
  executablePath: 'C:\\Users\\Administrator\\AppData\\Local\\Google\\Chrome\\Application\\chrome.exe',
  headless: true,
  ignoreDefaultArgs: ['--no-sandbox', '--disable-blink-features=AutomationControlled'],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
const apis = [];
page.on('response', res => {
  const u = res.url();
  if (!u.includes('/api')) return;
  apis.push(`${res.status()} ${u}`);
});
await page.goto(`https://shequ.codemao.cn/user/${uid}`, { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForTimeout(7000);
for (let i = 0; i < 4; i++) { await page.mouse.wheel(0, 1400); await page.waitForTimeout(1500); }
const info = await page.evaluate(() => {
  const links = [...document.querySelectorAll('a')].map(a => a.href).filter(h => /work|player|creation/i.test(h));
  return {
    url: location.href,
    title: document.title,
    text: (document.body.innerText || '').replace(/\n{2,}/g, '\n').slice(0, 900),
    links: [...new Set(links)].slice(0, 60),
  };
});
await writeFile('works/shequ-user.json', JSON.stringify({ info, apis: [...new Set(apis)] }, null, 1), 'utf8');
await page.screenshot({ path: 'dist/shequ-user.png' });
console.log(JSON.stringify(info, null, 1).slice(0, 1200));
console.log('APIS', JSON.stringify([...new Set(apis)].slice(0, 20), null, 1));
await browser.close();
