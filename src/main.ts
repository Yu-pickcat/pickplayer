import { parseBcmkn, currentSceneOf, sniff } from './formats/bcmkn';
import { parseK4 } from './formats/k4';
import { AssetPool, collectAssetUrls, fitCanvas } from './render/stage2d';
import { renderWorld, hitTest, hitTestAll } from './render/runtimeRender';
import { World } from './runtime/world';
import { Scheduler } from './runtime/scheduler';
import { auditProject, auditHtml } from './core/audit';
import type { Project } from './core/model';

const canvas = document.querySelector<HTMLCanvasElement>('#stage')!;
const ctx = canvas.getContext('2d')!;
const statusEl = document.querySelector<HTMLElement>('#status')!;
const dropEl = document.querySelector<HTMLElement>('#drop')!;
const reportEl = document.querySelector<HTMLElement>('#report')!;
const auditEl = document.querySelector<HTMLElement>('#audit')!;

const pool = new AssetPool();
let world: World | null = null;
let scheduler: Scheduler | null = null;
/** 舞台尺寸跟随容器变化（面板展开/收起时重新适配画布） */
let refitObserver: ResizeObserver | null = null;
let raf = 0;
let frames = 0;
let fps = 0;
let lastFps = performance.now();

function say(text: string) {
  statusEl.textContent = text;
}

function showLines(lines: string[]) {
  reportEl.hidden = false;
  reportEl.textContent = lines.join('\n');
}

/** 导入即出的四档体检报告 */
function showAudit(html: string, tier: string) {
  auditEl.hidden = false;
  auditEl.dataset.tier = tier;
  auditEl.innerHTML = html;
}

function countScripts(p: Project): number {
  let n = 0;
  for (const s of p.scenes) n += s.scripts.length;
  for (const a of p.actorMap.values()) n += a.scripts.length;
  return n;
}

function stopLoop() {
  if (raf) cancelAnimationFrame(raf);
  raf = 0;
  scheduler = null;
  world = null;
}

async function startKn(p: Project, sceneId?: string, carry?: { vars: Record<string, unknown>; lists: Record<string, unknown> }) {
  stopLoop();
  canvas.style.display = 'block';
  dropEl.classList.add('hidden');

  say('正在加载素材…');
  const missing = await pool.preload(collectAssetUrls(p));
  const scene = (sceneId && p.scenes.find((s) => s.id === sceneId || s.name === sceneId)) || currentSceneOf(p);
  const dpr = fitCanvas(canvas, p);

  // 体检报告/日志面板展开后会压缩舞台区域：跟随尺寸变化重新适配，
  // 否则 canvas 会溢出到底部面板下面，用户点舞台下半部分实际点到面板上
  if (refitObserver) refitObserver.disconnect();
  refitObserver = new ResizeObserver(() => {
    if (!world) return;
    try { fitCanvas(canvas, p); } catch { /* 忽略瞬时尺寸异常 */ }
  });
  if (canvas.parentElement) refitObserver.observe(canvas.parentElement);

  world = new World(p, scene, pool, ctx);
  // 场景切换时沿用全局变量与列表（官方切屏幕不重置全局数据）
  if (carry) {
    Object.assign(world.vars.raw, carry.vars);
    Object.assign(world.lists.raw, carry.lists);
  }
  // 音效异步解码，不阻塞首帧；播放时若还没解码好会在完成后再补一帧
  void world.audio.preloadAll();
  // 自动化/回放模式：?auto=1&choice=1&input=10，避免阻塞式 prompt
  const qs = new URLSearchParams(location.search);
  if (qs.has('auto')) {
    const choice = Number(qs.get('choice') ?? '1');
    const input = qs.get('input') ?? '10';
    world.askProvider = (_q, choices) => (choices ? choice : input);
  }
  scheduler = new Scheduler(world, p);
  scheduler.start();

  const compiled = scheduler.reports.filter((r) => r.mode === 'compiled').length;
  const interp = scheduler.reports.filter((r) => r.mode === 'interpreted').length;

  const tick = () => {
    if (!world || !scheduler) return;
    // 场景切换 / 重新开始：在帧边界重建运行态，避免脚本执行到一半被换掉上下文
    if (world.requestedScene || world.requestRestart) {
      const nextScene = world.requestedScene ?? undefined;
      const vars = { ...world.vars.raw };
      const lists: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(world.lists.raw)) lists[k] = Array.isArray(v) ? [...v] : v;
      world.requestedScene = null;
      world.requestRestart = false;
      void startKn(p, nextScene, { vars, lists });
      return;
    }
    scheduler.tick();
    world.refreshPointer();
    const stats = renderWorld(ctx, world, dpr);
    frames++;
    const now = performance.now();
    if (now - lastFps >= 1000) {
      fps = Math.round((frames * 1000) / (now - lastFps));
      frames = 0;
      lastFps = now;
    }
    void stats;
    if (frames % 30 === 0 || fps === 0) {
      showLines([
        `作品：${p.name}`,
        `平台：${p.platform.toUpperCase()}　舞台：${p.stage.width}×${p.stage.height}`,
        `场景：${scene.name}　角色：${scene.actorIds.length}　脚本：${countScripts(p)}`,
        `脚本路径：编译 ${compiled} / 解释 ${interp}　线程：${scheduler.threadCount}　FPS：${fps}`,
        `素材缺失：${missing}`,
        scheduler.lastError ? `运行错误：${scheduler.lastError}` : '',
        scheduler.lastTap ? `点击诊断：${scheduler.lastTap}` : '',
        `启动次数：${scheduler.launchCount}　线程峰值：${scheduler.peakThreads}`,
        ...world.logs.slice(-4).map((l) => `log: ${l}`),
        `变量：${[...p.variables.values()].slice(0, 6).map((v) => `${v.name}=${world!.str(world!.vars.get(v.id))}`).join(' ')}`,
        `存储：${[...world!.vars.entries()].map(([k, v]) => `${k.slice(0, 6)}=${world!.str(v)}`).join(' ')}`,
        ...p.issues.slice(0, 8).map((i) => `[${i.level}] ${i.message}`),
        ...scheduler.issueList.slice(0, 6).map((m) => `[回退] ${m}`),
      ]);
    }
    raf = requestAnimationFrame(tick);
  };
  raf = requestAnimationFrame(tick);
  say(`运行中 · ${p.name}`);
  (globalThis as unknown as Record<string, unknown>).__pp = { world, scheduler, hitTest, hitTestAll };
}

async function loadJson(json: unknown, filename: string) {
  const kind = sniff(json);
  if (kind === 'k4' || kind === 'k3') {
    const p = parseK4(json);
    const audit = auditProject(p);
    showAudit(auditHtml(audit, p.name || filename), audit.tier);
    await startKn(p);
    return;
  }
  const p = parseBcmkn(json);
  const audit = auditProject(p);
  showAudit(auditHtml(audit, p.name || filename), audit.tier);
  await startKn(p);
}

async function loadFile(file: File) {
  const text = await file.text();
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    say('不是有效的 JSON 作品文件（在线加密作品请用编辑器导出后再打开）');
    return;
  }
  await loadJson(json, file.name);
}

// 点击舞台 → 命中角色 → 触发点击脚本；拖动超过阈值 → 触发「当滑动」脚本
let pressAt: { x: number; y: number; t: number; id: string | null; hits: string[] } | null = null;

/** 指针坐标换算到舞台坐标系，并写入 world（供「鼠标按下」「鼠标 x/y」积木读取） */
function syncPointer(e: PointerEvent, down?: boolean) {
  if (!world) return null;
  const rect = canvas.getBoundingClientRect();
  const sx = ((e.clientX - rect.left) / rect.width) * world.stageWidth();
  const sy = ((e.clientY - rect.top) / rect.height) * world.stageHeight();
  world.pointerX = sx;
  world.pointerY = sy;
  if (down === undefined) return { sx, sy };
  if (down) world.pressPointer();
  else world.releasePointer();
  return { sx, sy };
}

canvas.addEventListener('pointerdown', (e) => {
  if (!world) return;
  const p = syncPointer(e, true);
  if (!p) return;
  canvas.setPointerCapture?.(e.pointerId);
  const hits = hitTestAll(world, p.sx, p.sy);
  const id = hits[0] ?? null;
  // 记录本帧被点中的角色（供「鼠标点击了 XX」判断积木使用）
  for (const h of hits) world.markClicked(h);
  if (id) world.markClicked(id);
  pressAt = { x: e.clientX, y: e.clientY, t: performance.now(), id, hits };
  // 「允许拖动」的角色按下即跟手
  if (id) world.startDrag(id);
  say(`点击 (${Math.round(p.sx)},${Math.round(p.sy)}) 命中 ${id ? world.actors.get(id)?.name ?? id : '无'}`);
});

canvas.addEventListener('pointermove', (e) => {
  const p = syncPointer(e);
  if (p && world) world.dragMove(p.sx, p.sy);
});
canvas.addEventListener('pointerleave', (e) => {
  syncPointer(e, false);
});
window.addEventListener('blur', () => {
  if (world) world.releasePointer();
});

canvas.addEventListener('pointerup', (e) => {
  if (!world) return;
  syncPointer(e, false);
  world.endDrag();
  if (!pressAt) return;
  const dx = e.clientX - pressAt.x;
  const dy = e.clientY - pressAt.y;
  const dist = Math.hypot(dx, dy);
  const quick = performance.now() - pressAt.t < 800;
  if (dist >= 24 && quick) {
    const dir = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up');
    pressAt = null;
    scheduler?.swipe(dir);
    return;
  }
  const hits = pressAt.hits;
  pressAt = null;
  if (hits.length) scheduler?.tapBest(hits);
  // 可见层里一个点击脚本都没有时，退回「隐藏占位按钮」再找一遍
  const hasTap = scheduler?.hasAnyTap(hits) ?? false;
  if (!hasTap) {
    const p = syncPointer(e);
    if (p) {
      const deep = hitTestAll(world, p.sx, p.sy, true).filter((id) => !hits.includes(id));
      if (deep.length) scheduler?.tapBest(deep);
    }
  }
  // 空白处点击也算：场景（背景）自己的「点击」脚本
  scheduler?.tapStage();
});

// 键盘事件 → 维护按下集合（供「按下某键」积木）+ 触发「当按下某键」
const keyName = (e: KeyboardEvent) => {
  const k = e.key;
  if (k.length === 1) return k.toLowerCase();
  return k;
};
window.addEventListener('keydown', (e) => {
  if (!scheduler || !world) return;
  const key = keyName(e);
  world.keysDown.add(key.toLowerCase());
  if (e.keyCode) world.keysDown.add(String(e.keyCode));
  if (e.code) world.keysDown.add(e.code.toLowerCase());
  // 方向键/空格默认会滚动页面，游戏内需要吃掉
  if ([' ', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(key.toLowerCase())) e.preventDefault();
  scheduler.key(key);
});
window.addEventListener('keyup', (e) => {
  if (!world) return;
  world.keysDown.delete(keyName(e).toLowerCase());
  if (e.keyCode) world.keysDown.delete(String(e.keyCode));
  if (e.code) world.keysDown.delete(e.code.toLowerCase());
});

window.addEventListener('dragover', (e) => {
  e.preventDefault();
  dropEl.classList.remove('hidden');
});
window.addEventListener('drop', async (e) => {
  e.preventDefault();
  const file = e.dataTransfer?.files?.[0];
  if (file) await loadFile(file);
});

dropEl.addEventListener('click', () => {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = '.bcmkn,.bcm,.json';
  input.onchange = () => {
    const file = input.files?.[0];
    if (file) void loadFile(file);
  };
  input.click();
});
dropEl.style.pointerEvents = 'auto';
dropEl.style.cursor = 'pointer';

const params = new URLSearchParams(location.search);

// 直接按作品源码 URL 打开：?src=https://…/xxx.json（bcmcdn 允许跨域，PICKCAT 页内嵌用这个入口）
const srcUrl = params.get('src');
if (srcUrl) {
  void fetch(srcUrl)
    .then((r) => {
      if (!r.ok) throw new Error(`${r.status}`);
      return r.json();
    })
    .then((json) => loadJson(json, srcUrl.split('/').pop() ?? 'work'))
    .catch((e) => say(`作品源码加载失败：${String(e?.message ?? e)}`));
}

/** 依次尝试多个地址，返回第一个成功的 JSON（同源代理优先，直连兜底） */
async function tryJson(paths: string[]): Promise<any> {
  let lastErr: unknown = null;
  for (const p of paths) {
    try {
      const r = await fetch(p);
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return await r.json();
    } catch (e) {
      lastErr = e;
    }
  }
  throw lastErr ?? new Error('全部地址都失败');
}

// 按作品打开：?work=234387891（源站作品 ID）或 ?work=<PICKCAT 作品 uuid>
// 直接开播放器用：node tools/serve.mjs 之后访问 http://127.0.0.1:8787/?work=<id>
const workParam = params.get('work');
if (workParam) {
  void (async () => {
    try {
      say('正在获取作品源码…');
      // 允许直接粘贴整条 PICKCAT 作品页链接
      let workId = workParam.trim().replace(/^.*\/works\//, '').replace(/[?#].*$/, '').replace(/\/$/, '');
      // PICKCAT 作品页是 uuid，先换成源站作品 ID
      if (/^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(workId)) {
        const w = await tryJson([
          `/pp-pick/api/v1/works/${workId}`,
          `https://pickcat.dao3.fun/api/v1/works/${workId}`,
        ]);
        if (!w?.sourceWorkId) throw new Error('PICKCAT 作品没有对应的源站 ID');
        workId = String(w.sourceWorkId);
        say(`PICKCAT 作品「${w.workName ?? workId}」→ 源站 ${workId}`);
      }
      const meta = await tryJson([
        `/pp-api/kitten/work/player/load/${workId}`,
        `https://api-creation.codemao.cn/kitten/work/player/load/${workId}`,
      ]);
      const urls: string[] = Array.isArray(meta?.source_urls) ? meta.source_urls : [];
      if (!urls.length) throw new Error('作品没有可用源码');
      // 官方 source_urls 按发布时间升序，最后一个是最新一版
      const latest = urls[urls.length - 1];
      const json = await fetch(latest).then((r) => {
        if (!r.ok) throw new Error(`源码下载失败 HTTP ${r.status}`);
        return r.json();
      });
      await loadJson(json, String(meta?.name ?? workId));
    } catch (e) {
      say(`作品 ${workParam} 打不开：${String((e as Error)?.message ?? e)}`);
    }
  })();
}

// 内嵌模式（PICKCAT 页里由插件注入）：宿主负责取源码文本，用 postMessage 把 JSON 文本交进来
if (params.has('embed')) {
  document.body.classList.add('pp-embed');
  window.addEventListener('message', (ev) => {
    const d = ev.data as { __pp?: string; text?: string; name?: string; workId?: string } | null;
    if (!d || d.__pp !== 'work' || typeof d.text !== 'string') return;
    try {
      const json = JSON.parse(d.text);
      void loadJson(json, d.name || d.workId || 'work');
    } catch (e) {
      say(`作品数据解析失败：${String((e as Error)?.message ?? e)}`);
    }
  });
  // 告诉宿主播放器已就绪，可以开始取数据
  try {
    window.parent?.postMessage({ __pp: 'ready' }, '*');
  } catch {
    /* 跨源时忽略 */
  }
}

const sample = params.get('sample');
if (sample) {
  void fetch(sample)
    .then((r) => {
      if (!r.ok) throw new Error(`${r.status}`);
      return r.json();
    })
    .then((json) => loadJson(json, sample))
    .catch(() => say('示例加载失败：文件可能是加密的在线版本'));
}
