/**
 * 端到端验证：加载 PickPlayer 扩展 → 打开 PICKCAT 作品页 →
 * 看 content script 是否接管官方 iframe、播放器是否出画面。
 * 用法：node tools/verify-ext.mjs <扩展目录> <作品页URL> [等待秒] [截图]
 */
import { chromium } from 'playwright-core';
import path from 'node:path';
import fs from 'node:fs';

const extDir = path.resolve(process.argv[2] ?? 'ext');
const url = process.argv[3] ?? 'https://pickcat.dao3.fun/works/01a1e472-e59b-7187-86bd-911036810704';
const wait = Number(process.argv[4] ?? 25);
const shot = process.argv[5] ?? 'dist/ext-pickcat.png';

const profile = `.chrome-ext-profile`;
fs.rmSync(profile, { recursive: true, force: true });

const ctx = await chromium.launchPersistentContext(profile, {
  executablePath: 'C:/Users/Administrator/AppData/Local/Google/Chrome/Application/chrome.exe',
  headless: !process.env.HEADFUL,
  ignoreDefaultArgs: ['--no-sandbox', '--disable-blink-features=AutomationControlled'],
  viewport: { width: 1360, height: 900 },
  args: [
    `--disable-extensions-except=${extDir}`,
    `--load-extension=${extDir}`,
    '--disable-features=DisableLoadExtensionCommandLineSwitch',
  ],
});

// 扩展 ID：从 service worker 或扩展页里读（本扩展没有 background，用 management 兜底）
let id = null;
const sw = ctx.serviceWorkers().map((s) => s.url()).find((u) => u.startsWith('chrome-extension://'));
if (sw) id = sw.split('/')[2];
console.log('扩展 ID：', id ?? '（无 background，稍后从 iframe 地址确认）');

const page = await ctx.newPage();
const logs = [];
page.on('console', (m) => {
  const t = m.text();
  if (t.includes('[PickPlayer]') || m.type() === 'error') logs.push(`${m.type()}: ${t.slice(0, 160)}`);
});
page.on('pageerror', (e) => logs.push(`pageerror: ${String(e?.message).slice(0, 160)}`));

await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForTimeout(6000);

const frames = () =>
  page.evaluate(() =>
    [...document.querySelectorAll('iframe')].map((f) => ({
      src: (f.src || '').slice(0, 120),
      w: f.clientWidth,
      h: f.clientHeight,
    }))
  );

const before = await frames();
console.log('页面 iframe（接管前）：', JSON.stringify(before));
await page.waitForTimeout(wait * 1000);

const after = await frames();
console.log('页面 iframe（接管后）：', JSON.stringify(after));

// 进扩展播放页看它自己的状态
const target = after.find((f) => f.src.startsWith('chrome-extension://'));
let inner = null;
if (target) {
  const fh = page.frames().find((fr) => fr.url().startsWith('chrome-extension://'));
  if (fh) {
    inner = await fh
      .evaluate(() => ({
        status: document.querySelector('#status')?.textContent ?? '',
        tier: document.querySelector('#audit')?.dataset.tier ?? '',
        audit: (document.querySelector('#audit')?.innerText ?? '').slice(0, 200),
        canvas: (() => {
          const c = document.querySelector('#stage');
          return c ? { w: c.width, h: c.height, shown: getComputedStyle(c).display } : null;
        })(),
      }))
      .catch((e) => ({ error: String(e?.message).slice(0, 120) }));
  }
}

await page.screenshot({ path: shot, timeout: 20000 }).catch(() => {});
console.log(JSON.stringify({ inner, logs: logs.slice(-12), shot }, null, 1));
await ctx.close();
