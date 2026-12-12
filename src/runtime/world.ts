/** 运行时世界：变量、角色状态、广播、画笔、提问。
 *  编译出的 JS 直接调用这些方法；解释器走同一套 API，保证两条路径语义一致。 */

import type { Actor, Broadcast, Project, Scene, Style } from '../core/model';
import type { AssetPool } from '../render/stage2d';
import { AudioBank } from './audio';

/** 键码 ↔ DOM key：作品里按键积木存的是键码（65 = A / 37 = ← / 32 = 空格） */
const CODE_TO_KEY: Record<number, string> = {
  8: 'backspace', 9: 'tab', 13: 'enter', 16: 'shift', 17: 'control', 18: 'alt', 27: 'escape', 32: ' ',
  37: 'arrowleft', 38: 'arrowup', 39: 'arrowright', 40: 'arrowdown', 46: 'delete',
};
export function codeToKey(code: number): string {
  if (CODE_TO_KEY[code]) return CODE_TO_KEY[code];
  if (code >= 48 && code <= 57) return String.fromCharCode(code);
  if (code >= 65 && code <= 90) return String.fromCharCode(code).toLowerCase();
  return String(code);
}
export function keyToCode(key: string): number {
  for (const [code, k] of Object.entries(CODE_TO_KEY)) if (k === key) return Number(code);
  if (key.length === 1) {
    const c = key.toUpperCase().charCodeAt(0);
    if (c >= 48 && c <= 90) return c;
  }
  return 0;
}

export interface RuntimeActor {
  id: string;
  name: string;
  x: number;
  y: number;
  rotation: number;
  scale: number;
  visible: boolean;
  styleId: string;
  isClone: boolean;
  parentId: string | null;
  /** 克隆编号（本体为 undefined，克隆体从 1 起递增），对应「克隆体编号」积木 */
  cloneIndex?: number;
  /** 角色级变量（KN 支持） */
  locals: Map<string, unknown>;
  /** 图层偏移：正数向顶层，负数向底层（Kitten 3 的「设置层级」） */
  layer?: number;
  /** 「允许拖动」开启后，指针可以拖着角色走 */
  draggable?: boolean;
  /** 阵营：camp_red / camp_yellow / camp_blue / no_camp */
  camp?: string;
  /** 宽/高各自缩放倍率（默认 1） */
  sx?: number;
  sy?: number;
  /** 翻转 */
  flipX?: boolean;
  flipY?: boolean;
  /** 旋转方式：0 自由 / 1 左右翻转 / 2 不旋转 */
  rotationType?: string;
  /** 抖动截止时间与幅度 */
  shakeUntil?: number;
  shakeAmp?: number;
  /** 匀速移动（「设置速度」积木） */
  vel?: { vx: number; vy: number };
  /** 物理体（参加物理世界后才有） */
  phys?: {
    vx: number;
    vy: number;
    gravity: boolean;
    boundary: string;
    friction: number;
    mass: number;
    bounce: number;
    allowRotate: boolean;
    forbid: Set<string>;
  };
}

export interface Box {
  text: string;
  size: number;
  align: 'left' | 'center' | 'right';
}

export type ThreadFactory = (world: World, actor: RuntimeActor) => Generator<unknown, void, unknown>;

/** 全局变量表：固定形状 plain object 存储（编译代码直接属性访问，JIT 友好），对外保留 Map 风格接口 */
export class VarTable {
  readonly raw: Record<string, unknown> = Object.create(null) as Record<string, unknown>;
  get(id: string): unknown { return this.raw[id]; }
  set(id: string, value: unknown): this { this.raw[id] = value; return this; }
  has(id: string): boolean { return this.raw[id] !== undefined; }
  /** 不真删键（保持形状稳定），置 undefined 等效 */
  delete(id: string): boolean { const had = this.raw[id] !== undefined; this.raw[id] = undefined; return had; }
  *entries(): IterableIterator<[string, unknown]> {
    for (const k of Object.keys(this.raw)) {
      const v = this.raw[k];
      if (v !== undefined) yield [k, v];
    }
  }
  values(): IterableIterator<unknown> {
    const self = this;
    return (function* () { for (const [, v] of self.entries()) yield v; })();
  }
}

export interface ProcEntry {
  id: string;
  name: string;
  params: { id: string; name: string; kind: string }[];
  /** 过程体（解释回退用） */
  body?: import('../core/model').Block | null;
  /** 已编译或解释的过程实现（由调度器注入） */
  impl?: (w: World, a: RuntimeActor | null, args: unknown[]) => Generator<unknown, unknown, unknown>;
}

export class World {
  readonly project: Project;
  readonly scene: Scene;
  readonly vars = new VarTable();
  readonly lists = new VarTable();
  readonly actors = new Map<string, RuntimeActor>();
  readonly broadcastNames = new Map<string, string>();
  readonly pool: AssetPool;
  readonly ctx: CanvasRenderingContext2D | null;

  /** 当前正在运行的线程所属角色（供变量作用域使用） */
  current: RuntimeActor | null = null;
  answer = '';

  /** 声音层：真实播放作品音效（WebAudio） */
  readonly audio: AudioBank;

  /** 画笔层：P1 用记录式绘制，P3 换 GPU */
  penLines: { text: string; x: number; y: number; size: number; align: string }[] = [];
  showFps = false;

  /** 角色特效（颜色/像素化/虚化等），渲染层读取 */
  readonly effects = new Map<string, number>();
  /** 请求切换的屏幕（由调度器在帧边界应用） */
  requestedScene: string | null = null;
  /** 请求重新开始整个作品（宿主在帧边界重建运行态） */
  requestRestart = false;
  /** 计时器 */
  timerRunning = false;
  timerBase = 0;
  timerFrozen = 0;
  /** 舞台 HUD（计时器/变量显示器） */
  hudTimer = false;
  hudVars = false;
  /** 指针按下状态（宿主写入，供 mouse_down 表达式读取） */
  pointerDown = false;
  /** 当前用户昵称（username_get 表达式，宿主可注入） */
  userName = '';
  /** 指针坐标（宿主写入） */
  pointerX = 0;
  pointerY = 0;
  /** 最近一次广播携带的参数（received_broadcast 表达式） */
  broadcastParam: unknown = 0;
  private cloneSeq = 0;

  currentThread: Generator<unknown, void, unknown> | null = null;

  constructor(project: Project, scene: Scene, pool: AssetPool, ctx: CanvasRenderingContext2D | null) {
    this.project = project;
    this.scene = scene;
    this.pool = pool;
    this.ctx = ctx;
    this.audio = new AudioBank(project.audios);
    for (const v of project.variables.values()) this.vars.set(v.id, v.value);
    for (const [id, l] of project.lists) this.lists.set(id, l.value.slice());
    for (const [id, b] of project.broadcasts) this.broadcastNames.set(b.name, id);
    for (const actorId of scene.actorIds) {
      const a = project.actorMap.get(actorId);
      if (!a) continue;
      this.actors.set(actorId, this.spawn(a));
    }
  }

  private spawn(a: Actor): RuntimeActor {
    return {
      id: a.id,
      name: a.name,
      x: a.x,
      y: a.y,
      rotation: a.rotation,
      scale: a.scale,
      visible: a.visible,
      styleId: a.currentStyleId || a.styles[0] || '',
      isClone: false,
      parentId: null,
      locals: new Map(),
    };
  }

  // ---- 值语义 ----
  /** KN 数字语义：空串/非数 → 0，其余按 JS Number */
  num(v: unknown): number {
    if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
    if (typeof v === 'boolean') return v ? 1 : 0;
    if (typeof v === 'string') {
      if (v.trim() === '') return 0;
      const n = Number(v);
      return Number.isFinite(n) ? n : 0;
    }
    if (Array.isArray(v)) return v.length ? this.num(v[0]) : 0;
    return 0;
  }

  str(v: unknown): string {
    if (typeof v === 'string') return v;
    if (typeof v === 'number') {
      if (!Number.isFinite(v)) return '0';
      // 与 JS 一致的数字转字符串；避免 -0
      return String(Object.is(v, -0) ? 0 : v);
    }
    if (typeof v === 'boolean') return v ? 'true' : 'false';
    if (v === null || v === undefined) return '';
    if (Array.isArray(v)) return v.join(',');
    return String(v);
  }

  bool(v: unknown): boolean {
    if (typeof v === 'boolean') return v;
    if (typeof v === 'number') return v !== 0;
    if (typeof v === 'string') {
      const s = v.trim().toLowerCase();
      return s !== '' && s !== '0' && s !== 'false';
    }
    return false;
  }

  // ---- 变量 ----
  getVar(id: string): unknown {
    const local = this.current?.locals.get(id);
    if (local !== undefined) return local;
    const v = this.vars.get(id);
    return v === undefined ? 0 : v;
  }

  setVar(id: string, value: unknown): void {
    if (this.current && this.current.locals.has(id)) {
      this.current.locals.set(id, value);
      return;
    }
    this.vars.set(id, value);
  }

  // ---- 列表 ----
  getList(id: string): unknown[] {
    let list = this.lists.get(id) as unknown[] | undefined;
    if (!list) {
      const seed = this.vars.get(id);
      list = Array.isArray(seed) ? seed.slice() : [];
      this.lists.set(id, list);
      this.vars.delete(id);
    }
    return list;
  }

  /** 追加一个元素 */
  listAppend(id: string, v: unknown): void {
    this.getList(id).push(v);
  }

  /** 插入到第 i 个位置（1 基） */
  listInsert(id: string, idx: unknown, v: unknown): void {
    const list = this.getList(id);
    const n = Math.round(this.num(idx)) || 1;
    const at = Math.max(0, Math.min(list.length, n - 1));
    list.splice(at, 0, v);
  }

  /** 替换第 i 个（null = 最后一个） */
  listReplace(id: string, idx: unknown, v: unknown): void {
    const list = this.getList(id);
    if (idx === null) {
      if (list.length) list[list.length - 1] = v;
      return;
    }
    const i = Math.round(this.num(idx)) - 1;
    if (i >= 0 && i < list.length) list[i] = v;
  }

  /** 删除：all=清空，last=删末尾，any=删第 i 个 */
  listDelete(id: string, mode: string, idx: unknown): void {
    const list = this.getList(id);
    if (mode === 'all') { list.length = 0; return; }
    if (mode === 'last') { list.pop(); return; }
    const i = Math.round(this.num(idx)) - 1;
    if (i >= 0 && i < list.length) list.splice(i, 1);
  }

  /** 复制列表内容到另一个列表（整体替换，元素引用共享） */
  listCopy(srcId: string, dstId: string): void {
    const src = this.getList(srcId);
    const dst = this.getList(dstId);
    dst.length = 0;
    for (const v of src) dst.push(v);
  }

  /** 取第 i 个（1 基），越界给 0 */
  listItem(id: string, idx: unknown): unknown {
    const list = this.getList(id);
    const i = Math.round(this.num(idx)) - 1;
    return i >= 0 && i < list.length ? list[i] : 0;
  }

  /** 首次出现位置（1 基），没有给 0 */
  listIndexOf(id: string, v: unknown): number {
    const list = this.getList(id);
    for (let i = 0; i < list.length; i++) {
      const x = list[i];
      if (x === v || this.str(x) === this.str(v)) return i + 1;
    }
    return 0;
  }

  listIsExist(id: string, v: unknown): boolean {
    return this.listIndexOf(id, v) > 0;
  }

  // ---- 过程 ----
  readonly procs = new Map<string, ProcEntry>();

  /** 注册过程（编译版或解释版都由调度器注入） */
  defineProc(p: ProcEntry): void {
    this.procs.set(p.id, p);
  }

  findProc(idOrName: string): ProcEntry | null {
    const hit = this.procs.get(idOrName);
    if (hit) return hit;
    for (const p of this.procs.values()) if (p.name === idOrName) return p;
    return null;
  }

  /** 调用过程：返回生成器，调用处用 yield* 委托，递归天然成立 */
  /** 当前过程调用深度：防止无出口递归把 JS 调用栈打爆，触发后按脚本级错误退出 */
  procDepth = 0;

  invokeProc(idOrName: string, args: unknown[]): Generator<unknown, unknown, unknown> {
    const p = this.findProc(idOrName);
    if (!p || !p.impl) {
      const missing = p ? `过程「${p.name}」没有可用实现` : `未定义的过程：${idOrName}`;
      return (function* () { throw new Error(missing); })();
    }
    // 深度闸门：超限直接抛，避免无出口递归把 JS 栈打爆。
    // 计数由过程体自身的 try/finally 维护（编译期已包好，解释期在 makeInterpretedProcedure 里包）。
    if (this.procDepth >= 800) {
      const name = p.name;
      return (function* () { throw new Error(`过程「${name}」递归过深（>800 层），已中止该脚本`); })();
    }
    return p.impl(this, this.current, args);
  }

  /** 同步驱动一次过程调用（解释路径取返回值用）：等待按 0 处理，超过 2000 万步视为失控 */
  invokeProcSync(idOrName: string, args: unknown[]): unknown {
    const g = this.invokeProc(idOrName, args);
    let r = g.next();
    let steps = 0;
    while (!r.done) {
      if (++steps > 20_000_000) throw new Error('过程同步调用步数超限');
      r = g.next();
    }
    return r.value;
  }

  // ---- 广播 ----
  /** 广播：返回要启动的脚本所属角色 id 列表，由调度器启动 */
  broadcast(name: string): RuntimeActor[] {
    return this.receivers(name);
  }

  private receivers(name: string): RuntimeActor[] {
    const out: RuntimeActor[] = [];
    for (const actor of this.actors.values()) {
      for (const script of this.scriptsOf(actor)) {
        if (script.hat === 'self_listen' || script.hat === 'received_broadcast' || script.hat === 'self_listen_with_param') {
          const msg = script.hatInputs['message'];
          if (this.str(msg) === name) out.push(actor);
        }
      }
    }
    return out;
  }

  scriptsOf(actor: RuntimeActor) {
    const a = this.project.actorMap.get(actor.parentId ?? actor.id);
    return a?.scripts ?? [];
  }

  // ---- 角色 ----
  setPosition(a: RuntimeActor, x: number, y: number) {
    a.x = this.num(x);
    a.y = this.num(y);
  }
  changePosition(a: RuntimeActor, dx: number, dy: number) {
    a.x += this.num(dx);
    a.y += this.num(dy);
  }
  setRotation(a: RuntimeActor, r: number) {
    a.rotation = this.num(r);
  }
  setScale(a: RuntimeActor, s: number) {
    a.scale = this.num(s);
  }
  setVisible(a: RuntimeActor, v: boolean) {
    a.visible = v;
  }
  /** 按角色 id/名字设置显隐（Kitten 3 / 4 的 set_entity_show_hide） */
  setVisibleByName(name: unknown, on: unknown) {
    const a = this.findActor(name);
    if (a) a.visible = this.bool(on);
  }
  setStyle(a: RuntimeActor, styleId: string) {
    a.styleId = styleId;
  }
  /** 按序号切造型（K4 set_costume 语义，1 起） */
  setStyleByIndex(a: RuntimeActor, idx: unknown) {
    const base = this.project.actorMap.get(a.parentId ?? a.id);
    const list = base?.styles ?? [];
    const i = Math.round(this.num(idx)) - 1;
    const hit = list[i] ?? list[0];
    if (hit) a.styleId = hit;
  }
  /** 到指定角色（按名字）的距离 */
  distanceToName(target: unknown): number {
    const a = this.current;
    const name = this.str(target);
    if (!a) return 0;
    for (const o of this.actors.values()) {
      if (o !== a && o.name === name) return Math.hypot(o.x - a.x, o.y - a.y);
    }
    return 0;
  }
  /** 当前场景名 */
  sceneName(): string {
    return this.scene.name;
  }
  /** 当前屏幕是否为指定场景（按 id 比对，供「屏幕是 X」类判断积木使用） */
  sceneIdIs(id: string): boolean {
    if (!id) return false;
    if (this.scene.id === id) return true;
    const want = this.project.scenes.find((s) => s.id === id);
    return !!want && want.name === this.scene.name;
  }
  /** 当前屏幕 id（按名字反查，渲染态只保留 scene 对象） */
  sceneId(): string {
    return this.scene.id;
  }
  /** 最近被点中的角色（id → 时间戳），供「鼠标点击了 XX」积木判断 */
  readonly clickedAt = new Map<string, number>();
  markClicked(actorId: string) {
    if (actorId) this.clickedAt.set(actorId, performance.now());
  }
  /** 「鼠标点击了 <角色>」：该角色在最近 200ms 内被点中 */
  clickedOn(ref: unknown): boolean {
    const key = this.str(ref).trim();
    const selfish = !key || key === '__self' || key === 'self' || key === '自己' || key === 'this';
    if (selfish) {
      const a = this.current;
      if (!a) return false;
      const ts = this.clickedAt.get(a.id);
      return ts !== undefined && performance.now() - ts < 200;
    }
    for (const a of this.actors.values()) {
      if (a.name !== key && a.id !== key && a.id.startsWith(key)) continue;
      const ts = this.clickedAt.get(a.id);
      if (ts !== undefined && performance.now() - ts < 200) return true;
    }
    return false;
  }
  /** 「鼠标按下」：任意位置按住 */
  mouseHeld(): boolean {
    return this.pointerDown;
  }
  /** 物理按下标记：为 false 时 pointerDown 仍保持一小段，保证单击能被至少一帧看到 */
  pointerPhysicallyDown = false;
  pointerDownAt = 0;
  /** 每帧调用：松手后让 pointerDown 再保持 150ms，避免「点一下就没了」 */
  refreshPointer() {
    if (this.pointerPhysicallyDown) return;
    if (this.pointerDown && performance.now() - this.pointerDownAt > 150) this.pointerDown = false;
  }
  /** 记录一次点击（供按住判断与「点击了某角色」使用） */
  pressPointer() {
    this.pointerPhysicallyDown = true;
    this.pointerDown = true;
    this.pointerDownAt = performance.now();
  }
  releasePointer() {
    this.pointerPhysicallyDown = false;
  }
  /** 当前角色造型名 */
  currentCostume(): string {
    const a = this.current;
    return a ? this.styleOf(a)?.name ?? '' : '';
  }
  /** 时间分量（K4 get_time） */
  timePart(op: unknown): number {
    const d = new Date();
    switch (this.str(op)) {
      case 'year': return d.getFullYear();
      case 'month': return d.getMonth() + 1;
      case 'date': return d.getDate();
      case 'day': return d.getDay();
      case 'hour': return d.getHours();
      case 'minute': return d.getMinutes();
      case 'second': return d.getSeconds();
      default: return 0;
    }
  }
  styleOf(a: RuntimeActor): Style | undefined {
    return this.project.styles.get(a.styleId);
  }

  // ---- 显示 / 特效 / 场景 / HUD / 克隆：KN 常用族（作用对象为当前角色）---- 
  appear(mode: unknown) {
    const a = this.current;
    if (!a) return;
    const m = this.str(mode);
    if (/隐藏|hide/i.test(m)) a.visible = false;
    else if (/显示|show/i.test(m)) a.visible = true;
    else a.visible = !a.visible;
  }
  setEffect(kind: unknown, value: unknown) {
    const a = this.current;
    if (!a) return;
    this.effects.set(`${a.id}:${this.str(kind)}`, this.num(value));
  }
  changeEffect(kind: unknown, delta: unknown) {
    const a = this.current;
    if (!a) return;
    const k = `${a.id}:${this.str(kind)}`;
    this.effects.set(k, (this.effects.get(k) ?? 0) + this.num(delta));
  }
  clearEffects() {
    const a = this.current;
    if (!a) return;
    for (const k of [...this.effects.keys()]) if (k.startsWith(`${a.id}:`)) this.effects.delete(k);
  }
  /** KN 的“移动到指定位置”是绝对坐标 */
  moveSpecify(x: unknown, y: unknown) {
    if (this.current) this.setPosition(this.current, x as number, y as number);
  }
  /** 重新开始作品：清线程、重置状态（宿主在帧边界处理） */
  restart() {
    this.requestRestart = true;
  }
  /** 切换屏幕：记录请求，由调度器在帧边界重建场景，避免脚本中途换掉执行上下文 */
  switchScreen(ref: unknown) {
    const key = this.str(ref);
    const target = this.project.scenes.find((s) => s.id === key || s.name === key);
    if (target) this.requestedScene = target.id;
    else this.log(`[场景] 找不到屏幕 ${key}`);
  }
  setTimerRunning(on: unknown) {
    const want = this.bool(on);
    if (want && !this.timerRunning) this.timerBase = performance.now();
    if (!want && this.timerRunning) this.timerFrozen = (performance.now() - this.timerBase) / 1000;
    this.timerRunning = want;
  }
  timerValue(): number {
    return this.timerRunning ? (performance.now() - this.timerBase) / 1000 : this.timerFrozen;
  }
  resetTimer() {
    this.timerBase = performance.now();
    this.timerFrozen = 0;
  }
  showHud(kind: unknown, on: unknown) {
    const k = this.str(kind);
    const v = this.bool(on);
    if (/计时|timer/i.test(k)) this.hudTimer = v;
    else if (/变量|variable/i.test(k)) this.hudVars = v;
    else this.log(`[HUD] ${k}=${v}`);
  }
  /** 镜像/克隆：复制一份当前角色状态；生成后由调度器启动该角色的「当作为克隆启动」脚本 */
  mirror(): RuntimeActor | null {
    const a = this.current;
    if (!a) return null;
    if (this.cloneCount(a) >= 300) {
      this.log(`[克隆] 已达上限 300，忽略`);
      return null;
    }
    this.cloneSeq++;
    const baseId = a.parentId ?? a.id;
    const idx = this.cloneCount(a) + 1;
    const c: RuntimeActor = {
      ...a,
      id: `${baseId}__clone${this.cloneSeq}`,
      isClone: true,
      parentId: baseId,
      cloneIndex: idx,
      locals: new Map(a.locals),
      visible: true,
    };
    this.actors.set(c.id, c);
    // 克隆体继承本体的特效（官方是复制画刷状态）
    for (const [k, v] of this.effects) if (k.startsWith(`${a.id}:`)) this.effects.set(`${c.id}:${k.slice(a.id.length + 1)}`, v);
    this.onClone?.(a, c);
    return c;
  }
  /** 该角色（或其本体）当前存活的克隆数量 */
  cloneCount(a: RuntimeActor): number {
    const baseId = a.parentId ?? a.id;
    let n = 0;
    for (const x of this.actors.values()) if (x.isClone && x.parentId === baseId) n++;
    return n;
  }
  cloneNum(): number {
    return this.current ? this.cloneCount(this.current) : 0;
  }
  cloneIndexOf(): number {
    return this.current?.cloneIndex ?? 0;
  }
  /** 「渐变显示/隐藏」：按时间把透明度从当前值过渡到目标值，由每帧驱动 */
  private graduals: { a: RuntimeActor; from: number; to: number; start: number; dur: number }[] = [];
  appearGradually(mode: unknown, seconds: unknown) {
    const a = this.current;
    if (!a) return;
    const hide = /隐藏|hide/i.test(this.str(mode));
    const from = this.num(this.effects.get(`${a.id}:1`) ?? 0);
    const to = hide ? 100 : 0;
    if (!hide) a.visible = true;
    this.graduals = this.graduals.filter((g) => g.a !== a);
    this.graduals.push({ a, from, to, start: performance.now(), dur: Math.max(0.01, this.num(seconds)) });
  }
  /** 每帧推进渐变（调度器在 tick 里调用） */
  updateGraduals() {
    if (!this.graduals.length) return;
    const now = performance.now();
    const keep: typeof this.graduals = [];
    for (const g of this.graduals) {
      const p = Math.min(1, (now - g.start) / (g.dur * 1000));
      this.effects.set(`${g.a.id}:1`, g.from + (g.to - g.from) * p);
      if (p >= 1) {
        if (g.to >= 100) g.a.visible = false;
        else this.effects.set(`${g.a.id}:1`, 0);
      } else keep.push(g);
    }
    this.graduals = keep;
  }
  /** 角色特效 → 画布透明度/滤镜（官方特效按 0 颜色 / 1 透明度 / 2 亮度 / 6 灰度 存 0..100） */
  effectStyle(a: RuntimeActor): { alpha: number; filter: string } {
    const g = (c: string) => this.num(this.effects.get(`${a.id}:${c}`) ?? 0);
    const parts: string[] = [];
    let alpha = 1;
    const v1 = g('1');
    if (v1) alpha = Math.max(0, Math.min(1, (100 - Math.min(100, v1)) / 100));
    const v0 = g('0');
    if (v0) parts.push(`hue-rotate(${Math.round(((v0 % 360) + 360) % 360)}deg)`);
    const v2 = g('2');
    if (v2) parts.push(`brightness(${Math.round(Math.max(0, Math.min(100, v2)))}%)`);
    const v6 = g('6');
    if (v6) parts.push(`grayscale(${Math.round(Math.max(0, Math.min(100, v6)))}%)`);
    return { alpha, filter: parts.join(' ') };
  }
  /** 「克隆体属性」：按编号取某个角色的克隆体，读它的 0..6 号特效值（颜色/透明度/亮度/像素化/波纹/畸变/灰度） */
  cloneProperty(index: unknown, sprite: unknown, attribute: unknown): number {
    const i = Math.floor(this.num(index));
    const sp = this.str(sprite);
    const base = sp === '--self' || sp === '' ? (this.current?.parentId ?? this.current?.id) : sp;
    const clones = [...this.actors.values()]
      .filter((x) => x.isClone && x.parentId === base)
      .sort((a, b) => (a.cloneIndex ?? 0) - (b.cloneIndex ?? 0));
    const c = clones[i - 1];
    if (!c) return 0;
    return this.num(this.effects.get(`${c.id}:${this.str(attribute)}`) ?? 0);
  }
  /** 「角色属性」：读指定角色（含克隆）的当前特效值 */
  actorEffect(sprite: unknown, attribute: unknown): number {
    const sp = this.str(sprite);
    const id = sp === '--self' || sp === '' ? this.current?.id : sp;
    if (!id) return 0;
    return this.num(this.effects.get(`${id}:${this.str(attribute)}`) ?? 0);
  }
  /** 仅编辑器内生效的控件类积木：不执行，但记录，供体检报告标降级 */
  editorOnly(kind: string) {
    this.log(`[控件] ${kind} 仅在编辑器内生效`);
  }
  /** 删除当前克隆 */
  disposeClone() {
    const a = this.current;
    if (!a || !a.isClone) return;
    this.actors.delete(a.id);
    for (const k of [...this.effects.keys()]) if (k.startsWith(`${a.id}:`)) this.effects.delete(k);
    this.log(`[克隆] 删除 ${a.id}`);
  }
  /** 滑行到坐标：当前直接落位并记录，过渡动画待 P3 */
  glideTo(x: unknown, y: unknown, secs: unknown) {
    const a = this.current;
    if (!a) return;
    a.x = this.num(x);
    a.y = this.num(y);
    this.log(`[滑行] ${this.num(secs)}s → (${a.x}, ${a.y})`);
  }
  /** 按增减方向改大小 */
  changeScale(v: unknown, sign: unknown) {
    const a = this.current;
    if (!a) return;
    a.scale += (this.num(sign) < 0 ? -1 : 1) * this.num(v);
  }
  /** 面向角色（简化为朝目标转向，待差分校准） */
  faceTo(target: unknown) {
    const a = this.current;
    if (!a) return;
    const name = this.str(target);
    for (const other of this.actors.values()) {
      if (other.name === name) {
        a.rotation = Math.atan2(other.y - a.y, other.x - a.x) * 180 / Math.PI;
        return;
      }
    }
  }
  /** 鼠标是否按下（由宿主指针事件写入） */
  mouseDown() {
    return this.pointerDown;
  }
  /** 当前按下的键（宿主写入，供 check_key 表达式读取） */
  readonly keysDown = new Set<string>();
  keyDown(k: unknown) {
    const raw = this.str(k).trim();
    if (!raw) return false;
    // 作品里存键码（"65" = A、"37" = ←），用户按下的是 DOM key，两边都要能对上
    const norm = /^\d+$/.test(raw) ? codeToKey(Number(raw)) : raw.toLowerCase();
    if (this.keysDown.has(norm)) return true;
    return this.keysDown.has(/^\d+$/.test(raw) ? raw : String(keyToCode(norm)));
  }
  /** 两个角色是否接触（按中心距与尺寸粗判，待差分校准） */
  /** 「<角色1> 碰到 <角色2>?」：参数可能是角色 id、角色名、__self、__mouse */
  bumping(a: unknown, b: unknown): boolean {
    const one = this.resolveActor(a) ?? this.current;
    if (!one) return false;
    // 「碰到舞台边缘」：不用找角色，直接判越界
    if (this.str(b) === '__edge') {
      const halfW = this.stageWidth() / 2, halfH = this.stageHeight() / 2;
      return Math.abs(one.x) >= halfW || Math.abs(one.y) >= halfH;
    }
    // 「碰到鼠标」：用指针在舞台坐标系的位置造一个点
    if (this.str(b) === '__mouse' || this.str(a) === '__mouse') {
      const other = this.str(b) === '__mouse' ? one : this.resolveActor(b);
      if (!other) return false;
      const mx = this.pointerX, my = this.pointerY;
      const r = (Math.abs(other.scale) / 100) * 20;
      return Math.hypot(other.x - mx, other.y - my) <= r;
    }
    const two = this.resolveActor(b);
    if (!two) return false;
    if (one.id === two.id) return false;
    const box = (x: RuntimeActor) => {
      const style = this.styleOf(x);
      const img = style ? this.pool.get(style.url) : null;
      const s = Math.abs(x.scale) / 100;
      const w = ((img?.naturalWidth || 60) * s) || 40;
      const h = ((img?.naturalHeight || 60) * s) || 40;
      return { l: x.x - w / 2, r: x.x + w / 2, t: x.y + h / 2, b: x.y - h / 2 };
    };
    const p = box(one);
    const q = box(two);
    const hit = p.l <= q.r && p.r >= q.l && p.t >= q.b && p.b <= q.t;
    if (hit) return true;
    const d = Math.hypot(one.x - two.x, one.y - two.y);
    return d <= (Math.abs(one.scale) + Math.abs(two.scale)) * 0.8;
  }

  /** 「碰到颜色 <#RRGGBB>?」：拿舞台当前像素，在角色外框一圈取样判断是否贴到该颜色 */
  bumpIntoColor(actor: unknown, color: unknown): boolean {
    const a = this.resolveActor(actor) ?? this.current;
    const ctx = this.ctx;
    if (!a || !ctx) return false;
    const hex = this.str(color).replace('#', '');
    if (hex.length < 6) return false;
    const want = [parseInt(hex.slice(0, 2), 16), parseInt(hex.slice(2, 4), 16), parseInt(hex.slice(4, 6), 16)];
    const canvas = ctx.canvas;
    if (!canvas.width) return false;
    const scale = canvas.width / this.stageWidth();
    const style = this.styleOf(a);
    const img = style ? this.pool.get(style.url) : null;
    const s = Math.abs(a.scale) / 100;
    const w = (img?.naturalWidth || 60) * s;
    const h = (img?.naturalHeight || 60) * s;
    // 像素缓存：一帧内多次判断只取一次整屏数据
    const stamp = canvas as unknown as { __ppPix?: { at: number; data: ImageData } };
    const now = performance.now();
    if (!stamp.__ppPix || now - stamp.__ppPix.at > 30) {
      try {
        stamp.__ppPix = { at: now, data: ctx.getImageData(0, 0, canvas.width, canvas.height) };
      } catch {
        return false;
      }
    }
    const data = stamp.__ppPix.data;
    const px = (sx: number, sy: number): boolean => {
      const x = Math.round((this.stageWidth() / 2 + sx) * scale);
      const y = Math.round((this.stageHeight() / 2 - sy) * scale);
      if (x < 1 || y < 1 || x >= canvas.width - 1 || y >= canvas.height - 1) return false;
      const i = (y * canvas.width + x) * 4;
      const d = data.data;
      if (d[i + 3] < 24) return false;
      return Math.abs(d[i] - want[0]) <= 26 && Math.abs(d[i + 1] - want[1]) <= 26 && Math.abs(d[i + 2] - want[2]) <= 26;
    };
    const step = Math.max(1, Math.round(scale));
    const l = a.x - w / 2, r = a.x + w / 2, t = a.y + h / 2, b = a.y - h / 2;
    for (let x = l; x <= r; x += step) {
      if (px(x, t + 1) || px(x, b - 1)) return true;
    }
    for (let y = b; y <= t; y += step) {
      if (px(l - 1, y) || px(r + 1, y)) return true;
    }
    return false;
  }

  /** 把积木里的角色引用解析成运行期角色：id / 克隆父 id / 角色名 / __self / __mouse */
  resolveActor(ref: unknown): RuntimeActor | null {
    const key = this.str(ref);
    if (!key) return null;
    if (key === '__self' || key === 'self') return this.current;
    const byId = this.actors.get(key);
    if (byId) return byId;
    const clone = [...this.actors.values()].find((x) => x.parentId === key);
    if (clone) return clone;
    return [...this.actors.values()].find((x) => x.name === key) ?? null;
  }
  /** 碰到舞台边缘就反弹（简化：越界即反向并贴边） */
  bounceOffEdge() {
    const a = this.current;
    if (!a) return;
    const halfW = this.project.stage.width / 2;
    const halfH = this.project.stage.height / 2;
    if (a.x > halfW) a.x = halfW;
    else if (a.x < -halfW) a.x = -halfW;
    if (a.y > halfH) a.y = halfH;
    else if (a.y < -halfH) a.y = -halfH;
  }
  /** 找同名角色（'--self' 指当前角色） */
  private findActor(name: unknown): RuntimeActor | undefined {
    const n = this.str(name);
    if (n === '--self' || n === '' || n === '自己') return this.current ?? undefined;
    return [...this.actors.values()].find(x => x.name === n || x.id === n);
  }
  /** 角色坐标分量（x / y） */
  coordOfSprite(name: unknown, axis: unknown): number {
    const a = this.findActor(name);
    if (!a) return 0;
    return this.str(axis).toLowerCase() === 'y' ? a.y : a.x;
  }
  /** 与指定角色是否接触 */
  bumpInto(name: unknown): boolean {
    const one = this.current;
    const two = this.findActor(name);
    if (!one || !two || one === two) return false;
    const d = Math.hypot(one.x - two.x, one.y - two.y);
    return d <= (Math.abs(one.scale) + Math.abs(two.scale)) * 0.8;
  }
  /** 角色当前造型名 */
  styleNameOf(name: unknown): string {
    const a = this.findActor(name);
    return a ? this.styleOf(a)?.name ?? '' : '';
  }
  /** 脚本级变量（局部） */
  scriptVar(name: unknown): unknown {
    const a = this.current;
    return a ? a.locals.get(this.str(name)) ?? 0 : 0;
  }
  /** 直接朝向角度 */
  rotateTo(deg: unknown) {
    const a = this.current;
    if (!a) return;
    a.rotation = this.num(deg);
  }

  /** 按造型 id 切换（Kitten 3 / 4 的 set_costume_by_id） */
  setStyleById(id: unknown) {
    const a = this.current;
    if (!a) return;
    const sid = this.str(id);
    if (this.project.styles.has(sid)) a.styleId = sid;
    else this.log(`[造型] 未知造型 ${sid}`);
  }
  /** K3 层级调整：n>0 上移、n<0 下移；±999 视为置顶/置底 */
  changeLayer(n: unknown) {
    const a = this.current;
    if (!a) return;
    const v = this.num(n);
    if (Math.abs(v) >= 999) a.layer = v > 0 ? 999 : -999;
    else a.layer = (a.layer ?? 0) + v;
    this.log(`[层级] ${a.id} ${v > 0 ? '+' : ''}${Math.round(v)} → ${a.layer}`);
  }
  /** 舞台绘制/命中顺序：按图层升序（同层保持场景顺序） */
  orderedActorIds(): string[] {
    const ids = this.scene.actorIds;
    const scored = ids.map((id, i) => ({ id, i, layer: this.actors.get(id)?.layer ?? 0 }));
    scored.sort((p, q) => (p.layer === q.layer ? p.i - q.i : p.layer - q.layer));
    return scored.map((s) => s.id);
  }

  // ---- Kitten 3 兼容层 ----
  /** K3 属性码读取：1=x 2=y 3=方向角 4=大小百分比 5=造型名（码表按 K3 样本归纳，待官方差分校准） */
  attrOf(sprite: unknown, code: unknown): number | string {
    const k = this.str(code);
    const a = this.findActor(sprite);
    if (!a) return k === '5' ? '' : 0;
    if (k === '3') return a.rotation;
    if (k === '4') return a.scale;
    if (k === '5') return this.styleOf(a)?.name ?? '';
    if (k === '2') return a.y;
    return a.x;
  }
  /** K3 边界判定：角色中心是否已越过舞台边缘 */
  outOfBoundary(): boolean {
    const a = this.current;
    if (!a) return false;
    return Math.abs(a.x) > this.stageWidth() / 2 || Math.abs(a.y) > this.stageHeight() / 2;
  }
  /** K3 列表取值：first / last / random / any(按 1 起索引) */
  listGetValue(listId: unknown, type: unknown, index: unknown): unknown {
    const arr = this.getList(this.str(listId));
    if (!arr.length) return 0;
    const t = this.str(type);
    if (t === 'first') return arr[0];
    if (t === 'last') return arr[arr.length - 1];
    if (t === 'random') return arr[Math.floor(Math.random() * arr.length)];
    const i = Math.round(this.num(index)) - 1;
    return arr[Math.max(0, Math.min(arr.length - 1, i))];
  }
  /** K3 列表 HUD 显隐 */
  showHudList(listId: unknown, show: unknown) {
    const name = this.project.lists.get(this.str(listId))?.name ?? this.str(listId);
    this.showHud('lists', show);
    this.log(`[HUD] 列表 ${name} ${this.bool(show) ? '显示' : '隐藏'}`);
  }

  // ---- 舞台 ----
  stageWidth(): number {
    return this.project.stage.width;
  }
  stageHeight(): number {
    return this.project.stage.height;
  }

  // ---- 画笔/文字 ----
  stamp(text: string, size: number, align: string) {
    if (!this.current) return;
    this.penLines.push({
      text: this.str(text),
      x: this.current.x,
      y: this.current.y,
      size: this.num(size),
      align,
    });
  }
  clearDrawing() {
    this.penLines = [];
    this.penStrokes = [];
    this.openStroke.clear();
    this.clearPenLayer();
  }

  // ---- 画笔离屏层：轨迹增量画到离屏画布，渲染时一次 drawImage，避免每帧重描全部点 ----
  penLayer: HTMLCanvasElement | null = null;
  private penLayerCtx: CanvasRenderingContext2D | null = null;
  private penLayerDpr = 0;
  /** 离屏层是否比已有轨迹旧（尺寸变了要重放） */
  private penLayerStale = false;

  /** 取（必要时重建）离屏画笔层；尺寸或 dpr 变化会按已有轨迹重放 */
  ensurePenLayer(W: number, H: number, dpr: number): CanvasRenderingContext2D | null {
    if (typeof document === 'undefined') return null;
    const pw = Math.round(W * dpr);
    const ph = Math.round(H * dpr);
    const ok = this.penLayer && this.penLayerCtx && this.penLayerDpr === dpr
      && this.penLayer.width === pw && this.penLayer.height === ph && !this.penLayerStale;
    if (ok) return this.penLayerCtx;
    if (!this.penLayer || this.penLayer.width !== pw || this.penLayer.height !== ph) {
      this.penLayer = document.createElement('canvas');
      this.penLayer.width = pw;
      this.penLayer.height = ph;
    }
    const cx = this.penLayer.getContext('2d');
    if (!cx) return null;
    cx.setTransform(dpr, 0, 0, dpr, 0, 0);
    cx.lineJoin = 'round';
    cx.lineCap = 'round';
    this.penLayerCtx = cx;
    this.penLayerDpr = dpr;
    this.penLayerStale = false;
    cx.clearRect(0, 0, W, H);
    for (const s of this.penStrokes) this.drawWholeStroke(s, cx, W, H);
    return cx;
  }

  private drawWholeStroke(
    stroke: { color: string; width: number; pts: { x: number; y: number }[] },
    cx: CanvasRenderingContext2D,
    W: number,
    H: number,
  ): void {
    if (stroke.pts.length < 2) {
      if (stroke.pts.length === 1) this.drawDot(cx, stroke, stroke.pts[0], W, H);
      return;
    }
    cx.strokeStyle = stroke.color;
    cx.lineWidth = stroke.width;
    cx.beginPath();
    for (let i = 0; i < stroke.pts.length; i++) {
      const p = stroke.pts[i];
      const px = W / 2 + p.x;
      const py = H / 2 - p.y;
      if (i === 0) cx.moveTo(px, py);
      else cx.lineTo(px, py);
    }
    cx.stroke();
  }

  private drawDot(
    cx: CanvasRenderingContext2D,
    stroke: { color: string; width: number },
    p: { x: number; y: number },
    W: number,
    H: number,
  ): void {
    cx.fillStyle = stroke.color;
    cx.beginPath();
    cx.arc(W / 2 + p.x, H / 2 - p.y, Math.max(0.5, stroke.width / 2), 0, Math.PI * 2);
    cx.fill();
  }

  /** 新落点增量画线（没有离屏层时只记点，帧渲染时统一重放） */
  private drawPenPoint(
    stroke: { color: string; width: number; pts: { x: number; y: number }[] },
    prev: { x: number; y: number } | null,
    next: { x: number; y: number },
  ): void {
    const cx = this.penLayerCtx;
    if (!cx) return;
    const W = this.stageWidth();
    const H = this.stageHeight();
    if (!prev) {
      this.drawDot(cx, stroke, next, W, H);
      return;
    }
    cx.strokeStyle = stroke.color;
    cx.lineWidth = stroke.width;
    cx.beginPath();
    cx.moveTo(W / 2 + prev.x, H / 2 - prev.y);
    cx.lineTo(W / 2 + next.x, H / 2 - next.y);
    cx.stroke();
  }

  private clearPenLayer(): void {
    const cx = this.penLayerCtx;
    if (cx) cx.clearRect(0, 0, this.stageWidth(), this.stageHeight());
  }

  // ---- 文本工具 ----
  splitText(text: unknown, sep: unknown): string[] {
    const s = this.str(text);
    const d = this.str(sep);
    return d === '' ? Array.from(s) : s.split(d);
  }

  /** 官方 text_select：1 基，从 from 到 to（缺省到末尾）。单条目缓存：重复截取同一串时免重算 */
  private selCache: { s: string; a: number; b: number; out: string } | null = null;
  textSelect(text: unknown, from: unknown, to?: unknown): string {
    const s = typeof text === 'string' ? text : this.str(text);
    const a = typeof from === 'number' ? Math.max(1, Math.round(from)) : Math.max(1, Math.round(this.num(from)));
    const bRaw = to === undefined ? -1 : (typeof to === 'number' ? Math.round(to) : Math.round(this.num(to)));
    const c = this.selCache;
    if (c && c.s === s && c.a === a && c.b === bRaw) return c.out;
    // 官方 VM 跑在 JS 上，按 UTF-16 码元截取（与 String#substring 一致），不是按码点
    const b = bRaw < 0 ? s.length : Math.min(s.length, bRaw);
    const out = a <= b ? s.substring(a - 1, b) : '';
    this.selCache = { s, a, b: bRaw, out };
    return out;
  }

  /** 字符计数：官方按 JS `String#length`（UTF-16 码元），单条目缓存 */
  private lenCache: { s: string; n: number } | null = null;
  textLength(text: unknown): number {
    const s = typeof text === 'string' ? text : this.str(text);
    const c = this.lenCache;
    if (c && c.s === s) return c.n;
    const n = s.length;
    this.lenCache = { s, n };
    return n;
  }

  /** 循环变量（traverse_number 的 index 等） */
  loopVars: Record<string, number> = {};
  loopGet(name: string): number {
    return this.loopVars[name] ?? 0;
  }

  // ---- 画笔（P1 记录轨迹，P3 换 GPU 批渲染）----
  penStrokes: { color: string; width: number; pts: { x: number; y: number }[] }[] = [];
  private openStroke = new Map<string, { color: string; width: number; pts: { x: number; y: number }[] }>();
  private penColor = '#333333';
  private penWidth = 2;

  setPenColor(c: unknown) { this.penColor = this.str(c) || '#333333'; }
  setPenSize(s: unknown) { this.penWidth = Math.max(1, Math.min(200, this.num(s))); }
  penDown() {
    if (!this.current) return;
    if (this.openStroke.has(this.current.id)) return;
    const p = { x: this.current.x, y: this.current.y };
    const stroke = { color: this.penColor, width: this.penWidth, pts: [p] };
    this.penStrokes.push(stroke);
    this.openStroke.set(this.current.id, stroke);
    this.drawPenPoint(stroke, null, p);
  }
  penUp() {
    if (this.current) this.openStroke.delete(this.current.id);
  }
  /** 画笔落下时记录轨迹点（同时增量画到离屏层） */
  private trackPen() {
    if (!this.current) return;
    const s = this.openStroke.get(this.current.id);
    if (!s) return;
    const prev = s.pts[s.pts.length - 1] ?? null;
    const p = { x: this.current.x, y: this.current.y };
    s.pts.push(p);
    this.drawPenPoint(s, prev, p);
  }
  setX(x: unknown) { if (this.current) { this.current.x = this.num(x); this.trackPen(); } }
  setY(y: unknown) { if (this.current) { this.current.y = this.num(y); this.trackPen(); } }
  getX(): number { return this.current ? this.current.x : 0; }
  getY(): number { return this.current ? this.current.y : 0; }
  /** 「获取 <角色> 的 <属性>」：按官方 4.11.20 编辑器观测的菜单编号
   *  0=X坐标 1=Y坐标 2=造型编号 4=造型名称（其余为外观/特效/角色变量组）
   *  sprite 为空 / __self 都指当前角色；找不到角色返回 0，别抛异常 */
  actorProp(sprite: unknown, attr: unknown): number | string {
    const key = this.str(sprite);
    let target: RuntimeActor | null = this.current ?? null;
    if (key && key !== '__self' && key !== 'self') {
      // 精确 id 或它的克隆体；前缀模糊匹配会命中同名不同 id 的角色，读出离谱坐标
      target =
        this.actors.get(key) ??
        [...this.actors.values()].find((a) => a.parentId === key) ??
        null;
    }
    if (!target) return 0;
    switch (Number(attr) | 0) {
      case 1: return target.y;
      case 2: return this.costumeIndexOf(target);
      case 4: return this.costumeNameOf(target);
      default: return target.x;
    }
  }

  /** 角色当前造型编号（1 起） */
  costumeIndexOf(a: RuntimeActor): number {
    const actor = this.project.actorMap.get(a.parentId ?? a.id);
    if (!actor) return 1;
    const idx = actor.styles.indexOf(a.styleId);
    return idx >= 0 ? idx + 1 : 1;
  }

  /** 角色当前造型名 */
  costumeNameOf(a: RuntimeActor): string {
    const style = this.project.styles.get(a.styleId);
    return style?.name ?? '';
  }
  moveTo(x: unknown, y: unknown) {
    if (!this.current) return;
    this.current.x = this.num(x);
    this.current.y = this.num(y);
    this.trackPen();
  }
  /** rotation 0 朝上、顺时针为正 */
  goForward(steps: unknown) {
    if (!this.current) return;
    const rad = (this.current.rotation * Math.PI) / 180;
    this.current.x += this.num(steps) * Math.sin(rad);
    this.current.y += this.num(steps) * Math.cos(rad);
    this.trackPen();
  }
  rotateBy(deg: unknown) { if (this.current) this.current.rotation += this.num(deg); }

  prevNextStyle(dir: string) {
    const a = this.current;
    if (!a) return;
    const actor = this.project.actorMap.get(a.parentId ?? a.id);
    const list = actor?.styles ?? [];
    if (!list.length) return;
    const i = list.indexOf(a.styleId);
    const d = dir === 'prev' ? -1 : 1;
    a.styleId = list[(i + d + list.length) % list.length];
  }

  // ---- 对话气泡 ----
  bubbles = new Map<string, { text: string; until: number; kind: string }>();
  say(text: unknown, seconds: unknown = 2, kind = 'talk') {
    if (!this.current) return;
    this.bubbles.set(this.current.id, {
      text: this.str(text),
      until: performance.now() + Math.max(0.2, this.num(seconds)) * 1000,
      kind,
    });
  }

  // ---- K4 外观/层级/阵营/拖拽 ----
  /** 层级：peak 最顶层、bottom 最底层、previous/next 相对移动一层 */
  setLayerMode(mode: unknown) {
    const a = this.current;
    if (!a) return;
    const m = this.str(mode);
    a.layer = m === 'peak' ? 1000 : m === 'bottom' ? -1000 : (a.layer ?? 0) + (m === 'previous_level' ? -1 : 1);
  }

  /** 变量显示/隐藏（HUD 变量） */
  hiddenVars = new Set<string>();
  showVar(name: unknown, visible: boolean) {
    const k = this.str(name);
    if (!k) return;
    if (visible) this.hiddenVars.delete(k);
    else this.hiddenVars.add(k);
  }

  /** 允许玩家拖动当前角色 */
  setDraggable(on: boolean) {
    const a = this.current;
    if (a) a.draggable = on;
  }

  // ---- 轻量 2D 物理（K4 物理世界族）----
  /** 参加/退出物理世界 */
  setPhysics(on: boolean) {
    const a = this.current;
    if (!a) return;
    if (!on) { a.phys = undefined; return; }
    a.phys ??= { vx: 0, vy: 0, gravity: true, boundary: 'all_bounds', friction: 0, mass: 1, bounce: 0, allowRotate: false, forbid: new Set() };
  }
  setGravity(on: boolean) {
    const a = this.current;
    if (a?.phys) a.phys.gravity = on;
  }
  setBoundary(mode: unknown) {
    const a = this.current;
    if (a?.phys) a.phys.boundary = this.str(mode);
  }
  setFriction(v: unknown) {
    const a = this.current;
    if (a?.phys) a.phys.friction = Math.max(0, this.num(v));
    else if (a) (a.phys = { vx: 0, vy: 0, gravity: true, boundary: 'not_bound', friction: Math.max(0, this.num(v)), mass: 1, bounce: 0, allowRotate: false, forbid: new Set() });
  }
  setMass(v: unknown) {
    const a = this.current;
    if (a?.phys) a.phys.mass = Math.max(0.01, this.num(v) || 1);
  }
  setBounce(v: unknown) {
    const a = this.current;
    if (a?.phys) a.phys.bounce = Math.min(1, Math.max(0, this.num(v)));
  }
  setAllowRotate(on: boolean) {
    const a = this.current;
    if (a?.phys) a.phys.allowRotate = on;
  }
  /** 与某个角色禁止/恢复碰撞 */
  forbidBumpWith(id: unknown, forbid: boolean) {
    const a = this.current;
    if (!a?.phys) return;
    const k = this.str(id);
    if (!k) return;
    if (forbid) a.phys.forbid.add(k);
    else a.phys.forbid.delete(k);
  }

  private physLast = 0;
  /** 每帧推进物理：重力、摩擦、边界、矩形碰撞（够大多数平台/弹球作品用） */
  physicsStep(): void {
    const now = performance.now();
    const dt = this.physLast ? Math.min(1 / 30, (now - this.physLast) / 1000) : 1 / 60;
    this.physLast = now;
    const halfW = this.stageWidth() / 2;
    const halfH = this.stageHeight() / 2;
    const body = (x: RuntimeActor) => {
      const style = this.styleOf(x);
      const img = style ? this.pool.get(style.url) : null;
      const s = Math.abs(x.scale) / 100;
      return { w: (img?.naturalWidth || 40) * s, h: (img?.naturalHeight || 40) * s };
    };
    const moving = [...this.actors.values()].filter((a) => a.phys && a.visible);
    this.applyVelocity(dt);
    for (const a of moving) {
      const p = a.phys!;
      if (p.gravity) p.vy -= this.gravity * dt;
      // 摩擦按秒衰减，避免和帧率绑死
      if (p.friction > 0) {
        const k = Math.max(0, 1 - p.friction * dt);
        p.vx *= k;
        p.vy *= k;
      }
      a.x += p.vx * dt;
      a.y += p.vy * dt;
      // 限速：避免数值爆掉飞出场外
      const vmax = 2500;
      if (p.vx > vmax) p.vx = vmax; else if (p.vx < -vmax) p.vx = -vmax;
      if (p.vy > vmax) p.vy = vmax; else if (p.vy < -vmax) p.vy = -vmax;
      const { w, h } = body(a);
      const bottom = p.boundary === 'bottom_bound' || p.boundary === 'left_right_bottom_bounds' || p.boundary === 'all_bounds';
      const sides = p.boundary === 'left_right_bottom_bounds' || p.boundary === 'all_bounds';
      const top = p.boundary === 'all_bounds';
      if (bottom && a.y - h / 2 < -halfH) { a.y = -halfH + h / 2; p.vy = Math.abs(p.vy) * p.bounce; p.vx *= 1 - p.bounce * 0.5; }
      if (top && a.y + h / 2 > halfH) { a.y = halfH - h / 2; p.vy = -Math.abs(p.vy) * p.bounce; }
      if (sides) {
        if (a.x - w / 2 < -halfW) { a.x = -halfW + w / 2; p.vx = Math.abs(p.vx) * p.bounce; }
        if (a.x + w / 2 > halfW) { a.x = halfW - w / 2; p.vx = -Math.abs(p.vx) * p.bounce; }
      }
    }
    // 物理体之间的矩形碰撞：按轴分离，撞上就停住那一轴的速度
    for (let i = 0; i < moving.length; i += 1) {
      for (let j = i + 1; j < moving.length; j += 1) {
        const a = moving[i], b = moving[j];
        const pa = a.phys!, pb = b.phys!;
        if (pa.forbid.has(b.id) || pb.forbid.has(a.id)) continue;
        const ba = body(a), bb = body(b);
        const ox = (ba.w + bb.w) / 2 - Math.abs(a.x - b.x);
        const oy = (ba.h + bb.h) / 2 - Math.abs(a.y - b.y);
        if (ox <= 0 || oy <= 0) continue;
        if (ox < oy) {
          const dir = a.x < b.x ? -1 : 1;
          a.x += dir * ox * 0.5;
          b.x -= dir * ox * 0.5;
          pa.vx = 0; pb.vx = 0;
        } else {
          const dir = a.y < b.y ? -1 : 1;
          a.y += dir * oy * 0.5;
          b.y -= dir * oy * 0.5;
          pa.vy = 0; pb.vy = 0;
        }
      }
    }
  }

  // ---- 拖动（「允许拖动」开启的角色跟手）----
  dragId: string | null = null;
  startDrag(id: string | null): boolean {
    const a = id ? this.actors.get(id) : null;
    if (!a || !a.draggable) return false;
    this.dragId = id;
    return true;
  }
  dragMove(x: number, y: number) {
    const a = this.dragId ? this.actors.get(this.dragId) : null;
    if (!a) return;
    a.x = x;
    a.y = y;
  }
  endDrag() { this.dragId = null; }

  /** 阵营（对战类作品用来判断敌我） */
  setCamp(camp: unknown) {
    const a = this.current;
    if (a) a.camp = this.str(camp);
  }

  /** 「说这段文字」的语音朗读：浏览器自带 TTS，失败就静默 */
  speakWords(text: unknown) {
    const s = this.str(text);
    if (!s || typeof speechSynthesis === 'undefined') return;
    try {
      const u = new SpeechSynthesisUtterance(s);
      u.lang = 'zh-CN';
      speechSynthesis.speak(u);
    } catch { /* 无语音合成环境直接忽略 */ }
  }

  // ---- 云变量：离线时落在 localStorage，保证逻辑能自我一致 ----
  private cloudKey(name: string): string { return `pp:cloud:${name}`; }
  cloudGet(name: string): unknown {
    try {
      const raw = localStorage.getItem(this.cloudKey(name));
      if (raw === null) return 0;
      const v = JSON.parse(raw);
      return v;
    } catch { return 0; }
  }
  cloudSet(name: string, value: unknown) {
    if (!name) return;
    this.vars.set(`cloud:${name}`, value);
    try { localStorage.setItem(this.cloudKey(name), JSON.stringify(value)); } catch { /* 隐私模式忽略 */ }
  }
  cloudChange(name: string, delta: unknown, method: string) {
    const cur = this.num(this.cloudGet(name));
    const d = this.num(delta);
    this.cloudSet(name, method === 'decrease' ? cur - d : cur + d);
  }

  // ---- 画笔印刻 / 角色外观 ----
  /** 把角色当前造型一次性印到画笔层（「画到画笔图层」「图章」）*/
  stampActor(target?: RuntimeActor | null): void {
    const t = target ?? this.current;
    if (!t) return;
    const style = this.styleOf(t);
    const img = style ? this.pool.get(style.url) : null;
    if (!style || !img) return;
    const W = this.stageWidth();
    const H = this.stageHeight();
    const dpr = this.penLayerDpr || 1;
    const cx = this.ensurePenLayer(W, H, dpr);
    if (!cx) return;
    const s = t.scale / 100;
    const dw = img.naturalWidth * s * (t.sx ?? 1);
    const dh = img.naturalHeight * s * (t.sy ?? 1);
    cx.save();
    cx.setTransform(dpr, 0, 0, dpr, 0, 0);
    cx.translate(W / 2 + t.x, H / 2 - t.y);
    cx.rotate((-t.rotation * Math.PI) / 180);
    cx.scale(t.flipX ? -1 : 1, t.flipY ? -1 : 1);
    cx.drawImage(img, -style.centerPoint.x - dw / 2, style.centerPoint.y - dh / 2, dw, dh);
    cx.restore();
  }

  /** 水平/垂直翻转 */
  flip(mode: unknown) {
    const a = this.current;
    if (!a) return;
    const m = this.str(mode);
    if (m === '1' || m === 'vertical' || m === 'up_down') a.flipY = !a.flipY;
    else a.flipX = !a.flipX;
  }

  /** 旋转方式：0 自由旋转 / 1 左右翻转 / 2 不旋转 */
  setRotationType(mode: unknown) {
    const a = this.current;
    if (a) a.rotationType = this.str(mode);
  }

  /** 宽/高单独缩放（百分比增减）*/
  changeSizeScale(kind: unknown, amount: unknown, mode: unknown) {
    const a = this.current;
    if (!a) return;
    const k = this.str(kind) === 'height' ? 'sy' : 'sx';
    const v = Math.max(0.01, (a[k] ?? 1) + (this.str(mode) === 'decrease' ? -1 : 1) * this.num(amount) / 100);
    a[k] = Math.min(20, v);
  }

  /** 抖动：只影响渲染偏移，不动真实坐标 */
  shake(seconds: unknown, amp = 6) {
    const a = this.current;
    if (!a) return;
    a.shakeUntil = performance.now() + Math.max(0.1, this.num(seconds) || 0.4) * 1000;
    a.shakeAmp = amp;
  }

  /** 渲染时的抖动偏移 */
  shakeOffset(a: RuntimeActor): { dx: number; dy: number } {
    if (!a.shakeUntil || performance.now() > a.shakeUntil) return { dx: 0, dy: 0 };
    const k = a.shakeAmp || 6;
    return { dx: (Math.random() - 0.5) * k * 2, dy: (Math.random() - 0.5) * k * 2 };
  }

  // ---- 匀速移动（「设置速度」：一直朝某个方向走）----
  setVelocity(speed: unknown, dir: unknown) {
    const a = this.current;
    if (!a) return;
    const v = this.num(speed);
    const rad = (this.num(dir) * Math.PI) / 180;
    a.vel = { vx: Math.cos(rad) * v, vy: Math.sin(rad) * v };
  }
  private applyVelocity(dt: number) {
    for (const a of this.actors.values()) {
      if (!a.vel || a.phys) continue;
      a.x += a.vel.vx * dt;
      a.y += a.vel.vy * dt;
    }
  }

  // ---- 物理参数补充 ----
  gravity = 980;
  setWorldGravity(v: unknown) { this.gravity = this.num(v) || 980; }
  /** 物理体的速度（方向 + 速度）*/
  setPhysVelocity(speed: unknown, dir: unknown) {
    const a = this.current;
    if (!a) return;
    if (!a.phys) this.setPhysics(true);
    if (!a.phys) return;
    const v = this.num(speed);
    const rad = (this.num(dir) * Math.PI) / 180;
    a.phys.vx = Math.cos(rad) * v;
    a.phys.vy = Math.sin(rad) * v;
  }
  addImpulse(fx: unknown, fy: unknown) {
    const a = this.current;
    if (!a?.phys) return;
    a.phys.vx += this.num(fx);
    a.phys.vy += this.num(fy);
  }

  // ---- 绕角色旋转 ----
  rotateAround(target: unknown, degrees: unknown) {
    const a = this.current;
    const t = this.resolveActor(target);
    if (!a || !t) return;
    const rad = (this.num(degrees) * Math.PI) / 180;
    const dx = a.x - t.x;
    const dy = a.y - t.y;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    a.x = t.x + dx * cos - dy * sin;
    a.y = t.y + dx * sin + dy * cos;
    a.rotation += this.num(degrees);
  }

  // ---- 云变量显示浮层 ----
  private cloudVarEl: HTMLDivElement | null = null;
  private cloudVarShown = new Set<string>();
  showCloudVar(name: string, on: boolean) {
    if (!name) return;
    if (on) this.cloudVarShown.add(name);
    else this.cloudVarShown.delete(name);
    this.renderCloudVars();
  }
  private renderCloudVars() {
    if (!this.cloudVarShown.size) {
      this.cloudVarEl?.remove();
      this.cloudVarEl = null;
      return;
    }
    if (!this.cloudVarEl) {
      const el = document.createElement('div');
      el.style.cssText = 'position:fixed;left:12px;top:56px;z-index:20;background:rgba(18,20,26,.9);color:#f2f4f8;'
        + 'font:13px/1.7 system-ui,"Microsoft YaHei";padding:8px 12px;border-radius:10px;pointer-events:none';
      document.body.appendChild(el);
      this.cloudVarEl = el;
    }
    this.cloudVarEl.textContent = [...this.cloudVarShown]
      .map((n) => `${n}：${this.str(this.cloudGet(n))}`)
      .join('\n');
    this.cloudVarEl.style.whiteSpace = 'pre';
  }

  // ---- 画笔颜色（官方按 色相/饱和度/明度/透明度 分段设置）----
  private penHsl = { h: 210, s: 20, l: 25, a: 1 };
  private syncPenColor() {
    const { h, s, l } = this.penHsl;
    const c = (1 - Math.abs((2 * (l / 100)) - 1)) * (s / 100);
    const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
    const m = (l / 100) - c / 2;
    const seg = Math.floor(((h % 360) + 360) % 360 / 60);
    const rgb = [[c, x, 0], [x, c, 0], [0, c, x], [0, x, c], [x, 0, c], [c, 0, x]][seg] ?? [0, 0, 0];
    const hex = rgb.map((v) => Math.round((v + m) * 255).toString(16).padStart(2, '0')).join('');
    this.penColor = `#${hex}`;
  }
  setPenColorProp(scope: string, v: unknown) {
    const n = this.num(v);
    if (scope === 'saturation') this.penHsl.s = Math.min(100, Math.max(0, n));
    else if (scope === 'brightness') this.penHsl.l = Math.min(100, Math.max(0, n));
    else if (scope === 'alpha') this.penHsl.a = Math.min(1, Math.max(0, n > 1 ? n / 100 : n));
    else this.penHsl.h = ((n % 360) + 360) % 360;
    this.syncPenColor();
  }
  changePenColorProp(scope: string, delta: unknown) {
    const d = this.num(delta);
    const cur = scope === 'saturation' ? this.penHsl.s
      : scope === 'brightness' ? this.penHsl.l
        : scope === 'alpha' ? this.penHsl.a * 100 : this.penHsl.h;
    this.setPenColorProp(scope, cur + d);
  }
  changePenSize(delta: unknown) {
    this.penWidth = Math.max(1, Math.min(200, this.penWidth + this.num(delta)));
  }
  fillColor = '#cc66cc';
  setFillStyle(color: unknown) { this.fillColor = this.str(color) || '#cc66cc'; }
  /** 「设置画笔路径」：start_point 落笔、end_point 收笔 */
  setPenPath(point: unknown) {
    if (this.str(point) === 'end_point') this.penUp();
    else this.penDown();
  }

  // ---- 云列表：离线落 localStorage，逻辑自洽 ----
  private cloudListKey(name: string): string { return `pp:cloudlist:${name}`; }
  cloudListGet(name: string): unknown[] {
    try {
      const raw = localStorage.getItem(this.cloudListKey(name));
      const v = raw ? JSON.parse(raw) : null;
      return Array.isArray(v) ? v : [];
    } catch { return []; }
  }
  private cloudListSave(name: string, arr: unknown[]) {
    try { localStorage.setItem(this.cloudListKey(name), JSON.stringify(arr)); } catch { /* 忽略 */ }
    this.cloudVisible.add(name);
  }
  cloudVisible = new Set<string>();
  cloudListAppend(name: string, v: unknown, pos: string) {
    const arr = this.cloudListGet(name);
    if (this.str(pos) === 'first') arr.unshift(v);
    else arr.push(v);
    this.cloudListSave(name, arr);
  }
  cloudListInsert(name: string, index: unknown, v: unknown) {
    const arr = this.cloudListGet(name);
    const i = Math.max(0, Math.min(arr.length, Math.round(this.num(index)) - 1));
    arr.splice(i, 0, v);
    this.cloudListSave(name, arr);
  }
  cloudListReplace(name: string, index: unknown, v: unknown, type: string) {
    const arr = this.cloudListGet(name);
    const i = this.str(type) === 'last' ? arr.length - 1 : Math.round(this.num(index)) - 1;
    if (i >= 0 && i < arr.length) arr[i] = v;
    this.cloudListSave(name, arr);
  }
  cloudListDelete(name: string, index: unknown, type: string) {
    const arr = this.cloudListGet(name);
    const t = this.str(type);
    if (t === 'all') arr.length = 0;
    else {
      const i = t === 'last' ? arr.length - 1 : Math.round(this.num(index)) - 1;
      if (i >= 0 && i < arr.length) arr.splice(i, 1);
    }
    this.cloudListSave(name, arr);
  }
  cloudListIndexOf(name: string, v: unknown): number {
    return this.cloudListGet(name).indexOf(v) + 1;
  }
  cloudListLength(name: string): number { return this.cloudListGet(name).length; }

  // ---- 排行榜：拿云列表数据画一个浮层 ----
  private rankEl: HTMLDivElement | null = null;
  showRanking(listName: string) {
    const arr = this.cloudListGet(listName);
    const rows = [...arr].sort((a, b) => Number(b) - Number(a)).slice(0, 10);
    if (!this.rankEl) {
      const el = document.createElement('div');
      el.style.cssText = 'position:fixed;right:16px;top:56px;z-index:20;background:rgba(18,20,26,.92);color:#f2f4f8;'
        + 'font:13px/1.7 system-ui,"Microsoft YaHei";padding:10px 14px;border-radius:10px;min-width:150px;pointer-events:none';
      document.body.appendChild(el);
      this.rankEl = el;
    }
    this.rankEl.textContent = '';
    const title = document.createElement('div');
    title.textContent = '排行榜';
    title.style.cssText = 'font-weight:600;margin-bottom:4px';
    this.rankEl.appendChild(title);
    rows.forEach((v, i) => {
      const line = document.createElement('div');
      line.textContent = `${i + 1}. ${this.str(v)}`;
      this.rankEl!.appendChild(line);
    });
  }
  hideRanking() {
    this.rankEl?.remove();
    this.rankEl = null;
  }

  // ---- 音量/倍速：把设置记下来，下次播放同一条音效时生效 ----
  private audioOverride = new Map<string, { volume?: number; rate?: number }>();
  setAudioParam(id: unknown, key: string, value: unknown) {
    const k = typeof id === 'string' ? id : this.str(id);
    if (!k) return;
    if (k === '__all_audios') {
      this.audioAll[key === 'rate' ? 'rate' : 'volume'] = this.num(value);
      return;
    }
    const cur = this.audioOverride.get(k) ?? {};
    if (key === 'rate') cur.rate = this.num(value) || 1;
    else cur.volume = this.num(value);
    this.audioOverride.set(k, cur);
  }
  private audioAll: { volume?: number; rate?: number } = {};

  // ---- MIDI：离线用 WebAudio 合成单音，至少能听见旋律 ----
  private midiCtx: AudioContext | null = null;
  midiNote(note: unknown, beats: unknown) {
    const n = Math.round(this.num(note));
    const dur = Math.max(0.05, this.num(beats) || 0.25) * 0.5;
    try {
      this.midiCtx ??= new AudioContext();
      const ctx = this.midiCtx;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.value = 440 * Math.pow(2, (n - 69) / 12);
      gain.gain.value = 0.12;
      osc.connect(gain).connect(ctx.destination);
      const t = ctx.currentTime;
      osc.start(t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
      osc.stop(t + dur);
    } catch { /* 没有音频环境就静音 */ }
  }

  // ---- 声音（编译层调用；id 可以是音效 id 或名字）----
  playAudio(id: unknown, volume: unknown = 100, rate: unknown = 1): number {
    const key = typeof id === 'string' ? id : this.str(id);
    if (!key) return 0;
    const ov = this.audioOverride.get(key);
    const vol = ov?.volume ?? this.audioAll.volume ?? (this.num(volume) || 100);
    const rt = ov?.rate ?? this.audioAll.rate ?? (this.num(rate) || 1);
    return this.audio.play(key, vol, rt);
  }

  /** 播放并等待：返回需要等待的秒数（0 表示无需等待） */
  playAudioAndWait(id: unknown, volume: unknown = 100, rate: unknown = 1): number {
    return this.playAudio(id, volume, rate);
  }

  stopAudio(id: unknown): void {
    const key = typeof id === 'string' ? id : this.str(id);
    if (key) this.audio.stop(key);
  }

  stopAllAudios(): void {
    this.audio.stopAll();
  }

  // ---- 计时 ----
  now(): number {
    return performance.now();
  }  /** 单线程每 tick 的执行预算（毫秒），超预算才让出，避免每块都切上下文 */
  budgetMs = 4;
  private tickStart = 0;

  gate(): boolean {
    return performance.now() - this.tickStart > this.budgetMs;
  }

  beginTick() {
    this.tickStart = performance.now();
  }

  endTick() {
    this.currentThread = null;
  }

  // ---- 编译代码调用的工具方法 ----
  logs: string[] = [];

  log(v: unknown) {
    const s = this.str(v);
    this.logs.push(s);
    if (this.logs.length > 30) this.logs.shift();
    // eslint-disable-next-line no-console
    console.log(s);
  }

  mod(a: number, b: number): number {
    if (b === 0) return 0;
    return a % b;
  }

  random(from: number, to: number): number {
    const lo = Math.min(from, to);
    const hi = Math.max(from, to);
    return lo + Math.floor(Math.random() * (hi - lo + 1));
  }

  /** 官方比较：等值比较时两边可转数字则按数字，否则按字符串 */
  compare(a: unknown, b: unknown, op: string): boolean {
    const numeric = typeof a === 'number' || typeof b === 'number'
      || (typeof a === 'string' && a.trim() !== '' && Number.isFinite(Number(a)))
      || (typeof b === 'string' && b.trim() !== '' && Number.isFinite(Number(b)));
    if (op === '===' || op === '!==') {
      const eq = numeric ? this.num(a) === this.num(b) : this.str(a) === this.str(b);
      return op === '===' ? eq : !eq;
    }
    const x = numeric ? this.num(a) : this.str(a);
    const y = numeric ? this.num(b) : this.str(b);
    switch (op) {
      case '<': return x < y;
      case '<=': return x <= y;
      case '>': return x > y;
      case '>=': return x >= y;
      default: return false;
    }
  }

  /** 由调度器注入：启动指定广播名的接收脚本 */
  onDispatch: ((name: string) => void) | null = null;
  /** 克隆生成时的钩子：调度器据此启动克隆体脚本 */
  onClone: ((src: RuntimeActor, clone: RuntimeActor) => void) | null = null;

  dispatch(name: string, param?: unknown): void {
    this.broadcastParam = param ?? 0;
    this.onDispatch?.(this.str(name));
  }

  *dispatchAndWait(name: string): Generator<unknown, void, unknown> {
    this.onDispatch?.(this.str(name));
    yield 0;
  }

  nextStyle(a: RuntimeActor | null): void {
    if (!a) return;
    const actor = this.project.actorMap.get(a.parentId ?? a.id);
    const list = actor?.styles ?? [];
    if (!list.length) return;
    const i = list.indexOf(a.styleId);
    a.styleId = list[(i + 1) % list.length];
  }

  /** 可注入的答案来源：自动化/回放时避免阻塞式 prompt（返回 number 表示选项序号） */
  askProvider?: (question: string, choices?: string[]) => string | number;

  /** 提问（P1 用阻塞式 prompt，与官方异步弹窗有差异，标记为近似） */
  ask(question: string): string {
    if (this.askProvider) {
      const v = this.askProvider(this.str(question));
      const a = typeof v === 'number' ? String(v) : v;
      this.answer = a;
      return a;
    }
    const a = typeof window !== 'undefined' && typeof window.prompt === 'function'
      ? window.prompt(this.str(question)) ?? ''
      : '';
    this.answer = a;
    return a;
  }

  /** 选择框（近似：用 prompt 呈现选项） */
  choiceIndex = 0;
  askChoices(question: string, choices: string[]): void {
    if (this.askProvider) {
      const v = this.askProvider(this.str(question), choices);
      if (typeof v === 'number') {
        this.choiceIndex = v >= 1 && v <= choices.length ? v : 0;
        return;
      }
      const found = choices.findIndex((c) => c === v);
      const n = Number(v);
      if (Number.isFinite(n) && n >= 1 && n <= choices.length) this.choiceIndex = n;
      else this.choiceIndex = found >= 0 ? found + 1 : 0;
      return;
    }
    if (typeof window === 'undefined' || typeof window.prompt !== 'function') return;
    const list = choices.map((c, i) => `${i + 1}. ${c}`).join('\n');
    const input = window.prompt(`${this.str(question)}\n${list}`, '1') ?? '';
    const n = Number(input);
    if (Number.isFinite(n) && n >= 1 && n <= choices.length) {
      this.choiceIndex = n;
      return;
    }
    const found = choices.findIndex((c) => c === input);
    this.choiceIndex = found >= 0 ? found + 1 : 0;
  }

  broadcastNameOf(id: string): string {
    return this.project.broadcasts.get(id)?.name ?? id;
  }
}

export type BroadcastMap = Map<string, Broadcast>;
