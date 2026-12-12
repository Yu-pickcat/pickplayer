// 抽奖机：查 scheduler 状态与脚本准备情况
import { chromium } from 'playwright-core';
const browser = await chromium.launch({ executablePath: 'C:/Users/Administrator/AppData/Local/Google/Chrome/Application/chrome.exe', headless: true });
const page = await browser.newPage({ viewport: { width: 1200, height: 820 } });
page.on('pageerror', (e) => console.log('PAGEERR', e.message));
await page.goto('http://127.0.0.1:8787/?sample=/works/k4-248522855.json&auto=1', { waitUntil: 'load' });
await page.waitForFunction(() => !!globalThis.__pp?.world, null, { timeout: 20000 }).catch(() => {});
await page.waitForTimeout(1200);
const s = await page.evaluate(() => {
  const pp = globalThis.__pp;
  const w = pp.world;
  const sc = pp.scheduler;
  const acts = [];
  for (const [id, p] of w.project.actorMap) {
    if (p?.scripts?.length) acts.push({ name: p.name ?? id.slice(0, 8), n: p.scripts.length, hats: p.scripts.map((x) => x.hat) });
  }
  return {
    keys: Object.keys(sc),
    started: sc.started ?? sc.running ?? null,
    threads: sc.threads.length,
    errs: sc.errors ?? sc.lastError ?? null,
    acts,
    sceneScripts: (w.project.scenes ?? []).map((x) => ({ n: (x.scripts ?? []).length, hats: (x.scripts ?? []).map((y) => y.hat) })),
  };
});
console.log(JSON.stringify(s, null, 1));
await browser.close();