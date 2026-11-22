// 探测 PICKCAT 帖子/用户类接口，寻作品 id 来源
const H = { 'user-agent': 'Mozilla/5.0', accept: 'application/json' };
const base = 'https://pickcat.dao3.fun/api/v1';

const paths = [
  '/posts?limit=6', '/posts', '/feed?limit=6', '/topics?limit=6', '/topics',
  '/forum/posts?limit=6', '/discussions?limit=6', '/users?limit=6',
  '/works?limit=6&page=1', '/work?limit=6', '/recommendations?limit=6',
  '/work-recommendations?sort=recent&scope=all&type=KITTEN4&limit=6&cursor=x',
  '/search?keyword=a', '/search?q=a',
];

for (const p of paths) {
  try {
    const r = await fetch(base + p, { headers: H });
    const t = await r.text();
    let brief = t.slice(0, 110).replace(/\n/g, ' ');
    try {
      const j = JSON.parse(t);
      const a = j.items ?? j.data?.items ?? j.data ?? j.list;
      brief = Array.isArray(a) ? `arr(${a.length}) firstKeys=${Object.keys(a[0] ?? {}).slice(0, 10).join('|')}` : `keys=${Object.keys(j).slice(0, 8).join('|')}`;
    } catch {}
    console.log(`${r.status} ${p} -> ${brief}`);
  } catch (e) { console.log(`ERR ${p} ${e.message}`); }
}
