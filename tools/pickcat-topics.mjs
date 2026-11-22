// 拉 PICKCAT 全站帖子，抽取正文里出现的编程猫作品 id
import { writeFileSync } from 'node:fs';

const H = { 'user-agent': 'Mozilla/5.0', accept: 'application/json' };
const base = 'https://pickcat.dao3.fun/api/v1';

async function getJson(u) {
  const r = await fetch(u, { headers: H });
  if (r.status !== 200) return null;
  return r.json();
}

// 1) 帖子列表（试探 limit 上限与分页）
let topics = [];
for (const limit of [100, 50, 30]) {
  const a = await getJson(`${base}/topics?limit=${limit}`);
  if (a?.items?.length) { topics = a.items; console.log(`topics limit=${limit} -> ${a.items.length}`); break; }
  console.log(`topics limit=${limit} failed`);
}
if (!topics.length) process.exit(0);

console.log('sample topic keys', JSON.stringify(Object.keys(topics[0])));
console.log('titles', topics.slice(0, 5).map((t) => t.title).join(' / '));

// 2) 逐篇抓详情，抽出作品 id / 链接
const ids = new Map();
const reCodemao = /(?:player\.codemao\.cn\/(?:old\/)?|ide\.codemao\.cn\/we\/|codemao\.cn\/[^"'\s]*?\/)([A-Za-z0-9_-]{5,})/g;
const reWork = /(?:work|works|作品)[^0-9]{0,12}(\d{6,12})/g;

for (const t of topics) {
  const d = await getJson(`${base}/topics/${t.id}`);
  if (!d) continue;
  const body = JSON.stringify(d);
  for (const m of body.matchAll(reCodemao)) ids.set(m[1], { id: m[1], from: t.title });
  for (const m of body.matchAll(reWork)) ids.set(m[1], { id: m[1], from: t.title });
  await new Promise((r) => setTimeout(r, 120));
}

console.log(`topics=${topics.length} candidateIds=${ids.size}`);
writeFileSync('works/pickcat-topic-ids.json', JSON.stringify([...ids.values()], null, 1));
console.log([...ids.values()].slice(0, 30).map((v) => `${v.id}(${v.from.slice(0, 10)})`).join(' '));
