// 点开始按钮后采旋转角度与线程数
import { chromium } from 'playwright-core';
const file = process.argv[2];
const browser = await chromium.launch({ executablePath: 'C:/Users/Administrator/AppData/Local/Google/Chrome/Application/chrome.exe', headless: true });
const page = await browser.newPage({ viewport: { width: 1200, height: 820 } });
page.on('pageerror', (e) => console.log('PAGEERR', e.message));
await page.goto(`http://127.0.0.1:8787/?sample=/${file}&auto=1`, { waitUntil: 'load' });
await page.waitForFunction(() => !!globalThis.__pp?.world, null, { timeout: 20000 }).catch(() => {});
await page.waitForTimeout(1500);
const rect = await page.evaluate(() => { const c = document.querySelector('canvas'); const r = c.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
const st = await page.evaluate(() => ({ w: globalThis.__pp.world.stageWidth(), h: globalThis.__pp.world.stageHeight() }));
// 点角色中心
const t = await page.evaluate(() => {
  for (const [id, a] of globalThis.__pp.world.actors) {
    const p = globalThis.__pp.world.project.actorMap.get(id);
    if (p?.scripts?.some((s) => s.hat === 'sprite_on_tap')) return { x: a.x, y: a.y, name: a.name };
  }
  return null;
});
const cx = rect.x + ((st.w / 2 + t.x) / st.w) * rect.w;
const cy = rect.y + ((st.h / 2 - t.y) / st.h) * rect.h;
await page.mouse.click(cx, cy);
for (let i = 0; i < 8; i += 1) {
  await page.waitForTimeout(400);
  const info = await page.evaluate(() => {
    const w = globalThis.__pp.world;
    const wheel = [...w.actors.values()].find((a) => a.name.includes('抽奖盘'));
    return { rot: Math.round(wheel?.rotation ?? -999), threads: globalThis.__pp.scheduler.threads.length, err: globalThis.__pp.scheduler.lastError };
  });
  console.log(i, JSON.stringify(info));
}
await browser.close();