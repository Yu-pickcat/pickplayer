// 抓 PICKCAT 站内链接结构，找带播放器的作品页
import { chromium } from 'playwright-core';
const ctx = await chromium.launchPersistentContext('C:/Users/Administrator/AppData/Local/Temp/pp-edge-profile', {
  channel: 'msedge',
  headless: false,
  args: ['--no-first-run', '--no-default-browser-check'],
  viewport: { width: 1280, height: 860 },
});
const page = await ctx.newPage();
await page.goto('https://pickcat.dao3.fun/', { waitUntil: 'domcontentloaded', timeout: 45000 }).catch((e) => console.log('goto', String(e).slice(0, 120)));
await page.waitForTimeout(5000);
const links = await page.evaluate(() => [...document.querySelectorAll('a[href]')].map((a) => a.getAttribute('href')).filter((h) => h && !h.startsWith('http')).slice(0, 40));
console.log(JSON.stringify([...new Set(links)], null, 1));
await page.screenshot({ path: 'dist/pickcat-home.png' });
await ctx.close();