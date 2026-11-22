// 对候选作品 id 判定平台（k3 / k4 / 其它），只认 PICKCAT 帖子里出现过或已枚举的 id
import { readFileSync, writeFileSync, existsSync } from 'node:fs';

const H = { 'user-agent': 'Mozilla/5.0', accept: '*/*' };
const ids = process.argv.slice(2).length
  ? process.argv.slice(2)
  : (existsSync('works/pickcat-topic-ids.json') ? JSON.parse(readFileSync('works/pickcat-topic-ids.json', 'utf8')).map((v) => v.id) : []);

const seen = existsSync('works/pickcat-all.json') ? JSON.parse(readFileSync('works/pickcat-all.json', 'utf8')) : [];
const known = new Set(seen.map((w) => String(w.sourceWorkId)));
console.log('candidates', ids.length, 'known', known.size);

const out = [];
for (const id of ids) {
  if (!/^\d{6,12}$/.test(id)) continue;
  const r = await fetch(`https://api-creation.codemao.cn/kitten/work/player/load/${id}`, { headers: H });
  if (r.status !== 200) { console.log(`${id} -> load ${r.status}`); continue; }
  const j = await r.json().catch(() => null);
  const src = j?.source_urls?.[0];
  if (!src) { console.log(`${id} -> no source_urls`); continue; }
  const fr = await fetch(src, { headers: H });
  if (fr.status !== 200) { console.log(`${id} -> src ${fr.status}`); continue; }
  const text = await fr.text();
  let d = null;
  try { d = JSON.parse(text); } catch { console.log(`${id} -> 非 JSON ${text.length}B`); continue; }
  const hasSize = !!d.size;
  const wt = d.work_type ?? '';
  const kind = wt === 'KITTEN' && d.theatre ? (hasSize ? 'k4' : 'k3') : wt.toLowerCase();
  console.log(`${id} -> ${kind} role=${d.theatre?.scenes?.length ?? 0}sc ${d.theatre?.actors?.length ?? 0}ac size=${hasSize ? `${d.size.width}x${d.size.height}` : 'none'} bytes=${text.length} name=${j.name ?? ''}`);
  out.push({ id, kind, name: j.name ?? '', bytes: text.length, known: known.has(String(id)) });
}

writeFileSync('works/pickcat-topic-kinds.json', JSON.stringify(out, null, 1));
console.log('new:', out.filter((o) => !o.known && (o.kind === 'k3' || o.kind === 'k4')).map((o) => o.id).join(','));
