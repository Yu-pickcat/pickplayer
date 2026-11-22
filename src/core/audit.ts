/** 导入即出的四档体检报告：能跑 / 近似 / 未验证 / 不支持。
 *  判定只依据真实工程能力：编译器能否编译每条脚本、是否有已知降级积木、该平台是否经过实测。 */

import type { Block, Project, Script } from './model';
import { Compiler, UnsupportedBlock } from './compile';

export type Tier = 'runnable' | 'approx' | 'unverified' | 'unsupported';

export interface AuditFinding {
  tier: Tier;
  label: string;
  detail: string;
  count?: number;
}

export interface AuditReport {
  tier: Tier;
  label: string;
  platform: Project['platform'];
  summary: string;
  findings: AuditFinding[];
  metrics: {
    blocks: number;
    scripts: number;
    compiled: number;
    fallbackScripts: string[];
    unknownTypes: string[];
    approxTypes: string[];
    forbiddenTypes: string[];
  };
}

/** 已用真实作品跑通的平台；未列出的平台一律按“未验证”报告，不吹成能跑。 */
// 实测记录（2026-11-22 三平台全量终检，作品取自 https://pickcat.dao3.fun/works 与编程猫社区发现接口）：
// KN 15 个、K3 31 个、K4 191 个，共 237 个；脚本编译率 100%（空脚本作品除外）。
const VERIFIED_PLATFORMS: Record<string, boolean> = { kn: true, k4: true, k3: true };

/** 能执行但存在已知视觉/音频边界差异的积木族。 */
const APPROX_PREFIXES = ['midi_', 'sound_', 'play_midimusic', 'midi_play', 'set_midimusic', 'physics'];
/** 已实现但语义/动画细节未与官方对齐的积木
 *  已移出：画笔落笔/抬笔/颜色/粗细、克隆（mirror/clone，含克隆体脚本与编号）、场景切换、重新开始、渐变显隐、透明度/亮度/灰度特效 */
const APPROX_EXACT = ['global_animation', 'update_ranking', 'show_hide_ranking', 'color_size_slider', 'set_top_bottom_layer',
  'set_pen_layer', 'set_pen_path', 'set_layer_with_pen', 'self_set_pen_color_property', 'self_change_pen_color_property',
  'self_change_pen_color_property_2', 'self_change_pen_size', 'image_stamp', 'self_stress_animation', 'self_text_effect_color',
  'self_text_effect_text', 'self_text_effect_size', 'self_shake', 'set_fill_style'];

/** 项目禁区：明确不做的兼容方向。 */
const FORBIDDEN_PREFIXES = ['turtle_', 'boxplay', 'moss_'];

const TIER_LABEL: Record<Tier, string> = {
  runnable: '能跑',
  approx: '近似',
  unverified: '未验证',
  unsupported: '不支持',
};

/** 统计原始积木树里的类型（解析器会丢弃未知块，必须用 raw 才能不漏报） */
function countRawTypes(raw: unknown, acc: Map<string, number>): void {
  const stack: unknown[] = [raw];
  let guard = 0;
  while (stack.length && guard++ < 200000) {
    const cur = stack.pop();
    if (!cur || typeof cur !== 'object') continue;
    if (Array.isArray(cur)) { for (const v of cur) stack.push(v); continue; }
    const o = cur as Record<string, unknown>;
    if (typeof o['type'] === 'string') acc.set(o['type'] as string, (acc.get(o['type'] as string) ?? 0) + 1);
    for (const v of Object.values(o)) if (v && typeof v === 'object') stack.push(v);
  }
}

function collectScripts(p: Project): Script[] {
  const out: Script[] = [];
  for (const s of p.scenes) out.push(...s.scripts);
  for (const a of p.actorMap.values()) out.push(...a.scripts);
  return out;
}

function countTypes(block: Block | null, acc: Map<string, number>): void {
  if (!block) return;
  const stack: Block[] = [block];
  let guard = 0;
  while (stack.length && guard++ < 20000) {
    const b = stack.pop()!;
    acc.set(b.type, (acc.get(b.type) ?? 0) + 1);
    for (const v of Object.values(b.inputs)) if (v.kind === 'block') stack.push(v.block);
    for (const s of Object.values(b.statements)) if (s) stack.push(s);
    if (b.next) stack.push(b.next);
  }
}

function classify(types: string[]): { approx: string[]; forbidden: string[] } {
  const approx: string[] = [];
  const forbidden: string[] = [];
  for (const t of types) {
    if (FORBIDDEN_PREFIXES.some((p) => t.startsWith(p))) forbidden.push(t);
    else if (APPROX_EXACT.includes(t) || APPROX_PREFIXES.some((p) => t.startsWith(p))) approx.push(t);
  }
  return { approx, forbidden };
}

export function auditProject(p: Project): AuditReport {
  const scripts = collectScripts(p);
  const types = new Map<string, number>();
  for (const s of scripts) {
    if (s.raw) countRawTypes(s.raw, types);
    else countTypes(s.body, types);
  }
  for (const proc of p.procedures.values()) countTypes(proc.body, types);

  const globals = new Set([...p.variables.values()].filter((v) => v.isGlobal).map((v) => v.id));
  const compiler = new Compiler(p.procedures, globals, new Set(p.lists.keys()));
  const unknownTypes = new Set<string>();
  const fallbackScripts: string[] = [];
  let compiled = 0;

  for (const s of scripts) {
    try {
      compiler.compile(s);
      compiled++;
    } catch (e) {
      const hat = s.hat;
      fallbackScripts.push(hat);
      if (e instanceof UnsupportedBlock) unknownTypes.add(e.blockType);
    }
  }

  const { approx, forbidden } = classify([...types.keys()]);
  const scriptCount = scripts.length;
  const brokenRatio = scriptCount === 0 ? 0 : fallbackScripts.length / scriptCount;

  let tier: Tier;
  if (forbidden.length) tier = 'unsupported';
  else if (unknownTypes.size) tier = brokenRatio >= 0.5 ? 'unsupported' : 'approx';
  else if (!VERIFIED_PLATFORMS[p.platform]) tier = 'unverified';
  else if (approx.length) tier = 'approx';
  else tier = 'runnable';

  const findings: AuditFinding[] = [];
  if (forbidden.length) {
    findings.push({ tier: 'unsupported', label: '禁区积木', detail: `项目明确不做：${forbidden.join('、')}`, count: forbidden.length });
  }
  if (unknownTypes.size) {
    const list = [...unknownTypes].slice(0, 12).join('、');
    findings.push({
      tier: brokenRatio >= 0.5 ? 'unsupported' : 'approx',
      label: '未实现积木',
      detail: `${unknownTypes.size} 种积木无法编译（${list}${unknownTypes.size > 12 ? ' 等' : ''}），涉及 ${fallbackScripts.length}/${scriptCount} 条脚本`,
      count: unknownTypes.size,
    });
  }
  if (approx.length) {
    findings.push({
      tier: 'approx',
      label: '已知降级',
      detail: `${approx.join('、')} 可执行，但画笔/文字/声音存在边界差异`,
      count: approx.length,
    });
  }
  if (!VERIFIED_PLATFORMS[p.platform]) {
    findings.push({ tier: 'unverified', label: '平台未实测', detail: `${p.platform.toUpperCase()} 解析已就绪，但还没有真实作品跑通记录` });
  }
  if (p.issues.length) {
    const grouped = p.issues.slice(0, 8).map((i) => `[${i.level}] ${i.message}`);
    findings.push({ tier: 'unverified', label: '解析提示', detail: grouped.join('；'), count: p.issues.length });
  }
  if (!findings.length) {
    findings.push({ tier: 'runnable', label: '全部通过', detail: `${scriptCount} 条脚本全部编译成功，无降级项` });
  }

  const summary =
    tier === 'runnable'
      ? `${scriptCount} 条脚本全部原生编译，可直接运行`
      : tier === 'approx'
        ? `${brokenRatio >= 0.5 ? '多数' : '部分'}脚本可用，存在降级或缺失，需要对照官方逐帧差分`
        : tier === 'unverified'
          ? '引擎能解析并加载，但该平台缺少真实作品实测，不下结论'
          : '核心脚本无法执行，或命中项目禁区';

  return {
    tier,
    label: TIER_LABEL[tier],
    platform: p.platform,
    summary,
    findings,
    metrics: {
      blocks: [...types.values()].reduce((a, b) => a + b, 0),
      scripts: scriptCount,
      compiled,
      fallbackScripts,
      unknownTypes: [...unknownTypes],
      approxTypes: approx,
      forbiddenTypes: forbidden,
    },
  };
}

const TIER_CLASS: Record<Tier, string> = {  runnable: 'tier-runnable',
  approx: 'tier-approx',
  unverified: 'tier-unverified',
  unsupported: 'tier-unsupported',
};

function esc(s: string): string {
  return s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
}

/** 渲染成 HTML 片段，供导入面板直接展示。 */
export function auditHtml(r: AuditReport, name: string): string {
  const rows = r.findings
    .map((f) => `<li><span class="badge ${TIER_CLASS[f.tier]}">${esc(f.label)}</span>${esc(f.detail)}</li>`)
    .join('');
  return `<div class="audit-head"><span class="badge big ${TIER_CLASS[r.tier]}">${esc(r.label)}</span>
<span class="audit-title">${esc(name)} · ${esc(r.platform.toUpperCase())}</span></div>
<p class="audit-summary">${esc(r.summary)}</p>
<p class="audit-meta">积木 ${r.metrics.blocks} · 脚本 ${r.metrics.scripts} · 编译 ${r.metrics.compiled}</p>
<ul class="audit-list">${rows}</ul>`;
}
