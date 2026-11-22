/** 把基准作品注入官方 KN 完整模板（kitten-n-0.27.4.bcmkn），产出官方编辑器可加载的结构。
 *  用法：node tools/make-official-bench.mjs */

import { readFile, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const template = JSON.parse(await readFile(path.join(ROOT, 'public/samples/kitten-n-0.27.4.bcmkn'), 'utf8'));
const OUT = path.join(ROOT, 'public/samples/official-bench');
await mkdir(OUT, { recursive: true });

const FILES = ['bench-quicksort-200k', 'bench-recursion-fib', 'bench-list-ops', 'bench-string-ops'];

for (const name of FILES) {
  const bench = JSON.parse(await readFile(path.join(ROOT, 'public/samples/bench', `${name}.bcmkn`), 'utf8'));
  const p = structuredClone(template);
  const actorId = Object.keys(p.actors.actorsDict)[0];
  const actor = p.actors.actorsDict[actorId];
  const sceneId = p.scenes.currentSceneId;

  p.projectName = `PickPlayer bench ${name}`;
  p.previewUrl = '';

  // 脚本注入（根块补 location，官方编辑器布局用）
  const scripts = Object.values(bench.actors.actorsDict)[0].nekoBlockJsonList;
  scripts.forEach((b, i) => { b.location = [80 + i * 320, 120]; });

  // 官方引擎默认每帧只推进一步循环，基准必须放进 warp（不刷新屏幕）才能测真实吞吐
  const hasWarp = JSON.stringify(scripts).includes('"type":"warp"');
  if (!hasWarp) {
    for (const hat of scripts) {
      if (!hat.next) continue;
      const body = hat.next;
      const warp = { id: `${hat.id}__warp`, type: 'warp', parent_id: hat.id, statements: { DO: body } };
      body.parent_id = warp.id;
      hat.next = warp;
    }
  }
  actor.nekoBlockJsonList = scripts;
  actor.sceneId = sceneId;
  p.scenes.scenesDict[sceneId].nekoBlockJsonList = Object.values(bench.scenes.scenesDict)[0].nekoBlockJsonList ?? [];

  // 变量：完整官方字段
  const vars = {};
  for (const v of Object.values(bench.variables.variablesDict)) {
    vars[v.id] = {
      id: v.id, name: v.name, value: v.value ?? 0, type: 'any', isGlobal: true,
      currentEntityId: actorId, visible: false, position: { x: 0, y: 0 },
    };
  }
  // 列表：官方 0.27.4 放在 variablesDict（type:list）；同时保留 listsDict 供我方解析器
  for (const l of Object.values(bench.lists?.listsDict ?? {})) {
    vars[l.id] = {
      id: l.id, name: l.name, value: [], type: 'list', isGlobal: true,
      currentEntityId: actorId, visible: false, position: { x: 0, y: 0 },
    };
  }
  p.variables.variablesDict = vars;
  p.lists = bench.lists ?? { listsDict: {} };

  // 过程
  const procs = {};
  for (const pr of Object.values(bench.procedures?.proceduresDict ?? {})) {
    procs[pr.id] = { ...pr, workspaceScrollXy: { x: 100, y: 50 }, comments: {} };
  }
  p.procedures.proceduresDict = procs;

  const file = path.join(OUT, `${name}.bcmkn`);
  await writeFile(file, JSON.stringify(p), 'utf8');
  console.log(`${file}  ${(JSON.stringify(p).length / 1024).toFixed(1)} KB`);
}
