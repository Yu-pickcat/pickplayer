/** 单个作品按键响应测试：进入 → 记录所有角色坐标 → 按方向键/d/a/空格 → 再记录，输出变化角色 */
import { chromium } from 'playwright-core';

const file = process.argv[2] ?? 'works/k4-330880458.json';
const browser = await chromium.launch({ executablePath: 'C:/Users/Administrator/AppData/Local/Google/Chrome/Application/chrome.exe', headless: true });
const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
const errs = [];
page.on('pageerror', (e) => errs.push(String(e).slice(0, 120)));
await page.goto(`http://127.0.0.1:8787/?sample=/${file}&auto=1`, { waitUntil: 'load' });
await page.waitForTimeout(9000);

const rect = await page.evaluate(() => { const c = document.querySelector('canvas'); if (!c) return null; const r = c.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
if (!rect) { console.log('无画布', errs); process.exit(0); }
// 先点一下舞台中心，让作品进入运行状态
await page.mouse.click(rect.x + rect.w / 2, rect.y + rect.h / 2);
await page.waitForTimeout(1500);

const snap = () => page.evaluate(() => {
  const w = globalThis.__pp?.world;
  if (!w) return null;
  const pos = {};
  for (const a of w.actors.values()) if (a.visible) pos[a.name] = `${Math.round(a.x)},${Math.round(a.y)}`;
  return { scene: w.scene.name, pos, threads: globalThis.__pp.scheduler?.threadCount };
});

const s0 = await snap();
for (const k of ['ArrowRight', 'd', 'ArrowUp', 'w', ' ']) {
  await page.keyboard.down(k);
  await page.waitForTimeout(320);
  await page.keyboard.up(k);
  await page.waitForTimeout(120);
}
await page.waitForTimeout(600);
const s1 = await snap();

const changed = Object.keys(s0?.pos ?? {}).filter((n) => s0.pos[n] !== s1?.pos[n]);
console.log('场景:', s0?.scene, '->', s1?.scene, '线程:', s0?.threads, '->', s1?.threads);
console.log('发生位移的角色:', changed.slice(0, 8).map((n) => `${n} ${s0.pos[n]} -> ${s1?.pos[n]}`).join(' | ') || '无');
if (errs.length) console.log('页面错误:', errs.slice(0, 3));
await page.screenshot({ path: 'dist/key-test.png' });
await browser.close();