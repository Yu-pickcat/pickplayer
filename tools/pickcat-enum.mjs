// 尝试多种 sort / scope 组合，尽可能多地收集 PICKCAT 的 KITTEN3 / KITTEN4 作品
import { writeFileSync, readFileSync, existsSync } from 'node:fs';

const H = { 'user-agent': 'Mozilla/5.0', accept: 'application/json' };
const sorts = ['recent_top', 'recent', 'hot', 'popular', 'latest', 'recommend', 'new', 'top', 'trending', 'picks'];
const scopes = ['all', 'follow', 'official'];
const collected = new Map();

for (const type of ['KITTEN3', 'KITTEN4']) {
  for (const sort of sorts) {
    for (const scope of scopes) {
      const u = `https://pickcat.dao3.fun/api/v1/work-recommendations?sort=${sort}&scope=${scope}&type=${type}&limit=6`;
      const r = await fetch(u, { headers: H });
      if (r.status !== 200) { console.log(`${type} ${sort}/${scope} -> ${r.status}`); continue; }
      const j = await r.json();
      const items = j.items ?? [];
      console.log(`${type} ${sort}/${scope} -> ${items.length}`);
      for (const it of items) {
        const key = `${it.type}:${it.sourceWorkId}`;
        if (!collected.has(key)) {
          collected.set(key, { type: it.type, sourceWorkId: it.sourceWorkId, name: it.workName, uuid: it.id, preview: it.preview });
        }
      }
    }
  }
}

const out = [...collected.values()];
const prev = existsSync('works/pickcat-all.json') ? JSON.parse(readFileSync('works/pickcat-all.json', 'utf8')) : [];
const merged = new Map(prev.map((w) => [`${w.type}:${w.sourceWorkId}`, w]));
for (const w of out) merged.set(`${w.type}:${w.sourceWorkId}`, w);
const all = [...merged.values()];
writeFileSync('works/pickcat-all.json', JSON.stringify(all, null, 1));
const byType = {};
for (const w of all) byType[w.type] = (byType[w.type] ?? 0) + 1;
console.log('unique total', all.length, JSON.stringify(byType));
