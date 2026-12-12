/** 运行时渲染：角色状态 + 画笔文字。P1 用 Canvas2D，P3 换 WebGL2 批渲染。 */

import type { World } from '../runtime/world';

export function renderWorld(
  ctx: CanvasRenderingContext2D,
  world: World,
  dpr: number,
): { drawn: number; missing: number } {
  const W = world.stageWidth();
  const H = world.stageHeight();
  let drawn = 0;
  let missing = 0;

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, W, H);

  const scene = world.scene;
  const backdrop = world.project.styles.get(scene.currentStyleId);
  if (backdrop) {
    const img = world.pool.get(backdrop.url);
    if (img) {
      ctx.drawImage(img, 0, 0, W, H);
      drawn++;
    } else missing++;
  }

  // 画笔轨迹（在角色之下）：优先用离屏层一次贴图，未建立时逐条描
  const penCtx = world.ensurePenLayer(W, H, dpr);
  if (penCtx && world.penLayer) {
    ctx.drawImage(world.penLayer, 0, 0, W, H);
    drawn += world.penStrokes.length;
  } else {
    for (const stroke of world.penStrokes) {
      if (stroke.pts.length < 2) continue;
      ctx.save();
      ctx.strokeStyle = stroke.color;
      ctx.lineWidth = stroke.width;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.beginPath();
      for (let i = 0; i < stroke.pts.length; i++) {
        const p = stroke.pts[i];
        const px = W / 2 + p.x;
        const py = H / 2 - p.y;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
      ctx.restore();
      drawn++;
    }
  }

  for (const id of world.orderedActorIds()) {
    const a = world.actors.get(id);
    if (!a || !a.visible) continue;
    const style = world.project.styles.get(a.styleId);
    if (!style) {
      missing++;
      continue;
    }
    const img = world.pool.get(style.url);
    if (!img) {
      missing++;
      continue;
    }
    const s = a.scale / 100;
    const dw = img.naturalWidth * s * (a.sx ?? 1);
    const dh = img.naturalHeight * s * (a.sy ?? 1);
    const cp = style.centerPoint;
    const shake = world.shakeOffset(a);
    const cx = W / 2 + a.x + shake.dx;
    const cy = H / 2 - a.y + shake.dy;
    const fx = world.effectStyle(a);

    ctx.save();
    if (fx.alpha < 1) ctx.globalAlpha = fx.alpha;
    if (fx.filter) ctx.filter = fx.filter;
    ctx.translate(cx, cy);
    ctx.rotate((-a.rotation * Math.PI) / 180);
    if (a.flipX || a.flipY) ctx.scale(a.flipX ? -1 : 1, a.flipY ? -1 : 1);
    ctx.drawImage(img, -cp.x - dw / 2, cp.y - dh / 2, dw, dh);
    ctx.restore();
    drawn++;
  }

  // 画笔文字（stamp）
  for (const line of world.penLines) {
    const cx = W / 2 + line.x;
    const cy = H / 2 - line.y;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.fillStyle = '#222';
    ctx.font = `${line.size}px system-ui, "Microsoft YaHei", sans-serif`;
    ctx.textAlign = line.align === 'center' ? 'center' : line.align === 'right' ? 'right' : 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(line.text, 0, 0);
    ctx.restore();
  }

  // 对话气泡（在角色之上）
  const now = performance.now();
  ctx.font = '16px system-ui, "Microsoft YaHei", sans-serif';
  for (const [id, b] of world.bubbles) {
    if (now >= b.until) continue;
    const a = world.actors.get(id);
    if (!a) continue;
    const style = world.project.styles.get(a.styleId);
    const img = style ? world.pool.get(style.url) : null;
    const dh = img ? img.naturalHeight * (a.scale / 100) : 40;
    const cx = W / 2 + a.x;
    const cy = H / 2 - a.y - dh / 2 - 10;
    const text = b.text;
    ctx.save();
    const w = Math.min(400, ctx.measureText(text).width + 16);
    ctx.fillStyle = 'rgba(255,255,255,0.95)';
    ctx.strokeStyle = '#9aa4b2';
    ctx.lineWidth = 1;
    const rx = Math.max(4, Math.min(W - w - 4, cx - w / 2));
    const ry = Math.max(4, cy - 26);
    ctx.beginPath();
    ctx.roundRect(rx, ry, w, 26, 8);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#222';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, rx + 8, ry + 13);
    ctx.restore();
  }

  return { drawn, missing };
}

/** 命中测试：屏幕坐标 → 角色 id（取最上层） */
export function hitTest(world: World, sx: number, sy: number): string | null {
  return hitTestAll(world, sx, sy)[0] ?? null;
}

/** 命中测试：返回该点命中的全部角色，按层从上到下
 *  includeHidden=true 时把「隐藏但占位」的角色也算进来——很多作品用隐藏按钮盖在文字标签上，
 *  可见层里没有点击脚本时用这个兜底，否则会出现看得见按钮却点不动。 */
export function hitTestAll(world: World, sx: number, sy: number, includeHidden = false): string[] {
  const W = world.stageWidth();
  const H = world.stageHeight();
  const out: string[] = [];
  const ids = world.orderedActorIds().reverse();
  for (const id of ids) {
    const a = world.actors.get(id);
    if (!a) continue;
    if (!a.visible && !includeHidden) continue;
    const style = world.project.styles.get(a.styleId);
    if (!style) continue;
    const img = world.pool.get(style.url);
    if (!img) continue;
    const s = a.scale / 100;
    const dw = img.naturalWidth * s;
    const dh = img.naturalHeight * s;
    const cx = W / 2 + a.x;
    const cy = H / 2 - a.y;
    if (sx >= cx - dw / 2 && sx <= cx + dw / 2 && sy >= cy - dh / 2 && sy <= cy + dh / 2) out.push(id);
  }
  return out;
}
