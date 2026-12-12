/** 元气骑士：进入战斗场景后，分别施加 无输入 / 按键 / 拖拽，采样碰撞盒与速度变量 */
import { chromium } from 'playwright-core';

const browser = await chromium.launch({ executablePath: 'C:/Users/Administrator/AppData/Local/Google/Chrome/Application/chrome.exe', headless: true });
const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
page.on('pageerror', (e) => console.log('ERR', e.message.slice(0, 120)));
await page.goto('http://127.0.0.1:8787/?work=234387891', { waitUntil: 'load' });
await page.waitForTimeout(11000);

const rectOf = () => page.evaluate(() => { const r = document.querySelector('canvas').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
let rect = await rectOf();
await page.mouse.click(rect.x + rect.w / 2, rect.y + rect.h * 0.89);
await page.waitForTimeout(3000);

const snap = (tag) => page.evaluate((tag) => {
  const w = globalThis.__pp.world;
  const box = w.actors.get('243a7316-bcad-4d03-b315-73e80e555429');
  const hero = [...w.actors.values()].find((a) => /主角/.test(a.name));
  const v = (id) => { try { return Math.round(Number(w.getVar(id)) * 100) / 100; } catch { return null; } };
  return {
    tag, scene: w.scene.name,
    box: box ? [Math.round(box.x), Math.round(box.y), Math.round(box.visible ? 1 : 0)] : null,
    hero: hero ? [Math.round(hero.x), Math.round(hero.y)] : null,
    vx: v('2bcf5eed-1151-48c9-9343-8c7e10a5a640'),
    vy: v('a1a1ef54-4447-4d17-9cd1-d08039b7793c'),
    sw: v('26b861c2-97ca-4e83-a6c2-997d625e85ae'),
    fr: v('d9716324-c2f2-4b7f-80be-1a1d37b4fd72'),
    go: v('eff42a6f-a29a-4d60-b3e4-aef8c8cdfcf4'),
    fps: Math.round(globalThis.__pp.fps ?? 0),
    clicks: w.clickedIds ? w.clickedIds.size : null,
  };
}, tag);

console.log(JSON.stringify(await snap('进入后')));
await page.waitForTimeout(1500);
console.log(JSON.stringify(await snap('静置1.5s')));

// 1) 键盘
await page.keyboard.down('KeyW');
await page.waitForTimeout(900);
await page.keyboard.up('KeyW');
console.log(JSON.stringify(await snap('按W')));

await page.keyboard.down('KeyD');
await page.waitForTimeout(900);
await page.keyboard.up('KeyD');
console.log(JSON.stringify(await snap('按D')));

// 2) 舞台上按住鼠标往左上拖
const cx = rect.x + rect.w / 2, cy = rect.y + rect.h / 2;
await page.mouse.move(cx, cy);
await page.mouse.down();
for (let i = 1; i <= 8; i++) { await page.mouse.move(cx - i * 18, cy - i * 18); await page.waitForTimeout(90); }
console.log(JSON.stringify(await snap('拖拽中')));
await page.mouse.up();
await page.waitForTimeout(700);
console.log(JSON.stringify(await snap('松手后')));

// 3) 点舞台中心
await page.mouse.click(cx, cy);
await page.waitForTimeout(700);
console.log(JSON.stringify(await snap('点中心')));

console.log(JSON.stringify(await page.evaluate(() => {
  const w = globalThis.__pp.world;
  return { threads: w.__threads ?? null, stat: globalThis.__pp.stat ?? null };
}).catch(() => ({}))));

await browser.close();