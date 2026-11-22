/** Kitten N .bcmkn 解析器：把官方 JSON 转成规范模型。
 *  格式事实来自真实样本与 NekoC 的 MIT 实现（见 NOTICE.md）。 */

import type {
  Actor, Block, Broadcast, InputValue, Issue, Procedure, Project, Scene, Script, Style, Variable,
} from '../core/model';

const KN_TOOL_TYPES = new Set(['KN', 'TANYUE_KN', 'GUYU_KN', 'EXAM_KN']);

/** 直接出字面量的块类型 → 取值字段名 */
const LITERAL_FIELDS: Record<string, string> = {
  math_number: 'NUM',
  math_number_with_dial: 'NUM',
  text: 'TEXT',
  multiline_text: 'TEXT',
  shadow_text: 'TEXT',
  broadcast_input: 'message',
  get_play_audio: 'audio_id',
  pure_list_get: 'list',
  temporary_list: 'list',
};

const LITERAL_NUMERIC = new Set(['math_number', 'math_number_with_dial']);
const LITERAL_BOOLEAN = new Set(['logic_boolean']);

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function obj(v: unknown): Record<string, unknown> {
  return isObject(v) ? v : {};
}

function arr(v: unknown): unknown[] {
  return Array.isArray(v) ? v : [];
}

function str(v: unknown, fallback = ''): string {
  return typeof v === 'string' ? v : fallback;
}

function num(v: unknown, fallback = 0): number {
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : fallback;
}

/** 把 shadow 里的 XHTML 字符串解析成字段（部分官方版本把字面量塞成 XML） */
function shadowXmlValue(xml: string): { type: string; fields: Record<string, string> } | null {
  const type = /type="([^"]+)"/.exec(xml)?.[1];
  if (!type) return null;
  const fields: Record<string, string> = {};
  const re = /<field[^>]*name="([^"]+)"[^>]*>([\s\S]*?)<\/field>/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml))) fields[m[1]] = m[2];
  return { type, fields };
}

function literalFromBlock(type: string, fields: Record<string, string>): unknown {
  const key = LITERAL_FIELDS[type];
  if (key !== undefined && fields[key] !== undefined) {
    const raw = fields[key];
    if (LITERAL_NUMERIC.has(type)) return num(raw, NaN);
    if (LITERAL_BOOLEAN.has(type)) return raw === 'true' || raw === '1';
    return raw;
  }
  // 官方编辑器偶发把文本字段塞进 math_number（fields.TEXT 而非 NUM），按文本处理
  if (fields['TEXT'] !== undefined) return fields['TEXT'];
  if (fields['message'] !== undefined) return fields['message'];
  if (fields['NUM'] !== undefined) return num(fields['NUM'], 0);
  const keys = Object.keys(fields);
  return keys.length ? keys.map((k) => fields[k]).join(' ') : 0;
}

/** 解析一块积木（含表达式输入、语句体、next 链） */
export function parseBlock(node: unknown, depth = 0): Block | null {
  if (!isObject(node) || depth > 200) return null;
  const type = str(node['type']);
  if (!type) return null;

  const fields: Record<string, string> = {};
  for (const [k, v] of Object.entries(obj(node['fields']))) {
    if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') fields[k] = String(v);
  }

  const inputs: Record<string, InputValue> = {};
  for (const [name, raw] of Object.entries(obj(node['inputs']))) {
    if (typeof raw === 'string') {
      const parsed = shadowXmlValue(raw);
      inputs[name] = parsed
        ? { kind: 'literal', value: literalFromBlock(parsed.type, parsed.fields) }
        : { kind: 'literal', value: raw };
      continue;
    }
    if (!isObject(raw)) continue;
    const childType = str(raw['type']);
    if (LITERAL_FIELDS[childType] !== undefined || childType === 'logic_boolean') {
      const childFields: Record<string, string> = {};
      for (const [k, v] of Object.entries(obj(raw['fields']))) childFields[k] = String(v);
      inputs[name] = { kind: 'literal', value: literalFromBlock(childType, childFields) };
      continue;
    }
    const child = parseBlock(raw, depth + 1);
    inputs[name] = child ? { kind: 'block', block: child } : { kind: 'literal', value: null };
  }

  const statements: Record<string, Block | null> = {};
  for (const [name, raw] of Object.entries(obj(node['statements']))) {
    statements[name] = parseBlock(raw, depth + 1);
  }

  const mutation = node['mutation'];
  return {
    type,
    id: str(node['id']),
    inputs,
    statements,
    fields,
    mutation: typeof mutation === 'string' ? mutation : undefined,
    next: parseBlock(node['next'], depth + 1),
  };
}

function parseScripts(list: unknown, issues: Issue[], actorName: string): Script[] {
  const out: Script[] = [];
  for (const node of arr(list)) {
    if (!isObject(node)) continue;
    const hat = str(node['type']);
    if (!hat) continue;
    // 过程定义不是脚本，过程体由 proceduresDict 收集
    if (/^procedures_2_def/.test(hat)) continue;
    const hatBlock = parseBlock(node);
    if (!hatBlock) continue;
    const bodyName = Object.keys(obj(node['statements']))[0];
    // 有的 hat 把第一条语句挂在 statements.DO，有的直接挂 next 链
    const body = (bodyName ? hatBlock.statements[bodyName] ?? null : null) ?? hatBlock.next ?? null;
    const hatInputs: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(hatBlock.inputs)) {
      hatInputs[k] = v.kind === 'literal' ? v.value : v.block;
    }
    out.push({ id: `${out.length}#${str(node['id'])}`, hat, hatInputs, body, raw: node });
    void issues;
    void actorName;
  }
  return out;
}

export function parseBcmkn(json: unknown): Project {
  const root = obj(json);
  const issues: Issue[] = [];
  const toolType = str(root['toolType']);
  if (toolType && !KN_TOOL_TYPES.has(toolType)) {
    issues.push({ level: 'unverified', message: `toolType=${toolType}，非标准 KN 作品` });
  }

  const styles = new Map<string, Style>();
  for (const [id, raw] of Object.entries(obj(obj(root['styles'])['stylesDict']))) {
    const s = obj(raw);
    const cp = obj(s['centerPoint']);
    styles.set(id, {
      id: str(s['id'], id),
      name: str(s['name']),
      url: str(s['url']),
      centerPoint: { x: num(cp['x']), y: num(cp['y']) },
    });
  }

  const audios = new Map<string, { id: string; name: string; url: string }>();
  for (const [id, raw] of Object.entries(obj(obj(root['audios'])['audiosDict']))) {
    const a = obj(raw);
    audios.set(id, { id: str(a['id'], id), name: str(a['name']), url: str(a['url']) });
  }

  const variables = new Map<string, Variable>();
  for (const [id, raw] of Object.entries(obj(obj(root['variables'])['variablesDict']))) {
    const v = obj(raw);
    variables.set(id, {
      id: str(v['id'], id),
      name: str(v['name']),
      value: v['value'],
      isGlobal: v['isGlobal'] !== false,
    });
  }

  const lists = new Map<string, { id: string; name: string; value: unknown[] }>();
  for (const [id, raw] of Object.entries(obj(obj(root['lists'])['listsDict']))) {
    const l = obj(raw);
    lists.set(id, { id: str(l['id'], id), name: str(l['name']), value: arr(l['value']) });
  }

  const broadcasts = new Map<string, Broadcast>();
  for (const [id, raw] of Object.entries(obj(obj(root['broadcasts'])['broadcastsDict']))) {
    const name = Array.isArray(raw) ? str(raw[0], id) : str(obj(raw)['name'], id);
    broadcasts.set(id, { id, name });
  }

  const procedures = new Map<string, Procedure>();
  for (const [id, raw] of Object.entries(obj(obj(root['procedures'])['proceduresDict']))) {
    const p = obj(raw);
    const params = arr(p['params'])
      .filter((raw) => isObject(raw) && str(obj(raw)['type']) !== 'Label')
      .map((raw) => {
        const x = obj(raw);
        return { id: str(x['id']), name: str(x['name']), kind: str(x['type'], 'Number') };
      });
    const defRoot = arr(p['nekoBlockJsonList'])
      .map((x) => (isObject(x) ? parseBlock(x) : null))
      .find((b) => b && /^procedures_2_def/.test(b.type)) ?? null;
    const body = defRoot
      ? (Object.keys(defRoot.statements)[0] ? defRoot.statements[Object.keys(defRoot.statements)[0]] : null) ?? defRoot.next
      : null;
    procedures.set(id, { id: str(p['id'], id), name: str(p['name']), params, body });
    if (!body) issues.push({ level: 'unverified', message: `过程「${str(p['name'])}」没有找到定义体` });
  }

  const scenesDict = obj(obj(root['scenes'])['scenesDict']);
  const actorsDict = obj(obj(root['actors'])['actorsDict']);
  const currentSceneId = str(obj(root['scenes'])['currentSceneId']);

  const actors = new Map<string, Actor>();
  for (const [id, raw] of Object.entries(actorsDict)) {
    const a = obj(raw);
    const pos = obj(a['position']);
    const scripts = parseScripts(a['nekoBlockJsonList'], issues, str(a['name']));
    actors.set(id, {
      id: str(a['id'], id),
      name: str(a['name'], '角色'),
      x: num(pos['x']),
      y: num(pos['y']),
      scale: num(a['scale'], 100),
      rotation: num(a['rotation']),
      visible: a['visible'] !== false,
      styles: arr(a['styles']).map(String),
      currentStyleId: str(a['currentStyleId']),
      scripts,
    });
  }

  const scenes: Scene[] = [];
  for (const [id, raw] of Object.entries(scenesDict)) {
    const s = obj(raw);
    scenes.push({
      id: str(s['id'], id),
      name: str(s['name'], '背景'),
      actorIds: arr(s['actorIds']).map(String),
      currentStyleId: str(s['currentStyleId']),
      styles: arr(s['styles']).map(String),
      scripts: parseScripts(s['nekoBlockJsonList'], issues, str(s['name'])),
    });
  }
  if (scenes.length === 0) issues.push({ level: 'unsupported', message: '作品没有场景' });

  const size = obj(root['stageSize']);
  const width = num(size['width'], 480);
  const height = num(size['height'], 360);

  return {
    name: str(root['projectName'], '未命名作品'),
    stage: { width, height },
    platform: 'kn',
    scenes: scenes.length ? scenes : [{ id: 'default', name: '背景', actorIds: [], currentStyleId: '', styles: [], scripts: [] }],
    actorMap: actors,
    styles,
    audios,
    variables,
    lists,
    broadcasts,
    procedures,
    issues,
    currentSceneId,
  };
}

/** 找出当前场景（官方用 scenes.currentSceneId；缺失时取第一个） */
export function currentSceneOf(project: Project): Scene {
  return project.scenes.find((s) => s.id === project.currentSceneId) ?? project.scenes[0];
}

/** 版本嗅探：同一 .bcm 后缀区分 K4 / K3 */
export function sniff(json: unknown): 'kn' | 'k4' | 'k3' {
  const root = obj(json);
  if (str(root['work_type']) === 'KITTEN' && isObject(root['theatre'])) {
    // Kitten 3（3.7.x，version 16）：无 size 对象，舞台尺寸在根级 width/height
    if (!isObject(root['size']) && Number(root['width']) > 0) return 'k3';
    return 'k4';
  }
  if (KN_TOOL_TYPES.has(str(root['toolType']))) return 'kn';
  return 'k3';
}
