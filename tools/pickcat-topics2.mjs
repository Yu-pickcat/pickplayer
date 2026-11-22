// 探测 topics 列表分页
const H = { 'user-agent': 'Mozilla/5.0', accept: 'application/json' };
const base = 'https://pickcat.dao3.fun/api/v1';

const paths = [
  '/topics?limit=50&page=2',
  '/topics?limit=50&offset=50',
  '/topics?limit=50&cursor=50',
  '/topics?limit=50&before=',
  '/topics?limit=50&order=latest',
  '/topics?limit=50&sort=recent',
  '/topics?limit=50&sort=hot',
  '/topics?limit=50&tagSlug=creative-works',
];

for (const p of paths) {
  const r = await fetch(base + p, { headers: H });
  const t = await r.text();
  let brief = t.slice(0, 90).replace(/\n/g, ' ');
  try { const j = JSON.parse(t); const a = j.items ?? j.data ?? j; brief = Array.isArray(a) ? `arr(${a.length}) first=${a[0]?.title?.slice(0, 14) ?? ''}` : `keys=${Object.keys(j).slice(0, 8).join('|')}`; } catch {}
  console.log(`${r.status} ${p} -> ${brief}`);
}
