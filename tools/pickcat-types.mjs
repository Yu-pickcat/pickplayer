// 枚举 PICKCAT 作品分区 type 值，并落盘各分区样本
import { writeFileSync, mkdirSync } from 'node:fs';

const H = { 'user-agent': 'Mozilla/5.0', accept: 'application/json' };
mkdirSync('works', { recursive: true });

const cands = ['WOOD', 'KITTEN3', 'KITTEN4', 'KITTEN_N', 'KITTENN', 'KN', 'K4', 'K3', 'METAL', 'BOX', 'TURTLE', 'MOSS', 'WEB', 'APP'];
const found = {};
for (const t of cands) {
  const u = `https://pickcat.dao3.fun/api/v1/work-recommendations?sort=recent_top&scope=all&type=${t}&limit=6`;
  const r = await fetch(u, { headers: H });
  const txt = await r.text();
  let j = null;
  try { j = JSON.parse(txt); } catch {}
  if (r.status !== 200) {
    console.log(t, r.status, txt.slice(0, 100));
    continue;
  }
  const items = j.items ?? [];
  found[t] = items;
  console.log(t, 'OK items', items.length, '|', items.slice(0, 6).map(i => `${i.type}:${i.sourceWorkId}:${i.workName}`).join(' , '));
}
writeFileSync('works/pickcat-types.json', JSON.stringify(found, null, 1));
console.log('saved works/pickcat-types.json');
