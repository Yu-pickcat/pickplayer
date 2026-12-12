import { readFileSync } from 'node:fs';
const j = JSON.parse(readFileSync('.ref/k4-schema.json', 'utf8'));
const bl = j.blocks ?? j;
for (const k of process.argv.slice(2)) {
  const b = bl[k];
  if (!b) { console.log(k, '— 无'); continue; }
  const d = b.defaults ?? {};
  const fields = Object.entries(d.fields ?? {}).map(([n, v]) => `${n}=${JSON.stringify(v)}`).join(' ');
  const opt = (b.inputs ?? []).flatMap((i) => (i.fields ?? []).map((f) => `${f.name}:${(f.options ?? []).map((o) => o[1]).join('/')}`));
  console.log(`${k} | fields ${fields} | inputs ${(b.inputs ?? []).map((i) => i.name).join(',')} | 选项 ${opt.join(' ')}`);
}