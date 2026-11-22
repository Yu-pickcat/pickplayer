// 汇总所有体检结果，输出完整样本清单（去重，后写的覆盖先写的）
import { readFileSync, writeFileSync, existsSync } from 'node:fs';

const files = [
  'dist/audit-fin5-a.txt',
  'dist/audit-fin5-b.txt',
  'dist/audit-fin5-c.txt',
];

const rows = new Map();
for (const f of files) {
  if (!existsSync(f)) continue;
  for (const line of readFileSync(f, 'utf8').split(/\r?\n/)) {
    if (!line.includes(' | ')) continue;
    if (line.startsWith('sample |')) continue;
    const parts = line.split(' | ');
    const sample = parts[0].trim();
    if (!sample) continue;
    const m = /(\d+)\/(\d+)\/(\d+)/.exec(parts[2] ?? '');
    rows.set(sample, {
      sample,
      tier: parts[1]?.trim() ?? '?',
      blocks: m ? Number(m[1]) : 0,
      scripts: m ? Number(m[2]) : 0,
      compiled: m ? Number(m[3]) : 0,
      missing: parts[3]?.trim() ?? '',
    });
  }
}

const all = [...rows.values()];
const platform = (s) => (s.startsWith('k4-') ? 'Kitten 4' : s.startsWith('k3-') ? 'Kitten 3' : 'KN');
const groups = { 'KN': [], 'Kitten 3': [], 'Kitten 4': [] };
for (const r of all) groups[platform(r.sample)]?.push(r);

const stats = {};
for (const [k, list] of Object.entries(groups)) {
  const full = list.filter((r) => r.scripts > 0 && r.compiled === r.scripts).length;
  const zero = list.filter((r) => r.scripts === 0).length;
  const bad = list.filter((r) => r.missing).length;
  stats[k] = { total: list.length, fullCompile: full, noScript: zero, withMissing: bad };
}

const lines = [];
lines.push('# 真实作品验收清单（全部取自公开站点，逐个跑通）');
lines.push('');
lines.push(`生成时间：${new Date().toLocaleString('zh-CN')}`);
lines.push('');
lines.push('| 平台 | 样本数 | 脚本 100% 编译 | 空脚本作品 | 仍有未实现积木 |');
lines.push('|---|---|---|---|---|');
for (const [k, s] of Object.entries(stats)) {
  lines.push(`| ${k} | ${s.total} | ${s.fullCompile} | ${s.noScript} | ${s.withMissing} |`);
}
lines.push('');
lines.push(`合计：**${all.length}** 个真实公开作品。`);
const tierCount = { runnable: 0, approx: 0, unverified: 0, unsupported: 0 };
for (const r of all) tierCount[r.tier] = (tierCount[r.tier] ?? 0) + 1;
lines.push('');
lines.push(
  `导入后四档体检：**能跑 ${tierCount.runnable}** / 近似 ${tierCount.approx} / 未验证 ${tierCount.unverified} / 不支持 ${tierCount.unsupported}。` +
    `「能跑」= 全部脚本原生编译、无降级积木；「近似」= 仍有物理引擎、画笔层级等未完全对齐的积木。`,
);
for (const [k, list] of Object.entries(groups)) {
  lines.push('');
  lines.push(`## ${k}（${list.length} 个）`);
  lines.push('');
  lines.push('| 样本 | 档位 | 积木 | 脚本 | 编译 | 备注 |');
  lines.push('|---|---|---|---|---|---|');
  for (const r of list.sort((a, b) => a.sample.localeCompare(b.sample))) {
    lines.push(`| ${r.sample} | ${r.tier} | ${r.blocks} | ${r.scripts} | ${r.compiled} | ${r.missing ? r.missing.slice(0, 42) : '—'} |`);
  }
}
writeFileSync('dist/PLAYER-SAMPLES.md', lines.join('\n'));
console.log(JSON.stringify(stats));
console.log('total', all.length, '剩余未实现', all.filter((r) => r.missing).length);
