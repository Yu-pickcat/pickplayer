/** 全量编译扫描：不走浏览器，直接对 works/ 下每个作品跑编译器，列出所有编译失败明细。 */
import { build } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const ROOT = path.resolve(import.meta.dirname, '..');
const TMP = path.join(ROOT, '.tmp-scan');
fs.mkdirSync(TMP, { recursive: true });
const out = path.join(TMP, 'scan.cjs');
await build({
  entryPoints: [path.join(ROOT, 'tools/compile-scan-entry.ts')],
  bundle: true,
  format: 'cjs',
  platform: 'node',
  target: 'node18',
  outfile: out,
  logLevel: 'warning',
});
const { scanProject } = await import(pathToFileURL(out).href);

const files = fs.readdirSync(path.join(ROOT, 'works'))
  .filter((f) => /^(kn|k3|k4)-.+\.json$/.test(f))
  .sort();

const blockGap = new Map(); // blockType -> {files:Set, count}
const lines = [];
let okFiles = 0;
let failFiles = 0;
const platforms = { kn: 0, k3: 0, k4: 0 };

for (const f of files) {
  const platform = f.startsWith('kn-') ? 'kn' : f.startsWith('k3-') ? 'k3' : 'k4';
  platforms[platform]++;
  let json;
  try {
    json = JSON.parse(fs.readFileSync(path.join(ROOT, 'works', f), 'utf8'));
  } catch (e) {
    lines.push(`${f} | 解析失败 | ${e.message}`);
    failFiles++;
    continue;
  }
  let r;
  try {
    r = scanProject(json);
  } catch (e) {
    lines.push(`${f} | 装载失败 | ${e.message}`);
    failFiles++;
    continue;
  }
  if (!r.failures.length) {
    okFiles++;
    lines.push(`${f} | OK | 脚本 ${r.scripts} / 过程 ${r.procs} | 全编译`);
    continue;
  }
  failFiles++;
  const uniq = [...new Set(r.failures.map((x) => `${x.blockType} <${x.name}>`))];
  for (const x of r.failures) {
    const key = x.blockType;
    if (!blockGap.has(key)) blockGap.set(key, { files: new Set(), count: 0 });
    const e = blockGap.get(key);
    e.files.add(f);
    e.count++;
  }
  lines.push(`${f} | 失败 ${r.failures.length}/${r.scripts + r.procs} | ${uniq.slice(0, 6).join(' ; ')}${uniq.length > 6 ? ` …共${uniq.length}种` : ''}`);
}

fs.writeFileSync(path.join(ROOT, 'dist', 'compile-scan.txt'), lines.join('\n'), 'utf8');
fs.rmSync(TMP, { recursive: true, force: true });

console.log(`作品 ${files.length}（KN ${platforms.kn} / K3 ${platforms.k3} / K4 ${platforms.k4}）`);
console.log(`全编译 ${okFiles}，有失败 ${failFiles}`);
console.log('\n== 失败积木类型 ==');
for (const [t, v] of [...blockGap.entries()].sort((a, b) => b[1].count - a[1].count)) {
  console.log(`${t} | ${v.count} 处 | ${v.files.size} 个作品 | 例 ${[...v.files][0]}`);
}
