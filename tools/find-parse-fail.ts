// 找出 parseK4 失败的文件
import { readFileSync, readdirSync } from 'node:fs';
import { parseK4 } from '../src/formats/k4';
for (const f of readdirSync('works').filter((x) => x.startsWith('k4-'))) {
  try { parseK4(JSON.parse(readFileSync(`works/${f}`, 'utf8'))); } catch (e) { console.log(f, String(e).slice(0, 200)); }
}