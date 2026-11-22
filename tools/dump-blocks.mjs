// 打印积木树（含 fields/inputs），用于确认官方字段取值
import { readFileSync } from 'node:fs';
const j = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const lines = [];

function walk(node, depth) {
  if (!node || typeof node !== 'object' || depth > 60) return;
  const pad = '  '.repeat(depth);
  const bits = [];
  if (node.type) bits.push(node.type);
  if (node.fields && Object.keys(node.fields).length) bits.push('F=' + JSON.stringify(node.fields));
  if (node.is_shadow) bits.push('[shadow]');
  lines.push(pad + bits.join(' '));
  for (const [k, v] of Object.entries(node.inputs ?? {})) {
    lines.push(pad + ' in:' + k);
    if (v && typeof v === 'object' && v.type) walk(v, depth + 2);
    else lines.push(pad + '   lit=' + JSON.stringify(v));
  }
  for (const [k, v] of Object.entries(node.statements ?? {})) {
    lines.push(pad + ' do:' + k);
    walk(v, depth + 2);
  }
  walk(node.next, depth);
}

for (const dict of ['scenes', 'actors']) {
  for (const [id, owner] of Object.entries(j[dict]?.[dict + 'Dict'] ?? {})) {
    for (const root of owner.nekoBlockJsonList ?? []) {
      lines.push(`--- ${dict}:${owner.name ?? id}`);
      walk(root, 0);
    }
  }
}
console.log(lines.slice(0, Number(process.argv[3] ?? 400)).join('\n'));
