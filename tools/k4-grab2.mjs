// 批量抓 K4 作品（跳过已抓过的、超过体积上限的）
import { writeFileSync, existsSync, readFileSync } from 'node:fs';

const H = {
  'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0 Safari/537.36',
  referer: 'https://player.codemao.cn/',
};
const LIMIT_BYTES = 8 * 1024 * 1024;
const all = JSON.parse(readFileSync('works/pickcat-all.json', 'utf8'));
const pool = all.filter((w) => w.type === 'KITTEN4' && !existsSync(`works/k4-${w.sourceWorkId}.json`));
const target = Number(process.argv[2] ?? 20);
console.log('pool', pool.length, 'target', target);

let done = 0;
const rows = [];
for (const w of pool) {
  if (done >= target) break;
  const id = w.sourceWorkId;
  try {
    const r = await fetch(`https://api-creation.codemao.cn/kitten/work/player/load/${id}`, { headers: H });
    if (r.status !== 200) { console.log(`${id} load ${r.status}`); continue; }
    const meta = await r.json();
    const url = (meta.source_urls || [])[0];
    if (!url) { console.log(`${id} no source`); continue; }
    const g = await fetch(url, { headers: H });
    if (!g.ok) { console.log(`${id} src ${g.status}`); continue; }
    const text = await g.text();
    if (text.length > LIMIT_BYTES) { console.log(`${id} 跳过（${Math.round(text.length / 1048576)}MB 超上限）`); continue; }
    writeFileSync(`works/k4-${id}.json`, text);
    const j = JSON.parse(text);
    const ok = typeof text === 'string' && text.length > 0;
    rows.push({ id, name: meta.name, kb: Math.round(text.length / 1024), actors: j.theatre?.actors?.length ?? 0 });
    done += 1;
    console.log(`=== ${id} ${meta.name} ${Math.round(text.length / 1024)}KB actors=${j.theatre?.actors?.length ?? 0}`);
  } catch (e) {
    console.log(`${id} err ${e.message}`);
  }
}
console.log('grabbed', rows.length);
