/** 调度器：编译/解释两条路径、线程推进、事件分发。 */

import type { Project, Scene, Script } from '../core/model';
import { Compiler, UnsupportedBlock } from '../core/compile';
import { interpretScript, evalCondition, makeInterpretedProcedure } from './interp';
import type { ProcEntry, RuntimeActor, World } from './world';

type Gen = Generator<unknown, void, unknown>;

interface Thread {
  gen: Gen;
  actor: RuntimeActor;
  script: Script;
  wakeAt: number;
}

export interface ScriptReport {
  scriptId: string;
  hat: string;
  mode: 'compiled' | 'interpreted' | 'unsupported';
  reason?: string;
}

export class Scheduler {
  readonly world: World;
  readonly project: Project;
  private threads: Thread[] = [];
  private builders = new Map<string, (w: World, a: RuntimeActor) => Gen>();
  private precompiled: Record<string, (w: World, a: RuntimeActor) => Gen> | null = null;
  private whenState = new Map<string, boolean>();
  private precompiledProcs: Record<string, (w: World, a: RuntimeActor | null, args: unknown[]) => Generator<unknown, unknown, unknown>> | null = null;
  readonly reports: ScriptReport[] = [];
  /** 调试用：脚本 id → 生成代码（仅本地开发排查使用） */
  readonly codes = new Map<string, string>();
  private issues: string[] = [];
  lastError = '';
  lastTap = '';
  launchCount = 0;
  peakThreads = 0;
  /** 轮转游标：线程多时保证每帧起点不同，避免后段线程饿死 */
  private tickCursor = 0;
  procCompiled = 0;
  private forceInterpret: boolean;

  constructor(
    world: World,
    project: Project,
    precompiled?: Record<string, (w: World, a: RuntimeActor) => Gen>,
    precompiledProcs?: Record<string, (w: World, a: RuntimeActor | null, args: unknown[]) => Generator<unknown, unknown, unknown>>,
    opts?: { forceInterpret?: boolean },
  ) {
    this.world = world;
    this.project = project;
    this.precompiled = precompiled ?? null;
    this.precompiledProcs = precompiledProcs ?? null;
    this.forceInterpret = opts?.forceInterpret === true;
    this.world.onDispatch = (name) => this.dispatch(name);
    this.world.onClone = (src, clone) => this.startClone(src, clone);
    this.prepareProcedures();
    this.prepare();
  }

  /** 全局变量 id 集合（编译器快路径用） */
  private globalIds(): Set<string> {
    return new Set([...this.project.variables.values()].filter((v) => v.isGlobal).map((v) => v.id));
  }

  private listIds(): Set<string> {
    return new Set(this.project.lists.keys());
  }

  /** 注册全部自定义过程：优先预编译表，其次运行时编译，最后解释 */
  private prepareProcedures(): void {
    if (this.project.procedures.size === 0) return;
    const compiler = new Compiler(this.project.procedures, this.globalIds(), this.listIds());
    for (const p of this.project.procedures.values()) {
      const entry: ProcEntry = { id: p.id, name: p.name, params: p.params, body: p.body };
      if (this.forceInterpret) {
        entry.impl = makeInterpretedProcedure(p.id);
        this.world.defineProc(entry);
        continue;
      }
      const pre = this.precompiledProcs?.[p.id];
      if (pre) {
        entry.impl = pre;
      } else if (this.precompiledProcs) {
        entry.impl = makeInterpretedProcedure(p.id);
        this.issues.push(`过程「${p.name}」未预编译，回退解释器`);
      } else {
        try {
          const body = compiler.compileProcedure(p);
          entry.impl = new Function(`return function*(w, a, __args) {\n${body}\n};`)() as ProcEntry['impl'];
          this.procCompiled++;
        } catch (e) {
          entry.impl = makeInterpretedProcedure(p.id);
          this.issues.push(`过程「${p.name}」编译失败：${String(e)}`);
        }
      }
      this.world.defineProc(entry);
    }
  }

  /** 预编译全部脚本，标注每条脚本走哪条路径 */
  private prepare(): void {
    for (const actor of this.world.actors.values()) {
      const a = this.project.actorMap.get(actor.id);
      if (!a) continue;
      this.prepareScripts(a.scripts);
    }
  }

  /** 点击舞台空白处：场景自身挂的点击脚本也要触发（很多作品的「点击开始」写在背景上） */
  tapStage(): void {
    const scene = this.world.project.scenes.find((s) => s.id === this.world.scene.id);
    if (!scene || !scene.scripts.length) return;
    const ctx = this.sceneActor();
    for (const script of scene.scripts) {
      if (script.hat === 'on_tap' || script.hat === 'sprite_on_tap' || script.hat === 'start_on_click' || script.hat === 'on_click') {
        this.launch(ctx, script);
      }
    }
  }

  /** 场景本身也能挂脚本（K4/K3 的「背景」程序段），必须一起编译，否则整段游戏逻辑不跑 */
  private prepareSceneScripts(): void {
    const scene = this.world.project.scenes.find((s) => s.id === this.world.scene.id);
    if (scene) this.prepareScripts(scene.scripts);
  }

  private prepareScripts(scripts: Script[]): void {
    for (const script of scripts) {
      if (this.builders.has(script.id)) continue;
      if (this.forceInterpret) {
        this.reports.push({ scriptId: script.id, hat: script.hat, mode: 'interpreted', reason: '强制解释模式' });
        continue;
      }
      if (this.precompiled) {
        const fn = this.precompiled[script.id];
        if (fn) {
          this.builders.set(script.id, fn);
          this.reports.push({ scriptId: script.id, hat: script.hat, mode: 'compiled' });
        } else {
          this.reports.push({ scriptId: script.id, hat: script.hat, mode: 'interpreted', reason: '未预编译' });
        }
        continue;
      }
      try {
        const body = new Compiler(this.project.procedures, this.globalIds(), this.listIds()).compile(script);
        this.codes.set(script.id, body.body);
        const fn = new Function(`return function*(w, a) {\n${body.body}\n};`)() as (
          w: World,
          a: RuntimeActor,
        ) => Gen;
        this.builders.set(script.id, fn);
        this.reports.push({ scriptId: script.id, hat: script.hat, mode: 'compiled' });
      } catch (e) {
        const reason = e instanceof UnsupportedBlock ? e.message : String(e);
        this.reports.push({ scriptId: script.id, hat: script.hat, mode: 'interpreted', reason });
        this.issues.push(reason);
      }
    }
  }

  /** 场景脚本的执行上下文：不是真角色，不进 actor 列表，只给积木一个 current */
  private sceneActor(): RuntimeActor {
    const scene = this.world.scene;
    return {
      id: scene.id,
      name: scene.name,
      x: 0,
      y: 0,
      rotation: 0,
      scale: 100,
      visible: false,
      styleId: scene.currentStyleId,
      isClone: false,
      parentId: null,
      locals: new Map(),
    };
  }

  start(): void {
    this.prepareSceneScripts();
    for (const actor of this.world.actors.values()) {
      const a = this.project.actorMap.get(actor.id);
      if (!a) continue;
      for (const script of a.scripts) {
        // 「当作为克隆启动」只对克隆体生效，本体不跑，留给 clone 生成时触发
        if (script.hat === 'on_running_group_activated') this.launch(actor, script);
      }
    }
    // 场景自身的程序段（很多作品把「按键 → 算速度 → 位移」整套逻辑写在背景上）
    const scene = this.world.project.scenes.find((s) => s.id === this.world.scene.id);
    if (scene && scene.scripts.length) {
      const ctx = this.sceneActor();
      for (const script of scene.scripts) {
        if (script.hat === 'on_running_group_activated' || script.hat === 'backdrop_on_change') this.launch(ctx, script);
      }
    }
  }

  /** 克隆生成：把该角色的「当作为克隆启动」脚本挂到克隆体上 */
  private startClone(src: RuntimeActor, clone: RuntimeActor): void {
    const base = this.project.actorMap.get(src.parentId ?? src.id);
    if (!base) return;
    for (const script of base.scripts) {
      if (script.hat === 'start_as_a_mirror' || script.hat === 'on_clone_start') this.launch(clone, script);
    }
  }

  private launch(actor: RuntimeActor, script: Script): void {
    const builder = this.builders.get(script.id);
    const gen = builder ? builder(this.world, actor) : interpretScript(this.world, actor, script);
    this.threads.push({ gen, actor, script, wakeAt: 0 });
    this.launchCount++;
  }

  dispatch(name: string): void {
    for (const actor of this.world.actors.values()) {
      const a = this.project.actorMap.get(actor.id);
      if (!a) continue;
      for (const script of a.scripts) {
        if (!['self_listen', 'received_broadcast', 'self_listen_with_param', 'self_listen_param'].includes(script.hat)) continue;
        const msg = this.world.str(script.hatInputs['message']);
        if (msg === name) this.launch(actor, script);
      }
    }
  }

  /** 点击派发：从命中栈里挑第一个真正挂着点击脚本的角色（顶层常是装饰，不能只看最上层） */
  private hasTapScript(id: string): boolean {
    const a = this.project.actorMap.get(id);
    if (!a) return false;
    return a.scripts.some((s) => s.hat === 'sprite_on_tap' || s.hat === 'start_on_click' || s.hat === 'on_click');
  }

  /** 这一摞命中里是否有角色挂了点击脚本（给外壳判断要不要找隐藏占位按钮） */
  hasAnyTap(ids: string[]): boolean {
    return ids.some((id) => this.hasTapScript(id));
  }

  tapBest(ids: string[]): void {
    // 点到的是文字/装饰层时，真正的按钮往往压在下面。整摞命中里凡是挂了点击脚本的都触发，
    // 只挑最上层那一个会出现「看得见按钮、点了没反应」。
    let any = false;
    for (const id of ids) {
      if (!this.hasTapScript(id)) continue;
      this.tapActor(id);
      any = true;
    }
    if (!any && ids[0]) this.tapActor(ids[0]);
  }

  tapActor(id: string): void {
    const actor = this.world.actors.get(id);
    if (!actor) { this.lastTap = `无 actor ${id}`; return; }
    const a = this.project.actorMap.get(id);
    if (!a) { this.lastTap = `actor 在 World 但不在 Project: ${id}`; return; }
    this.lastTap = `脚本 ${a.scripts.length} 条: ${a.scripts.map((s) => s.hat).join('/')}`;    for (const script of a.scripts) {
      if (script.hat === 'sprite_on_tap' || script.hat === 'start_on_click' || script.hat === 'on_click') {
        this.launch(actor, script);
      }
    }
  }

  key(name: string): void {
    for (const actor of this.world.actors.values()) {
      const a = this.project.actorMap.get(actor.id);
      if (!a) continue;
      for (const script of a.scripts) {
        if (script.hat !== 'on_keydown') continue;
        const k = this.world.str(script.hatInputs['key'] ?? script.hatInputs['KEY'] ?? '');
        if (!k || k.toLowerCase() === name.toLowerCase()) this.launch(actor, script);
      }
    }
  }

  /** K4「当条件成立」：每帧轮询，false→true 沿触发一次 */
  private pollWhen(): void {
    for (const actor of this.world.actors.values()) {
      const a = this.project.actorMap.get(actor.id);
      if (!a) continue;
      for (const script of a.scripts) {
        if (script.hat !== 'when') continue;
        this.world.current = actor;
        const now = evalCondition(this.world, script.hatInputs['condition']);
        const prev = this.whenState.get(script.id) ?? false;
        this.whenState.set(script.id, now);
        if (now && !prev) this.launch(actor, script);
      }
    }
  }

  /** hat 块里写在 fields 的条件（方向、目标角色等） */
  private hatField(script: Script, name: string): string {
    const raw = script.raw as { fields?: Record<string, string> } | null;
    return raw?.fields?.[name] ?? '';
  }

  /** 「当滑动」：dir = left / right / up / down */
  swipe(dir: string): void {
    for (const actor of this.world.actors.values()) {
      const a = this.project.actorMap.get(actor.parentId ?? actor.id);
      if (!a) continue;
      for (const script of a.scripts) {
        if (script.hat !== 'on_swipe') continue;
        const want = this.hatField(script, 'type') || this.hatField(script, 'TYPE');
        if (!want || want === dir) this.launch(actor, script);
      }
    }
  }

  /** 演员的外接盒（中心坐标，舞台像素） */
  private boxOf(a: RuntimeActor): { cx: number; cy: number; w: number; h: number } | null {
    const style = this.world.project.styles.get(a.styleId);
    if (!style) return null;
    const img = this.world.pool.get(style.url);
    if (!img) return null;
    const s = a.scale / 100;
    return {
      cx: this.world.stageWidth() / 2 + a.x,
      cy: this.world.stageHeight() / 2 - a.y,
      w: img.naturalWidth * s,
      h: img.naturalHeight * s,
    };
  }

  private bumpState = new Map<string, boolean>();

  /** 「当碰到」：逐帧检测包围盒相交，false→true 沿触发 */
  private pollBump(): void {
    for (const actor of this.world.actors.values()) {
      const a = this.project.actorMap.get(actor.parentId ?? actor.id);
      if (!a) continue;
      for (const script of a.scripts) {
        if (script.hat !== 'on_bump_actor') continue;
        const targetId = this.hatField(script, 'sprite');
        const self = this.boxOf(actor);
        let hit = false;
        if (self && targetId) {
          const other = [...this.world.actors.values()].find(
            (x) => x.id === targetId || (x.parentId ?? x.id) === targetId,
          );
          const t = other ? this.boxOf(other) : null;
          if (t) {
            hit = Math.abs(self.cx - t.cx) < (self.w + t.w) / 2 && Math.abs(self.cy - t.cy) < (self.h + t.h) / 2;
          }
        }
        const prev = this.bumpState.get(script.id) ?? false;
        this.bumpState.set(script.id, hit);
        if (hit && !prev) this.launch(actor, script);
      }
    }
  }

  tick(): void {
    this.world.beginTick();
    this.world.physicsStep();
    this.world.updateGraduals();
    this.pollWhen();
    this.pollBump();
    const now = performance.now();
    const alive: Thread[] = [];
    // 本帧在跑线程时新起的线程（广播派发 / 克隆）会 push 进同一数组，
    // 早先结尾用 alive 整体覆盖，这些新线程当帧就被丢掉 → 「点开始按钮有反应但转盘不转」。
    const snapshot = this.threads;
    const total = snapshot.length;
    const start = total ? this.tickCursor % total : 0;
    this.tickCursor = (start + 1) % Math.max(1, total);
    let ran = 0;
    for (let i = 0; i < total; i++) {
      const t = this.threads[(start + i) % total];
      if (now < t.wakeAt) {
        alive.push(t);
        continue;
      }
      if (ran > 0 && performance.now() - now > 12) {
        alive.push(t);
        continue;
      }
      ran++;
      this.world.current = t.actor;
      this.world.currentThread = t.gen;
      let r: IteratorResult<unknown, void>;
      try {
        r = t.gen.next();
      } catch (e) {
        const err = e as Error;
        this.lastError = `${t.script.hat}: ${String(e)}`;
        this.issues.push(err.stack ? err.stack.split('\n').slice(0, 5).join(' | ') : this.lastError);
        continue;
      }
      if (r.done) continue;
      const wait = typeof r.value === 'number' ? r.value : 0;
      t.wakeAt = wait > 0 ? now + wait * 1000 : now;
      alive.push(t);
    }
    this.threads = alive.concat(snapshot.length > total ? snapshot.slice(total) : []);
    if (this.threads.length > this.peakThreads) this.peakThreads = this.threads.length;
    this.world.endTick();
  }

  get threadCount(): number {
    return this.threads.length;
  }

  /** 调试：当前存活线程所属脚本帽子与角色名（排查线程卡死） */
  debugThreads(): string[] {
    return this.threads.map((t) => {
      const s = t.script as unknown as { id: string; hat: string };
      return `${t.actor.name}#${s.hat} wake=${Math.round((t.wakeAt ?? 0) - performance.now())}`;
    });
  }

  get issueList(): string[] {
    return this.issues;
  }

  scene(): Scene {
    return this.world.scene;
  }
}
