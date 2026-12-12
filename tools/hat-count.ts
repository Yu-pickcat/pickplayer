// 统计一个 K3/K4 作品里事件帽子的数量（粗查交互入口）
import { readFileSync } from 'node:fs';
const t = readFileSync(process.argv[2], 'utf8');
const re = /"type":"([a-z0-9_]+)"/g;
const hats = new Set(['self_listen', 'sprite_on_tap', 'start_on_click', 'self_on_tap', 'on_click', 'start_as_a_mirror', 'on_running_group_activated', 'on_keydown', 'when_bump', 'self_listen_with_param']);
const c: Record<string, number> = {};
let m: RegExpExecArray | null;
while ((m = re.exec(t))) if (hats.has(m[1])) c[m[1]] = (c[m[1]] ?? 0) + 1;
console.log(JSON.stringify(c));