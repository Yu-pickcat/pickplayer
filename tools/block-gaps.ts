/** 统计语料里被降级（editorOnly）的积木类型，找最该补的洞 */
import { readFileSync, readdirSync } from 'node:fs';
import { parseK4 } from '../src/formats/k4';
import { Compiler } from '../src/core/compile';

const dir = 'works';
const files = readdirSync(dir).filter((f) => f.startsWith('k4-')).slice(0, Number(process.argv[2] ?? 40));
const tally = new Map();
const errs = new Map<string, number>();
let scripts = 0, fail = 0;

for (const f of files) {
  let project;
  try { project = parseK4(JSON.parse(readFileSync(`${dir}/${f}`, 'utf8'))); } catch { fail++; continue; }
  const c = new Compiler(project.procedures, new Set(), new Set());
  const all = [];
  for (const a of project.actorMap.values()) all.push(...(a.scripts ?? []));
  for (const sc of project.scenes) all.push(...(sc.scripts ?? []));
  for (const s of all) {
    try {
      const code = c.compile(s).body;
      scripts++;
      for (const m of code.matchAll(/w\.editorOnly\('([^']+)'\)/g)) {
        const k = m[1].split(':')[0];
        tally.set(k, (tally.get(k) ?? 0) + 1);
      }
    } catch (e) { fail++; errs.set(String(e).slice(0, 80), (errs.get(String(e).slice(0, 80)) ?? 0) + 1); if (fail < 4) console.log('ERR', String(e).slice(0,160)); }
  }
}
console.log(`文件 ${files.length} 个，脚本 ${scripts} 条，编译失败 ${fail}`);
console.log([...errs.entries()].map(([k, n]) => `${k} ×${n}`).join('\n'));
console.log([...tally.entries()].sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ×${n}`).join('\n'));




