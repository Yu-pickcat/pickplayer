// 全量 opcode 盘点：把 works/ 下所有作品用到的积木类型抽出来，和 compile.ts 支持的 case 对比，列出缺口。
import fs from 'node:fs';
import path from 'node:path';

const WORK_DIR = 'works';
const COMPILE = 'src/core/compile.ts';

function walk(node, cb) {
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node)) {
    for (const it of node) walk(it, cb);
    return;
  }
  cb(node);
  for (const k of Object.keys(node)) walk(node[k], cb);
}

// 一个「积木」对象的判定：有 type 字符串，且带积木结构字段之一
function isBlock(o) {
  if (typeof o.type !== 'string' || !o.type) return false;
  return 'fields' in o || 'inputs' in o || 'statements' in o || 'mutation' in o || 'next' in o;
}

// compile.ts 已实现的类型
const src = fs.readFileSync(COMPILE, 'utf8');
const supported = new Set();
for (const m of src.matchAll(/case\s+'([a-zA-Z0-9_]+)'/g)) supported.add(m[1]);

const files = fs.readdirSync(WORK_DIR).filter((f) => /^(kn|k3|k4)-.+\.json$/.test(f));
const table = new Map(); // type -> { files:Set, counts }
const byPlatform = { kn: 0, k3: 0, k4: 0 };
const failed = [];

for (const f of files) {
  const platform = f.startsWith('kn-') ? 'kn' : f.startsWith('k3-') ? 'k3' : 'k4';
  let json;
  try {
    json = JSON.parse(fs.readFileSync(path.join(WORK_DIR, f), 'utf8'));
  } catch (e) {
    failed.push(`${f}: ${e.message}`);
    continue;
  }
  byPlatform[platform]++;
  const seen = new Set();
  walk(json, (o) => {
    if (!isBlock(o)) return;
    seen.add(o.type);
  });
  for (const t of seen) {
    if (!table.has(t)) table.set(t, { files: new Set(), counts: 0 });
    const e = table.get(t);
    e.files.add(f);
    e.counts++;
  }
}

const missing = [...table.entries()].filter(([t]) => !supported.has(t)).sort((a, b) => b[1].files.size - a[1].files.size);

console.log(`扫作品 ${files.length} 个：KN ${byPlatform.kn} / K3 ${byPlatform.k3} / K4 ${byPlatform.k4}；解析失败 ${failed.length}`);
console.log(`出现的积木类型 ${table.size} 种；compile.ts 已支持 ${supported.size} 种`);
console.log(`\n== 缺口 ${missing.length} 种 ==`);
for (const [t, info] of missing) {
  const sample = [...info.files][0];
  console.log(`${t}  出现在 ${info.files.size} 个作品  例：${sample}`);
}
fs.writeFileSync('dist/opcode-report.txt', [
  `作品 ${files.length}（KN ${byPlatform.kn} / K3 ${byPlatform.k3} / K4 ${byPlatform.k4}）`,
  `类型 ${table.size}，已支持 ${supported.size}，缺口 ${missing.length}`,
  '',
  ...missing.map(([t, i]) => `${t} | ${i.files.size} | ${[...i.files][0]}`),
  '',
  '== 全部类型 ==',
  ...[...table.entries()].sort((a, b) => b[1].files.size - a[1].files.size).map(([t, i]) => `${supported.has(t) ? 'OK ' : 'MISS'} ${t} | ${i.files.size}`),
].join('\n'), 'utf8');
