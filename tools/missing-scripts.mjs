import { readFileSync } from 'node:fs';
import { parseK4 } from '../src/formats/k4';

const file = process.argv[2] ?? 'works/k4-234387891.json';
const raw = JSON.parse(readFileSync(file, 'utf8'));
const project = parseK4(raw);
const HATS = new Set(['start_on_click', 'start_as_a_mirror', 'on_running_group_activated', 'self_listen', 'sprite_on_tap', 'self_on_tap', 'when', 'on_keydown', 'on_broadcast', 'received_broadcast', 'on_clone_start']);

const rawHats = [];
for (const e of raw.compile_result ?? []) {
  for (const [bid, b] of Object.entries(e.compiled_block_map ?? {})) {
    if (b && HATS.has(b.type)) rawHats.push({ bid, type: b.type, owner: e.id });
  }
}
const parsed = new Set();
for (const a of project.actorMap.values()) for (const s of a.scripts) parsed.add(String(s.id).split('#').pop());
for (const sc of project.scenes ?? []) for (const s of (sc.scripts ?? [])) parsed.add(String(s.id).split('#').pop());
const missing = rawHats.filter((h) => !parsed.has(h.bid));
console.log('raw hats', rawHats.length, '解析出', parsed.size, '缺', missing.length);
const byType = {};
for (const m of missing) byType[m.type] = (byType[m.type] ?? 0) + 1;
console.log(byType);

// 这些缺的帽子在 raw 里是顶层还是嵌套？
for (const m of missing.slice(0, 5)) {
  const entry = (raw.compile_result ?? []).find((e) => e.id === m.owner);
  const top = Object.keys(entry?.compiled_block_map ?? {});
  console.log(m.type, m.bid, '是 map 顶层键?', top.includes(m.bid));
}