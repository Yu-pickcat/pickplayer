/** 批量"能玩"检测：画面是否在动（连续帧哈希不同）+ 点击后是否变化 */
import { chromium } from 'playwright-core';
import fs from 'node:fs';

const pattern = process.argv[2] ?? 'k4';
const limit = Number(process.argv[3] ?? 8);
const files = fs.readdirSync('works').filter((f) => f.startsWith(pattern + '-') && f.endsWith('.json')).slice(0, limit);
const works = files.map((f) => ({ id: null, name: f, sample: '/works/' + f }));

const browser = await chromium.launch({
  executablePath: 'C:/Users/Administrator/AppData/Local/Google/Chrome/Application/chrome.exe',
  headless: true,
});

const rows = [];
for (const w of works) {
  const id = w.sourceWorkId ?? w.id ?? w.workId;
  const name = w.workName ?? w.name ?? id;
  const page = await browser.newPage({ viewport: { width: 1000, height: 700 } });
  const errs = [];
  page.on('pageerror', (e) => errs.push(String(e?.message || e).slice(0, 100)));
  let row = { name, id };
  try {
    await page.goto(`http://localhost:4173/?sample=${encodeURIComponent(w.sample)}&auto=1`, { waitUntil: 'load', timeout: 60000 });
    await page.waitForTimeout(14000);
    const hash = async () => {
      const buf = await page.screenshot({ clip: { x: 0, y: 0, width: 300, height: 200 } });
      let h = 0;
      for (let i = 0; i < buf.length; i += 13) h = (h * 31 + buf[i]) >>> 0;
      return `${buf.length}-${h}`;
    };
    const frames = [];
    for (let i = 0; i < 6; i++) {
      frames.push(await hash());
      await page.waitForTimeout(400);
    }
    const moving = new Set(frames).size > 1;

    const box = await page.evaluate(() => {
      const r = document.querySelector('canvas')?.getBoundingClientRect();
      return r ? { x: r.x, y: r.y, w: r.width, h: r.height } : null;
    });
    let clickChanged = false;
    if (box) {
      const before = frames[frames.length - 1];
      for (const [fx, fy] of [
        [0.5, 0.55],
        [0.5, 0.3],
        [0.3, 0.7],
      ]) {
        await page.mouse.click(box.x + box.w * fx, box.y + box.h * fy);
        await page.waitForTimeout(1200);
      }
      await page.keyboard.press('Space');
      await page.waitForTimeout(1500);
      clickChanged = (await hash()) !== before;
    }
    const txt = await page.evaluate(() => (document.getElementById('report')?.innerText || '').slice(0, 220).replace(/\n+/g, ' '));
    const fps = /FPS：(\d+)/.exec(txt)?.[1];
    row = { ...row, fps, moving, clickChanged, errs: errs.length, note: txt.slice(0, 120) };
  } catch (e) {
    row = { ...row, error: String(e?.message ?? e).slice(0, 80) };
  }
  rows.push(row);
  console.log(JSON.stringify(row));
  await page.close();
}
fs.writeFileSync('dist/playability.json', JSON.stringify(rows, null, 1));
const ok = rows.filter((r) => r.moving && r.clickChanged).length;
console.log(`\n可交互(画面在动且点击有反应)：${ok}/${rows.length}`);
await browser.close();