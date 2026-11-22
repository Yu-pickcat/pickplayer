// 统计 K3 作品里的 opcode / attribute 分布
import { readdirSync, readFileSync } from 'node:fs';

const files = readdirSync('works').filter((f) => f.startsWith('k3-') && f.endsWith('.json'));
const attrs = new Map();
const ops = new Map();
const want = ['get_2', 'lists_append', 'show_hide_list', 'show_stage_dialog', 'lists_insert_value'];

for (const f of files) {
  let j;
  try { j = JSON.parse(readFileSync(`works/${f}`, 'utf8')); } catch { continue; }
  const walk = (n) => {
    if (!n || typeof n !== 'object') return;
    if (Array.isArray(n)) { n.forEach(walk); return; }
    if (typeof n.type === 'string') ops.set(n.type, (ops.get(n.type) ?? 0) + 1);
    if (n.params && typeof n.params === 'object' && n.params.attribute !== undefined) {
      const k = `${n.type}:${n.params.attribute}`;
      attrs.set(k, (attrs.get(k) ?? 0) + 1);
    }
    for (const v of Object.values(n)) walk(v);
  };
  walk(j.compile_result ?? []);
}

console.log('want ops:', want.map((k) => `${k}=${ops.get(k) ?? 0}`).join(' '));
console.log('attribute codes:', [...attrs.entries()].map(([k, v]) => `${k}×${v}`).join('  '));
console.log('top ops:', [...ops.entries()].sort((a, b) => b[1] - a[1]).slice(0, 30).map(([k, v]) => `${k}×${v}`).join(' '));
