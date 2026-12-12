import { chromium } from 'playwright-core';
const browser = await chromium.launch({ executablePath: 'C:/Users/Administrator/AppData/Local/Google/Chrome/Application/chrome.exe', headless: true });
const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
await page.goto('http://127.0.0.1:8787/?work=234387891', { waitUntil: 'load' });
await page.waitForTimeout(10000);
const info = await page.evaluate(() => {
  const w = globalThis.__pp.world;
  const s = globalThis.__pp.scheduler;
  return {
    procs: [...(w.procs?.keys?.() ?? [])].slice(0, 10),
    procNames: [...(w.procs?.values?.() ?? [])].map((p) => p.name).slice(0, 10),
    issues: (s.issues ?? []).slice(0, 10),
    logs: (w.logs ?? []).filter((l) => /missing|缺失|控件/.test(l)).slice(0, 10),
  };
});
console.log(JSON.stringify(info, null, 1).slice(0, 1500));
await browser.close();