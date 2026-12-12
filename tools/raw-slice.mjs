import { readFileSync } from 'node:fs';
const file = process.argv[2];
const needle = process.argv[3];
const raw = readFileSync(file, 'utf8');
const idx = raw.indexOf(needle);
console.log('idx', idx);
if (idx > 0) console.log(raw.slice(Math.max(0, idx - 400), idx + 700));