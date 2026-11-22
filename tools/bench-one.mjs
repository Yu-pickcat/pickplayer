/** 单作品调试：node tools/bench-one.mjs <file> <compiled|interp> */
import { build } from 'esbuild';
import { readFile, mkdir, rm } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const ROOT = path.resolve(import.meta.dirname, '..');
const TMP = path.join(ROOT, '.tmp-bench');
const file = process.argv[2] ?? 'public/samples/bench/bench-recursion-fib.bcmkn';
const mode = process.argv[3] ?? 'compiled';

await mkdir(TMP, { recursive: true });
const out = path.join(TMP, 'bench-entry.cjs');
await build({
  entryPoints: [path.join(ROOT, 'src/bench-entry.ts')],
  bundle: true, format: 'cjs', platform: 'node', target: 'node18', outfile: out, logLevel: 'warning',
});
const { runProject } = await import(pathToFileURL(out).href);
const json = JSON.parse(await readFile(path.resolve(ROOT, file), 'utf8'));
const r = runProject(json, { mode, maxMs: 60000 });
console.log(JSON.stringify({ ms: r.ms, ticks: r.ticks, timeout: r.timedOut, logs: r.logs, error: r.error, fp: r.fingerprint }, null, 2));
await rm(TMP, { recursive: true, force: true });
