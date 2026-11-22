// 拉编程猫社区发现页作品列表（KN 作品 id 来源）
import { writeFileSync } from 'node:fs';

const H = { 'user-agent': 'Mozilla/5.0', accept: 'application/json', referer: 'https://shequ.codemao.cn/' };
const bases = [
  'https://api.codemao.cn/creation-tools/v1/pc/discover/subject-work',
  'https://api.codemao.cn/creation-tools/v1/pc/discover/subject-type',
];

for (const u of bases) {
  for (const tail of ['', '?offset=0&limit=20', '?offset=20&limit=20']) {
    const url = u + tail;
    try {
      const r = await fetch(url, { headers: H });
      const t = await r.text();
      let brief = t.slice(0, 140).replace(/\n/g, ' ');
      try {
        const j = JSON.parse(t);
        const a = j.items ?? j.data ?? j;
        brief = Array.isArray(a) ? `arr(${a.length}) first=${JSON.stringify(a[0]).slice(0, 120)}` : `keys=${Object.keys(j).join(',')} ${t.slice(0, 100)}`;
      } catch {}
      console.log(`${r.status} ${tail || '(base)'} ${u.replace('https://api.codemao.cn/creation-tools/v1/pc/discover/', '')} -> ${brief}`);
      if (r.ok && /subject-work/.test(u) && t.length > 500) writeFileSync('works/kn-discover.json', t);
    } catch (e) {
      console.log(`ERR ${url} ${e.message.slice(0, 60)}`);
    }
  }
}
