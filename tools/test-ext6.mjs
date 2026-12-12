// 抓扩展播放时的素材加载失败（404/403/CORS）与缺失清单
import { chromium } from 'playwright-core';
import { resolve } from 'node:path';
const ext = resolve('ext');
const url = process.argv[2] ?? 'https://pickcat.dao3.fun/works/01a1e472-e59b-7187-86bd-911036810704';
const ctx = await chromium.launchPersistentContext('C:/Users/Administrator/AppData/Local/Temp/pp-edge-ext4', {
  channel: 'msedge',
  headless: true,
  args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, '--no-first-run'],
  viewport: { width: 1280, height: 900 },
});
const page = await ctx.newPage();
const bad = [];
page.on('response', (r) => { if (r.status() >= 400) bad.push(r.status() + ' ' + r.url().slice(0, 130)); });
page.on('requestfailed', (r) => bad.push('FAIL ' + (r.failure()?.errorText ?? '') + ' ' + r.url().slice(0, 120)));
await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 45000 }).catch(() => {});
await page.waitForTimeout(12000);
const f = page.frames().find((x) => x.url().includes('index.html'));
let miss = null;
if (f) miss = await f.evaluate(() => {
  const w = globalThis.__pp.world;
  const out = { actors: w.actors.size, scene: w.scene.name };
  const p = w.pool;
  if (p && p.failed) out.failed = [...p.failed].slice(0, 12);
  const styles = [...w.project.styles?.values?.() ?? []].map((s) => s.url).filter(Boolean);
  out.styles = styles.length;
  return out;
}).catch((e) => ({ err: String(e).slice(0, 100) }));
console.log('bad', JSON.stringify([...new Set(bad)].slice(0, 15), null, 1));
console.log('world', JSON.stringify(miss));
await ctx.close();