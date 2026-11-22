// 全量抓 K4：跳过已抓过的，超过体积上限的跳过并记录
import { writeFileSync, existsSync, readFileSync, appendFileSync } from 'node:fs';

const H = {
  'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0 Safari/537.36',
  referer: 'https://player.codemao.cn/',
};
const target = Number(process.argv[2] ?? 60);
const maxMB = Number(process.argv[3] ?? 25);
const LIMIT = maxMB * 1024 * 1024;
const all = JSON.parse(readFileSync('works/pickcat-all.json', 'utf8'));
const pool = all.filter((w) => w.type === 'KITTEN4' && !existsSync(`works/k4-${w.sourceWorkId}.json`));
console.log('remaining', pool.length, 'target', target, 'maxMB', maxMB);

let done = 0;
for (const w of pool) {
  if (done >= target) break;
  const id = w.sourceWorkId;
  try {
    const r = await fetch(`https://api-creation.codemao.cn/kitten/work/player/load/${id}`, { headers: H });
    if (r.status !== 200) { console.log(`SKIP ${id} load ${r.status}`); continue; }
    const meta = await r.json();
    const url = (meta.source_urls || [])[0];
    if (!url) { console.log(`SKIP ${id} no source`); continue; }
    const g = await fetch(url, { headers: H });
    if (!g.ok) { console.log(`SKIP ${id} src ${g.status}`); continue; }
    const text = await g.text();
    if (text.length > LIMIT) {
      console.log(`SKIP ${id} ${Math.round(text.length / 1048576)}MB > ${maxMB}MB ${meta.name}`);
      appendFileSync('works/k4-skipped.txt', `${id}\t${meta.name}\t${Math.round(text.length / 1048576)}MB\n`);
      continue;
    }
    writeFileSync(`works/k4-${id}.json`, text);
    done += 1;
    console.log(`OK ${id} ${Math.round(text.length / 1024)}KB ${meta.name}`);
  } catch (e) {
    console.log(`ERR ${id} ${e.message.slice(0, 60)}`);
  }
}
console.log('grabbed', done);
