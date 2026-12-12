import { readFileSync } from 'node:fs';
const file = process.argv[2] ?? '.tmp-on2.json';
const prefix = process.argv[3] ?? '碰撞判断';
const on = JSON.parse(readFileSync(file, 'utf8'));
for (const [k, v] of Object.entries(on)) {
  if (!k.startsWith(prefix)) continue;
  console.log('==', k, v.length);
  const lines = v.split('\n').filter((l) => /setX|setY|moveTo|setScale|setVar\("(2bcf|a1a1)/.test(l));
  console.log(lines.slice(0, 10).join('\n'));
}