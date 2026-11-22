// 登录接管 + K3 作品明文抓取
// 流程：弹出有头 Chrome（不带会触发黄条的参数）→ 用户在窗口里登录编程猫 →
//       脚本自动打开 K3 播放页，把作品本体响应落盘。
// 用法：node tools/login-grab.mjs [workId ...]   不带参默认 KITTEN3 的 6 个
import { chromium } from 'playwright-core';

const DEFAULT_IDS = ['160630131', '160594203', '160511900', '160305728', '160618635', '160619713'];
const ids = process.argv.slice(2).length ? process.argv.slice(2) : DEFAULT_IDS;
const PROFILE = 'D:/High-performance player/.chrome-profile';
const CHROME = 'C:/Users/Administrator/AppData/Local/Google/Chrome/Application/chrome.exe';

const ctx = await chromium.launchPersistentContext(PROFILE, {
  executablePath: CHROME,
  headless: false,
  viewport: null,
  args: ['--start-maximized', '--disable-infobars'],
  ignoreDefaultArgs: [
    '--no-sandbox',
    '--disable-blink-features=AutomationControlled',
    '--enable-automation',
  ],
});

const page = ctx.pages()[0] ?? (await ctx.newPage());
console.log('STEP 打开登录页，请在窗口里登录编程猫账号…');
await page.goto('https://shequ.codemao.cn/login', { waitUntil: 'domcontentloaded', timeout: 60000 }).catch(() => {});

/** 轮询登录态：profile 接口 200 即视为已登录 */
async function loggedIn() {
  try {
    const r = await page.evaluate(async () => {
      const res = await fetch('https://api.codemao.cn/tiger/v3/web/accounts/profile', { credentials: 'include' });
      return res.status;
    });
    return r === 200;
  } catch {
    return false;
  }
}

let ok = false;
for (let i = 0; i < 150; i++) {
  ok = await loggedIn();
  if (ok) break;
  await page.waitForTimeout(2000);
}
if (!ok) {
  console.log('RESULT 未检测到登录（等满 5 分钟）');
  await ctx.close();
  process.exit(1);
}
console.log('STEP 已登录，开始抓作品');
await page.waitForTimeout(1500);

import { writeFile, mkdir } from 'node:fs/promises';
await mkdir('works', { recursive: true });

const out = [];
for (const id of ids) {
  const got = [];
  const onRes = async (res) => {
    try {
      const u = res.url();
      const ct = res.headers()['content-type'] ?? '';
      if (!/codemao|bcm|json|octet/.test(u) && !/json|octet/.test(ct)) return;
      const buf = await res.body();
      if (buf.length < 3000) return;
      const text = buf.toString('utf8');
      if (!/work_type|theatre|matrix|project_name|scenes/.test(text)) return;
      got.push({ u, size: buf.length, text });
    } catch {}
  };
  page.on('response', onRes);

  await page.goto(`https://ide.codemao.cn/we/${id}?type=iframe`, { waitUntil: 'domcontentloaded', timeout: 90000 }).catch(() => {});
  await page.waitForTimeout(14000);
  page.off('response', onRes);

  if (!got.length) {
    console.log(`WORK ${id} 未捕获作品本体`);
    out.push({ id, ok: false });
    continue;
  }
  const best = got.sort((a, b) => b.size - a.size)[0];
  const file = `works/official-k3-${id}.json`;
  await writeFile(file, best.text, 'utf8');
  let keys = '';
  try {
    keys = Object.keys(JSON.parse(best.text)).slice(0, 10).join(',');
  } catch {}
  console.log(`WORK ${id} OK ${(best.size / 1024).toFixed(1)}KB -> ${file} keys=${keys}`);
  out.push({ id, ok: true, file, size: best.size });
}

await page.screenshot({ path: 'dist/k3-login-grab.png' }).catch(() => {});
console.log('RESULT', JSON.stringify(out));
await ctx.close();
