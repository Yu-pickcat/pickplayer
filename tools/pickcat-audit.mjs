/**
 * PICKCAT 站内作品批量验收：从 PICKCAT 接口取作品 uuid → 用 PickPlayer 直接打开 → 记录档位/积木/脚本/FPS → 截图
 * 依赖：node tools/serve.mjs 8787 已启动
 * 用法：node tools/pickcat-audit.mjs <KITTEN4|KITTEN3> [数量]
 */
import { chromium } from 'playwright-core';
import fs from 'node:fs';

const type = process.argv[2] ?? 'KITTEN4';
const want = Number(process.argv[3] ?? 12);
const API = 'https://pickcat.dao3.fun/api/v1';
const PAGE = 'http://127.0.0.1:8787';

const sorts = ['hot', 'new', 'recommend', 'trending', 'top', 'latest'];
const ids = new Map();
// 推荐接口一次只给 6 条（游标跟会话绑定，翻页会 400），改从作者作品列表扩量
const r0 = await fetch(`${API}/work-recommendations?type=${type}&limit=6`);
if (r0.ok) {
  const j0 = await r0.json();
  for (const w of j0.items ?? []) if (w?.id && w.type === type) ids.set(w.id, w);
}
const seedAuthors = new Set([...ids.values()].map((w) => w.author?.id).filter(Boolean));
for (const a of seedAuthors) {
  const r = await fetch(`${API}/users/${a}/works?limit=50`);
  if (!r.ok) continue;
  const j = await r.json();
  for (const w of j.items ?? []) if (w?.id && w.type === type) ids.set(w.id, w);
  if (ids.size >= want) break;
}
console.log(`${type} 可验收作品：${ids.size}`);

const browser = await chromium.launch({
  executablePath: 'C:/Users/Administrator/AppData/Local/Google/Chrome/Application/chrome.exe',
  headless: true,
  ignoreDefaultArgs: ['--no-sandbox', '--disable-blink-features=AutomationControlled'],
});

const rows = [];
for (const [uuid, w] of [...ids].slice(0, want)) {
  const page = await browser.newPage({ viewport: { width: 1360, height: 860 } });
  const errs = [];
  page.on('pageerror', (e) => errs.push(String(e?.message || e).slice(0, 100)));
  const t0 = Date.now();
  try {
    await page.goto(`${PAGE}/?work=${uuid}&auto=1`, { waitUntil: 'load', timeout: 90000 });
    await page.waitForFunction(() => {
      const a = document.querySelector('#audit');
      return a && a.hidden === false;
    }, null, { timeout: 60000 });
    await page.waitForTimeout(6000);
    const info = await page.evaluate(() => {
      const a = document.querySelector('#audit');
      const rep = document.querySelector('#report')?.innerText ?? '';
      const fps = /FPS：(\d+)/.exec(rep)?.[1] ?? '-';
      const miss = /素材缺失：(\d+)/.exec(rep)?.[1] ?? '-';
      return {
        tier: a?.dataset.tier ?? '?',
        text: (a?.innerText ?? '').replace(/\s+/g, ' ').slice(0, 200),
        fps,
        miss,
      };
    });
    const m = /积木 (\d+) · 脚本 (\d+) · 编译 (\d+)/.exec(info.text);
    rows.push({
      name: w.workName ?? uuid,
      uuid,
      type,
      tier: info.tier,
      blocks: m?.[1] ?? '-',
      scripts: m?.[2] ?? '-',
      compiled: m?.[3] ?? '-',
      fps: info.fps,
      miss: info.miss,
      sec: Math.round((Date.now() - t0) / 1000),
      err: errs[0] ?? '',
    });
    await page.screenshot({ path: `dist/pickcat-${uuid.slice(0, 8)}.png`, timeout: 15000 }).catch(() => {});
  } catch (e) {
    rows.push({ name: w.workName ?? uuid, uuid, type, tier: '打开失败', err: String((e?.message || e).slice(0, 90)) });
  }
  await page.close();
  console.log(JSON.stringify(rows[rows.length - 1]));
}

fs.writeFileSync(`dist/pickcat-audit-${type}.json`, JSON.stringify(rows, null, 1));
const ok = rows.filter((r) => r.tier === 'runnable' || r.tier === 'approx').length;
console.log(`\n${type} 汇总：成功打开 ${ok}/${rows.length}`);
await browser.close();
