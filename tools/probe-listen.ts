// 打印某个作品里 self_listen / broadcast 脚本的 hatInputs 与字段名
import { readFileSync } from 'node:fs';
import { parseK4 } from '../src/formats/k4';
const p = parseK4(JSON.parse(readFileSync(process.argv[2], 'utf8')));
for (const a of p.actorMap.values()) {
  for (const s of a.scripts ?? []) {
    if (String(s.hat).includes('listen') || String(s.hat).includes('broadcast')) {
      console.log(a.name, s.hat, JSON.stringify(s.hatInputs), s.raw ? JSON.stringify(s.raw.fields) : '');
    }
  }
}
for (const sc of p.scenes) for (const s of sc.scripts ?? []) {
  if (String(s.hat).includes('listen')) console.log('scene', sc.name, s.hat, JSON.stringify(s.hatInputs));
}