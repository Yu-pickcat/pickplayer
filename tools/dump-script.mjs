/** 按条件找脚本并打印可读积木树 */
import { readFileSync } from 'node:fs';

const file = process.argv[2] ?? 'works/k4-234387891.json';
const need = (process.argv[3] ?? '').split(',').filter(Boolean); // 必须包含的积木类型或变量 id
const root = JSON.parse(readFileSync(file, 'utf8'));
const groups = root.theatre?.groups ?? {};

function hatOf(entry) {
  const bm = entry.compiled_block_map ?? {};
  return Object.values(bm).find((b) => b && b.type);
}
function typesIn(b, set = new Set()) {
  if (!b || typeof b !== 'object') return set;
  if (Array.isArray(b)) { b.forEach((x) => typesIn(x, set)); return set; }
  if (b.type) set.add(b.type);
  if (typeof b.VAR === 'string') set.add('VAR:' + b.VAR);
  if (b.params) for (const v of Object.values(b.params)) typesIn(v, set);
  if (b.child_block) typesIn(b.child_block, set);
  if (!b.type) for (const v of Object.values(b)) if (v && typeof v === 'object') typesIn(v, set);
  return set;
}
function pv(v) {
  if (v === null || v === undefined) return String(v);
  if (typeof v !== 'object') return JSON.stringify(v);
  if (Array.isArray(v)) return '[' + v.map(pv).join(',') + ']';
  if (v.type) return `${v.type}`;
  return JSON.stringify(v).slice(0, 60);
}
function dump(b, indent = '') {
  if (!b || typeof b !== 'object') return;
  if (Array.isArray(b)) { b.forEach((x) => dump(x, indent)); return; }
  const ps = b.params ? Object.entries(b.params).map(([k, v]) => `${k}=${pv(v)}`).join(' ') : '';
  console.log(`${indent}${b.type ?? '?'} ${ps}`);
  if (b.child_block) dump(b.child_block, indent + '  ');
}

root.compile_result.forEach((entry, i) => {
  const hat = hatOf(entry);
  if (!hat) return;
  const set = typesIn(entry.compiled_block_map);
  if (!need.every((n) => set.has(n))) return;
  const gid = Object.keys(entry.running_group_id ?? {})[0] ?? '';
  const scene = (groups[gid] ?? {});
  console.log(`\n=== 脚本 ${i} hat=${hat.type} group=${gid.slice(0, 8)} scenes=${Object.values(scene).map((s) => String(s).slice(0, 8)).join('/')}`);
  dump(hat);
});