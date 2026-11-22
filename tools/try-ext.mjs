/** 实测扩展：持久化上下文才能读 chrome://extensions；再开 PICKCAT 作品页看 iframe 是否被接管 */
import { chromium } from 'playwright-core';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';

const CHROME = 'C:/Users/Administrator/AppData/Local/Google/Chrome/Application/chrome.exe';
const EXT = path.resolve(import.meta.dirname, '..', 'ext');
const profile = path.join(os.tmpdir(), 'pp-ext-profile');
const WORK = process.argv[2] || 'https://pickcat.dao3.fun/works/01a1e472-e59b-7187-86bd-911036810704';

const ctx = await chromium.launchPersistentContext(profile, {
  executablePath: CHROME,
  headless: false,
  viewport: { width: 1280, height: 900 },
  args: [
    `--disable-extensions-except=${EXT}`,
    `--load-extension=${EXT}`,
    '--no-first-run',
    '--no-default-browser-check',
  ],
  ignoreDefaultArgs: [
    '--disable-extensions',
    '--disable-component-extensions-with-background-pages',
    '--disable-default-apps',
    '--no-sandbox',
    '--disable-blink-features=AutomationControlled',
  ],
});

const page = ctx.pages()[0] ?? (await ctx.newPage());
const logs = [];
page.on('console', (m) => {
  const t = m.text();
  if (t.includes('PickPlayer')) logs.push(t);
});

try {
  await page.goto('chrome://extensions/', { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForTimeout(2000);
  const txt = await page.evaluate(() => document.body.innerText.replace(/\n+/g, ' | ').slice(0, 500));
  console.log('[extensions] ' + txt);
  await page.screenshot({ path: 'dist/ext-probe-1.png' });
} catch (e) {
  console.log('[extensions failed]', String(e?.message || e).slice(0, 200));
}

try {
  await page.goto(WORK, { waitUntil: 'load', timeout: 60000 });
  await page.waitForTimeout(15000);
  const info = await page.evaluate(() => ({
    url: location.href,
    frames: Array.from(document.querySelectorAll('iframe')).map((f) => f.src.slice(0, 200)),
    badges: Array.from(document.querySelectorAll('.pp-badge')).map((b) => b.textContent),
    text: document.body.innerText.slice(0, 300).replace(/\n+/g, ' | '),
  }));
  console.log('[work page] ' + JSON.stringify(info, null, 1));
  console.log('[console] ' + JSON.stringify(logs.slice(0, 8)));
  await page.screenshot({ path: 'dist/ext-probe-2.png' });
} catch (e) {
  console.log('[work failed]', String(e?.message || e).slice(0, 200));
}

await ctx.close();
