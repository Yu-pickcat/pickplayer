/** 把 vite 产物装配进扩展目录：dist/index.html -> ext/player.html，dist/assets -> ext/assets */
import fs from 'node:fs';
import path from 'node:path';

const ext = 'ext';
fs.mkdirSync(path.join(ext, 'assets'), { recursive: true });
fs.copyFileSync('dist/index.html', path.join(ext, 'player.html'));

const assets = path.join('dist', 'assets');
for (const f of fs.readdirSync(assets)) {
  if (f.endsWith('.map')) continue;
  fs.copyFileSync(path.join(assets, f), path.join(ext, 'assets', f));
}
// 清理过期哈希资源
const keep = new Set(fs.readdirSync(assets).filter((f) => !f.endsWith('.map')));
for (const f of fs.readdirSync(path.join(ext, 'assets'))) {
  if (!keep.has(f)) fs.rmSync(path.join(ext, 'assets', f));
}
console.log('扩展已装配：', ext, fs.readdirSync(ext).join(', '));
