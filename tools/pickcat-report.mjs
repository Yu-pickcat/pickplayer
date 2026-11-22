/** 汇总 PICKCAT 站内验收结果 → dist/PICKCAT-ACCEPTANCE.md */
import fs from 'node:fs';

const rows = [];
for (const t of ['KITTEN4', 'KITTEN3']) {
  const f = `dist/pickcat-audit-${t}.json`;
  if (!fs.existsSync(f)) continue;
  rows.push(...JSON.parse(fs.readFileSync(f, 'utf8')));
}

const ok = rows.filter((r) => r.tier === 'runnable' || r.tier === 'approx');
const byType = (t) => {
  const s = rows.filter((r) => r.type === t);
  return `${t}：${s.filter((r) => r.tier === 'runnable' || r.tier === 'approx').length}/${s.length}`;
};
const lowFps = rows.filter((r) => Number(r.fps) > 0 && Number(r.fps) < 60);
const noFps = rows.filter((r) => r.fps === '-');

const lines = [];
lines.push('# PICKCAT 站内作品验收（PickPlayer）');
lines.push('');
lines.push(`生成时间：${new Date().toLocaleString('zh-CN')}`);
lines.push('');
lines.push('## 怎么跑');
lines.push('');
lines.push('```');
lines.push('node tools/serve.mjs 8787        # 起本地播放服务（含源站/PICKCAT 两个转发口）');
lines.push('http://127.0.0.1:8787/?work=<PICKCAT 作品页 uuid 或整条链接>');
lines.push('```');
lines.push('');
lines.push('入口不登录也能用：源站作品源码接口免登录，PICKCAT 接口只用来把 uuid 换成源站作品 ID。');
lines.push('');
lines.push('## 汇总');
lines.push('');
lines.push(`- 共验收 **${rows.length}** 个 PICKCAT 站内真实作品，成功打开 **${ok.length}** 个（四档：能跑 + 近似）`);
lines.push(`- ${byType('KITTEN4')}`);
lines.push(`- ${byType('KITTEN3')}`);
lines.push(`- 报错作品：${rows.filter((r) => r.tier === '打开失败').length} 个`);
lines.push(`- FPS 低于 60 的：${lowFps.length} 个（${lowFps.map((r) => `${r.name} ${r.fps}`).join('、') || '无'}）`);
lines.push(`- 未取到 FPS 读数的：${noFps.length} 个（${noFps.map((r) => r.name).join('、') || '无'}）`);
lines.push('');
lines.push('| # | 作品 | 平台 | 四档 | 积木 | 脚本 | 编译 | 素材缺失 | FPS | 耗时 |');
lines.push('|---|------|------|------|------|------|------|----------|-----|------|');
rows.forEach((r, i) => {
  lines.push(
    `| ${i + 1} | ${r.name} | ${r.type === 'KITTEN4' ? 'Kitten 4' : 'Kitten 3'} | ${r.tier} | ${r.blocks} | ${r.scripts} | ${r.compiled} | ${r.miss} | ${r.fps} | ${r.sec}s |`
  );
});
lines.push('');
lines.push('## 说明');
lines.push('');
lines.push('- 档位「能跑(runnable)」= 积木全部有实现且无降级；「近似(approx)」= 可跑但存在边界差异（画笔/文字/声音等），需对照官方逐帧差分。');
lines.push('- 素材缺失是远程图片域名取不到，不影响脚本执行；逐个作品的缺失清单在体检面板里。');
lines.push('- PICKCAT 站内没有 KittenN 作品（接口 `type=KITTENN` 返回 0），KN 样本仍取自编程猫官方。');

fs.writeFileSync('dist/PICKCAT-ACCEPTANCE.md', lines.join('\n'));
console.log(lines.slice(0, 22).join('\n'));
console.log(`\n写入 dist/PICKCAT-ACCEPTANCE.md，共 ${rows.length} 行`);
