// 判断扩展是否真的注入：打开 PICKCAT 作品页，看有没有 .pp-badge / iframe
import { chromium } from 'playwright-core';
import { resolve } from 'node:path';
const ext = resolve('ext');
const ctx = await chromium.launchPersistentContext('C:/Users/Administrator/AppData/Local/Temp/pp-ext-profile3', {
  executablePath: 'C:/Users/Administrator/AppData/Local/Google/Chrome/Application/chrome.exe',
  headless: false,
  args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, '--no-first-run', '--no-default-browser-check'],
  viewport: { width: 1280, height: 860 },
});
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error') console.log('CONSOLE', m.text().slice(0, 160)); });
await page.goto(process.argv[2] ?? 'https://pickcat.dao3.fun/forum/post/01a1a625-91a9-78e2-848c-30e660f86a90', { waitUntil: 'domcontentloaded', timeout: 45000 }).catch((e) => console.log('goto', String(e).slice(0, 120)));
await page.waitForTimeout(6000);
const info = await page.evaluate(() => ({
  badge: !!document.querySelector('.pp-badge'),
  badgeText: document.querySelector('.pp-badge')?.textContent?.slice(0, 60) ?? '',
  iframes: [...document.querySelectorAll('iframe')].map((f) => f.src.slice(0, 80)),
  html: document.body.innerText.slice(0, 150),
}));
console.log(JSON.stringify(info, null, 1));
await page.screenshot({ path: 'dist/ext-pickcat.png', fullPage: false });
await ctx.close();