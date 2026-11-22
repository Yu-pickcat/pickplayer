// 检查官方 bundle 的 webpack 挂载点与关键模块 id
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';

const file = 'reference/kn-bundle.js';
const src = (await readFile(file)).toString('utf8');

const counts = s => (src.split(s).length - 1);
console.log('bytes', Buffer.byteLength(src));
console.log('sha256', createHash('sha256').update(src).digest('hex'));
for (const marker of ['var __webpack_exports__=', '__webpack_require__', 'BcmInstance', 'get_instance', 'requestAnimationFrame']) {
  console.log(JSON.stringify(marker), counts(marker));
}

// 模块 id 出现位置（形如 91107:function）
for (const id of ['91107', '26921', '54174']) {
  const re = new RegExp(`(^|[{,])${id}:function`, 'g');
  let m, hits = [];
  while ((m = re.exec(src))) hits.push(m.index);
  console.log('module', id, hits.length, hits.slice(0, 3));
}

const idx = src.indexOf('var __webpack_exports__=');
console.log('marker idx', idx, idx >= 0 ? src.slice(idx - 200, idx + 200) : '');
