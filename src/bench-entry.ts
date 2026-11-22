/** 基准运行器（Node 侧）：同一作品分别走编译路径与解释路径，取结果与耗时。 */

import { parseBcmkn, currentSceneOf } from '../src/formats/bcmkn';
import { World } from '../src/runtime/world';
import { Scheduler } from '../src/runtime/scheduler';

export interface RunResult {
  ms: number;
  ticks: number;
  timedOut: boolean;
  logs: string[];
  /** 关键状态指纹，用于判定两边结果是否一致 */
  fingerprint: string;
  error: string;
}

export function runProject(json: unknown, opts: { mode: 'compiled' | 'interp'; maxMs?: number; budgetMs?: number }): RunResult {
  const p = parseBcmkn(json);
  const scene = currentSceneOf(p);
  const world = new World(p, scene, null as never, null);
  world.budgetMs = opts.budgetMs ?? 50;
  const sched = new Scheduler(world, p, undefined, undefined, { forceInterpret: opts.mode === 'interp' });
  sched.start();
  const t0 = performance.now();
  let ticks = 0;
  const maxMs = opts.maxMs ?? 180_000;
  let timedOut = false;
  while (sched.threadCount > 0) {
    sched.tick();
    ticks++;
    if (performance.now() - t0 > maxMs) { timedOut = true; break; }
  }
  const ms = performance.now() - t0;

  const fingerprint = JSON.stringify({
    logs: world.logs.slice(),
    l: world.getList('L').length,
    q: world.getList('Q').length,
    q0: String(world.getList('Q')[0]),
    vars: Object.fromEntries([...world.vars.entries()].filter(([k]) => ['r', 'k', 'i', 'total', 'tail'].includes(k))),
  });

  return {
    ms,
    ticks,
    timedOut,
    logs: world.logs.slice(),
    fingerprint,
    error: sched.issueList.slice(-2).join(' || ') || sched.lastError,
  };
}
