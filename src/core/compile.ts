/** 积木树 → JS 源码。生成的函数是 generator，等待用 yield 表达。
 *  任何未实现的积木抛 UnsupportedBlock，整条脚本回退解释器。 */

import type { Block, InputValue, Procedure, Script } from '../core/model';

export class UnsupportedBlock extends Error {
  constructor(readonly blockType: string, readonly blockId: string) {
    super(`不支持的积木：${blockType}`);
    this.name = 'UnsupportedBlock';
  }
}

/** 列表下拉影子块无法解析时使用的占位名（运行时退化为空列表） */
const LIST_FALLBACK = '__missing_list__';

export interface Compiled {
  /** 函数体源码，形如 `w.setVar(...)` 组成的语句序列 */
  body: string;
  hat: string;
}

function strLit(v: unknown): string {
  return JSON.stringify(typeof v === 'string' ? v : String(v ?? ''));
}

const num = (expr: string) => `w.num(${expr})`;
const str = (expr: string) => `w.str(${expr})`;
const bool = (expr: string) => `w.bool(${expr})`;

/** 取「场景」类积木里指向的场景 id：K4 域块把下拉值放在 params.scene / params.screen */
function sceneIdOf(b: { fields: Record<string, string> }): string {
  return (
    b.fields['scene'] ??
    b.fields['screen'] ??
    b.fields['SCENE'] ??
    b.fields['__p_scene'] ??
    b.fields['__p_screen'] ??
    b.fields['__scene_screen'] ??
    b.fields['__scene_scene'] ??
    ''
  );
}

const BIN_OPS: Record<string, string> = {
  ADD: '+', SUB: '-', MUL: '*', DIV: '/', MOD: '%',
  SUBTRACT: '-', MULTIPLY: '*', DIVIDE: '/',
};

const CMP_OPS: Record<string, string> = {
  EQ: '===', NEQ: '!==', LT: '<', LTE: '<=', GT: '>', GTE: '>=',
};

/** 结果必为数字的积木类型（用于免 w.num 包装的快路径） */
const NUMERIC_TYPES = new Set([
  'math_number', 'math_number_with_dial', 'math_arithmetic', 'math_modulo', 'math_round',
  'math_trig', 'math_function', 'list_length', 'list_index_of', 'text_length',
  'random_num', 'traverse_number_value', 'traverse_number_param', 'get_choice_and_index',
]);
const BOOLEAN_TYPES = new Set([
  'logic_boolean', 'logic_compare', 'logic_operation', 'logic_negate', 'list_is_exist',
]);

/** 取输入槽：兼容 K4 域块的大小写/别名差异 */
function pickInput(b: { inputs: Record<string, InputValue>; fields?: Record<string, string> }, input: string): InputValue | undefined {
  if (b.inputs[input]) return b.inputs[input];
  const up = input.toUpperCase();
  const low = input.toLowerCase();
  const hit = b.inputs[up] ?? b.inputs[low];
  if (hit) return hit;
  // K4 有些参数是标量（bump 的 sprite1/sprite2 就是角色 id 字符串），解析时落到 fields 里，
  // 这里补一层回退，否则「碰到 X」编译成 bumping("","")，碰撞永远为假
  const f = b.fields ?? {};
  const raw = f[input] ?? f[up] ?? f[low];
  if (raw === undefined || raw === null || raw === '') return undefined;
  return { kind: 'literal', value: /^-?\d+(\.\d+)?$/.test(raw) ? Number(raw) : raw };
}

export class Compiler {
  private used = new Set<string>();
  /** 当前正在编译的过程体的参数名 → 下标 */
  private paramIndex: Map<string, number> | null = null;

  constructor(
    private procedures: Map<string, Procedure> = new Map(),
    /** 全局变量 id 集合：直读 w.vars，跳过角色局部查找 */
    private globals: Set<string> = new Set(),
    /** 作品声明的列表 id 集合：直读 w.lists.raw，免懒初始化检查 */
    private knownLists: Set<string> = new Set(),
  ) {}

  compile(script: Script): Compiled {
    const out: string[] = ['const __v = w.vars.raw, __l = w.lists.raw;'];
    this.emitChain(script.body, out);
    return { body: out.join('\n'), hat: script.hat };
  }

  /** 编译过程体（不含 function 头，参数由 __args 数组传入）
   *  首尾包 try/finally 维护调用深度，替代运行时 generator 包装（包装会让每次过程调用多一层迭代开销） */
  compileProcedure(p: Procedure): string {
    const saved = this.paramIndex;
    this.paramIndex = new Map(p.params.map((x, i) => [x.name, i]));
    const out: string[] = ['const __v = w.vars.raw, __l = w.lists.raw;', 'w.procDepth++;', 'try {'];
    this.emitChain(p.body, out);
    out.push('} finally { w.procDepth--; }');
    this.paramIndex = saved;
    return out.join('\n');
  }

  blockTypes(): Set<string> {
    return this.used;
  }

  private emitChain(block: Block | null, out: string[]): void {
    let cur: Block | null = block;
    let guard = 0;
    while (cur) {
      if (guard++ > 5000) throw new Error('语句链过长');
      this.emitStatement(cur, out);
      cur = cur.next;
    }
  }

  private emitStatement(b: Block, out: string[]): void {
    this.used.add(b.type);
    switch (b.type) {
      case 'variables_set': {
        const v = this.varId(b);
        out.push(this.setVarCode(v, this.exprOf(b, 'value', 0)));
        return;
      }
      case 'variables_change': {
        const v = this.varId(b);
        out.push(this.setVarCode(v, `(w.num(${this.getVarCode(v)}) + ${this.nIn(b.inputs['value'], 1)})`));
        return;
      }
      case 'traverse_number': {
        const fromE = this.nIn(b.inputs['from'] ?? b.inputs['FROM']);
        const toE = this.nIn(b.inputs['to'] ?? b.inputs['TO']);
        const byE = this.nIn(b.inputs['by'] ?? b.inputs['BY']);
        const v = b.inputs['value'];
        const name = v && v.kind === 'block' ? v.block.fields['TEXT'] ?? 'index' : 'index';
        out.push(`{ const __from = ${fromE}, __to = ${toE}, __step = ${byE} || 1;`);
        out.push(`  for (let __i = __from, __c = 0; __step > 0 ? __i <= __to : __i >= __to; __i += __step) {`);
        out.push(`    if (((++__c) & 255) === 0 && w.gate()) yield;`);
        out.push(`    w.loopVars[${strLit(name)}] = __i;`);
        this.emitChain(b.statements['DO'] ?? null, out);
        out.push('  } }');
        return;
      }
      case 'repeat_forever': {
        // 一帧一轮：官方播放器里「重复执行」是每帧跑一次，
        // 早先每 256 轮才 yield，游戏里的 y += 速度 被放大 256 倍，角色直接飞出舞台（几百万坐标）
        out.push('for (;;) {');
        this.emitChain(b.statements['DO'] ?? null, out);
        out.push('  yield;');
        out.push('}');
        return;
      }
      case 'repeat_n_times': {
        const body = b.statements['DO'] ?? null;
        out.push(`for (let __n = 0, __max = ${this.nIn(b.inputs['times'] ?? b.inputs['TIMES'])}; __n < __max; __n++) {`);
        // 循环体里在动（位移/旋转/造型/克隆）就按帧节拍让出，否则动画类作品的整段循环
        // 会在一帧里跑完（转盘瞬间转完、角色瞬移），纯计算循环仍然连跑保证性能
        const animated = this.isAnimatedChain(body);
        out.push(animated ? '  if ((__n & 3) === 3) yield;' : '  if ((__n & 255) === 255 && w.gate()) yield;');
        this.emitChain(body, out);
        out.push('}');
        return;
      }
      case 'warp': {
        this.emitChain(b.statements['DO'] ?? null, out);
        return;
      }
      case 'self_set_pen_color': {
        out.push(`w.setPenColor(${strLit(b.fields['color'] ?? '#333333')});`);
        return;
      }
      case 'self_set_pen_size': {
        out.push(`w.setPenSize(${num(this.inputExpr(b.inputs['size'] ?? b.inputs['SIZE']))});`);
        return;
      }
      case 'self_pen_down': out.push('w.penDown();'); return;
      case 'self_pen_up': out.push('w.penUp();'); return;
      case 'self_appear': {
        const mode = this.exprOf(b, 'show_hide', b.fields['MODE'] ?? b.fields['mode'] ?? '');
        out.push(`w.appear(${mode});`);
        return;
      }
      case 'self_move_specify': {
        out.push(`w.moveSpecify(${this.nIn(b.inputs['x'] ?? b.inputs['X'])}, ${this.nIn(b.inputs['y'] ?? b.inputs['Y'])});`);
        return;
      }
      // ---- Kitten 3 专有积木 ----
      case 'k3_move_to_sprite': {
        const target = strLit(b.fields['target'] ?? '');
        out.push(`w.moveTo(w.coordOfSprite(${target}, 'x'), w.coordOfSprite(${target}, 'y'));`);
        return;
      }
      case 'show_hide_list':
        out.push(`w.showHudList(${strLit(this.listRef(b, 'VAR'))}, ${(b.fields['FUNC'] ?? 'show') === 'show' ? 'true' : 'false'});`);
        return;
      case 'self_change_layer':
        out.push(`w.changeLayer(${this.nIn(b.inputs['n'] ?? b.inputs['N'], 1)});`);
        return;
      case 'set_costume_by_id':
        out.push(`w.setStyleById(${strLit(b.fields['sid'] ?? b.fields['SID'] ?? '')});`);
        return;
      case 'set_entity_show_hide':
        out.push(`w.setVisibleByName(${strLit(b.fields['sprite'] ?? '')}, ${(b.fields['type'] ?? 'show') === 'show' ? 'true' : 'false'});`);
        return;
      case 'self_set_effect': {
        const kind = this.exprOf(b, 'effect', b.fields['EFFECT'] ?? b.fields['effect'] ?? '');
        out.push(`w.setEffect(${kind}, ${this.nIn(b.inputs['value'] ?? b.inputs['VALUE'])});`);
        return;
      }
      case 'self_change_effect': {
        const kind = this.exprOf(b, 'effect', b.fields['EFFECT'] ?? b.fields['effect'] ?? '');
        out.push(`w.changeEffect(${kind}, ${this.nIn(b.inputs['value'] ?? b.inputs['VALUE'])});`);
        return;
      }
      case 'self_clear_effects': out.push('w.clearEffects();'); return;
      // ---- K4 4.11 线上作品的别名积木 ----
      case 'self_change_scale_2': {
        const inc = b.fields['increase'] ?? 'increase';
        out.push(`w.changeScale(${this.nIn(b.inputs['scale'] ?? b.inputs['SCALE'], 1)}, ${inc === 'decrease' ? -1 : 1});`);
        return;
      }
      case 'self_set_effect_2':
        out.push(`w.setEffect(${strLit(b.fields['scope'] ?? b.fields['effect'] ?? '')}, ${this.nIn(b.inputs['val'] ?? b.inputs['value'], 0)});`);
        return;
      case 'self_change_effect_3': {
        const inc = b.fields['increase'] ?? 'increase';
        out.push(`w.changeEffect(${strLit(b.fields['scope'] ?? '')}, ${inc === 'decrease' ? '-' : ''}${this.nIn(b.inputs['steps'] ?? b.inputs['value'], 0)});`);
        return;
      }
      case 'self_face_to':
        out.push(`w.faceTo(${this.exprOf(b, 'sprite', '')});`);
        return;
      case 'set_layer_with_pen':
        out.push('w.stampActor();');
        return;
      case 'show_ranking':
        out.push(`w.showRanking(${strLit(b.fields['VAR'] ?? '')});`);
        return;
      case 'set_scene_transition':
        // 转场动画只是观感，切场景本身照常执行，不再整体降级
        return;
      case 'set_theatre_layer':
        out.push(`w.setLayerMode(${strLit(b.fields['layer'] ?? 'peak')});`);
        return;
      case 'show_hide_variable':
        out.push(`w.showVar(${strLit(b.fields['VAR'] ?? '')}, ${b.fields['FUNC'] !== 'hide'});`);
        return;
      case 'set_draggable':
      case 'self_set_draggable':
        out.push(`w.setDraggable(true);`);
        return;
      case 'self_set_role_camp':
        out.push(`w.setCamp(${strLit(b.fields['role_camp'] ?? '')});`);
        return;
      case 'play_words_audio':
        out.push(`w.speakWords(${this.exprOf(b, 'text', '')});`);
        return;
      case 'create_stage_dialog':
        out.push(`w.say(${this.exprOf(b, 'text', '')}, 2);`);
        return;
      case 'set_midimusic_instrument':
      case 'play_midimusic':
      case 'play_midimusic_till_end':
        // MIDI 音源在浏览器里没有对应实现，先当静音处理；但脚本要能继续跑，不能整条退解释器
        return;
      case 'change_cloud_variable':
        out.push(`w.cloudChange(${strLit(b.fields['valname'] ?? '')}, ${this.nIn(b.inputs['n'] ?? b.inputs['value'], 1)}, ${strLit(b.fields['method'] ?? 'increase')});`);
        return;
      case 'cloud_variables_set':
        out.push(`w.cloudSet(${strLit(b.fields['VAR'] ?? '')}, ${this.exprOf(b, 'VALUE', 0)});`);
        return;
      case 'cloud_lists_append':
        out.push(`w.cloudListAppend(${strLit(b.fields['VAR'] ?? '')}, ${this.inputExpr(pickInput(b, 'VALUE'), '')}, ${strLit(b.fields['POS'] ?? 'last')});`);
        return;
      case 'cloud_lists_delete':
        out.push(`w.cloudListDelete(${strLit(b.fields['VAR'] ?? '')}, ${this.nIn(pickInput(b, 'INDEX'), 1)}, ${strLit(b.fields['TYPE'] ?? 'nth')});`);
        return;
      case 'set_costume':
        out.push(`w.setStyleByIndex(w.current, ${this.nIn(b.inputs['index'] ?? b.inputs['INDEX'], 1)});`);
        return;
      case 'self_set_position': {
        const v = this.nIn(b.inputs['value'] ?? b.inputs['VALUE'], 0);
        const coord = b.fields['coordinary'] ?? 'x';
        out.push(coord === 'y'
          ? `w.setPosition(w.current, w.current.x, ${v});`
          : `w.setPosition(w.current, ${v}, w.current.y);`);
        return;
      }
      // ---- K4 常用控制/显示积木 ----
      case 'wait_until': {
        const cond = this.bIn(pickInput(b, 'condition') ?? b.inputs['CONDITION'], false);
        // 每帧只检查一次：yield 立刻让出，由调度器下一帧继续。
        // 原来的「忙等到时间片用完」在百线程作品里会把一帧拖到几百毫秒。
        out.push(`while (!(${cond})) { yield; }`);
        return;
      }
      case 'self_disappear':
        out.push(`w.appear('hide');`);
        return;
      case 'stop':
        out.push('return;');
        return;
      case 'physics2_create_body':
        out.push(`w.editorOnly('${b.type}');`);
        return;
      case 'physics2_apply_force':
      case 'physics2_set_force':
      case 'please_force':
      case 'physics2_set_force_in_time': {
        // 力：方向 + 大小，换算成一次冲量
        const f = this.nIn(pickInput(b, 'value') ?? pickInput(b, 'force'), 0);
        const dir = this.nIn(pickInput(b, 'dir') ?? pickInput(b, 'direction'), 0);
        out.push(`w.addImpulse(${num(`(${f}) * Math.cos((${dir}) * Math.PI / 180)`)}, ${num(`(${f}) * Math.sin((${dir}) * Math.PI / 180)`)});`);
        return;
      }
      case 'set_force':
        out.push(`w.addImpulse(${this.nIn(pickInput(b, 'x') ?? pickInput(b, 'X'), 0)}, ${this.nIn(pickInput(b, 'y') ?? pickInput(b, 'Y'), 0)});`);
        return;
      case 'physics2_set_speed':
      case 'set_velocity':
        out.push(`w.setPhysVelocity(${this.nIn(pickInput(b, 'value'), 0)}, ${this.nIn(pickInput(b, 'dir'), 0)});`);
        return;
      case 'physics2_set_gravity': {
        const g = this.nIn(pickInput(b, 'value'), 980);
        out.push(`w.setWorldGravity(${g});`);
        return;
      }
      case 'self_set_rotation_type':
        out.push(`w.setRotationType(${strLit(b.fields['rotation_type'] ?? '0')});`);
        return;
      case 'self_flip':
        out.push(`w.flip(${strLit(b.fields['options'] ?? '0')});`);
        return;
      case 'add_width_height_scale_2':
        out.push(`w.changeSizeScale(${strLit(b.fields['type'] ?? 'width')}, ${this.nIn(pickInput(b, 'value'), 0)}, ${strLit(b.fields['increase'] ?? 'increase')});`);
        return;
      case 'self_shake':
        out.push(`w.shake(${this.nIn(pickInput(b, 'time') ?? pickInput(b, 'duration'), 0.4)});`);
        return;
      case 'set_layer_with_pen':
      case 'image_stamp':
        // 把角色当前造型印到画笔层（等于「图章」，也等于画到图层上）
        out.push('w.stampActor();');
        return;
      case 'physics2_set_boundary':
        out.push(`w.setBoundary(${strLit(b.fields['physics_bound_type'] ?? 'not_bound')});`);
        return;
      case 'physics2_set_actor_as':
      case 'self_enable_physics':
      case 'self_physics_enable': {
        const mode = b.fields['physics_body_type'] ?? b.fields['is_enable'] ?? b.fields['VALUE'] ?? '';
        const on = mode === 'attend_physics_world' || mode === 'true' || mode === '1';
        out.push(`w.setPhysics(${on});`);
        return;
      }
      case 'physics2_enable_force':
        out.push(`w.setGravity(${b.fields['is_enable'] !== 'false'});`);
        return;
      case 'self_bounce_off_edge':
        out.push('w.bounceOffEdge();');
        return;
      case 'self_glide_coordinate':
        out.push(`w.glideTo(${this.nIn(b.inputs['x'] ?? b.inputs['X'])}, ${this.nIn(b.inputs['y'] ?? b.inputs['Y'])}, ${this.nIn(b.inputs['seconds'] ?? b.inputs['SECONDS'], 1)});`);
        return;
      case 'self_glide_coordinate_x':
        out.push(`w.glideTo(${this.nIn(b.inputs['value'] ?? b.inputs['x'] ?? b.inputs['X'])}, w.current ? w.current.y : 0, ${this.nIn(b.inputs['seconds'] ?? b.inputs['time'], 1)});`);
        return;
      case 'self_glide_coordinate_y':
        out.push(`w.glideTo(w.current ? w.current.x : 0, ${this.nIn(b.inputs['value'] ?? b.inputs['y'] ?? b.inputs['Y'])}, ${this.nIn(b.inputs['seconds'] ?? b.inputs['time'], 1)});`);
        return;
      case 'show_hide_cloud_variable':
        out.push(`w.showCloudVar(${strLit(b.fields['VAR'] ?? '')}, ${(b.fields['FUNC'] ?? 'show') === 'show'});`);
        return;
      case 'set_actor_as':
        out.push(`w.setPhysics(${b.fields['physics_body_type'] !== 'exit_physics_world'});`);
        return;
      case 'self_rotate_around':
        out.push(`w.rotateAround(${this.exprOf(b, 'sprite', '')}, ${this.nIn(pickInput(b, 'degrees'), 0)});`);
        return;
      case 'play_words_audio_wait': {
        const t = this.exprOf(b, 'text', '');
        out.push(`w.speakWords(${t});`);
        out.push(`yield; yield;`);
        return;
      }
      case 'show_hide_video':
      case 'continue_pause_video':
      case 'play_video_until_end':
        out.push(`w.editorOnly('平台限制:视频');`);
        return;
      // ---- KN 公开作品常用积木（社区样本暴露）----
      case 'set_sprite_style':
        out.push(`w.setStyleByIndex(w.current, ${this.nIn(b.inputs['style_id'] ?? b.inputs['value'], 1)});`);
        return;
      case 'self_point_towards':
        out.push(`w.rotateTo(${this.nIn(b.inputs['degrees'] ?? b.inputs['direction'], 90)});`);
        return;
      case 'add_width_height_scale': {
        const inc = b.fields['increase'] ?? 'increase';
        out.push(`w.changeScale(${this.nIn(b.inputs['value'] ?? b.inputs['VALUE'], 1)}, ${inc === 'decrease' ? -1 : 1});`);
        return;
      }
      case 'set_width_height_scale':
        out.push(`w.setScale(w.current, ${this.nIn(b.inputs['value'] ?? b.inputs['VALUE'], 100)});`);
        return;
      case 'self_change_scale':
        out.push(`w.changeScale(${this.nIn(b.inputs['value'] ?? b.inputs['scale'], 1)}, 1);`);
        return;
      case 'self_broadcast_with_param':
      case 'broadcast_with_param':
      case 'self_broadcast_and_wait_with_param':
        out.push(`w.dispatch(${this.exprOf(b, 'message', '')}, ${this.exprOf(b, 'param', 0)});`);
        return;
      case 'tell': {
        const text = this.exprOf(b, 'text', '');
        const secs = this.nIn(b.inputs['time'] ?? b.inputs['seconds'], 2);
        out.push(`w.say(${text}, ${secs});`);
        return;
      }
      case 'self_dialog_wait': {
        const text = this.exprOf(b, 'text', '');
        const secs = this.nIn(b.inputs['time'] ?? b.inputs['seconds'], 2);
        out.push(`w.say(${text}, ${secs}); yield ${secs};`);
        return;
      }
      case 'clear_all_effects':
        out.push('w.clearEffects();');
        return;
      case 'set_top_bottom_layer':
      case 'set_pen_layer':
      case 'image_stamp':
      case 'self_stress_animation':
      case 'self_text_effect_color':
      case 'self_text_effect_text':
      case 'self_text_effect_size':
        out.push(`w.editorOnly('${b.type}');`);
        return;
      case 'restart':
        out.push('w.restart();');
        return;
      case 'play_video':
        // 视频文件不随作品离线携带（videos 资源为空），只能跳过
        out.push(`w.editorOnly('平台限制:视频');`);
        return;
      case 'set_draggable':
        out.push(`w.editorOnly('${b.type}');`);
        return;
      case 'physics2_set_resilience':
        out.push(`w.setBounce(${this.nIn(pickInput(b, 'value'), 0)});`);
        return;
      case 'physics2_set_mass':
        out.push(`w.setMass(${this.nIn(pickInput(b, 'value'), 1)});`);
        return;
      case 'physics2_set_flexibility':
        out.push(`w.setFriction(${this.nIn(pickInput(b, 'value'), 0)});`);
        return;
      case 'self_set_boundary':
        out.push(`w.setBoundary(${strLit(b.fields['physics_bound_type'] ?? b.fields['bound_type'] ?? 'all_bounds')});`);
        return;
      case 'translate':
        // 离线不做真翻译，空操作，别让整条脚本编译失败
        return;
      case 'self_ask_listen':
        // 语音问答：离线拿不到麦克风答案，说完就继续
        out.push(`w.say(${this.exprOf(b, 'text', '')});`);
        return;
      case 'voice_recognition':
        return;
      case 'physics2_set_texture':
        return;
      case 'play_audio':
      case 'play_audio_2': {
        const id = this.audioId(b);
        const vol = this.nIn(b.inputs['volume'] ?? b.inputs['VOLUME'], 100);
        const rate = this.nIn(b.inputs['rate'] ?? b.inputs['RATE'] ?? b.inputs['speed'], 1);
        out.push(`w.playAudio(${id}, ${vol}, ${rate});`);
        return;
      }
      case 'play_audio_and_wait':
      case 'play_audio_and_wait_2': {
        const id = this.audioId(b);
        const vol = this.nIn(b.inputs['volume'] ?? b.inputs['VOLUME'], 100);
        const rate = this.nIn(b.inputs['rate'] ?? b.inputs['RATE'] ?? b.inputs['speed'], 1);
        out.push(`{ const __d = w.playAudioAndWait(${id}, ${vol}, ${rate}); if (__d > 0) yield __d; }`);
        return;
      }
      case 'stop_audio':
      case 'stop_audio_2': {
        out.push(`w.stopAudio(${this.audioId(b)});`);
        return;
      }
      case 'stop_all_audios': {
        out.push('w.stopAllAudios();');
        return;
      }
      case 'temporary_list':
      case 'script_variables':
      case 'list_item':
      case 'list_length':
        // 定义型/表达式型积木出现在语句位置：不执行，避免整条脚本失败
        out.push(`w.editorOnly('${b.type}');`);
        return;
      case 'set_screen_transition': {
        out.push(`w.switchScreen(${this.exprOf(b, 'screen', b.fields['SCREEN'] ?? b.fields['screen'] ?? '')});`);
        return;
      }
      case 'set_timer_state': {
        out.push(`w.setTimerRunning(${this.exprOf(b, 'state', b.fields['STATE'] ?? b.fields['state'] ?? '')});`);
        return;
      }
      case 'show_hide_timer': out.push(`w.showHud('timer', ${this.bIn(b.inputs['show'] ?? b.inputs['SHOW'], true)});`); return;
      case 'show_hide_variables': out.push(`w.showHud('variables', ${this.bIn(b.inputs['show'] ?? b.inputs['SHOW'], true)});`); return;
      case 'mirror': out.push('w.mirror();'); return;
      case 'global_animation': out.push(`w.editorOnly('global_animation');`); return;
      case 'update_ranking': out.push(`w.editorOnly('update_ranking');`); return;
      case 'show_hide_ranking': out.push(`w.editorOnly('show_hide_ranking');`); return;
      case 'color_size_slider': out.push(`w.editorOnly('color_size_slider');`); return;
      case 'self_gradually_show_hide': {
        const mode = this.exprOf(b, 'show_hide', b.fields['MODE'] ?? b.fields['mode'] ?? b.fields['is_show'] ?? '');
        const secs = this.nIn(b.inputs['time'] ?? b.inputs['seconds'], 0.5);
        out.push(`w.appearGradually(${mode}, ${secs}); yield ${secs};`);
        return;
      }
      case 'switch_to_screen': {
        out.push(`w.switchScreen(${this.exprOf(b, 'screen', b.fields['SCREEN'] ?? b.fields['screen'] ?? '')});`);
        return;
      }
      case 'sync_tell': {
        const text = this.exprOf(b, 'text', '');
        const secs = this.nIn(b.inputs['seconds'] ?? b.inputs['SECONDS'], 2);
        out.push(`w.say(${text}, ${secs}); yield ${secs};`);
        return;
      }
      // ---- Kitten 3 公开作品批量体检暴露的补齐项 ----
      case 'self_glide_position': {
        out.push(`w.glideTo(${this.nIn(b.inputs['x'] ?? b.inputs['X'])}, ${this.nIn(b.inputs['y'] ?? b.inputs['Y'])}, ${this.nIn(b.inputs['seconds'] ?? b.inputs['SECONDS'], 1)});`);
        return;
      }
      case 'set_costume_by_index': {
        out.push(`w.setStyleByIndex(w.current, ${this.nIn(b.inputs['index'] ?? b.inputs['INDEX'] ?? b.inputs['value'], 1)});`);
        return;
      }
      case 'self_gradually_disappear':
        out.push(`w.setEffect('transparency', 100);`);
        return;
      case 'self_gradually_appear':
        out.push(`w.setEffect('transparency', 0);`);
        return;
      case 'set_scene':
      case 'set_scene_by_index':
        out.push(`w.switchScreen(${this.exprOf(b, 'scene', b.fields['SCENE'] ?? b.fields['scene'] ?? '')});`);
        return;
      case 'terminate':
        out.push('return;');
        return;
      case 'logic_empty':
        out.push('void 0;');  // 空语句占位，保证脚本仍可产出
        return;
      case 'set_top':
        out.push('w.changeLayer(999);');
        return;
      case 'reset_timer':
        out.push('w.resetTimer();');
        return;
      // ---- 画笔颜色 / 路径 / 填充 ----
      case 'self_set_pen_color_property':
        out.push(`w.setPenColorProp(${strLit(b.fields['scope'] ?? 'hue')}, ${this.nIn(pickInput(b, 'val'), 0)});`);
        return;
      case 'self_change_pen_color_property':
      case 'self_change_pen_color_property_2':
        out.push(`w.changePenColorProp(${strLit(b.fields['scope'] ?? 'hue')}, ${(b.fields['increase'] ?? 'increase') === 'decrease' ? '-' : ''}${this.nIn(pickInput(b, 'steps'), 0)});`);
        return;
      case 'self_change_pen_size':
        out.push(`w.changePenSize(${this.nIn(pickInput(b, 'steps'), 0)});`);
        return;
      case 'set_pen_path':
        out.push(`w.setPenPath(${strLit(b.fields['point'] ?? 'start_point')});`);
        return;
      case 'set_fill_style':
        out.push(`w.setFillStyle(${strLit(b.fields['color'] ?? '#cc66cc')});`);
        return;
      // ---- 云列表 ----
      case 'cloud_lists_append':
        out.push(`w.cloudListAppend(${strLit(b.fields['VAR'] ?? '')}, ${this.inputExpr(pickInput(b, 'VALUE'), '')}, ${strLit(b.fields['POS'] ?? 'last')});`);
        return;
      case 'cloud_lists_insert_value':
        out.push(`w.cloudListInsert(${strLit(b.fields['VAR'] ?? '')}, ${this.nIn(pickInput(b, 'INDEX'), 1)}, ${this.inputExpr(pickInput(b, 'VALUE'), '')});`);
        return;
      case 'cloud_lists_replace':
        out.push(`w.cloudListReplace(${strLit(b.fields['VAR'] ?? '')}, ${this.nIn(pickInput(b, 'INDEX'), 1)}, ${this.inputExpr(pickInput(b, 'VALUE'), '')}, ${strLit(b.fields['TYPE'] ?? 'nth')});`);
        return;
      case 'cloud_lists_delete':
        out.push(`w.cloudListDelete(${strLit(b.fields['VAR'] ?? '')}, ${this.nIn(pickInput(b, 'INDEX'), 1)}, ${strLit(b.fields['TYPE'] ?? 'nth')});`);
        return;
      case 'cloud_lists_index_of':
        out.push(`void w.cloudListIndexOf(${strLit(b.fields['VAR'] ?? '')}, ${this.inputExpr(pickInput(b, 'VALUE'), '')});`);
        return;
      case 'show_hide_cloud_list': {
        const fn = b.fields['FUNC'] ?? 'show';
        out.push(`${fn === 'hide' ? 'w.cloudVisible.delete' : 'w.cloudVisible.add'}(${strLit(b.fields['VAR'] ?? '')});`);
        return;
      }
      // ---- 排行榜 / 音量 / MIDI ----
      case 'show_ranking':
        out.push(`w.showRanking(${strLit(b.fields['VAR'] ?? '')});`);
        return;
      case 'hide_ranking':
        out.push('w.hideRanking();');
        return;
      case 'set_volume_or_rate_2':
        out.push(`w.setAudioParam(${this.inputExpr(pickInput(b, 'audio'), '')}, ${strLit(b.fields['audio_key'] ?? 'volume')}, ${this.nIn(pickInput(b, 'audio_value'), 100)});`);
        return;
      case 'set_volume_or_rate':
        out.push(`w.setAudioParam(${this.inputExpr(pickInput(b, 'audio'), '')}, ${strLit(b.fields['audio_key'] ?? 'volume')}, ${this.nIn(pickInput(b, 'audio_value') ?? pickInput(b, 'value'), 100)});`);
        return;
      case 'change_volume_or_rate_2':
      case 'change_volume_or_rate':
        out.push(`w.setAudioParam(${this.inputExpr(pickInput(b, 'audio'), '')}, ${strLit(b.fields['audio_key'] ?? 'volume')}, ${this.nIn(pickInput(b, 'audio_value') ?? pickInput(b, 'value'), 100)});`);
        return;
      case 'midi_play_num_note':
        out.push(`w.midiNote(${this.nIn(pickInput(b, 'num_note'), 60)}, ${this.nIn(pickInput(b, 'beats'), 1)});`);
        return;
      case 'play_midimusic':
      case 'play_midimusic_till_end':
      case 'play_midimusic_column':
      case 'stop_midimusic':
      case 'set_midimusic_speed':
        // MIDI 曲库离线拿不到音频文件，不发声但脚本照常继续
        return;
      case 'show_hide_cloud_variable':
        return;
      case 'auto_player_run_game_ai':
      case 'auto_player_train_save_restart':
      case 'auto_player_init_new_model':
      case 'auto_player_use_model_unsupervised':
      case 'auto_player_use_model_supervised':
        // AI 训练/推理依赖官方云端模型，本地离线没有对应服务
        out.push(`w.editorOnly('平台限制:AI');`);
        return;
      case 'set_camera_status':
      case 'set_camera_opcity':
      case 'capature_or_upload_face':
      case 'capture_or_upload_face_pic':
      case 'enable_voice_detection':
        out.push(`w.editorOnly('平台限制:摄像头/语音');`);
        return;
      case 'self_set_boundary':
      case 'self_texture':
      case 'self_set_restitution':
      case 'set_force':
      case 'set_actor_as':
      case 'self_rotate_around':
      case 'self_change_effect_2':
      case 'self_flip':
      case 'stop_midimusic':
      case 'play_midimusic':
      case 'play_midimusic_till_end':
      case 'play_midimusic_column':
      case 'set_midimusic_speed':
      case 'midi_play_num_note':
      case 'change_volume_or_rate_2':
      case 'play_words_audio_wait':
      case 'cloud_lists_replace':
      case 'cloud_lists_index_of':
      case 'set_pen_path':
      case 'set_velocity':
      case 'set_fill_style':
      case 'close_self_dialog':
      case 'sound_color':
      case 'self_set_draggable':
      case 'self_change_pen_color_property':
      case 'self_change_pen_size':
      case 'play_word_audio_wait':
      case 'ai_chat_answer':
      case 'ai_chat_ask':
      case 'set_system_preset':
      case 'new_conversation':
      case 'shadow_number':
      case 'set_volume_or_rate':
      case 'get':
      case 'get_choice_index':
      case 'check_running_device':
      case 'text_select_changeable':
        out.push(`w.editorOnly('${b.type}');`);
        return;
      case 'clone': out.push('w.mirror();'); return;
      case 'self_glide_to': {
        out.push(`w.glideTo(${this.nIn(b.inputs['x'] ?? b.inputs['X'])}, ${this.nIn(b.inputs['y'] ?? b.inputs['Y'])}, ${this.nIn(b.inputs['seconds'] ?? b.inputs['SECONDS'], 1)});`);
        return;
      }
      case 'dispose_clone': out.push('w.disposeClone();'); return;
      case 'break': out.push('break;'); return;
      case 'self_go_forward': {
        out.push(`w.goForward(${num(this.inputExpr(b.inputs['steps'] ?? b.inputs['STEPS']))});`);
        return;
      }
      case 'self_rotate': {
        out.push(`w.rotateBy(${num(this.inputExpr(b.inputs['degrees'] ?? b.inputs['DEGREES']))});`);
        return;
      }
      case 'self_move_to': {
        out.push(`w.moveTo(${num(this.inputExpr(b.inputs['x'] ?? b.inputs['X']))}, ${num(this.inputExpr(b.inputs['y'] ?? b.inputs['Y']))});`);
        return;
      }
      case 'self_set_position_x': case 'self_set_x': {
        out.push(`w.setX(${num(this.inputExpr(b.inputs['value'] ?? b.inputs['VALUE']))});`);
        return;
      }
      case 'self_set_position_y': case 'self_set_y': {
        out.push(`w.setY(${num(this.inputExpr(b.inputs['value'] ?? b.inputs['VALUE']))});`);
        return;
      }
      case 'self_change_coordinate_x': case 'self_change_x': {
        const sign = (b.fields['increase'] ?? b.fields['INCREASE'] ?? 'increase') === 'decrease' ? -1 : 1;
        out.push(`w.setX(w.getX() + ${sign} * ${num(this.inputExpr(b.inputs['value'] ?? b.inputs['VALUE']))});`);
        return;
      }
      case 'self_change_coordinate_y': case 'self_change_y': {
        const sign = (b.fields['increase'] ?? b.fields['INCREASE'] ?? 'increase') === 'decrease' ? -1 : 1;
        out.push(`w.setY(w.getY() + ${sign} * ${num(this.inputExpr(b.inputs['value'] ?? b.inputs['VALUE']))});`);
        return;
      }
      case 'change_variables': case 'variables_change_by': {
        const id = b.fields['variable'] ?? b.fields['VAR'] ?? '';
        const dec = (b.fields['method'] ?? b.fields['METHOD'] ?? 'increase') === 'decrease';
        const val = this.nIn(b.inputs['value'] ?? b.inputs['VALUE'], 1);
        out.push(this.setVarCode(id, `(w.num(${this.getVarCode(id)}) ${dec ? '-' : '+'} ${val})`));
        return;
      }
      case 'self_dialog': {
        out.push(`w.say(${str(this.inputExpr(b.inputs['text'] ?? b.inputs['TEXT']))}, ${num(this.inputExpr(b.inputs['time'] ?? b.inputs['TIME']))}, ${strLit(b.fields['type'] ?? 'talk')});`);
        return;
      }
      case 'self_prev_next_style': {
        out.push(`w.prevNextStyle(${strLit(b.fields['prev_next'] ?? 'next')});`);
        return;
      }
      case 'wait': {
        out.push(`yield ${num(this.exprOf(b, 'time', 0))};`);
        return;
      }
      case 'console_log': {
        out.push(`w.log(${str(this.exprOf(b, 'console_log', ''))});`);
        return;
      }
      case 'controls_if': {
        this.emitIf(b, out);
        return;
      }
      case 'repeat_forever_until': {
        const cond = this.bIn(b.inputs['condition'], false);
        out.push('for (;;) {');
        out.push(`  if (${cond}) break;`);
        this.emitChain(b.statements['DO'] ?? null, out);
        // 同样是每帧一轮，避免位移/计时被放大
        out.push('  yield;');
        out.push('}');
        return;
      }
      case 'self_broadcast':
      case 'broadcast': {
        out.push(`w.dispatch(${str(this.exprOf(b, 'message', ''))});`);
        return;
      }
      case 'self_broadcast_and_wait':
      case 'broadcast_and_wait': {
        out.push(`yield* w.dispatchAndWait(${str(this.exprOf(b, 'message', ''))});`);
        return;
      }
      case 'stamp': {
        out.push(`w.stamp(${str(this.exprOf(b, 'text', ''))}, ${num(this.exprOf(b, 'size', 14))}, ${strLit(b.fields['align'] ?? 'left')});`);
        return;
      }
      case 'clear_drawing': {
        out.push('w.clearDrawing();');
        return;
      }
      case 'self_ask': {
        out.push(`w.ask(${str(this.exprOf(b, 'text', ''))});`);
        return;
      }
      case 'ask_and_choose': {
        const choices: string[] = [];
        for (const k of Object.keys(b.inputs).sort()) {
          if (/^CHOICE\d+$/.test(k)) choices.push(this.inputExpr(b.inputs[k]));
        }
        out.push(`w.askChoices(${str(this.exprOf(b, 'question', ''))}, [${choices.join(', ')}]);`);
        return;
      }
      case 'show':
      case 'hide': {
        out.push(`w.setVisible(w.current, ${b.type === 'show'});`);
        return;
      }
      case 'set_position': {
        out.push(`w.setPosition(w.current, ${num(this.exprOf(b, 'x', 0))}, ${num(this.exprOf(b, 'y', 0))});`);
        return;
      }
      case 'change_position': {
        out.push(`w.changePosition(w.current, ${num(this.exprOf(b, 'x', 0))}, ${num(this.exprOf(b, 'y', 0))});`);
        return;
      }
      case 'set_rotation': {
        out.push(`w.setRotation(w.current, ${num(this.exprOf(b, 'direction', 0))});`);
        return;
      }
      case 'set_scale':
      case 'set_size': {
        out.push(`w.setScale(w.current, ${num(this.exprOf(b, 'size', 100))});`);
        return;
      }
      case 'next_style': {
        out.push('w.nextStyle(w.current);');
        return;
      }
      case 'list_append': {
        const id = this.listRef(b, 'list');
        const val = this.inputExpr(b.inputs['list_item_value']);
        out.push(this.knownLists.has(id) ? `${this.listArr(id)}.push(${val});` : `w.listAppend(${strLit(id)}, ${val});`);
        return;
      }
      case 'list_insert_value': {
        out.push(`w.listInsert(${strLit(this.listRef(b, 'list'))}, ${num(this.inputExpr(b.inputs['list_index']))}, ${this.inputExpr(b.inputs['list_item_value'])});`);
        return;
      }
      case 'replace_list_item': {
        const last = (b.fields['item'] ?? 'any') === 'last';
        const idx = last ? 'null' : num(this.inputExpr(b.inputs['list_index']));
        out.push(`w.listReplace(${strLit(this.listRef(b, 'list'))}, ${idx}, ${this.inputExpr(b.inputs['list_item_value'])});`);
        return;
      }
      case 'delete_list_item': {
        const id = this.listRef(b, 'list');
        const mode = b.fields['item'] ?? 'any';
        if (this.knownLists.has(id) && mode === 'all') { out.push(`${this.listArr(id)}.length = 0;`); return; }
        if (this.knownLists.has(id) && mode === 'last') { out.push(`${this.listArr(id)}.pop();`); return; }
        const idx = mode === 'any' ? this.nIn(b.inputs['list_index']) : 'null';
        out.push(`w.listDelete(${strLit(id)}, ${strLit(mode)}, ${idx});`);
        return;
      }
      case 'list_copy': {
        out.push(`w.listCopy(${strLit(this.listRef(b, 'list'))}, ${strLit(this.listRef(b, 'target_list'))});`);
        return;
      }
      // Kitten 4 的删除列表项：列表引用挂在 params.VAR，模式在 TYPE（all / last / any）
      case 'lists_delete': {
        const id = this.listRef(b, 'VAR');
        const mode = String(b.fields['TYPE'] ?? b.fields['type'] ?? 'all').toLowerCase();
        if (this.knownLists.has(id) && mode === 'all') { out.push(`${this.listArr(id)}.length = 0;`); return; }
        if (this.knownLists.has(id) && (mode === 'last' || mode === 'final')) { out.push(`${this.listArr(id)}.pop();`); return; }
        const idx = b.inputs['INDEX'] ? num(this.inputExpr(b.inputs['INDEX'])) : 'null';
        out.push(`w.listDelete(${strLit(id)}, ${strLit(mode)}, ${idx});`);
        return;
      }
      case 'procedures_2_callnoreturn':
      case 'procedures_callnoreturn': {
        try {
          const proc = this.resolveProc(b);
          out.push(`yield* w.invokeProc(${strLit(proc.id)}, [${this.callArgs(b, proc)}]);`);
        } catch {
          // 官方作品里存在调用块名与定义名不一致的历史遗留：降级为空操作，保证脚本仍可产出
          out.push(`w.editorOnly('missing_proc:${b.fields['NAME'] ?? ''}');`);
        }
        return;
      }
      case 'procedures_2_return_value':
      case 'procedures_return_value': {
        out.push(`return ${this.inputExpr(b.inputs['VALUE'] ?? b.inputs['value'])};`);
        return;
      }
      // ---- 物理世界族：轻量实现（重力/摩擦/边界/矩形碰撞）----
      case 'physics2_set_actor_as':
      case 'self_enable_physics':
      case 'self_physics_enable': {
        const mode = b.fields['physics_body_type'] ?? b.fields['is_enable'] ?? b.fields['VALUE'] ?? '';
        const on = mode === 'attend_physics_world' || mode === 'true' || mode === '1';
        out.push(`w.setPhysics(${on});`);
        return;
      }
      case 'physics2_enable_force':
        out.push(`w.setGravity(${b.fields['is_enable'] !== 'false'});`);
        return;
      case 'physics2_set_boundary':
        out.push(`w.setBoundary(${strLit(b.fields['physics_bound_type'] ?? 'not_bound')});`);
        return;
      case 'self_set_friction':
        out.push(`w.setFriction(${this.nIn(b.inputs['friction'] ?? b.inputs['VALUE'], 0)});`);
        return;
      case 'self_set_mass':
      case 'self_set_density':
        out.push(`w.setMass(${this.nIn(b.inputs['mass'] ?? b.inputs['VALUE'] ?? b.inputs['density'], 1)});`);
        return;
      case 'physics2_set_roughness':
        out.push(`w.setBounce(${this.nIn(b.inputs['value'] ?? b.inputs['VALUE'], 0)});`);
        return;
      case 'physics2_forbid_bump_with': {
        // is_bump 为 false 表示「不碰到它」，即禁掉这一对碰撞
        const forbid = b.fields['is_bump'] !== 'true';
        out.push(`w.forbidBumpWith(${strLit(b.fields['sprite'] ?? '')}, ${forbid});`);
        return;
      }
      case 'physics2_allow_rotate':
      case 'allow_rotate':
        out.push(`w.setAllowRotate(${b.fields['is_allow'] !== 'false'});`);
        return;
      case 'physics2_set_texture':
        return;
      default:
        // 其余物理积木（材质、渲染层等）仍降级，但脚本可以继续跑
        if (b.type.startsWith('physics2_') || b.type.startsWith('self_physics') || b.type.endsWith('_physics')) {
          out.push(`w.editorOnly('${b.type}');`);
          return;
        }
        // 摄像头 / 人脸 / 二维码这类设备积木：标平台限制，不阻断脚本
        if (/camera|face|qrcode/.test(b.type)) {
          out.push(`w.editorOnly('平台限制:摄像头/语音');`);
          return;
        }
        throw new UnsupportedBlock(b.type, b.id);
    }
  }

  /** 循环体是不是在「动」：位移/旋转/造型/克隆/画笔/等待/说话。
   *  这类循环官方是一帧推进一步，必须让出帧，否则动画会在单帧内跑完。 */
  private isAnimatedChain(head: Block | null): boolean {
    const RE = /move|rotate|glide|position|style|costume|clone|mirror|shake|scale|forward|face|bounce|screen|say|wait|pen|stamp|physics|jump|drag/i;
    let b: Block | null = head;
    let guard = 0;
    while (b && guard++ < 200) {
      if (RE.test(b.type)) return true;
      for (const v of Object.values(b.inputs)) {
        if (v.kind === 'block' && RE.test(v.block.type)) return true;
      }
      for (const s of Object.values(b.statements)) {
        if (s && this.isAnimatedChain(s)) return true;
      }
      b = b.next;
    }
    return false;
  }

  private emitIf(b: Block, out: string[]): void {
    // IF0..IF12 必须按数字序，默认字典序会把 IF10 排到 IF2 前面，分支就错位了
    const condKeys = Object.keys(b.inputs)
      .filter((k) => k.startsWith('IF'))
      .sort((x, y) => Number(x.slice(2)) - Number(y.slice(2)));
    const elseBody = b.statements['ELSE'] ?? null;
    if (condKeys.length === 0) {
      if (elseBody) this.emitChain(elseBody, out);
      return;
    }
    condKeys.forEach((ck, i) => {
      const cond = this.bIn(b.inputs[ck]);
      out.push(`${i === 0 ? 'if' : 'else if'} (${cond}) {`);
      // K4 单分支时语句体挂在 statements.DO，多分支才是 DO0/DO1…
      this.emitChain(b.statements[`DO${i}`] ?? (i === 0 ? b.statements['DO'] ?? null : null), out);
      out.push('}');
    });
    if (elseBody) {
      out.push('else {');
      this.emitChain(elseBody, out);
      out.push('}');
    }
  }

  /** 音效 id：各平台键名不一，取值后再退回逐个候选；解析不出就退化成空串，不让整条脚本失败 */
  private audioId(b: Block): string {
    for (const key of ['audio', 'AUDIO', 'audio_id', 'AUDIO_ID', 'sound', 'SOUND', 'value', 'VALUE']) {
      const v = b.inputs[key];
      if (!v) continue;
      try {
        return str(this.inputExpr(v));
      } catch {
        break;
      }
    }
    return strLit(b.fields['audio'] ?? b.fields['AUDIO'] ?? b.fields['audio_id'] ?? '');
  }

  private varId(b: Block): string {    const id = b.fields['variable'] ?? b.fields['VAR'] ?? b.fields['var'] ?? b.fields['VARIABLE'];
    if (!id) throw new UnsupportedBlock(b.type, b.id);
    return id;
  }

  private exprOf(b: Block, input: string, fallback: unknown): string {
    // K4 域块的槽位键名大小写不统一（VALUE / value / TEXT / text），逐个别名都试一遍
    const v = pickInput(b, input);
    return this.inputExpr(v, fallback);
  }

  /** 输入是否必为数字 */
  private isNum(v: InputValue | undefined): boolean {
    if (!v) return false;
    if (v.kind === 'literal') return typeof v.value === 'number';
    return NUMERIC_TYPES.has(v.block.type);
  }

  private isBool(v: InputValue | undefined): boolean {
    if (!v) return false;
    if (v.kind === 'literal') return typeof v.value === 'boolean';
    return BOOLEAN_TYPES.has(v.block.type);
  }

  /** 数字化输入：已知数字则免包装 */
  private nIn(v: InputValue | undefined, fallback: unknown = 0): string {
    const code = this.inputExpr(v, fallback);
    return this.isNum(v) ? code : num(code);
  }

  private bIn(v: InputValue | undefined, fallback: unknown = false): string {
    const code = this.inputExpr(v, fallback);
    return this.isBool(v) ? code : bool(code);
  }

  /** 全局变量直读/直写（固定形状对象属性访问，JIT 可内联；__v/__l 为函数序言局部别名） */
  private getVarCode(id: string): string {
    return this.globals.has(id) ? `(__v[${strLit(id)}] ?? 0)` : `w.getVar(${strLit(id)})`;
  }

  private setVarCode(id: string, value: string): string {
    return this.globals.has(id) ? `__v[${strLit(id)}] = ${value};` : `w.setVar(${strLit(id)}, ${value});`;
  }

  /** 列表数组表达式：已知列表直读 raw */
  private listArr(id: string): string {
    return this.knownLists.has(id) ? `__l[${strLit(id)}]` : `w.getList(${strLit(id)})`;
  }

  private inputExpr(v: InputValue | undefined, fallback: unknown = ''): string {
    if (!v) return JSON.stringify(fallback);
    if (v.kind === 'literal') {
      const value = v.value;
      if (typeof value === 'number') return Number.isFinite(value) ? String(value) : '0';
      return JSON.stringify(value ?? fallback);
    }
    return this.expr(v.block);
  }

  private expr(b: Block): string {
    this.used.add(b.type);
    switch (b.type) {
      case 'math_number':
      case 'math_number_with_dial': {
        const n = Number(b.fields['NUM'] ?? 0);
        return Number.isFinite(n) ? String(n) : '0';
      }
      case 'text':
      case 'multiline_text':
      case 'shadow_text':
        return JSON.stringify(b.fields['TEXT'] ?? '');
      case 'translate':
        // 离线不做真翻译，原样返回待翻译文本
        return this.inputExpr(pickInput(b, 'TEXT') ?? pickInput(b, 'text'), '');
      case 'calculate':
        // 「计算」表达式：离线不解析公式串，返回 0 兜底，避免整条脚本失败
        return '0';
      case 'get_voice_answer':
        return JSON.stringify('');
      case 'get_whole_audios':
        // 「所有音效」这个下拉项：返回一个内部标记，设置音量时作用于全部音效
        return JSON.stringify('__all_audios');
      case 'midi_get':
        return '0';
      case 'logic_boolean':
        return b.fields['BOOL'] === 'true' ? 'true' : 'false';
      case 'variables_get':
        return this.getVarCode(this.varId(b));
      case 'math_arithmetic': {
        const raw = (b.fields['OPERATOR'] ?? b.fields['OP'] ?? b.fields['type'] ?? 'ADD').toUpperCase();
        const op = BIN_OPS[raw] ?? '+';
        return `(${this.nIn(b.inputs['A'])} ${op} ${this.nIn(b.inputs['B'])})`;
      }
      case 'math_modulo':
        return `(w.mod(${num(this.inputExpr(b.inputs['A']))}, ${num(this.inputExpr(b.inputs['B']))}))`;
      case 'math_round': {
        const op = (b.fields['OP'] ?? b.fields['type'] ?? 'ROUND').toUpperCase();
        const fn = (op === 'FLOOR' || op === 'ROUND_DOWN')
          ? 'Math.floor'
          : (op === 'CEIL' || op === 'ROUND_UP') ? 'Math.ceil' : 'Math.round';
        return `(${fn}(${num(this.inputExpr(b.inputs['NUM'] ?? b.inputs['num']))}))`;
      }
      case 'logic_compare': {
        const va = b.inputs['A'];
        const vb = b.inputs['B'];
        const op = CMP_OPS[b.fields['OP'] ?? 'EQ'] ?? '===';
        // 两边都必为数字 → 原生比较，免 w.compare 的类型判定
        if (this.isNum(va) && this.isNum(vb)) {
          return `(${this.inputExpr(va)} ${op} ${this.inputExpr(vb)})`;
        }
        return `w.compare(${this.inputExpr(va)}, ${this.inputExpr(vb)}, ${strLit(op)})`;
      }
      case 'logic_operation': {
        const op = (b.fields['OP'] ?? 'AND').toUpperCase();
        const a = this.bIn(b.inputs['A']);
        const bb = this.bIn(b.inputs['B']);
        return `(${a} ${op === 'OR' ? '||' : '&&'} ${bb})`;
      }
      case 'logic_negate':
        return `(!${this.bIn(b.inputs['BOOL'])})`;
      case 'logic_ternary': {
        // 三元表达式：condition ? ifTrue : ifFalse，值类型不定，两侧原样返回
        const cond = this.bIn(b.inputs['condition']);
        const a = this.inputExpr(b.inputs['ifTrue']);
        const c = this.inputExpr(b.inputs['ifFalse']);
        return `(${cond} ? ${a} : ${c})`;
      }
      case 'text_join': {
        const parts: string[] = [];
        for (const k of Object.keys(b.inputs).sort()) {
          if (k.startsWith('ADD')) parts.push(str(this.inputExpr(b.inputs[k])));
        }
        return parts.length ? `(${parts.join(' + ')})` : "''";
      }
      case 'convert_type': {
        // 字段名待官方确认：兼容 TYPE / type
        const t = (b.fields['TYPE'] ?? b.fields['type'] ?? 'number').toLowerCase();
        const v = this.inputExpr(b.inputs['value'] ?? b.inputs['VALUE'] ?? b.inputs['text'] ?? b.inputs['TEXT']);
        if (t.includes('string') || t === 'str') return str(v);
        if (t.includes('bool')) return bool(v);
        return num(v);
      }
      case 'get_answer':
        return 'w.answer';
      case 'get_choice_and_index':
        return 'w.choiceIndex';
      case 'list_length':
        return `${this.listArr(this.listRef(b, 'list'))}.length`;
      case 'list_item':
        return `w.listItem(${strLit(this.listRef(b, 'list'))}, ${this.nIn(b.inputs['list_index'])})`;
      case 'list_index_of':
        return `w.listIndexOf(${strLit(this.listRef(b, 'list'))}, ${this.inputExpr(b.inputs['list_item_value'])})`;
      case 'list_is_exist':
        return `w.listIsExist(${strLit(this.listRef(b, 'list'))}, ${this.inputExpr(b.inputs['list_item_value'])})`;
      case 'procedures_2_callreturn':
      case 'procedures_callreturn': {
        const proc = this.resolveProc(b);
        return `(yield* w.invokeProc(${strLit(proc.id)}, [${this.callArgs(b, proc)}]))`;
      }
      case 'procedures_2_parameter':
      case 'procedures_parameter': {
        const pname = b.fields['param_name'] ?? b.fields['PARAM'] ?? b.fields['name'] ?? '';
        if (this.paramIndex && this.paramIndex.has(pname)) return `__args[${this.paramIndex.get(pname)}]`;
        throw new UnsupportedBlock(b.type, b.id);
      }
      case 'procedure_boolean':
        // KN 条件插槽里的布尔常量块
        return b.fields['VALUE'] === 'true' || b.fields['VALUE'] === '1' ? 'true' : 'false';
      case 'limit_length_text':
        // 「限制长度的文本」实为带 TEXT 字段的文本常量块
        return strLit(b.fields['TEXT'] ?? b.fields['text'] ?? '');
      case 'broadcast_input':
        // 广播名下拉影子：值在父块字段里，这里只作空字符串兜底
        return strLit(b.fields['NAME'] ?? b.fields['name'] ?? '');
      case 'translate_result':
        // 在线翻译结果：离线播放器没有翻译服务，按空串处理（体检会标近似）
        return "''";
      case 'capture_or_upload_face_pic':
        // 摄像头拍照/上传人脸：需要硬件与云端识别，返回空图占位
        return "''";
      case 'get_face_age':
      case 'get_face_gender':
      case 'get_face_expression':
      case 'turn_on_the_qrcode_camera':
        // 人脸/二维码识别依赖官方云服务
        return "''";
      case 'color_size_slider':
        return '0';
      case 'timer':
        return 'w.timerValue()';
      // ---- K4 4.11 线上作品的别名积木 ----
      case 'mouse_down':
        return 'w.mouseDown()';
      case 'mouse_click':
        // 「鼠标点击了 <角色>」：参数 actor 为空/__self 表示当前角色
        return `w.clickedOn(${strLit(b.fields['__p_actor'] ?? b.fields['actor'] ?? '')})`;
      case 'get_3':
        // 「获取 <角色> 的 <属性>」：摇杆类作品靠它读指针相对底盘的位移，返回 0 会让整套操作失灵
        return `w.actorProp(${strLit(b.fields['sprite'] ?? b.fields['SPRITE'] ?? '')}, ${strLit(b.fields['attribute'] ?? b.fields['ATTRIBUTE'] ?? '0')})`;
      case 'cloud_variables_get':
      case 'cloud_lists_length':
      case 'cloud_lists_get_value':
        return '0';
      case 'cloud_lists_is_exist':
        return `w.listIsExist(${strLit(this.listRef(b, 'VAR'))}, ${this.inputExpr(b.inputs['VALUE'])})`;
      case 'lists_index_of':
        return `w.listIndexOf(${strLit(this.listRef(b, 'VAR'))}, ${this.inputExpr(b.inputs['VALUE'] ?? b.inputs['list_item_value'])})`;
      case 'is_ranking_show_hide':
        return 'false';
      // 碰到颜色：需要舞台像素采样，P3 渲染阶段实现；先返回 false 保证可编译
      case 'bump_into_color':
        // 「碰到颜色?」：按舞台真实像素判断（三消类作品全靠它判连线）
        return `w.bumpIntoColor(${strLit(b.fields['sprite'] ?? b.fields['actor'] ?? '__self')}, ${strLit(b.fields['color'] ?? b.fields['COLOR'] ?? '')})`;
      // K3 里少数积木同时存在语句/表达式两种用法，表达式位置统一静默降级
      case 'logic_empty':
        return 'undefined';
      case 'get':
      case 'get_choice_index':
      case 'text_select_changeable':
      case 'text_select_changeable_2':
      case 'auto_player_run_game_ai':
        return '0';
      case 'connected_users_get':
        return '0';
      case 'get_current_scene':
        // 参数位上的「场景」取值器：返回该场景 id 字符串（供 switch_to_screen 使用）
        return strLit(sceneIdOf(b));
      case 'get_current_costume':
        return 'w.currentCostume()';
      case 'get_time':
        return `w.timePart(${strLit(b.fields['op'] ?? '')})`;
      case 'self_distance_to':
        return `w.distanceToName(${this.exprOf(b, 'sprite', '')})`;
      case 'distance_to':
        return `w.distanceToName(${strLit(b.fields['sprite'] ?? '')})`;
      case 'received_broadcast':
      case 'self_listen_value':
        return 'w.broadcastParam';
      case 'math_function': {
        const op = (b.fields['OP'] ?? b.fields['op'] ?? 'abs').toLowerCase();
        const v = this.nIn(b.inputs['NUM'] ?? b.inputs['num'] ?? b.inputs['VALUE'], 0);
        // 编号语义待官方核对；已知 6 = 2 的 N 次方（二进制位权）
        if (String(b.fields['TYPE'] ?? b.fields['type'] ?? '') === '6') return `(Math.pow(2, ${v}))`;
        if (op === 'sqrt') return `Math.sqrt(Math.max(0, ${v}))`;
        if (op === 'floor') return `Math.floor(${v})`;
        if (op === 'ceiling') return `Math.ceil(${v})`;
        if (op === 'ln') return `Math.log(Math.max(1e-9, ${v}))`;
        return `Math.abs(${v})`;
      }
      case 'check_key':
        // 键名/键码可能挂在输入槽，也可能直接挂在字段上（"65" 这种键码）
        return `w.keyDown(${this.exprOf(b, 'key', b.fields['key'] ?? b.fields['KEY'] ?? b.fields['__p_key'] ?? '')})`;
      case 'check_screen': {
        // 「屏幕是 X」判断 + is_stay 决定是否取反（"false" = 不是 X）
        const cond = this.exprOf(b, 'screen', 'true');
        const stay = (b.fields['is_stay'] ?? b.fields['__p_is_stay'] ?? 'true') !== 'false';
        return stay ? `(${cond})` : `(!(${cond}))`;
      }
      case 'check_sence':
        return `w.sceneName() === ${this.exprOf(b, 'scene', b.fields['SCENE'] ?? '')}`;
      case 'check_running_device':
        return 'true';
      case 'divisible_by': {
        // 「a 能被 b 整除」：两个输入在 A / B
        const a = this.nIn(b.inputs['A'] ?? b.inputs['a'] ?? b.inputs['NUM1'], 0);
        const c = this.nIn(b.inputs['B'] ?? b.inputs['b'] ?? b.inputs['NUM2'], 1);
        return `((${c}) !== 0 && ((${a}) % (${c})) === 0)`;
      }
      case 'get_stage_info':
        return '0';
      case 'get_camera_data':
        return '0';
      case 'cloud_lists_index_of':
        return `w.listIndexOf(${strLit(this.listRef(b, 'VAR'))}, ${this.inputExpr(b.inputs['VALUE'] ?? b.inputs['INDEX'])})`;
      case 'shadow_number':
        return '0';
      case 'ai_chat_answer':
        return '""';
      case 'get_sensing_current_scene':
        // 布尔判断器：当前屏幕是否等于指定场景 id
        return `w.sceneIdIs(${strLit(sceneIdOf(b))})`;
      case 'bump':
        return `w.bumping(${this.exprOf(b, 'sprite1', '')}, ${this.exprOf(b, 'sprite2', '')})`;
      case 'math_number_property':
        return 'false';
      case 'get_current_clone_index':
        return 'w.cloneIndexOf()';
      case 'get_clone_num':
        return 'w.cloneNum()';
      case 'user_id_get':
        return '0';
      case 'username_get':
        return 'w.userName';
      case 'coordinate_of_sprite':
        return `w.coordOfSprite(${strLit(b.fields['sprite'] ?? '--self')}, ${strLit(b.fields['coordinate'] ?? 'x')})`;
      case 'bump_into':
        return `w.bumpInto(${strLit(b.fields['sprite1'] ?? b.fields['sprite'] ?? '')})`;
      case 'style_of_sprite':
        return `w.styleNameOf(${strLit(b.fields['sprite'] ?? '--self')})`;
      case 'script_variables_value':
        return `w.scriptVar(${strLit(b.fields['TEXT'] ?? b.fields['name'] ?? '')})`;
      // ---- Kitten 3 专有表达式 ----
      case 'k3_attr':
        return `w.attrOf(${strLit(b.fields['sprite'] ?? '--self')}, ${strLit(b.fields['attribute'] ?? '1')})`;
      case 'k3_out_of_boundary':
        return 'w.outOfBoundary()';
      case 'k3_list_ref':
        return `w.getList(${strLit(this.listRef(b, 'VAR'))})`;
      case 'k3_list_value':
        return `w.listGetValue(${strLit(this.listRef(b, 'VAR'))}, ${strLit(b.fields['TYPE'] ?? 'any')}, ${this.nIn(b.inputs['INDEX'] ?? b.inputs['list_index'], 1)})`;
      case 'get_mouse_info':
        return (b.fields['type'] ?? 'x').toLowerCase() === 'y' ? 'w.pointerY' : 'w.pointerX';
      case 'pure_list_get':
        return this.listArr(this.listRef(b, 'list'));
      case 'list_get':
        return `w.listItem(${strLit(this.listRef(b, 'list'))}, ${this.nIn(b.inputs['list_index'] ?? b.inputs['INDEX'] ?? b.inputs['index'] ?? b.inputs['index_value'])})`;
      case 'get_audios':
        // 「选一个音效」下拉块：值在 fields.sound_id，直接当字符串字面量用
        return strLit(b.fields['sound_id'] ?? b.fields['SOUND_ID'] ?? b.fields['audio_id'] ?? '');
      case 'appearance_of_sprite':
      case 'effect_of_sprite':
      case 'get_play_audio':
      case 'get_stop_audio':
      case 'get_styles':
      case 'get_screens':
      case 'get_orientation':
      case 'user_info_of_th':
      case 'user_ranking_info':
      case 'script_variables_param':
      case 'procedures_2_stable_parameter':
        return '0';
      case 'get_clone_index_property':
        return `w.cloneProperty(${this.exprOf(b, 'index', '0')}, ${strLit(b.fields['sprite'] ?? '--self')}, ${this.exprOf(b, 'attribute', '0')})`;
      case 'on_bump_actor_value':
      case 'sprite_effect_value':
        return `w.actorEffect(${strLit(b.fields['sprite'] ?? '--self')}, ${this.exprOf(b, 'attribute', '0')})`;
      case 'text_contain':
        return 'false';
      case 'out_of_boundary':
        return 'false';
      case 'random':
        return `w.random(${this.nIn(b.inputs['from'] ?? b.inputs['min'] ?? b.inputs['A'], 1)}, ${this.nIn(b.inputs['to'] ?? b.inputs['max'] ?? b.inputs['B'], 10)})`;
      case 'math_single': {
        const op = (b.fields['op'] ?? b.fields['OP'] ?? 'abs').toLowerCase();
        const inner = this.nIn(b.inputs['NUM'] ?? b.inputs['num']);
        const fn = op === 'sqrt' ? `Math.sqrt(Math.max(0, ${inner}))`
          : op === 'abs' ? `Math.abs(${inner})`
            : op === 'floor' ? `Math.floor(${inner})`
              : op === 'ceiling' ? `Math.ceil(${inner})`
                : op === 'ln' ? `Math.log(Math.max(1e-9, ${inner}))`
                  : op === 'log' ? `Math.log10(Math.max(1e-9, ${inner}))`
                    : op === 'sin' || op === 'cos' || op === 'tan' ? `Math.${op}(${inner} * Math.PI / 180)`
                      : `Math.abs(${inner})`;
        return fn;
      }
      case 'get_choice_or_index':
        return 'w.choiceIndex';
      case 'random_num':
        return `w.random(${num(this.inputExpr(b.inputs['from'] ?? b.inputs['A']))}, ${num(this.inputExpr(b.inputs['to'] ?? b.inputs['B']))})`;
      case 'traverse_number_value':
      case 'traverse_number_param':
        return `w.loopGet(${strLit(b.fields['TEXT'] ?? 'index')})`;
      case 'text_split':
        return `w.splitText(${str(this.inputExpr(b.inputs['TEXT_TO_SPLIT'] ?? b.inputs['text']))}, ${str(this.inputExpr(b.inputs['SPLIT_TEXT'] ?? b.inputs['separator'] ?? b.inputs['sep']))})`;
      case 'text_select':
        return `w.textSelect(${this.inputExpr(b.inputs['text'] ?? b.inputs['TEXT'])}, ${this.nIn(b.inputs['start_index'] ?? b.inputs['INDEX'])}${b.inputs['end_index'] || b.inputs['END'] ? `, ${this.nIn(b.inputs['end_index'] ?? b.inputs['END'])}` : ''})`;
      case 'text_length':
        return `w.textLength(${this.inputExpr(b.inputs['text'] ?? b.inputs['TEXT'])})`;
      case 'math_trig': {
        const t = String(b.fields['type'] ?? b.fields['TYPE'] ?? 'sin').toLowerCase();
        const v = `(${num(this.inputExpr(b.inputs['num'] ?? b.inputs['NUM'] ?? b.inputs['value']))} * Math.PI / 180)`;
        const fn = t === 'cos' ? 'Math.cos' : t === 'tan' ? 'Math.tan'
          : t === 'asin' ? 'Math.asin' : t === 'acos' ? 'Math.acos' : t === 'atan' ? 'Math.atan' : 'Math.sin';
        if (t.startsWith('a')) return `(${fn}(${num(this.inputExpr(b.inputs['num'] ?? b.inputs['NUM']))}) * 180 / Math.PI)`;
        return `((${fn}(${v}) + 0))`;
      }
      default:
        if (b.type.startsWith('physics2_') || b.type.startsWith('self_physics') || b.type.endsWith('_physics')) return '0';
        // 摄像头 / 人脸 / 二维码这类感知积木一律走空值，别让整条脚本编译失败
        if (/camera|face|qrcode/.test(b.type)) return "''";
        throw new UnsupportedBlock(b.type, b.id);
    }
  }

  /** 列表引用：优先输入块里的列表标识，回退自身字段 */
  private listRef(b: Block, inputName: string): string {
    // 列表输入的键在四平台间不一致（list / VAR / LIST），找不到指定键时回退到其它常见键
    const pick = b.inputs[inputName] ? inputName : b.inputs['list'] ? 'list' : b.inputs['VAR'] ? 'VAR' : inputName;
    const v = b.inputs[pick];
    if (v && v.kind === 'block') {
      const f = v.block.fields;
      const id = f['list'] ?? f['LIST'] ?? f['variable'] ?? f['VAR'] ?? f['name'];
      if (id) return id;
    } else if (v && v.kind === 'literal') {
      if (typeof v.value === 'string' && v.value) return v.value;
      return LIST_FALLBACK;
    }
    const own = b.fields['list'] ?? b.fields['LIST'] ?? b.fields['variable'] ?? b.fields['VAR'];
    if (own) return own;
    // 列表下拉影子块解析异常时不整条脚本失败：退化为空列表
    return LIST_FALLBACK;
  }

  private resolveProc(b: Block): Procedure {
    const defId = b.mutation ? /def_id="([^"]+)"/.exec(b.mutation)?.[1] : undefined;
    const name = b.fields['NAME'] ?? b.fields['name'] ?? '';
    const hit = (defId ? this.procedures.get(defId) : undefined)
      ?? [...this.procedures.values()].find((p) => p.name === name || p.id === name);
    if (!hit) throw new UnsupportedBlock(b.type, b.id);
    return hit;
  }

  private callArgs(b: Block, proc: Procedure): string {
    return proc.params
      .map((p) => this.inputExpr(b.inputs[p.id], p.kind === 'String' ? '' : 0))
      .join(', ');
  }
}
