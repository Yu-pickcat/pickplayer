/** 元气骑士端到端：标题→选人→战斗，然后按 W/A/S/D 观察主角与碰撞盒是否真的动 */
import { chromium } from 'playwright-core';

const browser = await chromium.launch({ executablePath: 'C:/Users/Administrator/AppData/Local/Google/Chrome/Application/chrome.exe', headless: true });
const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
page.on('pageerror', (e) => console.log('ERR', e.message.slice(0, 100)));
await page.goto('http://127.0.0.1:8787/?work=234387891', { waitUntil: 'load' });
await page.waitForTimeout(11000);

const clickActor = async (name, anyVis = true) => {
  const pt = await page.evaluate(([n, anyVis]) => {
    const w = globalThis.__pp.world;
    const c = document.querySelector('canvas').getBoundingClientRect();
    const list = [...w.actors.values()].filter((x) => x.name === n && (anyVis || x.visible));
    if (!list.length) return null;
    // 多个同名时挑屏幕内最靠中的
    const a = list[0];
    const sw = w.stageWidth(), sh = w.stageHeight();
    return { x: c.x + ((a.x + sw / 2) / sw) * c.width, y: c.y + ((sh / 2 - a.y) / sh) * c.height };
  }, [name, anyVis]);
  if (!pt) { console.log('未见', name); return false; }
  await page.mouse.click(pt.x, pt.y);
  await page.waitForTimeout(1800);
  return true;
};

const state = async (tag) => {
  const s = await page.evaluate(() => {
    const w = globalThis.__pp.world;
    const box = w.actors.get('243a7316-bcad-4d03-b315-73e80e555429');
    const hero = [...w.actors.values()].find((a) => /^主角/.test(a.name));
    const v = (id) => { const n = Number(w.getVar(id)); return Number.isFinite(n) ? Math.round(n * 100) / 100 : null; };
    return {
      scene: w.scene.name,
      box: box ? [Math.round(box.x), Math.round(box.y)] : null,
      hero: hero ? [Math.round(hero.x), Math.round(hero.y), Math.round(hero.rotation)] : null,
      vy: v('a1a1ef54-4447-4d17-9cd1-d08039b7793c'),
      vx: v('2bcf5eed-1151-48c9-9343-8c7e10a5a640'),
      gate: v('d9716324-c2f2-4b7f-80be-1a1d37b4fd72'),
      list0: (() => { try { return w.lists.get ? JSON.stringify(w.lists.get('2dc1d2d7-03da-4b23-a032-c79caf6200c3')).slice(0, 60) : null; } catch { return null; } })(),
      fps: Math.round(globalThis.__pp.fps?.value ?? globalThis.__pp.fps ?? 0),
    };
  });
  console.log(tag, JSON.stringify(s));
  return s;
};

await state('开局');
await page.mouse.click(600, 481);
await page.waitForTimeout(2500);
await state('点了开始');

for (const n of ['开始游戏_进入', '新角色(4)', '刺客']) {
  if (await clickActor(n)) { const s = await state(`点${n}`); if (/背景$/.test(s.scene)) break; }
}

let s = await state('进战斗后');
if (!/背景$/.test(s.scene)) {
  console.log('UI 链路没进战斗，直接切场景做引擎级验证');
  await page.evaluate(() => globalThis.__pp.world.switchScreen('b5e60282-a2d1-478b-802d-a30e77d67e6b'));
  await page.waitForTimeout(2500);
  s = await state('切到战斗');
}

for (const k of ['KeyW', 'KeyA', 'KeyS', 'KeyD']) {
  await page.keyboard.down(k);
  await page.waitForTimeout(800);
  await page.keyboard.up(k);
  await page.waitForTimeout(300);
  await state('按' + k.slice(3));
}

await browser.close();