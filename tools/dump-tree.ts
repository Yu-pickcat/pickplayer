// 打印指定角色所有脚本的积木树（类型 + 关键字段），定位被丢弃的条件
import { readFileSync } from 'node:fs';
import { parseK4 } from '../src/formats/k4';
const p = parseK4(JSON.parse(readFileSync(process.argv[2], 'utf8')));
const name = process.argv[3];
const dump = (b: any, ind = 0): void => {
  if (!b) return;
  const pad = ' '.repeat(ind);
  console.log(`${pad}${b.type} ${JSON.stringify(b.fields)}`);
  for (const [k, v] of Object.entries(b.inputs ?? {})) {
    const iv = v as any;
    console.log(`${pad}  [in ${k}]`);
    if (iv?.block) dump(iv.block, ind + 4);
    else console.log(`${pad}    lit ${JSON.stringify(iv?.value)}`);
  }
  for (const [k, v] of Object.entries(b.statements ?? {})) {
    console.log(`${pad}  [st ${k}]`);
    dump(v as any, ind + 4);
  }
  if (b.next) { console.log(`${pad}  ~next`); dump(b.next, ind + 2); }
};
for (const a of p.actorMap.values()) {
  if (name && a.name !== name) continue;
  for (const s of a.scripts ?? []) { console.log('=== ' + a.name + ' / ' + s.hat); dump(s.body); }
}