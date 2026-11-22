/** 全量体检（Node 直跑）：输出每个作品的档位、降级积木明细与次数统计，写入 dist/audit-node.txt */
import { build } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const ROOT = path.resolve(import.meta.dirname, '..');
const TMP = path.join(ROOT, '.tmp-auditnode');
fs.mkdirSync(TMP, { recursive: true });
const out = path.join(TMP, 'a.cjs');
await build({
  entryPoints: [path.join(ROOT, 'tools/audit-node-entry.ts')],
  bundle: true,
  format: 'cjs',
  platform: 'node',
  target: 'node18',
  outfile: out,
  logLevel: 'warning',
});
const { auditOne } = await import(pathToFileURL(out).href);

const only = process.argv.slice(2);
const files = fs
  .readdirSync(path.join(ROOT, 'works'))
  .filter((f) => /^(kn|k3|k4)-.+\.json$/.test(f) && !f.includes('discover'))
  .filter((f) => (only.length ? only.includes(f) : true))
  .sort();

const tiers = { runnable: 0, approx: 0, unverified: 0, unsupported: 0 };
const approxCount = new Map();
const lines = [];
const bad = [];

for (const f of files) {
  let r;
  try {
    r = auditOne(JSON.parse(fs.readFileSync(path.join(ROOT, 'works', f), 'utf8')));
  } catch (e) {
    lines.push(`${f} | LOADFAIL | ${String(e.message).slice(0, 80)}`);
    bad.push(f);
    continue;
  }
  tiers[r.tier] = (tiers[r.tier] || 0) + 1;
  for (const t of r.approx) approxCount.set(t, (approxCount.get(t) || 0) + 1);
  if (r.unknown.length || r.fallback.length) bad.push(f);
  lines.push(
    `${f} | ${r.tier} | ${r.blocks}/${r.scripts}/${r.compiled} | ${r.unknown.join(',') || '-'} | ${r.approx.join(',') || '-'}${r.fallback.length ? ` | 回退${r.fallback.length}` : ''}`,
  );
}

fs.writeFileSync(path.join(ROOT, 'dist', 'audit-node.txt'), lines.join('\n'), 'utf8');
fs.rmSync(TMP, { recursive: true, force: true });

console.log(`作品 ${files.length}`);
console.log(JSON.stringify(tiers));
console.log('异常(未实现/回退/装载失败)：', bad.length, bad.slice(0, 10));
console.log('\n== 降级积木覆盖作品数 ==');
for (const [t, n] of [...approxCount.entries()].sort((a, b) => b[1] - a[1])) console.log(`${t} | ${n}`);
