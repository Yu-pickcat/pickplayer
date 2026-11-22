/** 克隆/镜像验证：加载 → 等 → 读 world 里的角色与克隆数 → 点击 → 再读 → 截图 */
import { chromium } from 'playwright-core';

const url = process.argv[2];
const tag = process.argv[3] || 'clone';
const waits = [Number(process.argv[4] ?? 5), Number(process.argv[5] ?? 6)];

const browser = await chromium.launch({
  executablePath: 'C:/Users/Administrator/AppData/Local/Google/Chrome/Application/chrome.exe',
  headless: true,
  ignoreDefaultArgs: ['--no-sandbox', '--disable-blink-features=AutomationControlled'],
});
const page = await browser.newPage({ viewport: { width: 1360, height: 860 } });
const errs = [];
page.on('pageerror', (e) => errs.push(String(e?.message || e).slice(0, 160)));
await page.goto(url, { waitUntil: 'load', timeout: 60000 });
await page.waitForTimeout(waits[0] * 1000);

const probe = () =>
  page.evaluate(() => {
    const pp = globalThis.__pp;
    if (!pp?.world) return { ok: false };
    let clones = 0;
    for (const a of pp.world.actors.values()) if (a.isClone) clones++;
    const st = document.querySelector('#status')?.innerText ?? document.body.innerText;
    return {
      ok: true,
      actors: pp.world.actors.size,
      clones,
      fps: (st.match(/FPS[:：]\s*([\d.]+)/) || [])[1] ?? '',
      threads: (st.match(/线程[:：]\s*(\d+)/) || [])[1] ?? '',
      tier: document.querySelector('#audit')?.dataset?.tier ?? '',
    };
  });

const a = await probe();
await page.screenshot({ path: `dist/${tag}-a.png` });

const box = await page.evaluate(() => {
  const c = document.querySelector('canvas');
  if (!c) return null;
  const r = c.getBoundingClientRect();
  return { x: r.x, y: r.y, w: r.width, h: r.height };
});
if (box) await page.mouse.click(box.x + box.w * 0.5, box.y + box.h * 0.55);
await page.waitForTimeout(waits[1] * 1000);

const b = await probe();
await page.screenshot({ path: `dist/${tag}-b.png` });

console.log(JSON.stringify({ first: a, second: b, errs: errs.slice(0, 3) }, null, 1));
await browser.close();
