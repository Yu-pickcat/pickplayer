// 统计 .bcmkn 里出现的所有积木类型（含 next 链、inputs、statements），用于排 P1 覆盖率
import { readFileSync } from 'node:fs';

const file = process.argv[2];
const j = JSON.parse(readFileSync(file, 'utf8'));
const counts = new Map();
const fieldsByType = new Map();

function visit(node) {
  if (!node || typeof node !== 'object' || Array.isArray(node)) return;
  const t = node.type;
  if (typeof t === 'string') {
    counts.set(t, (counts.get(t) ?? 0) + 1);
    const fk = Object.keys(node.fields ?? {}).join(',');
    if (!fieldsByType.has(t)) fieldsByType.set(t, new Set());
    fieldsByType.get(t).add(fk);
  }
  for (const v of Object.values(node.inputs ?? {})) {
    if (v && typeof v === 'object' && v.type) visit(v);
  }
  for (const v of Object.values(node.statements ?? {})) visit(v);
  visit(node.next);
}

for (const dict of ['scenes', 'actors']) {
  for (const owner of Object.values(j[dict]?.[`${dict}Dict`] ?? {})) {
    for (const root of owner.nekoBlockJsonList ?? []) visit(root);
  }
}

const sorted = [...counts.entries()].sort((a, b) => b[1] - a[1]);
for (const [t, n] of sorted) {
  console.log(`${n}\t${t}\tfields:${[...fieldsByType.get(t) ?? []].join('|') || '-'}`);
}
console.log(`TYPES ${sorted.length} BLOCKS ${[...counts.values()].reduce((a, b) => a + b, 0)}`);
