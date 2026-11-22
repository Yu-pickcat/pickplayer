/** 构建期入口：把作品脚本与自定义过程预编译成函数体源码（导出单文件用，避开运行时 eval）。 */

import { parseBcmkn } from './formats/bcmkn';
import { Compiler } from './core/compile';

export function compileProject(json: unknown): {
  scripts: Record<string, string>;
  procs: Record<string, string>;
  failed: string[];
} {
  const p = parseBcmkn(json);
  const globals = new Set([...p.variables.values()].filter((v) => v.isGlobal).map((v) => v.id));
  const compiler = new Compiler(p.procedures, globals, new Set(p.lists.keys()));
  const scripts: Record<string, string> = {};
  const procs: Record<string, string> = {};
  const failed: string[] = [];

  for (const proc of p.procedures.values()) {
    try {
      procs[proc.id] = compiler.compileProcedure(proc);
    } catch (e) {
      failed.push(`过程 ${proc.name}: ${String(e)}`);
    }
  }

  const all = [...p.actorMap.values()].flatMap((a) => a.scripts).concat(p.scenes.flatMap((s) => s.scripts));
  for (const s of all) {
    try {
      scripts[s.id] = compiler.compile(s).body;
    } catch (e) {
      failed.push(`${s.hat}: ${String(e)}`);
    }
  }
  return { scripts, procs, failed };
}
