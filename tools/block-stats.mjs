// 统计作品里出现的积木类型与嵌套结构，指导编译器实现优先级
import { readFileSync } from 'node:fs';

const j = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const counts = new Map();
const hats = new Map();
const parents = new Map();

function walk(node, parentType, depth = 0) {
  if (!node || typeof node !== 'object' || depth > 100) return;
  const type = node.type;
  if (type) {
    counts.set(type, (counts.get(type) ?? 0) + 1);
    if (parentType) {
      const k = `${parentType} -> ${type}`;
      parents.set(k, (parents.get(k) ?? 0) + 1);
    }
  }
  for (const v of Object.values(node.inputs ?? {})) walk(v, type, depth + 1);
  for (const v of Object.values(node.statements ?? {})) walk(v, type, depth + 1);
  walk(node.next, parentType, depth + 1);
}

for (const dict of ['scenes', 'actors']) {
  for (const owner of Object.values(j[dict]?.[dict + 'Dict'] ?? {})) {
    for (const root of owner.nekoBlockJsonList ?? []) {
      hats.set(root.type, (hats.get(root.type) ?? 0) + 1);
      for (const v of Object.values(root.statements ?? {})) walk(v, root.type);
      for (const v of Object.values(root.inputs ?? {})) walk(v, root.type);
    }
  }
}

const sorted = [...counts].sort((a, b) => b[1] - a[1]);
console.log('TOTAL TYPES', sorted.length, 'TOTAL BLOCKS', [...counts.values()].reduce((a, b) => a + b, 0));
console.log('\nHATS');
for (const [k, v] of [...hats].sort((a, b) => b[1] - a[1])) console.log(`  ${v}\t${k}`);
console.log('\nBLOCKS');
for (const [k, v] of sorted) console.log(`  ${v}\t${k}`);
