// 探测 limit 上限与 tag 维度
const H = { 'user-agent': 'Mozilla/5.0', accept: 'application/json' };
const base = 'https://pickcat.dao3.fun/api/v1';
const L4 = 'sort=recent&scope=all&type=KITTEN4';

for (const limit of [8, 10, 12, 15, 20]) {
  const r = await fetch(`${base}/work-recommendations?${L4}&limit=${limit}`, { headers: H });
  const t = await r.text();
  let n = '?';
  try { const j = JSON.parse(t); n = (j.items ?? []).length; } catch {}
  console.log(`limit=${limit} -> ${r.status} items=${n}`);
}

const tagRes = await fetch(`${base}/tags`, { headers: H });
const tags = await tagRes.json();
console.log('tags', JSON.stringify(tags).slice(0, 300));

const first = tags[0] ?? tags.items?.[0];
if (first) {
  const id = first.id;
  for (const u of [
    `${base}/work-recommendations?tagId=${id}&limit=10`,
    `${base}/work-recommendations?tag=${id}&limit=10`,
    `${base}/tags/${id}/works?limit=10`,
    `${base}/works?tagIds=${id}&limit=10`,
  ]) {
    const r = await fetch(u, { headers: H });
    const t = await r.text();
    let brief = t.slice(0, 90).replace(/\n/g, ' ');
    try { const j = JSON.parse(t); const a = j.items ?? j.data ?? j; brief = Array.isArray(a) ? `arr(${a.length})` : `keys=${Object.keys(j).join(',')}`; } catch {}
    console.log(`${r.status} ${u.replace(base, '')} -> ${brief}`);
  }
}
