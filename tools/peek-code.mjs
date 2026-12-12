/** 直接打印当前场景全部编译代码的前 N 行（观察真实结构） */
import { chromium } from 'playwright-core';
const browser = await chromium.launch({ executablePath: 'C:/Users/Administrator/AppData/Local/Google/Chrome/Application/chrome.exe', headless: true });
const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
await page.goto('http://127.0.0.1:8787/?work=234387891', { waitUntil: 'load' });
await page.waitForTimeout(12000);
const rect = await page.evaluate(() => { const r = document.querySelector('canvas').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
await page.mouse.click(rect.x + rect.w / 2, rect.y + rect.h * 0.89);
await page.waitForTimeout(2500);
const sample = await page.evaluate(() => {
  const s = globalThis.__pp.scheduler;
  const lines = [];
  let i = 0;
  for (const [id, code] of s.codes) {
    if (i++ > 2) break;
    lines.push(`== ${id.slice(0, 8)} ==\n${code.slice(0, 1200)}`);
  }
  const kw = new Set();
  for (const [, code] of s.codes) for (const m of code.matchAll(/w\.([a-zA-Z]+)\(/g)) kw.add(m[1]);
  return { lines: lines.join('\n\n'), calls: [...kw].sort().join(',') };
});
console.log(sample.lines);
console.log('\n调用的 world 方法:', sample.calls);
await browser.close();