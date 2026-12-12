import { readFileSync } from 'node:fs';
const file = process.argv[2] ?? 'works/k4-234387891.json';
const ids = (process.argv[3] ?? '').split(',').filter(Boolean);
const root = JSON.parse(readFileSync(file, 'utf8'));

const hits = [];
function walk(node, path) {
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node)) { node.forEach((x, i) => walk(x, path + '[' + i + ']')); return; }
  if (node.type) {
    const s = JSON.stringify(node.params ?? {});
    for (const id of ids) {
      if (s.includes(id)) hits.push({ type: node.type, id: node.id, path });
    }
  }
  for (const [k, v] of Object.entries(node)) if (v && typeof v === 'object') walk(v, path + '.' + k);
}
walk(root, '');

const count = {};
for (const h of hits) count[h.type] = (count[h.type] ?? 0) + 1;
console.log('命中积木', hits.length, count);
for (const h of hits.slice(0, 6)) console.log(h.type, h.id, h.path.slice(0, 90));