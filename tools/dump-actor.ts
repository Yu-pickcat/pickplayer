// 编译指定角色的全部脚本并打印代码
import { readFileSync } from 'node:fs';
import { parseK4 } from '../src/formats/k4';
import { Compiler } from '../src/core/compile';
const p = parseK4(JSON.parse(readFileSync(process.argv[2], 'utf8')));
const name = process.argv[3];
const c = new Compiler(p.procedures, new Set([...p.variables.values()].filter((v) => v.isGlobal).map((v) => v.id)), new Set(p.lists.keys()));
for (const a of p.actorMap.values()) {
  if (a.name !== name) continue;
  for (const s of a.scripts ?? []) {
    console.log('---', s.hat);
    try { console.log(c.compile(s).body); } catch (e) { console.log('ERR', String(e)); }
  }
}