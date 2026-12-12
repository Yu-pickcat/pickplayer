/** 列出走解释模式的脚本及原因 */
import { chromium } from 'playwright-core';

const browser = await chromium.launch({ executablePath: 'C:/Users/Administrator/AppData/Local/Google/Chrome/Application/chrome.exe', headless: true });
const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
await page.goto('http://127.0.0.1:8787/?work=234387891', { waitUntil: 'load' });
await page.waitForTimeout(11000);
const data = await page.evaluate(() => {
  const s = globalThis.__pp.scheduler;
  const p = globalThis.__pp.world.project;
  const byScript = new Map();
  for (const [, a] of p.actorMap) for (const sc of a.scripts) byScript.set(sc.id, a.name);
  const counts = new Map();
  for (const r of s.reports) {
    if (r.mode !== 'interpreted') continue;
    const key = r.reason ?? '未标注';
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return { total: s.reports.length, interp: s.reports.filter((r) => r.mode === 'interpreted').length, reasons: [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12) };
});
console.log(JSON.stringify(data, null, 1));
await browser.close();