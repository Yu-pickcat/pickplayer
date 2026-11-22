// K4 4.11 结构分析：统计域块类型、输出类型、参数名
import { readFileSync } from 'node:fs';

const o = JSON.parse(readFileSync(process.argv[2] ?? 'works/official-k4-276188928.json', 'utf8'));
const stat = new Map();
const seenIds = new Set();

function visit(b) {
  if (!b || typeof b !== 'object' || !b.type) return;
  if (b.id && seenIds.has(b.id)) return;
  if (b.id) seenIds.add(b.id);
  const key = b.type;
  const s = stat.get(key) ?? { n: 0, out: new Set(), params: new Set(), hasNext: 0, hasChild: 0, keys: new Set() };
  s.n++;
  s.out.add(b.output_type);
  for (const k of Object.keys(b.params ?? {})) s.params.add(k);
  if (b.next_block) s.hasNext++;
  if (Array.isArray(b.child_block) && b.child_block.length) s.hasChild++;
  for (const k of Object.keys(b)) s.keys.add(k);
  stat.set(key, s);
  for (const v of Object.values(b.params ?? {})) {
    if (v && typeof v === 'object') { visit(v); if (Array.isArray(v)) v.forEach(visit); }
  }
  if (b.next_block) visit(b.next_block);
  if (Array.isArray(b.child_block)) b.child_block.forEach(x => Array.isArray(x) ? x.forEach(visit) : visit(x));
}

for (const ent of o.compile_result ?? []) {
  for (const b of Object.values(ent.compiled_block_map ?? {})) visit(b);
}

const rows = [...stat.entries()].sort((a, b) => b[1].n - a[1].n);
for (const [type, s] of rows) {
  console.log(
    type.padEnd(30),
    'n=' + s.n,
    'out=' + [...s.out].join('/'),
    s.hasNext ? ' next=' + s.hasNext : '',
    s.hasChild ? ' child=' + s.hasChild : '',
    '| params: ' + [...s.params].join(','),
  );
}
console.log('total types', rows.length, 'blocks', [...stat.values()].reduce((a, b) => a + b.n, 0));
