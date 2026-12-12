/** 单文件运行时入口：预编译脚本表 + 内联素材，无 eval/new Function。
 *  由 tools/build-single.mjs 打包并注入 window.__PP_PROJECT / __PP_COMPILED。 */

import { parseBcmkn, currentSceneOf } from './formats/bcmkn';
import { AssetPool, collectAssetUrls, fitCanvas } from './render/stage2d';
import { renderWorld, hitTest } from './render/runtimeRender';
import { World } from './runtime/world';
import { Scheduler } from './runtime/scheduler';

declare global {
  interface Window {
    __PP_PROJECT?: unknown;
    __PP_COMPILED?: Record<string, (w: World, a: never) => Generator<unknown, void, unknown>>;
    __PP_TITLE?: string;
    __PP_COMPILED_PROC?: Record<string, (w: World, a: never, args: unknown[]) => Generator<unknown, unknown, unknown>>;
  }
}

const canvas = document.getElementById('stage') as HTMLCanvasElement;
const ctx = canvas.getContext('2d')!;
const statusEl = document.getElementById('status')!;

function say(msg: string) { statusEl.textContent = msg; }

async function boot() {
  const raw = window.__PP_PROJECT;
  if (!raw) { say('没有内联作品数据'); return; }
  const p = parseBcmkn(raw);
  const scene = currentSceneOf(p);
  const pool = new AssetPool();
  say('正在解码素材…');
  const missing = await pool.preload(collectAssetUrls(p));
  const dpr = fitCanvas(canvas, p);

  const world = new World(p, scene, pool, ctx);
  const scheduler = new Scheduler(world, p, window.__PP_COMPILED as never, window.__PP_COMPILED_PROC as never);
  scheduler.start();

  const compiled = scheduler.reports.filter((r) => r.mode === 'compiled').length;
  const interp = scheduler.reports.filter((r) => r.mode === 'interpreted').length;
  say(`${p.name} · 脚本 ${compiled} 编译 / ${interp} 解释 · 素材缺失 ${missing}`);

  const toStage = (e: PointerEvent) => {
    const rect = canvas.getBoundingClientRect();
    const sx = ((e.clientX - rect.left) / rect.width) * world.stageWidth();
    const sy = ((e.clientY - rect.top) / rect.height) * world.stageHeight();
    world.pointerX = sx;
    world.pointerY = sy;
    return { sx, sy };
  };
  canvas.addEventListener('pointerdown', (e) => {
    world.pointerDown = true;
    const { sx, sy } = toStage(e);
    const id = hitTest(world, sx, sy);
    if (id) scheduler.tapActor(id);
  });
  canvas.addEventListener('pointermove', (e) => {
    toStage(e);
  });
  canvas.addEventListener('pointerup', (e) => {
    world.pointerDown = false;
    toStage(e);
  });
  canvas.addEventListener('pointerleave', (e) => {
    world.pointerDown = false;
    toStage(e);
  });
  const keyName = (e: KeyboardEvent) => (e.key.length === 1 ? e.key.toLowerCase() : e.key);
  window.addEventListener('keydown', (e) => {
    const key = keyName(e);
    world.keysDown.add(key.toLowerCase());
    if ([' ', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(key.toLowerCase())) e.preventDefault();
    scheduler.key(key);
  });
  window.addEventListener('keyup', (e) => {
    world.keysDown.delete(keyName(e).toLowerCase());
  });

  let last = performance.now();
  let frames = 0;
  let fps = 0;
  const loop = () => {
    scheduler.tick();
    renderWorld(ctx, world, dpr);
    frames++;
    const now = performance.now();
    if (now - last >= 1000) { fps = Math.round((frames * 1000) / (now - last)); frames = 0; last = now; }
    const el = document.getElementById('fps');
    if (el) el.textContent = `${fps} FPS · 线程 ${scheduler.threadCount}`;
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}

void boot().catch((e) => say(`启动失败：${String(e)}`));
