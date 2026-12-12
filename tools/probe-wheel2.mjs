// 抽奖机：找可点角色、点它、记录轮盘角度与线程
import { chromium } from 'playwright-core';
const file = process.argv[2] ?? 'works/k4-248522855.json';
const browser = await chromium.launch({ executablePath: 'C:/Users/Administrator/AppData/Local/Google/Chrome/Application/chrome.exe', headless: true });
const page = await browser.newPage({ viewport: { width: 1200, height: 820 } });
page.on('pageerror', (e) => console.log('PAGEERR', e.message));
page.on('console', (m) => { if (m.type() === 'error') console.log('CONSOLE', m.text()); });
await page.goto(`http://127.0.0.1:8787/?sample=/${file}&auto=1`, { waitUntil: 'load' });
await page.waitForFunction(() => !!globalThis.__pp?.world, null, { timeout: 20000 }).catch(() => {});
await page.waitForTimeout(1500);
const info = await page.evaluate(() => {
  const w = globalThis.__pp.world;
  const out = [];
  for (const [id, a] of w.actors) {
    const p = w.project.actorMap.get(id);
    const hats = (p?.scripts ?? []).map((s) => s.hat);
    out.push({ id: id.slice(0, 8), name: a.name, x: Math.round(a.x), y: Math.round(a.y), vis: a.visible, hats });
  }
  return { stage: [w.stageWidth(), w.stageHeight()], actors: out };
});
console.log(JSON.stringify(info, null, 1));
await browser.close();