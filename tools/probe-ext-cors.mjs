/** 探针：加载最小 MV3 扩展，测扩展后台 fetch 源站作品接口是否被 Origin 检查挡掉 */
import { chromium } from 'playwright-core';
import path from 'node:path';

const ext = path.resolve('ext-probe');
const ctx = await chromium.launchPersistentContext('.chrome-ext-profile', {
  executablePath: 'C:/Users/Administrator/AppData/Local/Google/Chrome/Application/chrome.exe',
  headless: true,
  ignoreDefaultArgs: ['--no-sandbox', '--disable-blink-features=AutomationControlled'],
  args: [
    `--disable-extensions-except=${ext}`,
    `--load-extension=${ext}`,
    '--disable-features=DisableLoadExtensionCommandLineSwitch',
  ],
});

let id = null;
for (let i = 0; i < 40 && !id; i++) {
  const sw = ctx.serviceWorkers();
  const m = sw.map((s) => s.url()).find((u) => u.startsWith('chrome-extension://'));
  if (m) id = m.split('/')[2];
  else await ctx.waitForEvent('serviceworker', { timeout: 1000 }).catch(() => {});
}
if (!id) {
  // 兜底：扩展页里列出扩展 id
  const p0 = await ctx.newPage();
  id = await p0.evaluate(async () => {
    try {
      const info = await new Promise((r) => chrome.management.getAll(r));
      return (info.find((e) => e.name === 'pp-cors-probe') || {}).id ?? null;
    } catch { return null; }
  }).catch(() => null);
  await p0.close();
}
console.log('ext id:', id);
if (!id) {
  await ctx.close();
  process.exit(1);
}

const p = await ctx.newPage();
await p.goto(`chrome-extension://${id}/popup.html`);
await p.waitForFunction(() => document.title.startsWith('PROBE:') || document.getElementById('o').textContent !== 'loading', null, { timeout: 30000 }).catch(() => {});
console.log(await p.evaluate(() => document.getElementById('o').textContent));
await ctx.close();
