// 打开有头浏览器让用户扫码登录编程猫社区，登录成功后抓「我的作品」清单
// 登录态保存在项目内的独立 profile，不碰系统 Edge 主配置
import { chromium } from 'playwright-core';
import { writeFile } from 'node:fs/promises';

const profile = 'D:\\High-performance player\\.chrome-profile';
const ctx = await chromium.launchPersistentContext(profile, {
  executablePath: 'C:\\Users\\Administrator\\AppData\\Local\\Google\\Chrome\\Application\\chrome.exe',
  headless: false,
  viewport: { width: 1120, height: 820 },
  ignoreDefaultArgs: ['--no-sandbox'],
  args: ['--disable-blink-features=AutomationControlled'],
});
const page = ctx.pages()[0] ?? (await ctx.newPage());
const apis = [];
page.on('response', async res => {
  const u = res.url();
  if (!/api\.codemao\.cn|api-creation|shequ/.test(u) || !u.includes('/api')) return;
  if (!/work|creation|user/iu.test(u)) return;
  apis.push(`${res.status()} ${u}`);
});

console.log('OPEN 请在窗口内登录编程猫社区（扫码或账号密码），我最多等 5 分钟');
await page.goto('https://shequ.codemao.cn/', { waitUntil: 'domcontentloaded', timeout: 60000 });

let logged = false;
for (let i = 0; i < 60; i++) {
  await page.waitForTimeout(5000);
  try {
    const st = await page.evaluate(() => ({
      url: location.href,
      hasLoginBtn: (document.body.innerText || '').includes('登录/注册'),
      cookies: document.cookie.length,
    }));
    if (!st.hasLoginBtn && st.cookies > 0 && /shequ\.codemao\.cn/.test(st.url)) { logged = true; break; }
    if (/shequ\.codemao\.cn\/my|user|work/.test(st.url) && !st.hasLoginBtn) { logged = true; break; }
  } catch {}
  if (i % 6 === 0) console.log('wait', i * 5, 's');
}
console.log('LOGGED', logged);

if (logged) {
  await page.goto('https://shequ.codemao.cn/my', { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForTimeout(6000);
  await page.mouse.wheel(0, 1500);
  await page.waitForTimeout(3000);
  const data = await page.evaluate(() => {
    const links = [...document.querySelectorAll('a')].map(a => a.href).filter(h => /work|player|creation/i.test(h));
    const text = (document.body.innerText || '').slice(0, 2500);
    return { url: location.href, links: links.slice(0, 60), text };
  });
  await writeFile('works/shequ-my.json', JSON.stringify({ data, apis: apis.slice(0, 40) }, null, 1), 'utf8');
  await page.screenshot({ path: 'dist/shequ-my-logged.png', fullPage: false });
  console.log('SAVED works/shequ-my.json');
  console.log('links', JSON.stringify(data.links.slice(0, 20), null, 1));
  console.log('apis', JSON.stringify(apis.slice(0, 10), null, 1));
  console.log('text', data.text.slice(0, 600).replace(/\n{2,}/g, '\n'));
} else {
  console.log('TIMEOUT 未检测到登录');
}
await ctx.close();
