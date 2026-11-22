// 从社区发现页抽样公开作品，按 ide_type 分类，找出各平台的真实作品 ID
import { writeFile } from 'node:fs/promises';

const pages = [0, 20, 40];
const ids = [];
for (const off of pages) {
  const r = await fetch(`https://api.codemao.cn/creation-tools/v1/pc/discover/subject-work?offset=${off}&limit=20`, {
    headers: { 'User-Agent': 'Mozilla/5.0 Chrome/131.0' },
  });
  const j = await r.json();
  for (const it of j.items ?? []) if (it.work_id) ids.push(it.work_id);
}
console.log('sampled', ids.length);

const groups = {};
const rows = [];
for (const id of ids) {
  try {
    const r = await fetch(`https://api.codemao.cn/api/work/info/${id}`, { headers: { 'User-Agent': 'Mozilla/5.0 Chrome/131.0' } });
    const j = await r.json();
    const d = j?.data?.workDetail ?? {};
    const t = d.ide_type ?? 'UNKNOWN';
    const n = d.workInfo?.name ?? '';
    rows.push({ id, ide_type: t, name: n });
    (groups[t] ??= []).push({ id, name: n });
  } catch {}
}
for (const [t, list] of Object.entries(groups)) {
  console.log(t, list.length, '|', list.slice(0, 5).map(x => `${x.id}:${x.name}`).join(' / '));
}
await writeFile('works/discover-types.json', JSON.stringify({ rows, groups }, null, 1), 'utf8');
console.log('saved works/discover-types.json');
