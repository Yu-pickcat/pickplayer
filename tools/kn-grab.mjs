// 打开 KN 官方播放页，监听网络响应，落盘作品明文 JSON
import { writeFileSync, existsSync } from 'node:fs';
import { chromium } from 'playwright-core';

const ids = process.argv.slice(2);
if (!ids.length) { console.error('usage: node tools/kn-grab.mjs <id...>'); process.exit(1); }

const browser = await chromium.launch({
  executablePath: 'C:/Users/Administrator/AppData/Local/Google/Chrome/Application/chrome.exe',
  headless: true,
  ignoreDefaultArgs: ['--no-sandbox', '--disable-blink-features=AutomationControlled'],
});

for (const id of ids) {
  const out = `works/kn-${id}.json`;
  if (existsSync(out)) { console.log(`SKIP ${id} 已有`); continue; }
  const page = await browser.newPage();
  let saved = null;
  page.on('response', async (res) => {
    if (saved) return;
    const ct = res.headers()['content-type'] ?? '';
    if (!/json/.test(ct)) return;
    try {
      const t = await res.text();
      if (t.length < 20000) return;
      if (!/actorsDict|nekoBlockJsonList|"actors"/.test(t)) return;
      let j = null;
      try { j = JSON.parse(t); } catch { return; }
      saved = { url: res.url(), text: t, keys: Object.keys(j) };
    } catch {}
  });
  try {
    await page.goto(`https://kn.codemao.cn/player?type=2&workId=${id}`, { waitUntil: 'networkidle', timeout: 60000 });
  } catch {}
  await page.waitForTimeout(6000);
  if (saved) {
    writeFileSync(out, saved.text);
    console.log(`OK ${id} ${Math.round(saved.text.length / 1024)}KB ${saved.url.slice(0, 80)} keys=${saved.keys.slice(0, 8).join(',')}`);
  } else {
    console.log(`FAIL ${id} 未捕获作品 JSON`);
  }
  await page.close();
}
await browser.close();
