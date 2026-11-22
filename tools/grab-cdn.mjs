// 抓 K4 播放页里的作品数据文件（creation.bcmcdn.com 等），落盘为明文
// 用法：node tools/grab-cdn.mjs <playerUrl> <outFile>
import { writeFile, mkdir } from 'node:fs/promises';
import { chromium } from 'playwright-core';

const url = process.argv[2];
const out = process.argv[3] ?? 'works/grab.json';
await mkdir('works', { recursive: true });

const browser = await chromium.launch({
  executablePath: 'C:\\Users\\Administrator\\AppData\\Local\\Google\\Chrome\\Application\\chrome.exe',
  headless: true,
  ignoreDefaultArgs: ['--no-sandbox', '--disable-blink-features=AutomationControlled'],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
const cands = [];
page.on('response', async res => {
  try {
    const u = res.url();
    const ct = res.headers()['content-type'] || '';
    if (!/bcmcdn|creation|work|project|\.json|octet/.test(u) && !/json|octet/.test(ct)) return;
    if (/kn-cdn\.codemao\.cn\/kitten\/|kn\/build/.test(u)) return;
    const buf = await res.body();
    if (buf.length < 2000) return;
    cands.push({ u, ct, size: buf.length });
    const text = buf.toString('utf8');
    const name = u.split('/').pop().split('?')[0];
    await writeFile(`works/raw-${name.replace(/[^A-Za-z0-9._=-]/g, '_')}`, buf);
    console.log('CAP', u.slice(0, 120), ct, buf.length, text.slice(0, 40).replace(/[^\x20-\x7e]/g, '.'));
  } catch {}
});
await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 90000 });
await page.waitForTimeout(15000);
console.log('total', cands.length, 'canvases', await page.evaluate(() => document.querySelectorAll('canvas').length));
// 选最大的候选作为作品文件
if (cands.length) {
  const isWork = c => c.u.includes('creation.bcmcdn.com') && /json/i.test(c.ct) && !c.u.includes('imageView2');
  const pool = cands.filter(isWork).length ? cands.filter(isWork) : cands.filter(c => /json/i.test(c.ct));
  const best = (pool.length ? pool : cands).slice().sort((a, b) => b.size - a.size)[0];
  const { readFile } = await import('node:fs/promises');
  const name = best.u.split('/').pop().split('?')[0].replace(/[^A-Za-z0-9._=-]/g, '_');
  const buf = await readFile(`works/raw-${name}`);
  await writeFile(out, buf);
  console.log('saved', out, (buf.length / 1024).toFixed(1), 'KB from', best.u.slice(0, 100));
}
await browser.close();
