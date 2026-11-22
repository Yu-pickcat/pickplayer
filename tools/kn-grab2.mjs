// 批量 hook JSON.parse，截获 KN 播放器解密后的作品明文
import { writeFileSync, existsSync } from 'node:fs';
import { chromium } from 'playwright-core';

const ids = process.argv.slice(2);
if (!ids.length) { console.error('usage: node tools/kn-grab2.mjs <id...>'); process.exit(1); }

const browser = await chromium.launch({
  executablePath: 'C:/Users/Administrator/AppData/Local/Google/Chrome/Application/chrome.exe',
  headless: true,
  ignoreDefaultArgs: ['--no-sandbox', '--disable-blink-features=AutomationControlled'],
});

for (const id of ids) {
  const out = `works/kn-${id}.json`;
  if (existsSync(out)) { console.log(`SKIP ${id} 已有`); continue; }
  const page = await browser.newPage({ viewport: { width: 1000, height: 700 } });
  await page.addInitScript(() => {
    const orig = JSON.parse;
    window.__g = [];
    JSON.parse = function (t, r) {
      const v = orig(t, r);
      try {
        if (v && typeof v === 'object' && !Array.isArray(v) && (v.actors || v.scenes || v.projectName)) window.__g.push(v);
      } catch {}
      return v;
    };
  });
  try {
    await page.goto(`https://kn.codemao.cn/player?type=2&workId=${id}`, { waitUntil: 'domcontentloaded', timeout: 60000 });
  } catch {}
  await page.waitForTimeout(11000);
  const got = await page.evaluate(() => {
    const list = window.__g || [];
    if (!list.length) return null;
    const seen = new WeakSet();
    return { count: list.length, json: JSON.stringify(list.length === 1 ? list[0] : list, (k, v) => {
      if (typeof v === 'function') return undefined;
      if (v && typeof v === 'object') { if (seen.has(v)) return '[cycle]'; seen.add(v); }
      return v;
    }) };
  });
  if (got?.json) {
    writeFileSync(out, got.json);
    console.log(`OK ${id} ${Math.round(got.json.length / 1024)}KB`);
  } else {
    console.log(`FAIL ${id} 未截获`);
  }
  await page.close();
}
await browser.close();
