import { readFileSync } from 'node:fs';
const file = process.argv[2] ?? '.tmp-on2.json';
const prefix = process.argv[3] ?? '';
const on = JSON.parse(readFileSync(file, 'utf8'));
for (const [k, v] of Object.entries(on)) {
  if (prefix && !k.includes(prefix)) continue;
  console.log('==', k, v.length);
  console.log(v);
}