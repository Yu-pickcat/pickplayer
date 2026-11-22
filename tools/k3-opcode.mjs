// 打印 K3 作品里指定 opcode 的原始域块节点，用于补编译映射
import { readFileSync } from 'node:fs';
const [file, ...want] = process.argv.slice(2);
const j = JSON.parse(readFileSync(file, 'utf8'));
const seen = new Set();
function walk(node, path) {
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node)) { node.forEach((n, i) => walk(n, `${path}[${i}]`)); return; }
  const t = node.type;
  if (typeof t === 'string' && want.includes(t) && !seen.has(t)) {
    seen.add(t);
    console.log(`### ${t} @ ${path}`);
    console.log(JSON.stringify(node).slice(0, 1200));
    console.log('');
  }
  for (const [k, v] of Object.entries(node)) walk(v, `${path}.${k}`);
}
const cr = j.compile_result || [];
cr.forEach((e, i) => {
  const m = e.compiled_block_map || {};
  const n = Object.keys(m).length;
  console.log(`entity#${i} ${e.id} blocks=${n} procedures=${Object.keys(e.procedures || {}).length}`);
  walk(m, `cr[${i}]`);
});
console.log('found:', [...seen].join(','));
