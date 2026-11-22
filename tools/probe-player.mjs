// 探针：列出播放页加载的资源，并 hook atob/JSON.parse 统计解码行为
import { writeFile, mkdir } from 'node:fs/promises';
import { chromium } from 'playwright-core';

const url = process.argv[2];
await mkdir('reference', { recursive: true });

const browser = await chromium.launch({
  executablePath: 'C:/Users/Administrator/AppData/Local/Google/Chrome/Application/chrome.exe',
  headless: true,
  ignoreDefaultArgs: ['--no-sandbox', '--disable-blink-features=AutomationControlled'],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
const bodies = [];
page.on('response', async res => {
  try {
    const u = res.url();
    const ct = res.headers()['content-type'] || '';
    if (!/javascript|json|octet|text\/plain/.test(ct)) return;
    const buf = await res.body();
    if (buf.length < 8) return;
    bodies.push({ url: u, ct, size: buf.length, body: null });
    if (/javascript/.test(ct) && buf.length > 200000) {
      const name = `reference/player-${u.split('/').pop().split('?')[0]}`;
      await writeFile(name, buf);
      bodies[bodies.length - 1].saved = name;
    }
  } catch {}
});
await page.addInitScript(() => {
  window.__stats = { parse: 0, atob: 0, inflateHits: 0, samples: [] };
  const p = JSON.parse;
  JSON.parse = function (t, r) {
    const v = p.call(JSON, t, r);
    window.__stats.parse++;
    try {
      if (v && typeof v === 'object' && !Array.isArray(v)) {
        const keys = Object.keys(v);
        if (window.__stats.samples.length < 12) window.__stats.samples.push(keys.slice(0, 10));
        if (v.actors || v.scenes || v.projectName) window.__stats.got = (window.__stats.got || 0) + 1;
      }
    } catch {}
    return v;
  };
  const a = window.atob;
  window.atob = function (s) {
    window.__stats.atob++;
    const r = a.call(window, s);
    try {
      if (r.startsWith('{') && window.__stats.samples.length < 12) window.__stats.samples.push(['ATOB-JSON', r.slice(0, 60)]);
    } catch {}
    return r;
  };
});
const errs = [];
page.on('pageerror', e => errs.push(String(e?.message || e).slice(0, 120)));
await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 90000 });
await page.waitForTimeout(12000);
const stats = await page.evaluate(() => window.__stats);
console.log('stats', JSON.stringify(stats).slice(0, 700));
const res = await page.evaluate(() => performance.getEntriesByType('resource').map(e => e.name).filter(n => /\.js|api|work|project/.test(n)).slice(0, 40));
console.log('resources', JSON.stringify(res, null, 1));
console.log('bodies', JSON.stringify(bodies.map(b => ({ url: b.url.slice(0, 110), ct: b.ct, size: b.size, saved: b.saved })), null, 1).slice(0, 1800));
console.log('errs', errs.slice(0, 4));
await browser.close();


