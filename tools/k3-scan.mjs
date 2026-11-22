// 扫描 K3 作品的 player/load 源文件是否仍可下载
const H = {
  'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0 Safari/537.36',
  referer: 'https://player.codemao.cn/',
};
const ids = process.argv.slice(2);
if (!ids.length) { console.error('usage: node tools/k3-scan.mjs <id...>'); process.exit(1); }

for (const id of ids) {
  try {
    const r = await fetch(`https://api-creation.codemao.cn/kitten/work/player/load/${id}`, { headers: H });
    const j = await r.json();
    const urls = j.source_urls || [];
    console.log(`=== ${id} ${j.name || ''} is_bcmc=${j.is_bcmc} urls=${urls.length}`);
    for (const u of urls) {
      const g = await fetch(u, { headers: H });
      const buf = g.ok ? Buffer.from(await g.arrayBuffer()) : null;
      console.log(`   ${g.status} ${buf ? buf.length : '-'}B ${u.slice(-60)}`);
      if (buf && buf.length) console.log(`   head: ${JSON.stringify(buf.subarray(0, 90).toString('latin1'))}`);
    }
  } catch (e) {
    console.log(`=== ${id} FAIL ${e.message}`);
  }
}
