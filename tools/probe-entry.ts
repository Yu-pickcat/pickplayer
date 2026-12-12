/** 导出角色/脚本结构，供排查点击派发 */
import { parseBcmkn, sniff } from '../src/formats/bcmkn';
import { parseK4 } from '../src/formats/k4';

export function dumpActor(json: unknown, actorName: string) {
  const kind = sniff(json);
  const p = kind === 'k4' || kind === 'k3' ? parseK4(json) : parseBcmkn(json);
  const out: string[] = [];
  for (const [, a] of p.actorMap) {
    if (a.name !== actorName) continue;
    out.push(`actor ${a.name} scripts=${a.scripts.length}`);
    for (const s of a.scripts) {
      out.push(`  hat=${s.hat} inputs=${JSON.stringify(s.hatInputs).slice(0, 120)}`);
      let n = 0;
      const walk = (b: unknown, depth: number): void => {
        if (!b || typeof b !== 'object' || n >= 160) return;
        const blk = b as {
          type?: string;
          fields?: Record<string, string>;
          inputs?: Record<string, unknown>;
          statements?: Record<string, unknown>;
          next?: unknown;
        };
        n++;
        const fs = blk.fields
          ? Object.entries(blk.fields)
              .filter(([k]) => k.startsWith('__p_') || k.startsWith('__scene_') || k === 'NUM' || k === 'TEXT' || k === 'MESSAGE')
              .map(([k, v]) => `${k}=${String(v).slice(0, 24)}`)
              .join(' ')
          : '';
        out.push(`${'  '.repeat(depth)}- ${blk.type} ${fs} #${(blk as { id?: string }).id ?? ''}`);
        for (const [k, v] of Object.entries(blk.statements ?? {})) {
          out.push(`${'  '.repeat(depth + 1)}[${k}]`);
          walk(v, depth + 2);
        }
        for (const [k, v] of Object.entries(blk.inputs ?? {})) {
          if (v && typeof v === 'object' && (v as { kind?: string }).kind === 'block') {
            out.push(`${'  '.repeat(depth + 1)}<${k}>`);
            walk((v as { block?: unknown }).block, depth + 2);
          }
        }
        walk(blk.next, depth);
      };
      walk(s.body, 2);
    }
  }
  return out.join('\n') || `未找到角色 ${actorName}`;
}

export function inspect(json: unknown) {
  const kind = sniff(json);
  const p = kind === 'k4' || kind === 'k3' ? parseK4(json) : parseBcmkn(json);
  const lines: string[] = [`name=${p.name} kind=${kind} stage=${p.stageWidth ?? '?'}x${p.stageHeight ?? '?'}`];
  for (const [id, a] of p.actorMap) {
    const hats = a.scripts.map((s) => s.hat);
    const tap = hats.filter((h) => /tap|click/.test(h));
    lines.push(
      `- ${a.name} id=${id.slice(0, 6)} x=${a.x} y=${a.y} vis=${a.visible} scripts=${hats.length} tap=${tap.join(',') || '-'} hats=${[...new Set(hats)].join('|')}`
    );
  }
  return lines.join('\n');
}