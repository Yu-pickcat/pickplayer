/** 打印包含 keyDown 的脚本片段（看按键名取到什么） */
import { chromium } from 'playwright-core';
const browser = await chromium.launch({ executablePath: 'C:/Users/Administrator/AppData/Local/Google/Chrome/Application/chrome.exe', headless: true });
const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
await page.goto('http://127.0.0.1:8787/?work=234387891', { waitUntil: 'load' });
await page.waitForTimeout(12000);
const rect = await page.evaluate(() => { const r = document.querySelector('canvas').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
await page.mouse.click(rect.x + rect.w / 2, rect.y + rect.h * 0.89);
await page.waitForTimeout(2500);
const out = await page.evaluate(() => {
  const s = globalThis.__pp.scheduler;
  const res = [];
  for (const [id, code] of s.codes) {
    if (!code.includes('keyDown')) continue;
    const lines = code.split('\n').filter((l) => l.includes('keyDown') || l.includes('setVar') || l.includes('__v['));
    res.push(`== ${id.slice(0, 8)} ==\n${lines.slice(0, 8).join('\n')}`);
    if (res.length >= 4) break;
  }
  return res.join('\n\n');
});
console.log(out || '没有 keyDown 代码');
await browser.close();