// 抓取 K3 作品源文件（明文 JSON，后缀 .bcmc）并打印结构指纹
import { writeFileSync } from 'node:fs';
const H = {
  'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0 Safari/537.36',
  referer: 'https://player.codemao.cn/',
};
const ids = process.argv.slice(2);
if (!ids.length) { console.error('usage: node tools/k3-grab.mjs <id...>'); process.exit(1); }

for (const id of ids) {
  const r = await fetch(`https://api-creation.codemao.cn/kitten/work/player/load/${id}`, { headers: H });
  const meta = await r.json();
  const url = (meta.source_urls || [])[0];
  if (!url) { console.log(`=== ${id} no source`); continue; }
  const g = await fetch(url, { headers: H });
  if (!g.ok) { console.log(`=== ${id} source ${g.status}`); continue; }
  const text = await g.text();
  const out = `works/k3-${id}.json`;
  writeFileSync(out, text);
  let j = null;
  try { j = JSON.parse(text); } catch { console.log(`=== ${id} not json`); continue; }
  const keys = Object.keys(j);
  const models = j.matrix?.models ?? j.models;
  const blk = typeof j.blockJson === 'string' ? (() => { try { return JSON.parse(j.blockJson); } catch { return null; } })() : j.blockJson;
  const blockCount = blk?.blocks ? Object.keys(blk.blocks).length : 0;
  const vars = (blk?.variables ?? []).length;
  const lists = (blk?.lists ?? []).length;
  console.log(`=== ${id} ${meta.name} -> ${out} ${text.length}B`);
  console.log(`   keys: ${keys.join(',')}`);
  console.log(`   work_type=${j.work_type} width=${j.width} height=${j.height} models=${Array.isArray(models) ? models.length : typeof models} blocks=${blockCount} vars=${vars} lists=${lists}`);
  const sample = blk?.blocks ? Object.values(blk.blocks).slice(0, 12).map((b) => b.opcode || b.type).join(',') : '';
  console.log(`   opcodes: ${sample}`);
}
