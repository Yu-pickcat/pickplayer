/** 在作品 JSON 里定位某类积木，打印其父级与兄弟结构（排查未实现的触发方式） */
import fs from 'node:fs';

const file = process.argv[2] ?? 'works/k4-234387891.json';
const target = process.argv[3] ?? 'mouse_click';
const json = JSON.parse(fs.readFileSync(file, 'utf8'));

let shown = 0;
const walk = (o, trail) => {
  if (!o || typeof o !== 'object' || shown >= 6) return;
  if (Array.isArray(o)) return o.forEach((x, i) => walk(x, `${trail}[${i}]`));
  if (o.type === target) {
    shown++;
    console.log(`\n=== ${target} #${shown} @ ${trail}`);
    console.log('self:', JSON.stringify(o).slice(0, 400));
    return;
  }
  for (const k of Object.keys(o)) walk(o[k], `${trail}.${k}`);
};
walk(json, 'root');
console.log(`\ntotal ${target}: ${shown}`);