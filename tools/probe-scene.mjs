// 检查场景点击脚本为什么没启动：lastError / builder / code
import { chromium } from 'playwright-core';
const file = process.argv[2];
const browser = await chromium.launch({ executablePath: 'C:/Users/Administrator/AppData/Local/Google/Chrome/Application/chrome.exe', headless: true });
const page = await browser.newPage({ viewport: { width: 1100, height: 760 } });
page.on('pageerror', (e) => console.log('PAGEERR', e.message));
await page.goto(`http://127.0.0.1:8787/?sample=/${file}&auto=1`, { waitUntil: 'load' });
await page.waitForTimeout(4000);
const info = await page.evaluate(() => {
  const pp = globalThis.__pp;
  const s = pp.scheduler;
  const scene = pp.world.project.scenes.find((x) => x.id === pp.world.scene.id);
  const sc = scene.scripts[0];
  return {
    lastError: s.lastError, codes: s.codes?.size ?? -1, builders: s.builders?.size ?? -1,
    scriptId: sc.id, hat: sc.hat, hasBuilder: s.builders?.has(sc.id), hasCode: s.codes?.has(sc.id),
    issues: (s.issues || []).slice(0, 3),
    reports: (s.reports || []).filter((r) => r.scriptId === sc.id).slice(0, 3),
  };
});
console.log(JSON.stringify(info, null, 1).slice(0, 2500));
await browser.close();