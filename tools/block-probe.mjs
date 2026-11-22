// 从指定 K4 作品里打印某类积木的类型清单与一块样本结构
import { readFileSync } from 'node:fs';

const file = process.argv[2];
const kw = process.argv[3] ?? 'video';
const d = JSON.parse(readFileSync(file, 'utf8'));
const types = new Map();
const samples = new Map();

function walk(node) {
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node)) { node.forEach(walk); return; }
  if (typeof node.type === 'string') {
    types.set(node.type, (types.get(node.type) ?? 0) + 1);
    if (!samples.has(node.type) && node.type.toLowerCase().includes(kw.toLowerCase())) {
      samples.set(node.type, {
        type: node.type,
        fields: node.fields,
        params: node.params,
        inputs: Object.fromEntries(Object.entries(node.inputs ?? {}).map(([k, v]) => [k, v?.type ?? v])),
      });
    }
  }
  for (const v of Object.values(node)) walk(v);
}

walk(d.compile_result);
const hit = [...types.entries()].filter(([t]) => t.toLowerCase().includes(kw.toLowerCase()));
console.log('matched types:', JSON.stringify(hit));
console.log('samples:', JSON.stringify([...samples.values()], null, 1).slice(0, 1200));
