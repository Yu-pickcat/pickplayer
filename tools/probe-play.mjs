// 点击标题按钮 → 等场景 → 按方向键，观察主角是否移动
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
const toScreen = (p) => [rect.x + ((st.w / 2 + p.x) / st.w) * rect.w, rect.y + ((st.h / 2 - p.y) / st.h) * rect.h];
const where = async () => page.evaluate(() => globalThis.__pp.world.scene.name);
const find = async (re) => page.evaluate((src) => {
  const r = new RegExp(src);
  for (const a of globalThis.__pp.world.actors.values()) if (r.test(a.name) && a.visible) return { x: a.x, y: a.y, name: a.name };
  return null;
}, re);

for (const re of ['点击开始', '开始游戏', '开始', '新游戏']) {
  const t = await find(re);
  if (!t) continue;
  const [cx, cy] = toScreen(t);
  await page.mouse.click(cx, cy);
  await page.waitForTimeout(1200);
  console.log('clicked', t.name, '→ scene', await where());
  if ((await where()) !== '背景(1)') break;
}
const sig = () => page.evaluate(() => {
  const w = globalThis.__pp.world;
  const main = [...w.actors.values()].filter((a) => a.visible).map((a) => `${a.name}:${Math.round(a.x)},${Math.round(a.y)}`).sort().join('|');
  return { main, scene: w.scene.name, threads: globalThis.__pp.scheduler.threads.length };
});
const a = await sig();
console.log('scene', a.scene, 'threads', a.threads);
for (const k of ['ArrowRight', 'ArrowUp', 'ArrowLeft', 'ArrowDown']) {
  await page.keyboard.down(k);
  await page.waitForTimeout(900);
  await page.keyboard.up(k);
  const b = await sig();
  console.log(k, b.main === a.main ? 'same' : 'MOVED', b.main.slice(0, 100));
}
await browser.close();