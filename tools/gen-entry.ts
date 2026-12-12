import { readFileSync, writeFileSync } from 'node:fs';
import { parseK4 } from '../src/formats/k4';
import { Compiler } from '../src/core/compile';

const file = process.argv[2] ?? 'works/k4-234387891.json';
const who = process.argv[3] ?? '点击开始';
const project = parseK4(JSON.parse(readFileSync(file, 'utf8')));

if (who === '*') {
  const out: Record<string, string> = {};
  for (const a of project.actorMap.values()) {
    for (const s of a.scripts) {
      try {
        const r = new Compiler().compile(s) as unknown as { body?: string };
        out[`${a.name}|${s.id}`] = r.body ?? '';
      } catch (e) {
        out[`${a.name}|${s.id}`] = `ERR ${String(e)}`;
      }
    }
  }
  for (const sc of project.scenes) {
    for (const s of sc.scripts ?? []) {
      try {
        const r = new Compiler().compile(s) as unknown as { body?: string };
        out[`[场景]${sc.name}|${s.id}`] = r.body ?? '';
      } catch (e) {
        out[`[场景]${sc.name}|${s.id}`] = `ERR ${String(e)}`;
      }
    }
  }
  writeFileSync(process.argv[4] ?? '.tmp-all.json', JSON.stringify(out));
  console.log('scripts', Object.keys(out).length, 'issues', project.issues.length);
  process.exit(0);
}

for (const a of project.actorMap.values()) {
  if (!a.name.includes(who)) continue;
  console.log(`\n### ${a.name} scripts=${a.scripts.length}`);
  for (const s of a.scripts) {
    try {
      const r = new Compiler().compile(s) as unknown as { body?: string } | string;
      const code = typeof r === 'string' ? r : (r.body ?? '');
      console.log(`-- hat=${s.hat} len=${code.length}`);
      console.log(code.slice(0, 1000));
    } catch (e) {
      console.log(`-- hat=${s.hat} 编译失败: ${String(e)}`);
    }
  }
}