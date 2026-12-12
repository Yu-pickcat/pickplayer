/**
 * 批量「能不能玩」实测：
 * 载入作品 → 等首屏 → 点舞台中心偏下（多数标题按钮位）+ 点中心 → 按方向键/空格
 * 判定：场景切换 / 角色坐标变化 / 变量变化 / 像素变化，任一发生即算「有反应」
 */
import { chromium } from 'playwright-core';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';

const list = process.argv[2] ?? 'k4';
const limit = Number(process.argv[3] ?? 8);
const dir = 'works';

const files = (await import('node:fs')).readdirSync(dir).filter((f) => (list === 'all' ? /^(k4|k3|kn)-/.test(f) : f.startsWith(list + '-'))).slice(0, limit);
const browser = await chromium.launch({ executablePath: 'C:/Users/Administrator/AppData/Local/Google/Chrome/Application/chrome.exe', headless: true });
const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
const results = [];

for (const f of files) {
  const url = `http://127.0.0.1:8787/?sample=/works/${f}&auto=1`;
  const row = { file: f, scene: '', moved: false, clicked: false, vars: 0, fps: null };
  try {
    await page.goto(url, { waitUntil: 'load', timeout: 30000 });
    await page.waitForTimeout(6000);
    const rect = await page.evaluate(() => { const c = document.querySelector('canvas'); if (!c) return null; const r = c.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
    if (!rect) { row.scene = 'no-canvas'; results.push(row); continue; }
    const sig = () => page.evaluate(() => {
      const w = globalThis.__pp?.world;
      if (!w) return null;
      const pos = [...w.actors.values()].filter((a) => a.visible).map((a) => `${a.name}:${Math.round(a.x)},${Math.round(a.y)}`).sort().join('|');
      const vars = Object.values(w.vars.raw).map((v) => (typeof v === 'object' ? JSON.stringify(v) : String(v))).join('|');
      return { scene: w.scene.name, pos, vars };
    });
    const s0 = await sig();
    row.scene = s0?.scene ?? '';
    // 点两下（标题按钮常在下方与中心）
    for (const [fx, fy] of [[0.5, 0.88], [0.5, 0.5]]) {
      await page.mouse.click(rect.x + rect.w * fx, rect.y + rect.h * fy);
      await page.waitForTimeout(700);
    }
    // 按键：方向键 + 空格
    for (const k of ['ArrowRight', 'ArrowLeft', 'ArrowUp', 'd', ' ']) {
      await page.keyboard.down(k);
      await page.waitForTimeout(260);
      await page.keyboard.up(k);
    }
    await page.waitForTimeout(1200);
    const s1 = await sig();
    row.moved = !!s1 && (s1.pos !== s0?.pos || s1.vars !== s0?.vars);
    row.clicked = !!s1 && s1.scene !== s0?.scene;
    row.scene = `${s0?.scene} -> ${s1?.scene}`;
    row.fps = await page.evaluate(() => Number(document.body.innerText.match(/FPS[:：]\s*(\d+)/)?.[1] ?? 0));
  } catch (e) {
    row.scene = 'err: ' + String(e).slice(0, 60);
  }
  results.push(row);
  console.log(JSON.stringify(row));
}

writeFileSync(`dist/playtest-${list}.json`, JSON.stringify(results, null, 1));
const ok = results.filter((r) => r.moved || r.clicked).length;
console.log(`\n有反应 ${ok}/${results.length}`);
await browser.close();