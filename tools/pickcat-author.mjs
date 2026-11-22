// 从作品详情取作者，再探测作者作品列表接口
const H = { 'user-agent': 'Mozilla/5.0', accept: 'application/json' };
const base = 'https://pickcat.dao3.fun/api/v1';
const uuid = '01a1fe09-a84e-7135-8c08-37bde49b4ef5';

const r = await fetch(`${base}/works/${uuid}`, { headers: H });
const j = await r.json();
console.log('detail keys', Object.keys(j).join('|'));
const d = j.item ?? j.data ?? j;
console.log('author block', JSON.stringify(d.author ?? d.authorUser ?? d.creator ?? null).slice(0, 260));

const authorId = d.author?.id ?? d.authorUser?.id ?? d.author?.userId ?? d.creator?.id;
console.log('authorId', authorId);
if (authorId) {
  for (const p of [
    `/users/${authorId}/works?limit=6`,
    `/users/${authorId}/work-recommendations?limit=6`,
    `/work-recommendations?authorId=${authorId}&limit=6`,
    `/authors/${authorId}/works?limit=6`,
  ]) {
    const rr = await fetch(base + p, { headers: H });
    const t = await rr.text();
    let brief = t.slice(0, 90).replace(/\n/g, ' ');
    try { const jj = JSON.parse(t); const a = jj.items ?? jj.data ?? jj; brief = Array.isArray(a) ? `arr(${a.length})` : `keys=${Object.keys(jj).slice(0, 8).join('|')}`; } catch {}
    console.log(`${rr.status} ${p} -> ${brief}`);
  }
}
