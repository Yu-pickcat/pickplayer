/** Kitten 4（.bcm, work_type=KITTEN）解析器：把 flat Blockly 结构归一到 PickPlayer 规范模型。
 *  连接关系在 block_data_json.connections 里：{父id: {子id: {type:'next'|'input', input_name, input_type}}}。
 *  设计参照 NekoC 的 K4→KN 归一化思路（MIT），本文件为独立实现。 */

import type {
  Actor, Block, InputValue, Issue, Procedure, ProcedureParam, Project, Scene, Script, Style, Variable,
} from '../core/model';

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

const RAD = Math.PI / 180;
void RAD;

/** 数字键码 → DOM key（K4 用键码字段） */
const KEY_CODE: Record<string, string> = {
  '32': ' ', '37': 'ArrowLeft', '38': 'ArrowUp', '39': 'ArrowRight', '40': 'ArrowDown',
  '13': 'Enter', '27': 'Escape', '16': 'Shift', '17': 'Control', '18': 'Alt',
};

/** 直接出字面量的块 */
const LITERAL_TYPES = new Set(['math_number', 'text', 'multiline_text', 'logic_boolean', 'broadcast_input']);

interface Conn {
  type: string;
  inputName: string;
  inputType: string;
}

/** 解析一个角色的 block_data_json → Script[] */
function parseScripts(bd: unknown, issues: Issue[]): Script[] {
  const data = obj(bd);
  const blocks = obj(data['blocks']);
  const conns = obj(data['connections']);
  const out: Script[] = [];
  if (!blocks || !Object.keys(blocks).length) return out;

  const connOf = (id: string): Record<string, Conn> => {
    const c = obj(conns[id]);
    const map: Record<string, Conn> = {};
    for (const [child, raw] of Object.entries(c)) {
      const v = obj(raw);
      map[child] = {
        type: str(v['type'], 'input'),
        inputName: str(v['input_name']),
        inputType: str(v['input_type']),
      };
    }
    return map;
  };

  const build = (id: string, depth = 0): Block | null => {
    if (depth > 200 || !id) return null;
    const raw = obj(blocks[id]);
    const type = str(raw['type']);
    if (!type) return null;
    const fields: Record<string, string> = {};
    for (const [k, v] of Object.entries(obj(raw['fields']))){
      if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') fields[k] = String(v);
    }
    // K4 把下拉/内嵌域块塞在 params 里（如 params.screen = get_sensing_current_scene{scene:<id>}）
    // 这里把内层场景 id / 内层类型 / 标量下拉统一摊平到 fields，供编译期读取
    for (const [pk, pv] of Object.entries(obj(raw['params']))) {
      const p = obj(pv);
      if (p['params'] || p['type']) {
        const inner = obj(p['params']);
        const innerScene = str(inner['scene']);
        if (innerScene) fields[`__scene_${pk}`] = innerScene;
        const innerType = str(p['type']);
        if (innerType) fields[`__type_${pk}`] = innerType;
        const innerKind = str(p['kind']);
        if (innerKind) fields[`__kind_${pk}`] = innerKind;
      } else if (typeof pv === 'string' || typeof pv === 'number' || typeof pv === 'boolean') {
        // 标量参数（bump 的 sprite1/sprite2、set_rotation 的角度…）在 K4 里放在 params 里，
        // 既留 __p_ 前缀，也按原名暴露一份：编译期按输入名取不到时要能回退到 fields
        fields[`__p_${pk}`] = String(pv);
        fields[pk] = String(pv);
      }
    }
    const inputs: Record<string, InputValue> = {};
    const statements: Record<string, Block | null> = {};
    let next: Block | null = null;
    const usedNames = new Map<string, number>();
    for (const [childId, c] of Object.entries(connOf(id))) {
      if (c.type === 'next') { next = build(childId, depth + 1); continue; }
      const childRaw = obj(blocks[childId]);
      const child = build(childId, depth + 1);
      if (!child) continue;
      if (LITERAL_TYPES.has(child.type) || childRaw['is_shadow'] === true) {
        inputs[c.inputName] = { kind: 'literal', value: literalOf(child) };
      } else if (childRaw['is_output'] === true) {
        inputs[c.inputName] = { kind: 'block', block: child };
      } else {
        // 多分支「如果/否则如果」会把每个分支体挂在同一个输入名（DO）上。
        // 直接赋值只会留下最后一个分支，改成 DO / DO1 / DO2… 依次编号，编译期按序号取回。
        const n = usedNames.get(c.inputName) ?? 0;
        usedNames.set(c.inputName, n + 1);
        statements[n === 0 ? c.inputName : `${c.inputName}${n}`] = child;
      }
    }
    return normalize({ type, id, inputs, statements, fields, next }, issues);
  };

  for (const [id, raw] of Object.entries(blocks)) {
    const b = obj(raw);
    if (b['parent_id'] !== null && b['parent_id'] !== undefined) continue;
    const hat = str(b['type']);
    if (!hat) continue;
    const hatBlock = build(id);
    if (!hatBlock) continue;
    // hat 的 body：next 链（K4 把语句挂在 hat.next）
    const body = hatBlock.next ?? null;
    const hatInputs: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(hatBlock.inputs)) {
      hatInputs[k] = v.kind === 'literal' ? v.value : v.block;
    }
    const hatType = mapHat(hat, hatBlock.fields);
    if (hatType) {
      out.push({ id: `${out.length}#${id}`, hat: hatType, hatInputs, body, raw });
      if (hat === 'start_on_click') hatInputs['__k4_start'] = true;
    } else {
      issues.push({ level: 'unverified', message: `K4 未知事件积木 ${hat}` });
    }
  }
  return out;
}

function literalOf(b: Block): unknown {
  const numv = b.fields['NUM'] ?? b.fields['__p_NUM'];
  const txt = b.fields['TEXT'] ?? b.fields['__p_TEXT'] ?? b.fields['MESSAGE'] ?? b.fields['__p_MESSAGE'];
  if (b.type === 'math_number' || b.type === 'math_number_with_dial') return num(numv, 0);
  if (b.type === 'logic_boolean') return (b.fields['BOOL'] ?? b.fields['__p_BOOL']) === 'true';
  if (b.type === 'broadcast_input') return b.fields['message'] ?? txt ?? '';
  // controller_shadow / default_value：数值和文本都以 params 标量形式出现，早先这里只认 fields.TEXT，
  // 结果 self_point_towards 的 -90 / 180 全变成 0，主角朝哪都只转 0 度
  if (b.type === 'controller_shadow' || b.type === 'default_value') {
    if (numv !== undefined) return num(numv, 0);
    if (txt !== undefined) return txt;
  }
  return txt ?? '';
}

/** K4 事件积木 → 统一帽子类型 */
function mapHat(type: string, fields: Record<string, string>): string | null {
  if (type === 'start_on_click' || type === 'start_as_a_mirror') return 'on_running_group_activated';
  if (type === 'on_keydown') {
    const code = fields['key'] ?? '';
    const name = KEY_CODE[code] ?? code;
    (fields as Record<string, string>)['key'] = name;
    return 'on_keydown';
  }
  if (type === 'sprite_on_tap' || type === 'on_click' || type === 'start_on_tap' || type === 'self_on_tap') return 'sprite_on_tap';
  if (type === 'when') return 'when';
  if (type === 'self_listen' || type === 'received_broadcast' || type === 'on_broadcast') return 'self_listen';
  if (type === 'on_clone_start') return 'on_clone_start';
  return type.endsWith('_activated') ? type : null;
}

const TYPE_MAP: Record<string, string> = {
  change_variable: 'variables_change',
  self_change_coordinate: 'self_change_coordinate_x',
  self_point_towards: 'set_rotation',
  self_say: 'self_dialog',
  self_think: 'self_dialog',
};

/** 列表族：Kitten 3 / Kitten 4 线上作品的命名与 KN 不同，统一改为 KN 命名与输入键 */
function aliasListBlocks(b: Block): void {
  const move = (from: string, to: string, keys: Array<[string, string]>) => {
    if (b.type !== from) return false;
    b.type = to;
    for (const [src, dst] of keys) {
      if (b.inputs[src] && !b.inputs[dst]) {
        b.inputs[dst] = b.inputs[src];
        delete b.inputs[src];
      }
    }
    return true;
  };
  if (move('lists_append', 'list_append', [['VAR', 'list'], ['VALUE', 'list_item_value']])) return;
  if (move('lists_insert_value', 'list_insert_value', [['VAR', 'list'], ['INDEX', 'list_index'], ['VALUE', 'list_item_value']])) return;
  if (move('lists_replace', 'replace_list_item', [['VAR', 'list'], ['INDEX', 'list_index'], ['VALUE', 'list_item_value']])) return;
  if (move('lists_length', 'list_length', [['VAR', 'list']])) return;
  if (move('lists_get_value', 'k3_list_value', [['VAR', 'list'], ['INDEX', 'list_index']])) return;
  if (b.type === 'lists_get') { b.type = 'k3_list_ref'; return; }
  if (move('lists_is_exist', 'list_is_exist', [['VAR', 'list'], ['VALUE', 'list_item_value']])) return;
  if (move('lists_copy', 'list_copy', [['TARGET', 'target_list'], ['VALUE', 'list']])) return;
  if (b.type === 'get_timer') { b.type = 'timer'; return; }
  if (b.type === 'self_out_of_boundary') { b.type = 'k3_out_of_boundary'; return; }
  if (b.type === 'dispose') { b.type = 'dispose_clone'; return; }
  if (b.type === 'self_set_draggable') b.type = 'set_draggable';
}

/** 积木归一化：重命名类型/字段/输入键，让引擎只认 KN 命名 */
function normalize(b: Block, issues: Issue[]): Block {
  const mapped = TYPE_MAP[b.type];
  if (mapped) b.type = mapped;
  aliasListBlocks(b);
  if (b.type === 'self_change_coordinate_x' && b.fields['coordinary'] === 'y') {
    b.type = 'self_change_coordinate_y';
  }
  if (b.type === 'variables_change') {
    if (b.fields['valname']) b.fields['variable'] = b.fields['valname'];
    if (b.inputs['n']) b.inputs['value'] = b.inputs['n'];
  }
  if (b.type === 'set_rotation') {
    if (b.inputs['degrees']) b.inputs['direction'] = b.inputs['degrees'];
  }
  if (b.type === 'self_dialog' && b.fields['type'] === undefined) b.fields['type'] = 'talk';
  if (b.type === 'variables_get' || b.type === 'variables_set') {
    if (b.fields['VAR'] && !b.fields['variable']) b.fields['variable'] = b.fields['VAR'];
  }
  if (b.type === 'math_arithmetic' && !b.fields['OP'] && b.fields['OPERATOR']) b.fields['OP'] = b.fields['OPERATOR'];
  void issues;
  return b;
}

/** Kitten 4.11 线上作品（compile_result 域块格式）解析：把嵌套域块树归一到规范模型。
 *  线上作品的积木不在 actor.block_data_json 里，而是按实体平铺在 compile_result[].compiled_block_map：
 *  每块有 params{输入槽 → 子块} / next_block / child_block（语句序列）/ conditions（分支条件）。 */
const DOMAIN_LITERALS = new Set([
  'default_value', 'math_number', 'math_number_with_dial', 'text', 'multiline_text',
  'broadcast_input', 'logic_boolean', 'controller_shadow',
]);

function litOfDomain(b: Record<string, unknown>): unknown {
  const p = obj(b['params']);
  const take = (k: string): unknown => {
    const v = p[k];
    if (v && typeof v === 'object') {
      const inner = obj(obj(v)['params']);
      return inner['TEXT'] ?? inner['NUM'] ?? inner['MESSAGE'] ?? '';
    }
    return v;
  };
  if (b['type'] === 'math_number' || b['type'] === 'math_number_with_dial') return num(take('NUM'));
  // 旋转角度、速度这类常量在 K4 里是 controller_shadow / default_value，值放在 params.NUM，
  // 早先只读 TEXT，取到 undefined → 全部角度归零，是「角色转了但只朝一个方向」的根因
  if (b['type'] === 'controller_shadow' || b['type'] === 'default_value') {
    const n = take('NUM');
    if (n !== undefined && n !== null && n !== '') return num(n);
    const t = take('TEXT');
    return t === undefined || t === null ? '' : t;
  }
  if (b['type'] === 'logic_boolean') return String(take('BOOL')) === 'true';
  if (b['type'] === 'broadcast_input') return String(take('MESSAGE') ?? '');
  const text = take('TEXT');
  if (typeof text === 'string' && /^-?\d+(\.\d+)?$/.test(text.trim())) return Number(text);
  return text;
}

/** Kitten 3（3.7.x，version 16）域块 → KN 命名补丁：仅改类型名与输入键，不改结构 */
function fixK3(b: Block): void {
  switch (b.type) {
    case 'self_change_position':
      b.type = (b.fields['coordinary'] ?? 'x') === 'y' ? 'self_change_coordinate_y' : 'self_change_coordinate_x';
      return;
    case 'self_next_style':
      b.type = 'next_style';
      return;
    case 'self_move_specify':
      b.type = 'k3_move_to_sprite';
      return;
    case 'controls_if_no_else': {
      b.type = 'controls_if';
      // K3 的「如果…就」条件挂在 params.condition，语句体在 child_block（已解析为 statements.DO）
      if (b.inputs['condition'] && !b.inputs['IF0']) {
        b.inputs['IF0'] = b.inputs['condition'];
        delete b.inputs['condition'];
      }
      if (b.statements['DO'] && !b.statements['DO0']) {
        b.statements['DO0'] = b.statements['DO'];
        delete b.statements['DO'];
      }
      return;
    }
    case 'lists_append':
      b.type = 'list_append';
      if (b.inputs['VAR'] && !b.inputs['list']) b.inputs['list'] = b.inputs['VAR'];
      if (b.inputs['TEXT'] && !b.inputs['list_item_value']) b.inputs['list_item_value'] = b.inputs['TEXT'];
      if (b.inputs['VALUE'] && !b.inputs['list_item_value']) b.inputs['list_item_value'] = b.inputs['VALUE'];
      return;
    case 'lists_insert_value':
      b.type = 'list_insert_value';
      if (b.inputs['VAR'] && !b.inputs['list']) b.inputs['list'] = b.inputs['VAR'];
      if (b.inputs['INDEX'] && !b.inputs['list_index']) b.inputs['list_index'] = b.inputs['INDEX'];
      if (b.inputs['VALUE'] && !b.inputs['list_item_value']) b.inputs['list_item_value'] = b.inputs['VALUE'];
      return;
    case 'show_stage_dialog':
      b.type = 'create_stage_dialog';
      return;
    case 'get_2':
      b.type = 'k3_attr';
      return;
    case 'self_out_of_boundary':
      b.type = 'k3_out_of_boundary';
      return;
    case 'lists_get':
      b.type = 'k3_list_ref';
      return;
    case 'lists_get_value':
      b.type = 'k3_list_value';
      return;
    case 'dispose':
      b.type = 'dispose_clone';
      return;
    case 'mouse_click':
      b.type = 'mouse_down';
      return;
    default:
      return;
  }
}

/** 域块树 → 规范 Block（含 next 链） */
function parseDomain(raw: unknown, issues: Issue[], depth = 0, k3 = false): Block | null {
  if (depth > 200 || !raw || typeof raw !== 'object') return null;
  const b = obj(raw);
  const type = str(b['type']);
  if (!type) return null;
  const fields: Record<string, string> = {};
  const inputs: Record<string, InputValue> = {};
  const statements: Record<string, Block | null> = {};

  const nestedKeys = new Set(['params', 'next_block', 'child_block', 'conditions', 'if_dropdown_conditions']);
  for (const [k, v] of Object.entries(b)) {
    if (nestedKeys.has(k)) continue;
    if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') {
      if (k === 'procedure_name') { if (v) fields['NAME'] = String(v); continue; }
      if (k === 'id' || k === 'kind' || k === 'type') continue;
      fields[k] = String(v);
    }
  }

  for (const [k, v] of Object.entries(obj(b['params']))) {
    if (v && typeof v === 'object' && str(obj(v)['type'])) {
      const child = parseDomain(v, issues, depth + 1, k3);
      if (!child) continue;
      // params 里的带类型子块一律是「表达式输入槽」。
      // 注意：布尔报告器（logic_operation / mouse_down 等）的 output_type 也是 0，
      // 不能再按 output_type 判语句，否则条件会被丢掉 → 编译成常量 false。
      if (DOMAIN_LITERALS.has(str(obj(v)['type']))) {
        inputs[k] = { kind: 'literal', value: litOfDomain(obj(v)) };
      } else {
        inputs[k] = { kind: 'block', block: child };
      }
    } else {
      fields[k] = String(v);
    }
  }

  const branches = arr(b['child_block']);
  const multi = branches.length > 0 && Array.isArray(branches[0]);
  const condLen = arr(b['conditions']).length;
  if (multi) {
    branches.forEach((seg, i) => { statements[`DO${i}`] = chainOf(arr(seg), issues, depth + 1, k3); });
  } else if (branches.length && condLen >= 2 && branches.length >= condLen) {
    // K4 多分支「如果/否则如果」：child_block 前 N 格与 conditions 一一对应，多出来的那格是否则。
    // 早先要求「格数恰好等于条件数」，8 格 7 条件时匹配不上，于是整摞被当成一条链塞进 DO，
    // 除第一分支外全是空壳（抽奖转盘之类只在 var==1 时才转，就是这条根因）。
    for (let i = 0; i < condLen; i += 1) {
      const one = branches[i];
      statements[`DO${i}`] = one ? parseDomain(one, issues, depth + 1, k3) : null;
    }
    if (branches.length > condLen) {
      statements['ELSE'] = chainOf(branches.slice(condLen), issues, depth + 1, k3);
    }
  } else if (branches.length && condLen === 1 && branches.length === 1) {
    const one = branches[0];
    statements['DO0'] = one ? parseDomain(one, issues, depth + 1, k3) : null;
  } else if (branches.length) {
    statements['DO'] = chainOf(branches, issues, depth + 1, k3);
  }

  arr(b['conditions']).forEach((c, i) => {
    const cb = parseDomain(c, issues, depth + 1, k3);
    if (cb) inputs[`IF${i}`] = { kind: 'block', block: cb };
  });
  const elseIfs = arr(b['if_dropdown_conditions']);
  elseIfs.forEach((c, i) => {
    const cb = parseDomain(c, issues, depth + 1, k3);
    if (cb) inputs[`IF${i + arr(b['conditions']).length}`] = { kind: 'block', block: cb };
  });

  const block = normalize({ type, id: str(b['id']), inputs, statements, fields, next: null }, issues);
  if (k3) fixK3(block);
  const nextRaw = b['next_block'];
  if (nextRaw && typeof nextRaw === 'object') block.next = parseDomain(nextRaw, issues, depth + 1, k3);
  return block;
}

/** 语句序列（数组）→ next 链 */
function chainOf(list: unknown[], issues: Issue[], depth = 0, k3 = false): Block | null {
  let head: Block | null = null;
  let tail: Block | null = null;
  for (const raw of list) {
    const blk = parseDomain(raw, issues, depth + 1, k3);
    if (!blk) continue;
    if (tail) tail.next = blk;
    else head = blk;
    tail = blk;
  }
  return head;
}

function isHatDomain(type: string): boolean {
  return new Set([
    'start_on_click', 'start_as_a_mirror', 'on_running_group_activated', 'self_listen',
    'sprite_on_tap', 'self_on_tap', 'when', 'on_keydown', 'on_broadcast', 'received_broadcast', 'on_clone_start',
  ]).has(type);
}

/** K4 4.11 解析主入口 */
function parseK4v411(root: Record<string, unknown>): Project {
  const issues: Issue[] = [];
  const theatre = obj(root['theatre']);
  // Kitten 3（3.7.x, version 16）也走 compile_result 域块格式，但舞台尺寸在根级 width/height，没有 size 对象
  const sizeObj = obj(root['size']);
  const isK3 = !Object.keys(sizeObj).length && num(root['width']) > 0;
  const stageW = num(sizeObj['width'], num(root['width'], 480));
  const stageH = num(sizeObj['height'], num(root['height'], 360));

  const styles = new Map<string, Style>();
  for (const [id, raw] of Object.entries(obj(theatre['styles']))) {
    const s = obj(raw);
    styles.set(id, {
      id: str(s['id'], id),
      name: str(s['name'], '造型'),
      url: str(s['cdn_url']) || str(s['url']),
      centerPoint: { x: 0, y: 0 },
    });
  }

  const variables = new Map<string, Variable>();
  for (const [id, raw] of Object.entries(obj(root['variables']))) {
    const v = obj(raw);
    variables.set(id, {
      id: str(v['id'], id),
      name: str(v['name'], id),
      value: v['value'] ?? 0,
      isGlobal: v['is_global'] !== false,
    });
  }

  const broadcasts = new Map<string, { id: string; name: string }>();
  for (const [id, raw] of Object.entries(obj(root['broadcasts']))) {
    for (const n of arr(raw)) broadcasts.set(`${id}:${String(n)}`, { id: String(n), name: String(n) });
  }

  // 每个实体的积木图（compile_result 与 actor/scene id 对齐）
  const graphs = new Map<string, Record<string, unknown>>();
  for (const ent of arr(root['compile_result'])) {
    const e = obj(ent);
    const id = str(e['id']);
    if (id) graphs.set(id, obj(e['compiled_block_map']));
  }

  const scriptsOf = (entityId: string): Script[] => {
    const map = graphs.get(entityId);
    const out: Script[] = [];
    if (!map) return out;
    for (const [bid, raw] of Object.entries(map)) {
      const b = obj(raw);
      const type = str(b['type']);
      if (!isHatDomain(type)) continue;
      const hatBlock = parseDomain(b, issues, 0, isK3);
      if (!hatBlock) continue;
      const hatInputs: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(hatBlock.inputs)) hatInputs[k] = v.kind === 'literal' ? v.value : v.block;
      const hatType = mapHat(type, hatBlock.fields);
      if (!hatType) {
        issues.push({ level: 'unverified', message: `K4 未知事件积木 ${type}` });
        continue;
      }
      out.push({ id: `${out.length}#${bid}`, hat: hatType, hatInputs, body: hatBlock.next ?? hatBlock.statements['DO'] ?? null, raw: b });
    }
    return out;
  };

  const actors = new Map<string, Actor>();
  for (const [id, raw] of Object.entries(obj(theatre['actors']))) {
    const a = obj(raw);
    actors.set(id, {
      id: str(a['id'], id),
      name: str(a['name'], '角色'),
      x: num(a['x']),
      y: num(a['y']),
      rotation: num(a['rotation']) * 180 / Math.PI,
      scale: num(a['scale'], 100),
      visible: a['visible'] !== false,
      styles: arr(a['styles']).map(String),
      currentStyleId: str(a['current_style_id']),
      scripts: scriptsOf(str(a['id'], id)),
    });
  }

  const scenes: Scene[] = [];
  for (const [id, raw] of Object.entries(obj(theatre['scenes']))) {
    const s = obj(raw);
    const sid = str(s['id'], id);
    scenes.push({
      id: sid,
      name: str(s['name'], '背景'),
      actorIds: arr(s['actors']).map(String),
      currentStyleId: str(s['current_style_id']),
      styles: [],
      scripts: scriptsOf(sid),
    });
  }
  const currentSceneId = str(theatre['current_scene'], scenes[0]?.id ?? '');
  if (!scenes.length) issues.push({ level: 'unsupported', message: 'K4 作品没有场景' });
  const kinds = [...graphs.values()].reduce((n, g) => n + Object.keys(g ?? {}).length, 0);
  if (!kinds) issues.push({ level: 'unverified', message: 'K4 作品未解析出任何积木' });
  // 过程定义：compile_result[].procedures 里，key 即过程名，child_block 是过程体
  const procedures = new Map<string, Procedure>();
  for (const ent of arr(root['compile_result'])) {
    for (const [name, raw] of Object.entries(obj(obj(ent)['procedures']))) {
      const p = obj(raw);
      const pid = str(p['id'], name);
      const params: ProcedureParam[] = Object.entries(obj(p['params'])).map(([pn]) => ({ id: pn, name: pn, kind: 'Number' }));
      procedures.set(pid, { id: pid, name, params, body: chainOf(arr(p['child_block']), issues, 0, isK3) });
    }
  }

  // 音频资源：K4/K3 都放在根级 audio 字典（id → {name, url/cdn_url, volume, playback_rate}）
  const audios = new Map<string, { id: string; name: string; url: string }>();
  for (const [id, raw] of Object.entries(obj(root['audio']))) {
    const a = obj(raw);
    const url = str(a['url'] ?? a['cdn_url']);
    if (!url) continue;
    audios.set(id, { id: str(a['id'], id), name: str(a['name'], id), url });
  }

  return {
    name: str(root['project_name'], '未命名作品'),
    stage: { width: stageW, height: stageH },
    platform: isK3 ? 'k3' : 'k4',
    scenes: scenes.length ? scenes : [{ id: 'default', name: '背景', actorIds: [], currentStyleId: '', styles: [], scripts: [] }],
    actorMap: actors,
    currentSceneId,
    styles,
    audios,
    variables,
    lists: new Map(),
    broadcasts,
    procedures,
    issues,
  };
}

export function parseK4(json: unknown): Project {
  const root = obj(json);
  if (Array.isArray(root['compile_result'])) {
    // 4.11 线上格式：积木在 compile_result 里
    return parseK4v411(root);
  }
  const issues: Issue[] = [];
  const theatre = obj(root['theatre']);
  const size = obj(root['size']);

  const styles = new Map<string, Style>();
  for (const [id, raw] of Object.entries(obj(theatre['styles']))) {
    const s = obj(raw);
    styles.set(id, {
      id: str(s['id'], id),
      name: str(s['name'], '造型'),
      url: str(s['url']),
      centerPoint: { x: 0, y: 0 },
    });
  }

  const variables = new Map<string, Variable>();
  for (const [id, raw] of Object.entries(obj(root['variables']))) {
    const v = obj(raw);
    variables.set(id, {
      id: str(v['id'], id),
      name: str(v['name'], id),
      value: v['value'] ?? 0,
      isGlobal: v['is_global'] !== false,
    });
  }

  const lists = new Map<string, { id: string; name: string; value: unknown[] }>();
  for (const [id, raw] of Object.entries(obj(root['lists']))) {
    const l = obj(raw);
    lists.set(id, { id: str(l['id'], id), name: str(l['name']), value: arr(l['value']) });
  }

  const broadcasts = new Map<string, { id: string; name: string }>();
  for (const [id, raw] of Object.entries(obj(root['broadcasts']))) {
    if (Array.isArray(raw)) {
      for (const n of raw) broadcasts.set(String(n), { id: String(n), name: String(n) });
    } else {
      const b = obj(raw);
      broadcasts.set(id, { id, name: str(b['name'], id) });
    }
  }

  const actors = new Map<string, Actor>();
  for (const [id, raw] of Object.entries(obj(theatre['actors']))) {
    const a = obj(raw);
    actors.set(id, {
      id: str(a['id'], id),
      name: str(a['name'], '角色'),
      x: num(a['x']),
      y: num(a['y']),
      rotation: num(a['rotation']) * 180 / Math.PI,
      scale: num(a['scale'], 100),
      visible: a['visible'] !== false,
      styles: arr(a['styles']).map(String),
      currentStyleId: str(a['current_style_id']),
      scripts: parseScripts(a['block_data_json'], issues),
    });
  }

  const scenes: Scene[] = [];
  for (const [id, raw] of Object.entries(obj(theatre['scenes']))) {
    const s = obj(raw);
    scenes.push({
      id: str(s['id'], id),
      name: str(s['name'], '背景'),
      actorIds: arr(s['actors']).map(String),
      currentStyleId: str(s['current_style_id']),
      styles: arr(s['styles']).map(String),
      scripts: parseScripts(s['block_data_json'], issues),
    });
  }
  const currentSceneId = str(theatre['current_scene'], scenes[0]?.id ?? '');
  if (!scenes.length) issues.push({ level: 'unsupported', message: 'K4 作品没有场景' });

  // 音频资源（老版本解析路径同样从根级 audio 字典取）
  const audios = new Map<string, { id: string; name: string; url: string }>();
  for (const [id, raw] of Object.entries(obj(root['audio']))) {
    const a = obj(raw);
    const url = str(a['url'] ?? a['cdn_url']);
    if (!url) continue;
    audios.set(id, { id: str(a['id'], id), name: str(a['name'], id), url });
  }

  return {
    name: str(root['project_name'], '未命名作品'),
    stage: { width: num(size['width'], 480), height: num(size['height'], 360) },
    platform: 'k4',
    scenes: scenes.length ? scenes : [{ id: 'default', name: '背景', actorIds: [], currentStyleId: '', styles: [], scripts: [] }],
    actorMap: actors,
    currentSceneId,
    styles,
    audios,
    variables,
    lists,
    broadcasts,
    procedures: new Map(),
    issues,
  };
}
