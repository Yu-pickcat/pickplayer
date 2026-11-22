// 多排序拉 PICKCAT 帖子，抽正文作品 id 并判定平台
import { writeFileSync } from 'node:fs';

const H = { 'user-agent': 'Mozilla/5.0', accept: 'application/json' };
const base = 'https://pickcat.dao3.fun/api/v1';
const sorts = ['', 'hot', 'new', 'top', 'latest'];
const topics = new Map();

for (const s of sorts) {
  const q = s ? `&sort=${s}` : '';
  const r = await fetch(`${base}/topics?limit=50${q}`, { headers: H });
  if (r.status !== 200) { console.log(`sort=${s || 'default'} -> ${r.status}`); continue; }
  const j = await r.json();
  const items = j.items ?? [];
  for (const t of items) topics.set(t.id, t);
  console.log(`sort=${s || 'default'} -> ${items.length} (total ${topics.size})`);
}

const ids = new Map();
const reCodemao = /(?:player\.codemao\.cn\/(?:old\/)?|ide\.codemao\.cn\/we\/|codemao\.cn\/[^"'\s]*?\/)([A-Za-z0-9_-]{5,})/g;
const reNum = /(?:work|works|作品)[^0-9]{0,12}(\d{6,12})/g;

const list = [...topics.values()];
for (const t of list) {
  const r = await fetch(`${base}/topics/${t.id}`, { headers: H });
  if (r.status !== 200) continue;
  const body = await r.text();
  for (const m of body.matchAll(reCodemao)) ids.set(m[1], { id: m[1], from: t.title });
  for (const m of body.matchAll(reNum)) ids.set(m[1], { id: m[1], from: t.title });
  await new Promise((r2) => setTimeout(r2, 90));
}

console.log(`topics=${list.length} ids=${ids.size}`);
writeFileSync('works/pickcat-topic-ids.json', JSON.stringify([...ids.values()], null, 1));
