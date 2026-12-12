/** 在全部编译代码里搜索关键字，定位相关脚本 */
import { chromium } from 'playwright-core';

const kw = process.argv[2] ?? 'keyDown';
const browser = await chromium.launch({ executablePath: 'C:/Users/Administrator/AppData/Local/Google/Chrome/Application/chrome.exe', headless: true });
const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
await page.goto('http://127.0.0.1:8787/?work=234387891', { waitUntil: 'load' });
await page.waitForTimeout(11000);

const hits = await page.evaluate((needle) => {
  const s = globalThis.__pp.scheduler;
  const p = globalThis.__pp.world.project;
  const byScript = new Map();
  for (const [, a] of p.actorMap) for (const sc of a.scripts) byScript.set(sc.id, { actor: a.name, hat: sc.hat });
  const out = [];
  for (const [id, code] of s.codes) {
    if (!code.includes(needle)) continue;
    const meta = byScript.get(id) ?? { actor: '?', hat: '?' };
    out.push({ ...meta, id: id.slice(0, 8), snippet: code.slice(0, 500) });
  }
  return out;
}, kw);
console.log('命中脚本数:', hits.length);
hits.slice(0, 4).forEach((h) => console.log(`\n[${h.actor}] ${h.hat} ${h.id}\n${h.snippet}`));
await browser.close();