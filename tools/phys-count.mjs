import { readFileSync, readdirSync } from 'node:fs';
const files = readdirSync('works').filter((f) => f.startsWith('k4-'));
let withPhys = 0; const list = [];
for (const f of files) {
  const s = readFileSync(`works/${f}`, 'utf8');
  if (s.includes('physics2_') || s.includes('self_set_friction')) { withPhys++; list.push(f); }
}
console.log(`K4 共 ${files.length} 个，含物理积木 ${withPhys} 个`);
console.log(list.slice(0, 12).join(' '));