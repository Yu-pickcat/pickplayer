/** 找出写入指定变量的积木，并回溯它的祖先链（判断挂在哪个事件、哪个角色下） */
import { readFileSync } from 'node:fs';

const file = process.argv[2] ?? 'works/k4-234387891.json';
const varIds = (process.argv[3] ?? '').split(',').filter(Boolean);
const root = JSON.parse(readFileSync(file, 'utf8'));

const cr = root.compile_result ?? [];
const groups = root.theatre?.groups ?? {};
const scenes = root.theatre?.scenes ?? {};

const owners = new Map(); // blockId -> { actorId, sceneId }
for (const [gid, mapping] of Object.entries(groups)) {
  for (const [g, sceneId] of Object.entries(mapping ?? {})) owners.set(g, { groupId: g, sceneId });
}

function ancestorChain(blocks, id) {
  const chain = [];
  let cur = blocks[id];
  let guard = 0;
  while (cur && guard++ < 80) {
    chain.push(`${cur.type}`);
    cur = cur.parent_id ? blocks[cur.parent_id] : null;
  }
  return chain;
}

let hits = 0;
cr.forEach((entry, idx) => {
  const blocks = entry.compiled_block_map ?? {};
  const groupId = Object.keys(entry.running_group_id ?? {})[0] ?? '';
  for (const [bid, b] of Object.entries(blocks)) {
    if (!b || b.type !== 'variables_set') continue;
    const v = b.params?.VAR;
    if (!varIds.includes(String(v))) continue;
    hits++;
    const chain = ancestorChain(blocks, bid);
    const sceneInfo = owners.get(groupId);
    console.log(`#${hits} script[${idx}] group=${groupId.slice(0, 8)} scene=${sceneInfo?.sceneId?.slice(0, 8) ?? '?'}`);
    console.log('   祖先链: ' + chain.join(' <- '));
    // 打印 value 参数
    console.log('   value: ' + JSON.stringify(b.params?.VALUE).slice(0, 160));
  }
});
console.log(`\n共 ${hits} 处写入`);
void scenes;