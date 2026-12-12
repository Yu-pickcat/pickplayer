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

const files = list.startsWith('@')
  ? readFileSync(list.slice(1), 'utf8').split(/\r?\n/).map((s) => s.trim()).filter(Boolean).slice(0, limit)
  : (await import('node:fs')).readdirSync(dir).filter((f) => (list === 'all' ? /^(k4|k3|kn)-/.test(f) : f.startsWith(list + '-'))).slice(0, limit);
const browser = await chromium.launch({ executablePath: 'C:/Users/Administrator/AppData/Local/Google/Chrome/Application/chrome.exe', headless: true });
const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
const results = [];

for (const f of files) {
  const url = `http://127.0.0.1:8787/?sample=/works/${f}&auto=1`;
  const row = { file: f, scene: '', moved: false, clicked: false, vars: 0, fps: null };
  try {
    await page.goto(url, { waitUntil: 'load', timeout: 30000 });
    // 等运行态真正建好再看，避免把「还在加载」误判成「没反应」
    await page.waitForFunction(() => !!globalThis.__pp?.world, null, { timeout: 20000 }).catch(() => {});
    await page.waitForTimeout(1500);
    const rect = await page.evaluate(() => { const c = document.querySelector('canvas'); if (!c) return null; const r = c.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
    if (!rect) { row.scene = 'no-canvas'; results.push(row); continue; }
    const sig = () => page.evaluate(() => {
      const w = globalThis.__pp?.world;
      if (!w) return null;
      const pos = [...w.actors.values()].filter((a) => a.visible).map((a) => `${a.name}:${Math.round(a.x)},${Math.round(a.y)},${Math.round(a.rotation ?? 0)},${a.styleId.slice(0, 6)}`).sort().join('|');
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
    // 点所有挂了点击脚本的角色中心（按钮不一定在画面中线，抽奖机那类常常偏在一侧）
    const taps = await page.evaluate(() => {
      const w = globalThis.__pp.world;
      const out = [];
      for (const [id, a] of w.actors) {
        const p = w.project.actorMap.get(id);
        if (!p?.scripts?.some((s) => s.hat === 'sprite_on_tap' || s.hat === 'start_on_click')) continue;
        if (!a.visible) continue;
        out.push({ x: a.x, y: a.y });
      }
      return { stage: [w.stageWidth(), w.stageHeight()], list: out.slice(0, 6) };
    });
    for (const t of taps.list) {
      await page.mouse.click(rect.x + ((taps.stage[0] / 2 + t.x) / taps.stage[0]) * rect.w, rect.y + ((taps.stage[1] / 2 - t.y) / taps.stage[1]) * rect.h);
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
    // 画面像素是否真的在动（动画/特效类作品坐标不变但画面在变）
    if (!row.moved && !row.clicked) {
      const clip = { x: Math.max(0, Math.round(rect.x)), y: Math.max(0, Math.round(rect.y)), width: Math.round(rect.w), height: Math.round(rect.h) };
      if (clip.width > 0 && clip.height > 0) {
        const a = await page.screenshot({ clip, type: 'png' });
        await page.waitForTimeout(500);
        const b = await page.screenshot({ clip, type: 'png' });
        row.moved = Buffer.compare(a, b) !== 0;
      }
    }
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