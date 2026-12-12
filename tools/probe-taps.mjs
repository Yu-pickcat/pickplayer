// 逐个点挂点击脚本的角色中心，看哪一下有反应
import { chromium } from 'playwright-core';
const file = process.argv[2];
const browser = await chromium.launch({ executablePath: 'C:/Users/Administrator/AppData/Local/Google/Chrome/Application/chrome.exe', headless: true });
const page = await browser.newPage({ viewport: { width: 1100, height: 820 } });
page.on('pageerror', (e) => console.log('PAGEERR', e.message));
await page.goto(`http://127.0.0.1:8787/?sample=/${file}&auto=1`, { waitUntil: 'load' });
await page.waitForFunction(() => !!globalThis.__pp?.world, null, { timeout: 20000 }).catch(() => {});
await page.waitForTimeout(1500);
const rect = await page.evaluate(() => { const c = document.querySelector('canvas'); const r = c.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
const info = await page.evaluate(() => {
  const w = globalThis.__pp.world;
  const list = [];
  for (const [id, a] of w.actors) {
    const p = w.project.actorMap.get(id);
    const hats = (p?.scripts ?? []).map((s) => s.hat);
    if (!hats.some((h) => ['sprite_on_tap', 'start_on_click', 'on_click', 'self_on_tap'].includes(h))) continue;
    list.push({ x: a.x, y: a.y, name: a.name, hats });
  }
  return { stage: [w.stageWidth(), w.stageHeight()], list };
});
console.log('taps', info.list.length, JSON.stringify(info.list.slice(0, 8)));
const sig = () => page.evaluate(() => {
  const w = globalThis.__pp.world;
  return JSON.stringify([...w.actors.values()].map((a) => `${a.name}:${Math.round(a.x)},${Math.round(a.y)},${Math.round(a.rotation ?? 0)},${a.styleId.slice(0, 5)}`).sort()) + JSON.stringify(w.vars.raw);
});
const s0 = await sig();
for (const t of info.list) {
  const cx = rect.x + ((info.stage[0] / 2 + t.x) / info.stage[0]) * rect.w;
  const cy = rect.y + ((info.stage[1] / 2 - t.y) / info.stage[1]) * rect.h;
  await page.mouse.click(cx, cy);
  await page.waitForTimeout(500);
  const s1 = await sig();
  const th = await page.evaluate(() => globalThis.__pp.scheduler.threads.length);
  console.log(t.name, Math.round(cx), Math.round(cy), 'changed=' + (s1 !== s0), 'threads=' + th, 'tap=' + (await page.evaluate(() => globalThis.__pp.scheduler.lastTap)));
}
await browser.close();