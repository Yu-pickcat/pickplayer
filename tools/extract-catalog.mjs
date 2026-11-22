// 从官方 KN bundle 提取积木定义（自有数据，不复制第三方清单）
// 用法：node tools/extract-catalog.mjs <bundle.js> <out.json>
import { readFileSync, writeFileSync } from 'node:fs';

const src = readFileSync(process.argv[2], 'utf8');
const out = process.argv[3] ?? 'src/generated/kn-catalog.json';

function contextOf(needle, before = 200, after = 400) {
  const i = src.indexOf(needle);
  return i < 0 ? null : src.slice(Math.max(0, i - before), i + after);
}

const probes = [
  'self_listen',
  'sprite_on_tap',
  'math_number',
  'repeat',
  'broadcast_input',
  'procedures_2_callnoreturn',
];
for (const p of probes) {
  console.log(`\n=== ${p}`);
  console.log(contextOf(`blockName:"${p}"`) ?? contextOf(p));
}
