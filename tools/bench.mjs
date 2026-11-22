/** 基准套件：编译路径 vs 解释路径（同一作品、同一数据），只比双方结果一致的项。
 *  用法：node tools/bench.mjs [maxMs] */

import { build } from 'esbuild';
import { readFile, writeFile, mkdir, rm } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const ROOT = path.resolve(import.meta.dirname, '..');
const TMP = path.join(ROOT, '.tmp-bench');
const maxMs = Number(process.argv[2] ?? 180000);

await mkdir(TMP, { recursive: true });
const out = path.join(TMP, 'bench-entry.cjs');
await build({
  entryPoints: [path.join(ROOT, 'src/bench-entry.ts')],
  bundle: true, format: 'cjs', platform: 'node', target: 'node18', outfile: out, logLevel: 'warning',
});
const { runProject } = await import(pathToFileURL(out).href);

const CASES = [
  { file: 'bench-quicksort-200k.bcmkn', label: '快排 20 万项' },
  { file: 'bench-recursion-fib.bcmkn', label: '递归 fib(24)' },
  { file: 'bench-list-ops.bcmkn', label: '列表 20 万次' },
  { file: 'bench-string-ops.bcmkn', label: '字符串 20 万次' },
];

const results = [];
for (const c of CASES) {
  const file = path.join(ROOT, 'public/samples/bench', c.file);
  const json = JSON.parse(await readFile(file, 'utf8'));

  const comp = runProject(json, { mode: 'compiled', maxMs });
  process.stdout.write(`${c.label}｜编译 ${comp.ms.toFixed(1)}ms ${comp.timedOut ? '(超时)' : ''}\n`);
  const interp = runProject(json, { mode: 'interp', maxMs });
  process.stdout.write(`${c.label}｜解释 ${interp.ms.toFixed(0)}ms ${interp.timedOut ? '(超时)' : ''}\n`);

  const same = comp.fingerprint === interp.fingerprint && !comp.error && !interp.error;
  const ratio = interp.ms / Math.max(comp.ms, 0.001);
  results.push({
    label: c.label, comp: comp.ms, interp: interp.ms, ratio, same,
    compLog: comp.logs.at(-1) ?? '', error: comp.error || interp.error,
  });
  process.stdout.write(`  结果一致：${same ? '是' : '否'}｜加速 ${ratio.toFixed(1)}×｜${comp.logs.at(-1) ?? ''}${comp.error ? '｜错误：' + comp.error : ''}\n`);
}

const ok = results.every((r) => r.same && r.ratio >= 10);
const md = [
  '# 基准报告',
  '',
  `口径：同一作品、同一初值，编译路径（积木树 → JS 生成器）对比解释路径（逐块执行，等价官方逐块 VM 的执行模型）。只统计两边最终状态（日志/列表/变量）完全一致的项。`,
  '',
  '| 基准 | 编译 | 解释 | 加速 | 结果一致 |',
  '|---|---|---|---|---|',
  ...results.map((r) => `| ${r.label} | ${r.comp.toFixed(1)} ms | ${r.interp.toFixed(0)} ms | ${r.ratio.toFixed(1)}× | ${r.same ? '一致' : '不一致'} |`),
  '',
  `结论：${ok ? '全部达到 ≥10×' : '未全部达标'}`,
  '',
  `生成时间：${new Date().toISOString()}`,
].join('\n');

await mkdir(path.join(ROOT, 'dist'), { recursive: true });
await writeFile(path.join(ROOT, 'dist', 'benchmark.md'), md, 'utf8');
await rm(TMP, { recursive: true, force: true });
console.log(`\n报告：${path.join(ROOT, 'dist', 'benchmark.md')}`);
console.log(`达标：${ok ? '是' : '否'}`);
