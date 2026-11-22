// 在 KN 播放页上下文里请求作品详情接口，查看其返回结构
import { chromium } from 'playwright-core';

const id = process.argv[2] ?? '333122270';
const browser = await chromium.launch({
  executablePath: 'C:/Users/Administrator/AppData/Local/Google/Chrome/Application/chrome.exe',
  headless: true,
  ignoreDefaultArgs: ['--no-sandbox', '--disable-blink-features=AutomationControlled'],
});
const page = await browser.newPage();
await page.goto(`https://kn.codemao.cn/player?type=2&workId=${id}`, { waitUntil: 'domcontentloaded', timeout: 90000 });
await page.waitForTimeout(3000);
const out = await page.evaluate(async (wid) => {
  const r = await fetch(`https://api-creation.codemao.cn/neko/community/player/published-work-detail/${wid}`);
  const t = await r.text();
  return { status: r.status, len: t.length, head: t.slice(0, 700) };
}, id);
console.log(JSON.stringify(out, null, 1));
await browser.close();


