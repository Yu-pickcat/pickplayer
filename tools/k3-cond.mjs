// 检查 controls_if_no_else 的条件来源，以及 lists_append 等块的 params
import { readFileSync, readdirSync } from 'node:fs';

const files = readdirSync('works').filter((f) => f.startsWith('k3-') && f.endsWith('.json'));
const tgt = ['controls_if_no_else', 'lists_append', 'show_hide_list', 'show_stage_dialog', 'lists_insert_value', 'self_move_specify'];
const shown = new Map();

for (const f of files) {
  let j;
  try { j = JSON.parse(readFileSync(`works/${f}`, 'utf8')); } catch { continue; }
  (function walk(n) {
    if (!n || typeof n !== 'object') return;
    if (Array.isArray(n)) { n.forEach(walk); return; }
    if (tgt.includes(n.type)) {
      const c = shown.get(n.type) ?? 0;
      if (c < 3) {
        shown.set(n.type, c + 1);
        const params = Object.keys(n.params ?? {});
        const conds = Array.isArray(n.conditions) ? n.conditions.length : -1;
        const kids = Array.isArray(n.child_block) ? n.child_block.length : 0;
        const outTypes = kids ? n.child_block.map((k) => `${k.type}#${k.output_type}`).slice(0, 4).join(',') : '';
        console.log(`[${f}] ${n.type} params=${JSON.stringify(params)} conditions=${conds} child=${kids} out=${outTypes}`);
        if (n.type !== 'controls_if_no_else') console.log('   ', JSON.stringify(n).slice(0, 600));
      }
    }
    for (const v of Object.values(n)) walk(v);
  })(j.compile_result ?? []);
}
