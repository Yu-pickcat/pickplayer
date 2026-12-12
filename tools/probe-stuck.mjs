// 看某个样本卡在哪：线程数、每线程当前脚本、报错
import { chromium } from 'playwright-core';
import path from 'node:path';

const file = process.argv[2];
const url = `http://127.0.0.1:8787/?sample=/${file}&auto=1`;
const browser = await chromium.launch({ executablePath: 'C:/Users/Administrator/AppData/Local/Google/Chrome/Application/chrome.exe', headless: true });
const page = await browser.newPage({ viewport: { width: 1000, height: 700 } });
page.on('pageerror', (e) => console.log('PAGEERR', e.message));
page.on('console', (m) => { if (m.type() === 'error') console.log('CONSOLE', m.text().slice(0, 160)); });
await page.goto(url);
await page.waitForTimeout(4000);
const info = await page.evaluate(() => {
  const pp = globalThis.__pp;
  if (!pp) return { ok: false };
  const s = pp.scheduler;
  const threads = (s.threads || []).map((t) => ({
    script: t.script?.id, hat: t.script?.hat, actor: t.actor?.name, wait: typeof t.wakeAt === 'number',
  }));
  return {
    ok: true,
    scene: pp.world.scene?.name ?? pp.world.currentSceneId,
    actors: pp.world.actors?.size,
    keys: Object.keys(s).slice(0, 20),
    threadCount: threads.length,
    threads: threads.slice(0, 40),
  };
});
console.log(JSON.stringify(info, null, 1).slice(0, 4000));
await browser.close();