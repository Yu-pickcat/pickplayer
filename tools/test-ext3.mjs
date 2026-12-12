// 用 Edge 加载 ext/，打开 PICKCAT 帖子，检查是否接管播放器
import { chromium } from 'playwright-core';
import { resolve } from 'node:path';
const ext = resolve('ext');
const ctx = await chromium.launchPersistentContext('C:/Users/Administrator/AppData/Local/Temp/pp-edge-profile', {
  channel: 'msedge',
  headless: false,
  args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, '--no-first-run', '--no-default-browser-check'],
  viewport: { width: 1280, height: 860 },
});
const page = await ctx.newPage();
page.on('console', (m) => { const t = m.text(); if (/PickPlayer|错误|Failed/i.test(t)) console.log('CONSOLE', t.slice(0, 200)); });
page.on('pageerror', (e) => console.log('PAGEERR', e.message.slice(0, 200)));
await page.goto(process.argv[2] ?? 'https://pickcat.dao3.fun/forum/post/01a1a625-91a9-78e2-848c-30e660f86a90', { waitUntil: 'domcontentloaded', timeout: 45000 }).catch((e) => console.log('goto', String(e).slice(0, 120)));
await page.waitForTimeout(8000);
const info = await page.evaluate(() => ({
  badge: document.querySelector('.pp-badge')?.textContent ?? null,
  iframes: [...document.querySelectorAll('iframe')].map((f) => f.src.slice(0, 90)),
}));
console.log(JSON.stringify(info, null, 1));
await page.screenshot({ path: 'dist/ext-edge.png' });
await ctx.close();