// 读播放 iframe 内各层尺寸，定位 canvas 只有 352×198 的原因
import { chromium } from 'playwright-core';
import { resolve } from 'node:path';
const ext = resolve('ext');
const ctx = await chromium.launchPersistentContext(`C:/Users/Administrator/AppData/Local/Temp/pp-edge-${Date.now()}`, {
  channel: 'msedge',
  headless: true,
  args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, '--no-first-run'],
  viewport: { width: 1280, height: 900 },
});
const page = await ctx.newPage();
await page.goto(process.argv[2] ?? 'https://pickcat.dao3.fun/works/01a1e472-e59b-7187-86bd-911036810704', { waitUntil: 'domcontentloaded', timeout: 45000 }).catch(() => {});
await page.waitForTimeout(10000);
const f = page.frames().find((x) => x.url().includes('/index.html'));
const out = await f.evaluate(() => {
  const pick = (sel) => { const e = document.querySelector(sel); if (!e) return null; const r = e.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height), e.clientWidth, e.clientHeight]; };
  const c = document.querySelector('canvas');
  return {
    inner: [window.innerWidth, window.innerHeight],
    app: pick('#app'), main: pick('main'), hosts: pick('#hosts'),
    canvasStyle: [c.style.width, c.style.height], canvasRect: pick('#stage'),
    bodyClass: document.body.className,
  };
});
console.log(JSON.stringify(out, null, 1));
await ctx.close();