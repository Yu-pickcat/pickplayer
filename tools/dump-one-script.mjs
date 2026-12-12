/** 打印指定脚本（按 compiled_block_map 的顶层 id 前缀）完整积木树 */
import { readFileSync } from 'node:fs';

const file = process.argv[2] ?? 'works/k4-234387891.json';
const want = process.argv[3] ?? 'XXKm8vM';
const root = JSON.parse(readFileSync(file, 'utf8'));

function dump(b, indent = '') {
  if (!b || typeof b !== 'object') return;
  if (Array.isArray(b)) { b.forEach((x) => dump(x, indent)); return; }
  const params = b.params ?? {};
  const scalars = Object.entries(params)
    .filter(([, v]) => typeof v !== 'object' || v === null)
    .map(([k, v]) => `${k}=${JSON.stringify(v)}`)
    .join(' ');
  console.log(`${indent}${b.type} ${scalars}`);
  for (const [k, v] of Object.entries(params)) {
    if (v && typeof v === 'object') { console.log(`${indent}  <${k}>`); dump(v, indent + '    '); }
  }
  if (b.child_block?.length) { console.log(`${indent}  <body>`); dump(b.child_block, indent + '    '); }
  if (b.conditions?.length) { console.log(`${indent}  <conditions>`); dump(b.conditions, indent + '    '); }
  if (b.next_block) { console.log(`${indent}  <next>`); dump(b.next_block, indent + '    '); }
}

for (const e of root.compile_result ?? []) {
  for (const [bid, b] of Object.entries(e.compiled_block_map ?? {})) {
    if (!bid.startsWith(want) || !b) continue;
    console.log('=== script', bid, 'owner', e.id);
    dump(b);
  }
}