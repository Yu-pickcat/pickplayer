// 用 Playwright 持久化上下文加载 ext/，按路径推导扩展 ID 后打开播放页
import { chromium } from 'playwright-core';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';

const ext = resolve('ext');
// Chrome 对未打包扩展：sha256(路径) 前 16 字节，每个 nibble 映射到 a..p
const digest = createHash('sha256').update(ext, 'utf8').digest('hex').slice(0, 32);
const id = [...digest].map((c) => String.fromCharCode(97 + parseInt(c, 16))).join('');
console.log('推定扩展 ID', id, '路径', ext);

const ctx = await chromium.launchPersistentContext('C:/Users/Administrator/AppData/Local/Temp/pp-ext-profile2', {
  executablePath: 'C:/Users/Administrator/AppData/Local/Google/Chrome/Application/chrome.exe',
  headless: false,
  args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, '--no-first-run', '--no-default-browser-check'],
  viewport: { width: 1200, height: 820 },
});
const page = await ctx.newPage();
page.on('pageerror', (e) => console.log('PAGEERR', e.message));
page.on('console', (m) => { if (m.type() === 'error') console.log('CONSOLE', m.text().slice(0, 200)); });
const work = process.argv[2] ?? '248522855';
const url = `chrome-extension://${id}/player.html?work=${work}&auto=1`;
await page.goto(url, { waitUntil: 'load' }).catch((e) => console.log('goto', String(e).slice(0, 140)));
await page.waitForTimeout(7000);
const info = await page.evaluate(() => ({ hasIframe: !!document.querySelector('iframe'), text: document.body.innerText.slice(0, 200) }));
console.log(JSON.stringify(info));
const frame = page.frames().find((f) => f !== page.mainFrame());
if (frame) {
  const st = await frame.evaluate(() => {
    const w = globalThis.__pp?.world;
    return { ok: !!w, scene: w?.scene?.name, actors: w?.actors?.size, threads: globalThis.__pp?.scheduler?.threads?.length };
  }).catch((e) => ({ err: String(e).slice(0, 120) }));
  console.log('frame', JSON.stringify(st));
}
await page.screenshot({ path: 'dist/ext-test.png' });
await ctx.close();