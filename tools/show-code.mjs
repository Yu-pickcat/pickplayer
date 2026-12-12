/** 打印指定角色每条脚本生成的 JS（定位卡在哪一步） */
import { chromium } from 'playwright-core';

const who = process.argv[2] ?? '点击开始';
const onlyClick = process.argv[3] !== 'all';

const browser = await chromium.launch({
  executablePath: 'C:/Users/Administrator/AppData/Local/Google/Chrome/Application/chrome.exe',
  headless: true,
});
const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
await page.goto('http://127.0.0.1:8787/?work=234387891', { waitUntil: 'load' });
await page.waitForTimeout(11000);

const out = await page.evaluate(([name, clickOnly]) => {
  const s = globalThis.__pp.scheduler;
  const p = globalThis.__pp.world.project;
  const actor = [...p.actorMap.entries()].find(([, a]) => a.name === name);
  if (!actor) return ['no actor'];
  const lines = [];
  for (const sc of actor[1].scripts) {
    const code = s.codes.get(sc.id);
    if (!code) { lines.push(`#${sc.id.slice(0, 8)} ${sc.hat} (解释模式)`); continue; }
    const isClick = /wait_until|mouse_down/.test(code);
    if (clickOnly && !isClick) continue;
    lines.push(`=== ${sc.id.slice(0, 8)} ${sc.hat} ===\n${code}`);
  }
  return lines;
}, [who, onlyClick]);

console.log(out.join('\n\n').slice(0, 4000));
await browser.close();