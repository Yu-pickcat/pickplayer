// 探测作品详情页的相关推荐接口（雪球式扩样）
import { readFileSync } from 'node:fs';

const H = { 'user-agent': 'Mozilla/5.0', accept: 'application/json' };
const base = 'https://pickcat.dao3.fun/api/v1';
const all = JSON.parse(readFileSync('works/pickcat-all.json', 'utf8'));
const uuid = all[0]?.uuid;
console.log('probe uuid', uuid, all[0]?.name);

const paths = [
  `/works/${uuid}/related?limit=6`,
  `/works/${uuid}/recommend?limit=6`,
  `/works/${uuid}/similar?limit=6`,
  `/works/${uuid}/recommendations`,
  `/work-recommendations?workId=${uuid}&limit=6`,
  `/work-recommendations?excludeWorkId=${uuid}&limit=6`,
];

for (const p of paths) {
  const r = await fetch(base + p, { headers: H });
  const t = await r.text();
  let brief = t.slice(0, 100).replace(/\n/g, ' ');
  try {
    const j = JSON.parse(t);
    const a = j.items ?? j.data?.items ?? j.data ?? j;
    brief = Array.isArray(a) ? `arr(${a.length}) ${a[0]?.sourceWorkId ?? ''}` : `keys=${Object.keys(j).slice(0, 9).join('|')}`;
  } catch {}
  console.log(`${r.status} ${p} -> ${brief}`);
}
