// 不带扩展打开作品页，读官方 iframe 的尺寸与样式（对比扩展接管后是否变小）
import { chromium } from 'playwright-core';
const ctx = await chromium.launchPersistentContext('C:/Users/Administrator/AppData/Local/Temp/pp-edge-official', {
  channel: 'msedge',
  headless: true,
  viewport: { width: 1280, height: 900 },
});
const page = await ctx.newPage();
await page.goto(process.argv[2] ?? 'https://pickcat.dao3.fun/works/01a1e472-e59b-7187-86bd-911036810704', { waitUntil: 'domcontentloaded', timeout: 45000 }).catch(() => {});
await page.waitForTimeout(9000);
const info = await page.evaluate(() => [...document.querySelectorAll('iframe')].map((f) => {
  const r = f.getBoundingClientRect();
  const cs = getComputedStyle(f);
  return { src: f.src.slice(0, 60), w: Math.round(r.width), h: Math.round(r.height), cssW: cs.width, cssH: cs.height, attrW: f.getAttribute('width'), attrH: f.getAttribute('height'), cls: f.className, parentCls: f.parentElement?.className, parentW: Math.round(f.parentElement?.getBoundingClientRect().width ?? 0) };
}));
console.log(JSON.stringify(info, null, 1));
await ctx.close();