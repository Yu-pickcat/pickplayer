import { readFileSync } from 'node:fs';
const file = process.argv[2] ?? '.tmp-on2.json';
const on = JSON.parse(readFileSync(file, 'utf8'));
const ids = (process.argv[3] ?? '2bcf5eed,a1a1ef54').split(',');
for (const [k, v] of Object.entries(on)) {
  const lines = v.split('\n').filter((l) => ids.some((id) => l.includes(`setVar("${id}`) || l.includes(`changeVar("${id}`)));
  if (lines.length) console.log('==', k, '|', lines.join(' | ').slice(0, 200));
}