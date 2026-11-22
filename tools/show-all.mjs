// 打印 PICKCAT 候选作品清单
import { readFileSync } from 'node:fs';

const all = JSON.parse(readFileSync('works/pickcat-all.json', 'utf8'));
for (const type of ['KITTEN3', 'KITTEN4']) {
  const list = all.filter((w) => w.type === type);
  if (!list.length) continue;
  console.log(`## ${type} (${list.length})`);
  for (const w of list) console.log(`  ${w.sourceWorkId}\t${w.name}\t${w.uuid}`);
}
