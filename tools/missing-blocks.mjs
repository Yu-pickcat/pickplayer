// 统计作品用到的积木类型与编译器已支持类型的差集（不改引擎，纯静态对比）
import { readFileSync } from 'node:fs';

const compileSrc = readFileSync('src/core/compile.ts', 'utf8');
const supported = new Set([...compileSrc.matchAll(/case '([A-Za-z0-9_]+)'/g)].map(m => m[1]));

for (const file of process.argv.slice(2)) {
  const json = JSON.parse(readFileSync(file, 'utf8'));
  const used = new Map();
  const seen = new Set();
  const walk = v => {
    if (!v || typeof v !== 'object') return;
    if (Array.isArray(v)) { v.forEach(walk); return; }
    const t = v.type;
    if (typeof t === 'string' && v.id !== undefined) used.set(t, (used.get(t) ?? 0) + 1);
    for (const k of Object.keys(v)) if (k !== 'parent') walk(v[k]);
    void seen;
  };
  walk(json);
  const missing = [...used.entries()].filter(([t]) => !supported.has(t)).sort((a, b) => b[1] - a[1]);
  console.log(`=== ${file}  类型 ${used.size}  缺失 ${missing.length}`);
  console.log(missing.map(([t, n]) => `${t}(${n})`).join('  '));
}
