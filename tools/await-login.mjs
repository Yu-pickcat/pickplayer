/**
 * 登录等待 + 端到端验证（需要人手动登录 PICKCAT）
 * 开一个带 PickPlayer 扩展的 Chrome 窗口 → 用户在里面登录 → 检测官方播放器 iframe →
 * 确认已被扩展接管 → 读播放器内部状态并截图。
 * 用法：node tools/await-login.mjs <作品页URL> <最长等待秒>
 */
import { chromium } from 'playwright-core';
import path from 'node:path';

const url = process.argv[2] ?? 'https://pickcat.dao3.fun/works/01a1e472-e59b-7187-86bd-911036810704';
const limit = Number(process.argv[3] ?? 480);
const extDir = path.resolve('ext');

const ctx = await chromium.launchPersistentContext('.chrome-ext-profile', {
  executablePath: 'C:/Users/Administrator/AppData/Local/Google/Chrome/Application/chrome.exe',
  headless: false,
  ignoreDefaultArgs: ['--no-sandbox', '--disable-blink-features=AutomationControlled'],
  viewport: { width: 1360, height: 900 },
  args: [
    `--disable-extensions-except=${extDir}`,
    `--load-extension=${extDir}`,
    '--disable-features=DisableLoadExtensionCommandLineSwitch',
  ],
});

const page = ctx.pages()[0] ?? (await ctx.newPage());
const logs = [];
page.on('console', (m) => {
  const t = m.text();
  if (t.includes('[PickPlayer]') || m.type() === 'error') logs.push(`${m.type()}: ${t.slice(0, 140)}`);
});
await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });

const started = Date.now();
let taken = false;
let dead = false;

while (Date.now() - started < limit * 1000 && !taken && !dead) {
  try {
    await page.waitForTimeout(6000);
    const info = await page.evaluate(() => ({
      needLogin: document.body.innerText.includes('请先登录'),
      iframes: [...document.querySelectorAll('iframe')].map((f) => (f.src || '').slice(0, 100)),
    }));
    const took = info.iframes.find((s) => s.startsWith('chrome-extension://'));
    console.log(
      `[${Math.round((Date.now() - started) / 1000)}s] 需登录=${info.needLogin} iframe=${JSON.stringify(info.iframes)}`
    );
    if (!took) continue;

    await page.waitForTimeout(20000);
    const fh = page.frames().find((fr) => fr.url().startsWith('chrome-extension://'));
    let inner = null;
    if (fh) {
      inner = await fh
        .evaluate(() => ({
          status: document.querySelector('#status')?.textContent ?? '',
          tier: document.querySelector('#audit')?.dataset.tier ?? '',
          audit: (document.querySelector('#audit')?.innerText ?? '').replace(/\s+/g, ' ').slice(0, 260),
          canvas: (() => {
            const c = document.querySelector('#stage');
            return c ? { w: c.width, h: c.height } : null;
          })(),
        }))
        .catch((e) => ({ error: String(e?.message).slice(0, 120) }));
    }
    await page.screenshot({ path: 'dist/ext-pickcat-playing.png', timeout: 20000 }).catch(() => {});
    console.log(JSON.stringify({ ok: true, inner, logs: logs.slice(-12) }, null, 1));
    taken = true;
  } catch (e) {
    console.log('窗口已关闭或页面不可用：', String((e && e.message) || e).slice(0, 120));
    dead = true;
  }
}

if (!taken && !dead) {
  await page.screenshot({ path: 'dist/ext-pickcat-waiting.png', timeout: 20000 }).catch(() => {});
  console.log(JSON.stringify({ ok: false, logs: logs.slice(-12) }, null, 1));
}
await ctx.close().catch(() => {});
