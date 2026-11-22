// 探测 PICKCAT 列表接口的分页能力与其它入口
const H = { 'user-agent': 'Mozilla/5.0', accept: 'application/json' };
const base = 'https://pickcat.dao3.fun/api/v1';

const probes = [
  `${base}/work-recommendations?sort=recent&scope=all&type=KITTEN4&limit=30`,
  `${base}/work-recommendations?sort=recent&scope=all&type=KITTEN4&limit=30&page=2`,
  `${base}/work-recommendations?sort=recent&scope=all&type=KITTEN4&limit=30&offset=30`,
  `${base}/works?type=KITTEN4&limit=30`,
  `${base}/works/search?keyword=&limit=30`,
  `${base}/works/search?q=a&limit=30`,
  `${base}/works?sort=recent&limit=30`,
  `${base}/tags`,
  `${base}/categories`,
  `${base}/works/categories`,
];

for (const u of probes) {
  try {
    const r = await fetch(u, { headers: H });
    const t = await r.text();
    let brief = t.slice(0, 160).replace(/\n/g, ' ');
    try {
      const j = JSON.parse(t);
      const arr = j.items ?? j.data?.items ?? j.data ?? j.list ?? j;
      brief = Array.isArray(arr) ? `arr(${arr.length})` : `keys=${Object.keys(j).slice(0, 8).join('|')}`;
      if (Array.isArray(arr) && arr[0]) brief += ` first=${(arr[0].sourceWorkId ?? arr[0].id ?? '')}`;
    } catch {}
    console.log(`${r.status} ${u.replace(base, '')} -> ${brief}`);
  } catch (e) {
    console.log(`ERR ${u} ${e.message}`);
  }
}
