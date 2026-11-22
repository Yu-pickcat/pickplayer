// 打印指定类型的 K4 域块完整结构（裁剪深层嵌套）
import { readFileSync } from 'node:fs';

const o = JSON.parse(readFileSync(process.argv[2] ?? 'works/official-k4-276188928.json', 'utf8'));
const want = (process.argv[3] ?? 'controls_if').split(',');
const found = new Map();

function trim(b, depth = 0) {
  if (!b || typeof b !== 'object' || !b.type) return b;
  const out = {};
  for (const [k, v] of Object.entries(b)) {
    if (k === 'params' || k === 'next_block' || k === 'child_block') continue;
    out[k] = v;
  }
  if (depth > 3) return { ...out, note: '...' };
  if (b.params) {
    out.params = {};
    for (const [k, v] of Object.entries(b.params)) {
      if (v && typeof v === 'object' && v.type) out.params[k] = trim(v, depth + 1);
      else out.params[k] = v;
    }
  }
  if (b.next_block) out.next_block = trim(b.next_block, depth + 1);
  if (Array.isArray(b.child_block) && b.child_block.length) {
    out.child_block = b.child_block.map(x => Array.isArray(x) ? x.map(y => trim(y, depth + 1)) : trim(x, depth + 1));
  }
  return out;
}

function visit(b) {
  if (!b || typeof b !== 'object' || !b.type) return;
  if (want.includes(b.type) && !found.has(b.type)) found.set(b.type, trim(b));
  for (const v of Object.values(b.params ?? {})) if (v && typeof v === 'object' && v.type) visit(v);
  if (b.next_block) visit(b.next_block);
  if (Array.isArray(b.child_block)) b.child_block.forEach(x => Array.isArray(x) ? x.forEach(visit) : visit(x));
}

for (const ent of o.compile_result ?? []) {
  for (const b of Object.values(ent.compiled_block_map ?? {})) visit(b);
  if (found.size >= want.length) break;
}
for (const t of want) console.log('===' + t + '\n' + JSON.stringify(found.get(t), null, 1).slice(0, 3000));
