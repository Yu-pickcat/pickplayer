// 打印指定 opcode 的首个节点（完整 JSON）
import { readFileSync, readdirSync } from 'node:fs';

const opcode = process.argv[2];
const file = process.argv[3];
const files = file ? [file] : readdirSync('works').filter((f) => f.startsWith('k3-') && f.endsWith('.json'));
let found = 0;
for (const f of files) {
  let j;
  try { j = JSON.parse(readFileSync(f.includes('/') || f.includes('\\') ? f : `works/${f}`, 'utf8')); } catch { continue; }
  (function walk(n) {
    if (!n || typeof n !== 'object' || found > 2) return;
    if (Array.isArray(n)) { n.forEach(walk); return; }
    if (n.type === opcode) {
      found++;
      console.log(`### ${f} ${opcode}`);
      console.log(JSON.stringify(n).slice(0, 900));
      return;
    }
    for (const v of Object.values(n)) walk(v);
  })(j.compile_result ?? []);
}
if (!found) console.log('not found:', opcode);
