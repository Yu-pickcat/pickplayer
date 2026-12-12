import { readFileSync } from 'node:fs';
const file = process.argv[2];
const j = JSON.parse(readFileSync(file, 'utf8'));
const ent = (j.compile_result ?? [])[0] ?? {};
const names = Object.keys(ent.procedures ?? {});
console.log('过程数', names.length, names.slice(0, 30).join(', '));
const s = JSON.stringify(j);
console.log('调用块名字出现:', [...s.matchAll(/"procedure_name":"([^"]+)"/g)].map((m) => m[1]).filter(Boolean).slice(0, 20).join(', '));