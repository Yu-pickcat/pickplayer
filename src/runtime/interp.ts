/** 解释器兜底：编译器不支持的脚本，逐块解释执行（慢但能跑）。 */

import type { Block, Script } from '../core/model';
import type { RuntimeActor, World } from './world';

interface Ctx {
  /** 当前过程调用的实参 */
  args: unknown[];
  /** 当前过程定义（取参数名 → 下标） */
  proc?: { id: string; name: string; params: { id: string; name: string; kind: string }[] };
}

/** 列表引用：输入块里的列表标识优先，回退自身字段 */
class BreakSignal {}
function listRef(b: Block, name: string, w: World): string {
  const v = b.inputs[name];
  if (v && v.kind === 'block') {
    const f = v.block.fields;
    const id = f['list'] ?? f['LIST'] ?? f['variable'] ?? f['VAR'] ?? f['name'];
    if (id) return id;
  } else if (v && v.kind === 'literal' && typeof v.value === 'string' && v.value) {
    return v.value;
  }
  const own = b.fields['list'] ?? b.fields['LIST'] ?? b.fields['variable'] ?? b.fields['VAR'];
  if (!own) throw new Error(`列表引用缺失：${b.type}`);
  void w;
  return own;
}

function resolveProc(w: World, b: Block) {
  const defId = b.mutation ? /def_id="([^"]+)"/.exec(b.mutation)?.[1] : undefined;
  const name = b.fields['NAME'] ?? b.fields['name'] ?? '';
  const hit = w.findProc(defId ?? '') ?? w.findProc(name);
  if (!hit) throw new Error(`未定义的过程：${name || b.id}`);
  return hit;
}

function evalExpr(w: World, b: Block, ctx: Ctx): unknown {
  switch (b.type) {
    case 'math_number':
    case 'math_number_with_dial':
      return Number(b.fields['NUM'] ?? 0);
    case 'text':
    case 'multiline_text':
    case 'shadow_text':
      return b.fields['TEXT'] ?? '';
    case 'logic_boolean':
      return b.fields['BOOL'] === 'true';
    case 'variables_get':
      return w.getVar(b.fields['variable'] ?? b.fields['VAR'] ?? '');
    case 'color_size_slider':
      return 0;
    case 'timer':
      return w.timerValue();
    case 'traverse_number_value':
    case 'traverse_number_param':
      return w.loopGet(b.fields['TEXT'] ?? 'index');
    case 'text_split':
      return w.splitText(evalInput(w, b, 'TEXT_TO_SPLIT', ctx), evalInput(w, b, 'SPLIT_TEXT', ctx));
    case 'text_select':
      return w.textSelect(
        evalInput(w, b, 'text', ctx),
        evalInput(w, b, 'start_index', ctx),
        b.inputs['end_index'] || b.inputs['END'] ? evalInput(w, b, 'end_index', ctx) : undefined,
      );
    case 'text_length':
      return w.textLength(evalInput(w, b, 'text', ctx));
    case 'math_trig': {
      const t = String(b.fields['type'] ?? 'sin').toLowerCase();
      const deg = w.num(evalInput(w, b, 'num', ctx));
      if (t === 'cos') return Math.cos(deg * Math.PI / 180);
      if (t === 'tan') return Math.tan(deg * Math.PI / 180);
      if (t === 'asin') return Math.asin(deg) * 180 / Math.PI;
      if (t === 'acos') return Math.acos(deg) * 180 / Math.PI;
      if (t === 'atan') return Math.atan(deg) * 180 / Math.PI;
      return Math.sin(deg * Math.PI / 180);
    }
    case 'math_function': {
      const t = String(b.fields['type'] ?? '');
      if (t === '6') return Math.pow(2, w.num(evalInput(w, b, 'num', ctx)));
      throw new Error(`解释器不支持的数学函数 type=${t}`);
    }
    case 'math_arithmetic': {
      const a = w.num(evalInput(w, b, 'A', ctx));
      const c = w.num(evalInput(w, b, 'B', ctx));
      const op = (b.fields['OPERATOR'] ?? b.fields['OP'] ?? b.fields['type'] ?? 'ADD').toUpperCase();
      switch (op) {
        case 'SUB': case 'SUBTRACT': return a - c;
        case 'MUL': case 'MULTIPLY': return a * c;
        case 'DIV': case 'DIVIDE': return c === 0 ? 0 : a / c;
        default: return a + c;
      }
    }
    case 'math_modulo':
      return w.mod(w.num(evalInput(w, b, 'A', ctx)), w.num(evalInput(w, b, 'B', ctx)));
    case 'math_round': {
      const n = w.num(evalInput(w, b, 'NUM', ctx));
      const op = (b.fields['OP'] ?? b.fields['type'] ?? 'ROUND').toUpperCase();
      return (op === 'FLOOR' || op === 'ROUND_DOWN') ? Math.floor(n)
        : (op === 'CEIL' || op === 'ROUND_UP') ? Math.ceil(n) : Math.round(n);
    }
    case 'logic_compare': {
      const raw = (b.fields['OP'] ?? 'EQ').toUpperCase();
      const op = ({ EQ: '===', NEQ: '!==', LT: '<', LTE: '<=', GT: '>', GTE: '>=' } as Record<string, string>)[raw] ?? raw;
      return w.compare(evalInput(w, b, 'A', ctx), evalInput(w, b, 'B', ctx), op);
    }
    case 'logic_operation': {
      const a = w.bool(evalInput(w, b, 'A', ctx));
      const c = w.bool(evalInput(w, b, 'B', ctx));
      return (b.fields['OP'] ?? 'AND').toUpperCase() === 'OR' ? a || c : a && c;
    }
    case 'logic_negate':
      return !w.bool(evalInput(w, b, 'BOOL', ctx));
    case 'logic_ternary':
      return w.bool(evalInput(w, b, 'condition', ctx))
        ? evalInput(w, b, 'ifTrue', ctx)
        : evalInput(w, b, 'ifFalse', ctx);
    case 'text_join': {
      let s = '';
      for (const k of Object.keys(b.inputs).sort()) if (k.startsWith('ADD')) s += w.str(evalInput(w, b, k, ctx));
      return s;
    }
    case 'convert_type': {
      const t = (b.fields['TYPE'] ?? b.fields['type'] ?? 'number').toLowerCase();
      const v = evalInput(w, b, 'value', ctx) !== '' ? evalInput(w, b, 'value', ctx) : evalInput(w, b, 'text', ctx);
      if (t.includes('string') || t === 'str') return w.str(v);
      if (t.includes('bool')) return w.bool(v);
      return w.num(v);
    }
    case 'get_answer':
      return w.answer;
    case 'get_choice_and_index':
      return w.choiceIndex;
    case 'list_length':
      return w.getList(listRef(b, 'list', w)).length;
    case 'list_item':
      return w.listItem(listRef(b, 'list', w), evalInput(w, b, 'list_index', ctx));
    case 'list_index_of':
      return w.listIndexOf(listRef(b, 'list', w), evalInput(w, b, 'list_item_value', ctx));
    case 'list_is_exist':
      return w.listIsExist(listRef(b, 'list', w), evalInput(w, b, 'list_item_value', ctx));
    case 'procedures_2_callreturn':
    case 'procedures_callreturn': {
      const proc = resolveProc(w, b);
      const args = proc.params.map((p) => evalInput(w, b, p.id, ctx));
      // 解释路径用同步驱动：过程体里的等待按 0 处理（编译器路径才是主路径）
      return w.invokeProcSync(proc.id, args);
    }
    case 'procedures_2_parameter':
    case 'procedures_parameter': {
      const pname = b.fields['param_name'] ?? b.fields['PARAM'] ?? b.fields['name'] ?? '';
      const idx = b.mutation ? /index="(\d+)"/.exec(b.mutation)?.[1] : undefined;
      if (idx !== undefined) return ctx.args[Number(idx)];
      const pi = ctx.proc ? ctx.proc.params.findIndex((p) => p.name === pname) : -1;
      return pi >= 0 ? ctx.args[pi] : 0;
    }
    case 'random_num':
      return w.random(w.num(evalInput(w, b, 'from', ctx)), w.num(evalInput(w, b, 'to', ctx)));
    // 输入类传感：解释路径必须和编译路径同语义，否则按了键、点了屏都判成 false
    case 'check_key':
      return w.keyDown(evalInput(w, b, 'key', ctx) || b.fields['key'] || b.fields['KEY'] || '');
    case 'mouse_down':
      return w.mouseDown();
    case 'mouse_click':
      return w.clickedOn(b.fields['actor'] ?? b.fields['__p_actor'] ?? '');
    case 'check_screen': {
      const cond = w.bool(evalInput(w, b, 'screen', ctx));
      const stay = (b.fields['is_stay'] ?? 'true') !== 'false';
      return stay ? cond : !cond;
    }
    case 'get_sensing_current_scene':
      return w.sceneIdIs(b.fields['scene'] ?? b.fields['__p_scene'] ?? '');
    case 'get_current_scene':
      return b.fields['scene'] ?? b.fields['__p_scene'] ?? '';
    case 'get_3':
      return w.actorProp(b.fields['sprite'] ?? b.fields['SPRITE'] ?? '', b.fields['attribute'] ?? b.fields['ATTRIBUTE'] ?? '0');
    default:
      throw new Error(`解释器不支持的表达式积木：${b.type}`);
  }
}

function evalInput(w: World, b: Block, name: string, ctx: Ctx): unknown {
  // K4 域块槽位大小写不统一（VALUE / value / TEXT），与编译器保持同一套别名回退
  const v = b.inputs[name] ?? b.inputs[name.toUpperCase()] ?? b.inputs[name.toLowerCase()];
  if (!v) return '';
  return v.kind === 'literal' ? v.value : evalExpr(w, v.block, ctx);
}

export function* interpretScript(w: World, actor: RuntimeActor, script: Script): Generator<unknown, void, unknown> {
  yield* interpretChain(w, actor, script.body, { args: [] });
}

/** 供调度器每帧轮询 when 条件用：求值布尔表达式，异常视为 false */
export function evalCondition(w: World, b: unknown): boolean {
  if (!b || typeof b !== 'object') return false;
  try {
    return Boolean(evalExpr(w, b as Block, { args: [] }));
  } catch {
    return false;
  }
}

/** 解释版过程：每次调用新建参数帧，递归安全 */
export function makeInterpretedProcedure(id: string): (w: World, a: RuntimeActor | null, args: unknown[]) => Generator<unknown, unknown, unknown> {
  return function* (w: World, a: RuntimeActor | null, args: unknown[]): Generator<unknown, unknown, unknown> {
    const proc = w.procs.get(id);
    if (!proc) throw new Error(`未定义的过程：${id}`);
    const ctx: Ctx = { args, proc };
    w.procDepth++;
    try {
      const r = yield* interpretChain(w, a ?? (w.current as RuntimeActor), (proc.body ?? null) as never, ctx);
      return r instanceof ProcReturn ? r.value : undefined;
    } finally {
      w.procDepth--;
    }
  };
}

function* interpretChain(w: World, actor: RuntimeActor, block: Block | null, ctx: Ctx): Generator<unknown, unknown, unknown> {
  let cur = block;
  let guard = 0;
  while (cur) {
    if (guard++ > 5000) return;
    const r = yield* interpretStatement(w, actor, cur, ctx);
    if (r instanceof ProcReturn) return r;
    cur = cur.next;
  }
}

/** 过程 return 语句的载荷 */
class ProcReturn {
  constructor(readonly value: unknown) {}
}

function* interpretStatement(w: World, actor: RuntimeActor, b: Block, ctx: Ctx): Generator<unknown, unknown, unknown> {
  switch (b.type) {
    case 'variables_set':
      w.setVar(b.fields['variable'] ?? b.fields['VAR'] ?? '', evalInput(w, b, 'value', ctx));
      return;
    case 'variables_change':
      w.setVar(
        b.fields['variable'] ?? b.fields['VAR'] ?? '',
        w.num(w.getVar(b.fields['variable'] ?? b.fields['VAR'] ?? '')) + w.num(evalInput(w, b, 'value', ctx)),
      );
      return;
    case 'wait':
      yield w.num(evalInput(w, b, 'time', ctx));
      return;
    case 'wait_until': {
      // 等待直到条件成立：每帧检查一次，成立即继续
      const key = b.inputs['condition'] !== undefined ? 'condition' : 'CONDITION';
      while (!w.bool(evalInput(w, b, key, ctx))) {
        if (w.gate()) yield 0;
      }
      return;
    }
    case 'console_log':
      w.log(evalInput(w, b, 'console_log', ctx));
      return;
    case 'controls_if': {
      const condKeys = Object.keys(b.inputs)
        .filter((k) => k.startsWith('IF'))
        .sort((x, y) => Number(x.slice(2)) - Number(y.slice(2)));
      let done = false;
      for (let i = 0; i < condKeys.length; i++) {
        if (w.bool(evalInput(w, b, condKeys[i], ctx))) {
          { const __r = yield* interpretChain(w, actor, b.statements[`DO${i}`] ?? (i === 0 ? b.statements['DO'] ?? null : null), ctx); if (__r instanceof ProcReturn) return __r; }
          done = true;
          break;
        }
      }
      if (!done) { const __r = yield* interpretChain(w, actor, b.statements['ELSE'] ?? null, ctx); if (__r instanceof ProcReturn) return __r; }
      return;
    }
    case 'repeat_forever_until': {
      while (!w.bool(evalInput(w, b, 'condition', ctx))) {
        if (w.gate()) yield;
        { const __r = yield* interpretChain(w, actor, b.statements['DO'] ?? null, ctx); if (__r instanceof ProcReturn) return __r; }
      }
      return;
    }
    case 'self_broadcast':
    case 'broadcast':
      w.dispatch(w.str(evalInput(w, b, 'message', ctx)));
      return;
    case 'self_broadcast_and_wait':
    case 'broadcast_and_wait':
      w.dispatch(w.str(evalInput(w, b, 'message', ctx)));
      yield 0;
      return;
    case 'stamp':
      w.stamp(w.str(evalInput(w, b, 'text', ctx)), w.num(evalInput(w, b, 'size', ctx)), b.fields['align'] ?? 'left');
      return;
    case 'clear_drawing':
      w.clearDrawing();
      return;
    case 'self_ask':
      w.ask(w.str(evalInput(w, b, 'text', ctx)));
      return;
    case 'ask_and_choose': {
      const choices: string[] = [];
      for (const k of Object.keys(b.inputs).sort()) {
        if (/^CHOICE\d+$/.test(k)) choices.push(w.str(evalInput(w, b, k, ctx)));
      }
      w.askChoices(w.str(evalInput(w, b, 'question', ctx)), choices);
      return;
    }
    case 'show':
      w.setVisible(actor, true);
      return;
    case 'hide':
      w.setVisible(actor, false);
      return;
    case 'set_position':
      w.setPosition(actor, w.num(evalInput(w, b, 'x', ctx)), w.num(evalInput(w, b, 'y', ctx)));
      return;
    case 'change_position':
      w.changePosition(actor, w.num(evalInput(w, b, 'x', ctx)), w.num(evalInput(w, b, 'y', ctx)));
      return;
    case 'set_rotation':
      w.setRotation(actor, w.num(evalInput(w, b, 'direction', ctx)));
      return;
    case 'set_scale':
    case 'set_size':
      w.setScale(actor, w.num(evalInput(w, b, 'size', ctx)));
      return;
    case 'next_style':
      w.nextStyle(actor);
      return;
    case 'self_prev_next_style':
      w.prevNextStyle(b.fields['prev_next'] ?? 'next');
      return;
    case 'traverse_number': {
      const from = w.num(evalInput(w, b, 'from', ctx));
      const to = w.num(evalInput(w, b, 'to', ctx));
      const by = w.num(evalInput(w, b, 'by', ctx)) || 1;
      const v = b.inputs['value'];
      const name = v && v.kind === 'block' ? v.block.fields['TEXT'] ?? 'index' : 'index';
      for (let i = from; by > 0 ? i <= to : i >= to; i += by) {
        w.loopVars[name] = i;
        if (w.gate()) yield;
        { const __r = yield* interpretChain(w, actor, b.statements['DO'] ?? null, ctx); if (__r instanceof ProcReturn) return __r; }
      }
      return;
    }
    case 'repeat_n_times': {
      const n = w.num(evalInput(w, b, 'times', ctx));
      try {
        for (let i = 0; i < n; i++) {
          if (w.gate()) yield;
          { const __r = yield* interpretChain(w, actor, b.statements['DO'] ?? null, ctx); if (__r instanceof ProcReturn) return __r; }
        }
      } catch (e) {
        if (!(e instanceof BreakSignal)) throw e;
      }
      return;
    }
    case 'repeat_forever': {
      try {
        while (true) {
          if (w.gate()) yield;
          { const __r = yield* interpretChain(w, actor, b.statements['DO'] ?? null, ctx); if (__r instanceof ProcReturn) return __r; }
        }
      } catch (e) {
        if (!(e instanceof BreakSignal)) throw e;
      }
      return;
    }
    case 'warp':
      { const __r = yield* interpretChain(w, actor, b.statements['DO'] ?? null, ctx); if (__r instanceof ProcReturn) return __r; }
      return;
    case 'self_set_pen_color':
      w.setPenColor(b.fields['color'] ?? '#333333');
      return;
    case 'self_set_pen_size':
      w.setPenSize(evalInput(w, b, 'size', ctx));
      return;
    case 'self_pen_down':
      w.penDown();
      return;
    case 'self_pen_up':
      w.penUp();
      return;
    case 'self_appear':
      w.appear(evalInput(w, b, 'show_hide', ctx));
      return;
    case 'self_move_specify':
      w.moveSpecify(evalInput(w, b, 'x', ctx), evalInput(w, b, 'y', ctx));
      return;
    case 'self_set_effect':
      w.setEffect(evalInput(w, b, 'effect', ctx), evalInput(w, b, 'value', ctx));
      return;
    case 'self_change_effect':
      w.changeEffect(evalInput(w, b, 'effect', ctx), evalInput(w, b, 'value', ctx));
      return;
    case 'self_clear_effects':
      w.clearEffects();
      return;
    case 'set_screen_transition':
      w.switchScreen(evalInput(w, b, 'screen', ctx));
      return;
    case 'set_timer_state':
      w.setTimerRunning(evalInput(w, b, 'state', ctx));
      return;
    case 'show_hide_timer':
      w.showHud('timer', evalInput(w, b, 'show', ctx));
      return;
    case 'show_hide_variables':
      w.showHud('variables', evalInput(w, b, 'show', ctx));
      return;
    case 'mirror':
      w.mirror();
      return;
    case 'global_animation':
    case 'update_ranking':
    case 'show_hide_ranking':
    case 'color_size_slider':
      w.editorOnly(b.type);
      return;
    case 'self_gradually_show_hide':
      w.appear(evalInput(w, b, 'show_hide', ctx));
      return;
    case 'switch_to_screen':
      w.switchScreen(evalInput(w, b, 'screen', ctx));
      return;
    case 'self_glide_to':
      w.glideTo(evalInput(w, b, 'x', ctx), evalInput(w, b, 'y', ctx), evalInput(w, b, 'seconds', ctx));
      return;
    case 'dispose_clone':
      w.disposeClone();
      return;
    case 'break':
      throw new BreakSignal();
    case 'sync_tell': {
      const secs = w.num(evalInput(w, b, 'seconds', ctx));
      w.say(evalInput(w, b, 'text', ctx), secs);
      yield secs;
      return;
    }
    case 'self_go_forward':
      w.goForward(evalInput(w, b, 'steps', ctx));
      return;
    case 'self_rotate':
      w.rotateBy(evalInput(w, b, 'degrees', ctx));
      return;
    case 'self_move_to':
      w.moveTo(evalInput(w, b, 'x', ctx), evalInput(w, b, 'y', ctx));
      return;
    case 'self_set_position_x':
    case 'self_set_x':
      w.setX(evalInput(w, b, 'value', ctx));
      return;
    case 'self_set_position_y':
    case 'self_set_y':
      w.setY(evalInput(w, b, 'value', ctx));
      return;
    case 'self_change_coordinate_x': {
      const sign = (b.fields['increase'] ?? 'increase') === 'decrease' ? -1 : 1;
      w.setX(w.getX() + sign * w.num(evalInput(w, b, 'value', ctx)));
      return;
    }
    case 'self_change_coordinate_y': {
      const sign = (b.fields['increase'] ?? 'increase') === 'decrease' ? -1 : 1;
      w.setY(w.getY() + sign * w.num(evalInput(w, b, 'value', ctx)));
      return;
    }
    case 'change_variables': {
      const id = b.fields['variable'] ?? b.fields['VAR'] ?? '';
      const inc = (b.fields['method'] ?? 'increase') === 'decrease' ? -1 : 1;
      w.setVar(id, w.num(w.getVar(id)) + inc * w.num(evalInput(w, b, 'value', ctx)));
      return;
    }
    case 'self_dialog':
      w.say(evalInput(w, b, 'text', ctx), evalInput(w, b, 'time', ctx), b.fields['type'] ?? 'talk');
      return;
    case 'list_append':
      w.listAppend(listRef(b, 'list', w), evalInput(w, b, 'list_item_value', ctx));
      return;
    case 'list_insert_value':
      w.listInsert(listRef(b, 'list', w), evalInput(w, b, 'list_index', ctx), evalInput(w, b, 'list_item_value', ctx));
      return;
    case 'replace_list_item':
      w.listReplace(listRef(b, 'list', w), (b.fields['item'] ?? 'any') === 'last' ? null : evalInput(w, b, 'list_index', ctx), evalInput(w, b, 'list_item_value', ctx));
      return;
    case 'delete_list_item': {
      const mode = b.fields['item'] ?? 'any';
      w.listDelete(listRef(b, 'list', w), mode, mode === 'any' ? evalInput(w, b, 'list_index', ctx) : null);
      return;
    }
    case 'list_copy':
      w.listCopy(listRef(b, 'list', w), listRef(b, 'target_list', w));
      return;
    case 'procedures_2_callnoreturn':
    case 'procedures_callnoreturn': {
      const proc = resolveProc(w, b);
      const args = proc.params.map((p) => evalInput(w, b, p.id, ctx));
      yield* w.invokeProc(proc.id, args) as Generator<unknown, unknown, unknown>;
      return;
    }
    case 'procedures_2_return_value':
    case 'procedures_return_value':
      return new ProcReturn(evalInput(w, b, 'VALUE', ctx));
    default:
      throw new Error(`解释器不支持的语句积木：${b.type}`);
  }
}

void 0;
