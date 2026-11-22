// 从官方 player/load 接口抓取 K4 公开作品（明文 JSON）
import { writeFileSync } from 'node:fs';

const H = {
  'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0 Safari/537.36',
  referer: 'https://player.codemao.cn/',
};

for (const id of process.argv.slice(2)) {
  const r = await fetch(`https://api-creation.codemao.cn/kitten/work/player/load/${id}`, { headers: H });
  const meta = await r.json();
  const url = (meta.source_urls || [])[0];
  if (!url) { console.log(`=== ${id} no source`); continue; }
  const g = await fetch(url, { headers: H });
  if (!g.ok) { console.log(`=== ${id} ${g.status}`); continue; }
  const text = await g.text();
  writeFileSync(`works/k4-${id}.json`, text);
  const j = JSON.parse(text);
  const actors = Object.keys(j.theatre?.actors ?? {}).length;
  const scenes = Object.keys(j.theatre?.scenes ?? {}).length;
  const graphs = Array.isArray(j.compile_result) ? j.compile_result.reduce((n, e) => n + Object.keys(e.compiled_block_map ?? {}).length, 0) : 0;
  console.log(`=== ${id} ${meta.name} ${text.length}B v${j.version} ${j.application_version} stage=${j.size?.width}x${j.size?.height} actors=${actors} scenes=${scenes} blocks=${graphs}`);
}
