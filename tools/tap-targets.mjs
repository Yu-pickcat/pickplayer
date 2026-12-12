// 找到带点击脚本的角色，按它的舞台坐标点一下，看线程/场景是否变化
import { chromium } from 'playwright-core';
const file = process.argv[2];
const browser = await chromium.launch({ executablePath: 'C:/Users/Administrator/AppData/Local/Google/Chrome/Application/chrome.exe', headless: true });
const page = await browser.newPage({ viewport: { width: 1200, height: 820 } });
await page.goto(`http://127.0.0.1:8787/?sample=/${file}&auto=1`, { waitUntil: 'load' });
await page.waitForFunction(() => !!globalThis.__pp?.world, null, { timeout: 20000 }).catch(() => {});
await page.waitForTimeout(2000);
const targets = await page.evaluate(() => {
  const pp = globalThis.__pp;
  const out = [];
  for (const [id, a] of pp.world.actors) {
    const proj = pp.world.project.actorMap.get(id);
    const hats = proj ? proj.scripts.map((s) => s.hat) : [];
    if (hats.some((h) => h === 'sprite_on_tap' || h === 'on_click' || h === 'start_on_click')) {
      out.push({ id, name: a.name, x: a.x, y: a.y, visible: a.visible, hats });
    }
  }
  return out;
});
console.log('tapTargets', JSON.stringify(targets));
const rect = await page.evaluate(() => { const c = document.querySelector('canvas'); const r = c.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
const stage = await page.evaluate(() => ({ w: globalThis.__pp.world.stageWidth(), h: globalThis.__pp.world.stageHeight() }));
for (const t of targets) {
  const cx = rect.x + ((stage.w / 2 + t.x) / stage.w) * rect.w;
  const cy = rect.y + ((stage.h / 2 - t.y) / stage.h) * rect.h;
  await page.mouse.click(cx, cy);
  await page.waitForTimeout(700);
  const st = await page.evaluate(() => ({ threads: globalThis.__pp.scheduler.threads.length, scene: globalThis.__pp.world.scene.name, tap: globalThis.__pp.scheduler.lastTap }));
  console.log(t.name, JSON.stringify(st));
}
await page.waitForTimeout(800);
await page.screenshot({ path: `dist/tap-${file.replace(/[^\w-]/g, '_')}.png` });
await browser.close();