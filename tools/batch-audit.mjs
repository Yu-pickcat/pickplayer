// 批量体检：多个 sample 逐个开页面 → 读四档 + 积木/脚本/编译 → 截图，末尾输出汇总表
import { chromium } from 'playwright-core';

const args = process.argv.slice(2);
if (!args.length) { console.error('usage: node tools/batch-audit.mjs <sample1> <sample2> ...'); process.exit(1); }

const browser = await chromium.launch({
  executablePath: 'C:/Users/Administrator/AppData/Local/Google/Chrome/Application/chrome.exe',
  headless: true,
  ignoreDefaultArgs: ['--no-sandbox', '--disable-blink-features=AutomationControlled'],
});
const rows = [];
for (const sample of args) {
  const name = sample.split('/').pop().replace('.json', '');
  const page = await browser.newPage({ viewport: { width: 1360, height: 860 } });
  const errs = [];
  page.on('pageerror', (e) => errs.push(String(e?.message || e).slice(0, 120)));
  try {
    await page.goto(`http://127.0.0.1:4173/?sample=/works/${sample}`, { waitUntil: 'load', timeout: 90000 });
    await page.waitForFunction(() => {
      const a = document.querySelector('#audit');
      return a && a.hidden === false;
    }, null, { timeout: 45000 });
    const info = await page.evaluate(() => {
      const a = document.querySelector('#audit');
      return { tier: a?.dataset.tier ?? '?', text: a?.innerText ?? '' };
    });
    const m = /积木 (\d+) · 脚本 (\d+) · 编译 (\d+)/.exec(info.text);
    const blocks = m ? m[1] : '-';
    const scripts = m ? m[2] : '-';
    const compiled = m ? m[3] : '-';
    const missing = /未实现积木\n([^\n]+)/.exec(info.text)?.[1] ?? '';
    rows.push({ name, tier: info.tier, blocks, scripts, compiled, missing, errs: errs.slice(0, 1) });
    // 素材是远程图片，加载慢的作品需要多等一会儿，否则截图会停在「正在加载素材…」
    // 全量批量时可用 SHOT_WAIT=1 缩短等待（判定来自 #audit 面板，不依赖截图）
    // 超大作品（40MB+）截图会超时，截图失败不能污染判定结果
    try {
      await page.waitForTimeout(Number(process.env.SHOT_WAIT ?? 5200));
      await page.screenshot({ path: `dist/audit-${name}.png`, timeout: 15000 });
    } catch (shotErr) {
      rows[rows.length - 1].shot = `截图失败：${String(shotErr.message).slice(0, 40)}`;
    }
  } catch (e) {
    rows.push({ name, tier: 'ERR', blocks: '-', scripts: '-', compiled: '-', missing: String(e.message).slice(0, 80), errs: errs.slice(0, 1) });
  }
  await page.close();
}
console.log('sample | tier | 积木/脚本/编译 | 未实现');
for (const r of rows) {
  console.log(`${r.name} | ${r.tier} | ${r.blocks}/${r.scripts}/${r.compiled} | ${r.missing.slice(0, 90)}`);
}
await browser.close();
