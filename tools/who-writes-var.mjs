import { readFileSync } from 'node:fs';
const on = JSON.parse(readFileSync('.tmp-on2.json', 'utf8'));
const id = process.argv[2] ?? 'a1a1ef54';
const val = process.argv[3];
for (const [k, v] of Object.entries(on)) {
  const hits = v.split('\n').filter((l) => l.includes(id) && (val ? l.includes(val) : true));
  if (hits.length) { console.log('==', k); console.log(hits.slice(0, 8).join('\n')); }
}