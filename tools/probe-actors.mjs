/** 列出作品里每个角色的位置/尺寸与脚本帽子（排查点击到底该派给谁） */
import { build } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const ROOT = path.resolve(import.meta.dirname, '..');
const TMP = path.join(ROOT, '.tmp-probe');
fs.mkdirSync(TMP, { recursive: true });
const out = path.join(TMP, 'p.mjs');
await build({
  entryPoints: [path.join(ROOT, 'tools/probe-entry.ts')],
  bundle: true,
  format: 'esm',
  platform: 'node',
  target: 'node18',
  outfile: out,
  logLevel: 'warning',
});
const mod = await import(pathToFileURL(out).href);

const file = process.argv[2] ?? 'works/k4-234387891.json';
const json = JSON.parse(fs.readFileSync(path.join(ROOT, file), 'utf8'));
const info = process.argv[3] ? mod.dumpActor(json, process.argv[3]) : mod.inspect(json);
console.log(info);