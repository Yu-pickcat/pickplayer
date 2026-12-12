import { readFileSync } from 'node:fs';
const on = JSON.parse(readFileSync('.tmp-on2.json', 'utf8'));
const listId = process.argv[2] ?? '2dc1d2d7';
const re = new RegExp('list(Set|Insert|Add|Append|Replace)[^\\n]*' + listId);
for (const [k, v] of Object.entries(on)) {
  const hits = v.split('\n').filter((l) => re.test(l));
  if (hits.length) { console.log('==', k); console.log(hits.slice(0, 6).join('\n')); }
}