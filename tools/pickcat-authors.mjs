// 雪球扩样：从已有作品拿作者，再拉作者的全部作品
import { readFileSync, writeFileSync } from 'node:fs';

const H = { 'user-agent': 'Mozilla/5.0', accept: 'application/json' };
const base = 'https://pickcat.dao3.fun/api/v1';
const all = JSON.parse(readFileSync('works/pickcat-all.json', 'utf8'));
const known = new Map(all.map((w) => [`${w.type}:${w.sourceWorkId}`, w]));
const authors = new Set();
const added = [];

let limit = 50;
for (; limit >= 6; limit = Math.round(limit * 0.5)) {
  const probe = await fetch(`${base}/users/01a19686-267d-7d44-b46d-58b64b37e4c8/works?limit=${limit}`, { headers: H });
  if (probe.status === 200) { const j = await probe.json(); console.log(`limit=${limit} ok items=${(j.items ?? []).length}`); break; }
  console.log(`limit=${limit} -> ${probe.status}`);
}
const LIM = Math.max(6, limit);

for (const w of all) {
  if (!w.uuid) continue;
  const r = await fetch(`${base}/works/${w.uuid}`, { headers: H });
  if (r.status !== 200) continue;
  const j = await r.json();
  const d = j.item ?? j.data ?? j;
  const aid = d.author?.id;
  if (aid) authors.add(aid);
}
console.log('authors', authors.size);

for (const aid of authors) {
  const r = await fetch(`${base}/users/${aid}/works?limit=${LIM}`, { headers: H });
  if (r.status !== 200) { console.log(`${aid} -> ${r.status}`); continue; }
  const j = await r.json();
  for (const it of j.items ?? []) {
    if (!['KITTEN3', 'KITTEN4'].includes(it.type)) continue;
    const key = `${it.type}:${it.sourceWorkId}`;
    if (known.has(key)) continue;
    const rec = { type: it.type, sourceWorkId: it.sourceWorkId, name: it.workName, uuid: it.id, preview: it.preview };
    known.set(key, rec);
    added.push(rec);
  }
}

writeFileSync('works/pickcat-all.json', JSON.stringify([...known.values()], null, 1));
const byType = {};
for (const w of known.values()) byType[w.type] = (byType[w.type] ?? 0) + 1;
console.log('added', added.length, 'total', known.size, JSON.stringify(byType));
console.log(added.slice(0, 20).map((a) => `${a.type}:${a.sourceWorkId} ${a.name}`).join(' | '));
