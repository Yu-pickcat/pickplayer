// 打印项目里所有场景脚本的生成代码
import { readFileSync } from 'node:fs';
import { parseK4 } from '../src/formats/k4';
import { Compiler } from '../src/core/compile';
const p = parseK4(JSON.parse(readFileSync(process.argv[2], 'utf8')));
const c = new Compiler(p.procedures, new Set([...p.variables.values()].filter((v) => v.isGlobal).map((v) => v.id)), new Set(p.lists.keys()));
for (const s of p.scenes) {
  for (const sc of s.scripts ?? []) {
    console.log('--- scene', s.name, sc.hat);
    try { console.log(c.compile(sc).body); } catch (e) { console.log('ERR', String(e)); }
  }
}