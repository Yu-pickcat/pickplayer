// 在 背景(2) 里把所有挂点击脚本的角色都点一遍，看能否进战斗
import { chromium } from 'playwright-core';
const file = process.argv[2];
const browser = await chromium.launch({ executablePath: 'C:/Users/Administrator/AppData/Local/Google/Chrome/Application/chrome.exe', headless: true });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
page.on('pageerror', (e) => console.log('PAGEERR', e.message));
await page.goto(`http://127.0.0.1:8787/?sample=/${file}&auto=1`, { waitUntil: 'load' });
await page.waitForFunction(() => !!globalThis.__pp?.world, null, { timeout: 20000 }).catch(() => {});
await page.waitForTimeout(1500);
const rect = await page.evaluate(() => { const c = document.querySelector('canvas'); const r = c.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
const st = await page.evaluate(() => ({ w: globalThis.__pp.world.stageWidth(), h: globalThis.__pp.world.stageHeight() }));
const click = async (p) => page.mouse.click(rect.x + ((st.w / 2 + p.x) / st.w) * rect.w, rect.y + ((st.h / 2 - p.y) / st.h) * rect.h);
const scene = async () => page.evaluate(() => globalThis.__pp.world.scene.name);
// 进选人
const t = await page.evaluate(() => { for (const a of globalThis.__pp.world.actors.values()) if (a.visible && a.name.includes('点击开始')) return { x: a.x, y: a.y }; return null; });
if (t) { await click(t); await page.waitForTimeout(1500); }
console.log('scene1', await scene());
// 列出可点角色并逐个点
const taps = await page.evaluate(() => {
  const w = globalThis.__pp.world;
  const out = [];
  for (const [id, a] of w.actors) {
    const p = w.project.actorMap.get(id);
    const hats = (p?.scripts ?? []).map((s) => s.hat);
    if (hats.includes('sprite_on_tap') || hats.includes('start_on_click')) out.push({ x: a.x, y: a.y, name: a.name, vis: a.visible });
  }
  return out;
});
console.log('taps', JSON.stringify(taps.slice(0, 10)));
for (const p of taps) {
  await click(p);
  await page.waitForTimeout(900);
  const s = await scene();
  console.log('click', p.name, '→', s);
  if (!s.startsWith('背景(2)')) break;
}
// 兜底：点舞台中心与底部
for (const p of [{ x: 0, y: 0 }, { x: 0, y: -260 }, { x: 0, y: 260 }]) {
  await click(p); await page.waitForTimeout(800);
  console.log('center', p.y, '→', await scene());
}
await browser.close();