/**
 * 把 vite 产物装配进扩展目录：
 *   dist/index.html  -> ext/index.html   （sandbox 页：允许 unsafe-eval，编译路径全速）
 *   dist/assets      -> ext/assets
 *   ext/player.html  -> 外层扩展页壳（只做 message 桥接，把宿主与 sandbox 播放页接起来）
 */
import fs from 'node:fs';
import path from 'node:path';

const ext = 'ext';
fs.mkdirSync(path.join(ext, 'assets'), { recursive: true });
fs.copyFileSync('dist/index.html', path.join(ext, 'index.html'));

const assets = path.join('dist', 'assets');
for (const f of fs.readdirSync(assets)) {
  if (f.endsWith('.map')) continue;
  fs.copyFileSync(path.join(assets, f), path.join(ext, 'assets', f));
}
const keep = new Set(fs.readdirSync(assets).filter((f) => !f.endsWith('.map')));
for (const f of fs.readdirSync(path.join(ext, 'assets'))) {
  if (!keep.has(f)) fs.rmSync(path.join(ext, 'assets', f));
}

const shell = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<title>PickPlayer</title>
<style>html,body{margin:0;height:100%;background:#111;overflow:hidden}iframe{display:block;width:100%;height:100%;border:0}</style>
</head>
<body>
<iframe id="pp-sandbox" src="index.html?embed=1"></iframe>
<script src="bridge.js"></script>
</body>
</html>
`;
fs.writeFileSync(path.join(ext, 'player.html'), shell);

const bridge = `/** 扩展页壳：宿主(content.js) <-> sandbox 播放页 双向转发 */
(() => {
  const frame = document.getElementById('pp-sandbox');
  const host = window.parent;
  const inner = () => { try { return frame.contentWindow; } catch { return null; } };

  window.addEventListener('message', (ev) => {
    const d = ev.data;
    if (!d || typeof d !== 'object') return;
    if (ev.source === host) {
      const w = inner();
      if (w) { try { w.postMessage(d, '*'); } catch {} }
      return;
    }
    if (ev.source === inner()) {
      try { host.postMessage(d, '*'); } catch {}
    }
  });

  frame.addEventListener('load', () => {
    try { host.postMessage({ __pp: 'shell-ready' }, '*'); } catch {}
  });
})();
`;
fs.writeFileSync(path.join(ext, 'bridge.js'), bridge);

console.log('扩展已装配：', ext, fs.readdirSync(ext).join(', '));
