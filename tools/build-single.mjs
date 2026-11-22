/** 单文件导出：esbuild 打包 standalone 运行时 + 预编译脚本表 + 素材 data URL → 一个可断网双击运行的 HTML。
 *  用法：node tools/build-single.mjs public/samples/demo.bcmkn [输出文件名] */

import { build } from 'esbuild';
import { readFile, writeFile, mkdir, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const ROOT = path.resolve(import.meta.dirname, '..');
const TMP = path.join(ROOT, '.tmp-export');

const src = process.argv[2] ?? 'public/samples/demo.bcmkn';
const outArg = process.argv[3];
const srcPath = path.isAbsolute(src) ? src : path.join(ROOT, src);
const stem = path.basename(srcPath).replace(/\.[^.]+$/, '');
const outPath = path.join(ROOT, 'dist', outArg ?? `${stem}.html`);

if (!existsSync(srcPath)) {
  console.error(`找不到作品文件：${srcPath}`);
  process.exit(1);
}

// ---- 1. 作品 JSON ----
const rawText = await readFile(srcPath, 'utf8');
let project = JSON.parse(rawText);

// ---- 2. 预编译脚本（Node 侧跑 Compiler，产物是函数体源码文本）----
await mkdir(TMP, { recursive: true });
const entryOut = path.join(TMP, 'compile-entry.cjs');
await build({
  entryPoints: [path.join(ROOT, 'src/compile-entry.ts')],
  bundle: true,
  format: 'cjs',
  platform: 'node',
  target: 'node18',
  outfile: entryOut,
  logLevel: 'warning',
});
const { compileProject } = await import(pathToFileURL(entryOut).href);
const { scripts, procs, failed } = compileProject(project);

// ---- 3. 素材内联 ----
let inlined = 0;
let missing = [];

async function toDataUrl(url) {
  if (!url || url.startsWith('data:')) return url;
  try {
    const res = await fetch(url, { redirect: 'follow' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const buf = Buffer.from(await res.arrayBuffer());
    const type = res.headers.get('content-type') || guessType(url, buf);
    inlined++;
    return `data:${type.split(';')[0]};base64,${buf.toString('base64')}`;
  } catch (e) {
    missing.push(`${url} (${e.message})`);
    return url;
  }
}

function guessType(url, buf) {
  const ext = url.split('?')[0].split('.').pop()?.toLowerCase();
  if (ext === 'svg') return 'image/svg+xml';
  if (ext === 'png') return 'image/png';
  if (ext === 'jpg' || ext === 'jpeg') return 'image/jpeg';
  if (ext === 'webp') return 'image/webp';
  if (ext === 'mp3') return 'audio/mpeg';
  if (ext === 'wav') return 'audio/wav';
  const head = buf.subarray(0, 12).toString('utf8');
  if (head.startsWith('<') || head.includes('svg')) return 'image/svg+xml';
  if (buf[0] === 0x89 && buf[1] === 0x50) return 'image/png';
  return 'application/octet-stream';
}

// 收集所有素材 urls（styles / audios 的 url 字段）
const urls = new Set();
const walk = (node) => {
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node)) { node.forEach(walk); return; }
  for (const [k, v] of Object.entries(node)) {
    if (k === 'url' && typeof v === 'string' && /^http/.test(v)) urls.add(v);
    else walk(v);
  }
};
walk(project);
const map = new Map();
for (const u of urls) map.set(u, await toDataUrl(u));

const replaceUrls = (node) => {
  if (!node || typeof node !== 'object') return node;
  if (Array.isArray(node)) return node.map(replaceUrls);
  const out = {};
  for (const [k, v] of Object.entries(node)) {
    out[k] = k === 'url' && typeof v === 'string' && map.has(v) ? map.get(v) : replaceUrls(v);
  }
  return out;
};
project = replaceUrls(project);

// ---- 4. standalone 运行时 bundle ----
const bundle = await build({
  entryPoints: [path.join(ROOT, 'src/standalone.ts')],
  bundle: true,
  format: 'iife',
  platform: 'browser',
  target: ['chrome100', 'firefox100', 'safari15'],
  minify: true,
  write: false,
  logLevel: 'warning',
}).then((r) => r.outputFiles[0].text);

// ---- 5. 拼 HTML ----
const compiledLiteral = Object.entries(scripts)
  .map(([id, body]) => `${JSON.stringify(id)}: function*(w,a){\n${body}\n}`)
  .join(',\n');

const procLiteral = Object.entries(procs)
  .map(([id, body]) => `${JSON.stringify(id)}: function*(w,a,__args){\n${body}\n}`)
  .join(',\n');

const title = stem;
const html = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data: blob:; media-src data: blob:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'none'">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title} · PickPlayer</title>
<style>
  html,body{margin:0;height:100%;background:#101216;color:#dfe5ef;font:14px/1.4 system-ui,sans-serif;overflow:hidden}
  #shell{position:fixed;inset:0 0 34px;display:grid;place-items:center}
  #stage{display:block;background:#fff;box-shadow:0 10px 40px #0008;image-rendering:auto}
  #hud{position:fixed;left:0;right:0;bottom:0;height:34px;display:flex;align-items:center;gap:16px;padding:0 12px;
       background:#181b21;border-top:1px solid #262b33;font-size:12px;color:#9aa4b2}
  #fps{margin-left:auto;font-variant-numeric:tabular-nums}
  #status{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
</style>
</head>
<body>
<div id="shell"><canvas id="stage"></canvas></div>
<div id="hud"><span id="status">启动中…</span><span id="fps"></span></div>
<script>
window.__PP_PROJECT = ${JSON.stringify(project)};
window.__PP_COMPILED = {
${compiledLiteral}
};
window.__PP_COMPILED_PROC = {
${procLiteral}
};
</script>
<script>${bundle}</script>
</body>
</html>`;

await mkdir(path.dirname(outPath), { recursive: true });
await writeFile(outPath, html, 'utf8');
await rm(TMP, { recursive: true, force: true });

const kb = (n) => `${(n / 1024).toFixed(1)} KB`;
console.log(`输出：${outPath}`);
console.log(`体积：${kb(html.length)}（上限 2048 KB）`);
console.log(`脚本：${Object.keys(scripts).length} 预编译，${failed.length} 失败；过程：${Object.keys(procs).length} 预编译`);
if (failed.length) console.log('失败：\n  ' + failed.join('\n  '));
console.log(`素材：${inlined} 内联，${missing.length} 缺失`);
if (missing.length) console.log('缺失：\n  ' + missing.join('\n  '));
if (html.length > 2 * 1024 * 1024) console.log('⚠ 超过 2MB 上限');
