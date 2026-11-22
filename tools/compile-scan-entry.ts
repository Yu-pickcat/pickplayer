/** 编译期扫描入口：对整份作品跑编译器，返回每条脚本/过程的编译失败明细。 */
import { parseBcmkn } from '../src/formats/bcmkn';
import { Compiler } from '../src/core/compile';

export function scanProject(json: unknown): {
  scripts: number;
  procs: number;
  failures: { kind: string; name: string; blockType: string; message: string }[];
} {
  const p = parseBcmkn(json);
  const globals = new Set([...p.variables.values()].filter((v) => v.isGlobal).map((v) => v.id));
  const compiler = new Compiler(p.procedures, globals, new Set(p.lists.keys()));
  const failures: { kind: string; name: string; blockType: string; message: string }[] = [];
  let procs = 0;
  let scripts = 0;

  const rec = (kind: string, name: string, fn: () => void) => {
    try {
      fn();
    } catch (e: any) {
      failures.push({
        kind,
        name: String(name ?? ''),
        blockType: String(e?.blockType ?? e?.name ?? ''),
        message: String(e?.message ?? e),
      });
    }
  };

  for (const proc of p.procedures.values()) {
    rec('过程', proc.name, () => compiler.compileProcedure(proc));
    procs++;
  }
  const all = [...p.actorMap.values()].flatMap((a) => a.scripts).concat(p.scenes.flatMap((s) => s.scripts));
  for (const s of all) {
    rec('脚本', String(s.hat ?? ''), () => compiler.compile(s));
    scripts++;
  }
  return { scripts, procs, failures };
}
