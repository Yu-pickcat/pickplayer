// 看某个作品里 controls_if 的 conditions / statements 键分布
import { readFileSync } from 'node:fs';
import { parseK4 } from '../src/formats/k4';
const p = parseK4(JSON.parse(readFileSync(process.argv[2], 'utf8')));
const name = process.argv[3];
function walk(b, depth, out) {
  if (!b) return;
  if (b.type === 'controls_if' || b.type === 'controls_if_elseif') {
    out.push({ depth, type: b.type, conds: Object.keys(b.inputs).filter((k) => /cond/i.test(k)), stmts: Object.keys(b.statements ?? {}) });
  }
  for (const v of Object.values(b.inputs ?? {})) if (v && v.kind === 'block') walk(v.block, depth + 1, out);
  for (const s of Object.values(b.statements ?? {})) if (s) walk(s, depth + 1, out);
  if (b.next) walk(b.next, depth, out);
}
for (const a of p.actorMap.values()) {
  if (a.name !== name) continue;
  const out = [];
  for (const s of a.scripts ?? []) if (s.body) walk(s.body, 0, out);
  console.log(JSON.stringify(out, null, 1).slice(0, 1500));
}