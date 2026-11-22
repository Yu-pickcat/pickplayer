// 生成体检反例样本：unsupported（未实现积木）、approx（含降级积木）
import { readFile, writeFile, mkdir } from 'node:fs/promises';

const src = JSON.parse(await readFile('public/samples/bench/bench-string-ops.bcmkn', 'utf8'));
await mkdir('dist/test', { recursive: true });

const clone = () => structuredClone(src);

// 1) 不支持：把循环体里的块换成从未实现的类型
const bad = clone();
const text = JSON.stringify(bad).split('"console_log"').join('"block_we_never_implemented"');
await writeFile('dist/test/unsupported.bcmkn', text, 'utf8');

// 2) 近似：插入一个画笔降级积木（能执行但存在边界差异）
const pen = clone();
const actor = Object.values(pen.actors.actorsDict)[0];
const hat = actor.nekoBlockJsonList[0];
const body = hat.next;
if (body) {
  let tail = body;
  while (tail.next) tail = tail.next;
  tail.next = { id: 'penprobe', type: 'self_pen_down', parent_id: tail.id, next: null };
} else {
  hat.next = { id: 'penprobe', type: 'self_pen_down', parent_id: hat.id, next: null };
}
await writeFile('dist/test/approx.bcmkn', JSON.stringify(pen), 'utf8');

console.log('wrote dist/test/unsupported.bcmkn, dist/test/approx.bcmkn');
