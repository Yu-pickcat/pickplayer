// 翻页拉社区发现作品，按 preview 路径前缀识别平台，落盘 KN 候选
import { writeFileSync } from 'node:fs';

const H = { 'user-agent': 'Mozilla/5.0', accept: 'application/json', referer: 'https://shequ.codemao.cn/' };
const seen = new Map();
const pages = Number(process.argv[2] ?? 10);

for (let p = 0; p < pages; p++) {
  const r = await fetch(`https://api.codemao.cn/creation-tools/v1/pc/discover/subject-work?offset=${p * 20}&limit=20`, { headers: H });
  if (!r.ok) { console.log(`page ${p} -> ${r.status}`); continue; }
  const j = await r.json();
  const items = j.items ?? j.data ?? j;
  if (!Array.isArray(items)) break;
  for (const it of items) {
    const key = String(it.work_id);
    if (seen.has(key)) continue;
    const pv = String(it.preview_url ?? it.preview ?? '');
    const bucket = /\/922\//.test(pv) ? 'kn' : /\/445\//.test(pv) ? 'k4' : /\/120\//.test(pv) ? 'k3' : /\/873\//.test(pv) ? 'wood' : 'other';
    seen.set(key, { id: key, name: it.work_name, bucket, preview: pv.slice(0, 90), type: it.type ?? it.work_type ?? '' });
  }
  await new Promise((res) => setTimeout(res, 200));
}

const rows = [...seen.values()];
const byBucket = {};
for (const r of rows) byBucket[r.bucket] = (byBucket[r.bucket] ?? 0) + 1;
console.log('total', rows.length, JSON.stringify(byBucket));
console.log('sample', JSON.stringify(rows[0]));
writeFileSync('works/kn-discover-ids.json', JSON.stringify(rows, null, 1));
const kn = rows.filter((r) => r.bucket === 'kn').map((r) => r.id);
console.log('KN候选', kn.length, kn.slice(0, 40).join(' '));
