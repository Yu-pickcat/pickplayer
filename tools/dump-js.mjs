/** 打印作品编译出的 JS 源码：node tools/dump-js.mjs <file> */
import { build } from 'esbuild';
import { readFile, writeFile, mkdir, rm } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const ROOT = path.resolve(import.meta.dirname, '..');
const TMP = path.join(ROOT, '.tmp-dump');
const file = path.resolve(ROOT, process.argv[2] ?? 'public/samples/bench/bench-recursion-fib.bcmkn');
const entry = path.join(TMP, 'dump-entry.ts');
await mkdir(TMP, { recursive: true });
await writeFile(entry, `export { compileProject } from '${path.join(ROOT, 'src/compile-entry.ts').replace(/\\/g, '/')}';\n`, 'utf8');
const out = path.join(TMP, 'dump.cjs');
await build({ entryPoints: [entry], bundle: true, format: 'cjs', platform: 'node', target: 'node18', outfile: out, logLevel: 'warning' });
const { compileProject } = await import(pathToFileURL(out).href);
const { scripts, procs, failed } = compileProject(JSON.parse(await readFile(file, 'utf8')));
for (const [id, body] of Object.entries(procs)) console.log(`--- proc ${id} ---\n${body}`);
for (const [id, body] of Object.entries(scripts)) console.log(`--- script ${id} ---\n${body}`);
if (failed.length) console.log('FAILED:\n' + failed.join('\n'));
await rm(TMP, { recursive: true, force: true });
