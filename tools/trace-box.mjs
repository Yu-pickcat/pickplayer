/** 只盯「碰撞判断」：统计每帧谁在改它的坐标、每帧位移多少 */
import { chromium } from 'playwright-core';
const browser = await chromium.launch({ executablePath: 'C:/Users/Administrator/AppData/Local/Google/Chrome/Application/chrome.exe', headless: true });
const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
await page.goto('http://127.0.0.1:8787/?work=234387891', { waitUntil: 'load' });
await page.waitForTimeout(11500);
// 标题页的「新游戏」是隐藏角色在等 mouseDown，一次点击可能落在它开始监听之前，多点几次
for (let i = 0; i < 3; i++) { await page.mouse.click(600, 481); await page.waitForTimeout(900); }
await page.waitForTimeout(1500);
await page.evaluate(() => {
  const w = globalThis.__pp.world;
  const boxId = '243a7316-bcad-4d03-b315-73e80e555429';
  globalThis.__t = { calls: {}, frames: 0 };
  const wrap = (name) => {
    const orig = w[name];
    if (typeof orig !== 'function') return;
    w[name] = function (...args) {
      const a = w.current;
      const isBox = a && a.id === boxId;
      const r = orig.apply(this, args);
      if (isBox) {
        const t = globalThis.__t;
        t.calls[name] = (t.calls[name] ?? 0) + 1;
      }
      return r;
    };
  };
  ['setY', 'setX', 'goForward', 'moveTo', 'moveSpecify', 'changePosition'].forEach(wrap);
  globalThis.__samples = [];
  globalThis.__timer = setInterval(() => {
    const b = w.actors.get(boxId);
    if (b) globalThis.__samples.push([Math.round(b.x), Math.round(b.y)]);
  }, 100);
  w.switchScreen('b5e60282-a2d1-478b-802d-a30e77d67e6b');
});
await page.waitForTimeout(2000);
const out = await page.evaluate(() => ({
  calls: globalThis.__t.calls,
  samples: globalThis.__samples.slice(0, 21),
  scene: globalThis.__pp.world.scene.name,
  actors: globalThis.__pp.world.actors.size,
  hasBox: globalThis.__pp.world.actors.has('243a7316-bcad-4d03-b315-73e80e555429'),
}));
console.log('场景:', out.scene, '角色数:', out.actors, '有碰撞盒:', out.hasBox);
console.log('碰撞判断坐标采样(每100ms):', out.samples.map((s) => s.join(',')).join(' | '));
await browser.close();

