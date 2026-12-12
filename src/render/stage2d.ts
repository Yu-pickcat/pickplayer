/** P0 静态渲染：Canvas2D 画一帧舞台。P3 再换 WebGL2 批渲染。 */

import type { Actor, Project, Scene, Style } from '../core/model';

export interface RenderStats {
  drawn: number;
  missing: number;
}

export class AssetPool {
  private images = new Map<string, HTMLImageElement>();
  private failed = new Set<string>();

  get(url: string): HTMLImageElement | null {
    if (!url) return null;
    const hit = this.images.get(url);
    if (hit) return hit.complete && hit.naturalWidth > 0 ? hit : null;
    if (this.failed.has(url)) return null;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.decoding = 'async';
    img.onerror = () => {
      this.failed.add(url);
    };
    img.src = url;
    this.images.set(url, img);
    return img.complete && img.naturalWidth > 0 ? img : null;
  }

    /** 预加载一组 URL，返回未成功的数量 */
  async preload(urls: string[], timeoutMs = 8000): Promise<number> {
    const unique = [...new Set(urls.filter(Boolean))];
    const load = (url: string) =>
      new Promise<boolean>((resolve) => {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => {
          this.images.set(url, img);
          resolve(img.naturalWidth > 0);
        };
        img.onerror = () => {
          // 音频/视频用 Image 探测必然失败，先用 HEAD 看 content-type 再决定算不算「缺失」
          fetch(url, { method: 'HEAD' })
            .then((r) => {
              const ct = r.headers.get('content-type') || '';
              if (ct.startsWith('image/')) {
                this.failed.add(url);
                resolve(false);
              } else resolve(true);
            })
            .catch(() => resolve(true));
        };
        img.src = url;
      });
    const results = await Promise.all(unique.map(load));
    void timeoutMs;
    return results.filter((ok) => !ok).length;
  }
}

export function renderFrame(
  ctx: CanvasRenderingContext2D,
  project: Project,
  scene: Scene,
  actors: Map<string, Actor>,
  pool: AssetPool,
  dpr: number,
): RenderStats {
  const { width: W, height: H } = project.stage;
  let drawn = 0;
  let missing = 0;

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, W, H);

  // 背景
  const backdrop: Style | undefined = project.styles.get(scene.currentStyleId);
  if (backdrop) {
    const img = pool.get(backdrop.url);
    if (img) {
      ctx.drawImage(img, 0, 0, W, H);
      drawn++;
    } else missing++;
  }

  // 角色（场景 actorIds 顺序即层序）
  for (const id of scene.actorIds) {
    const actor = actors.get(id);
    if (!actor || !actor.visible) continue;
    const style = project.styles.get(actor.currentStyleId) ?? project.styles.get(actor.styles[0] ?? '');
    if (!style) {
      missing++;
      continue;
    }
    const img = pool.get(style.url);
    if (!img) {
      missing++;
      continue;
    }

    const s = actor.scale / 100;
    const dw = img.naturalWidth * s;
    const dh = img.naturalHeight * s;
    const cp = style.centerPoint;

    // 舞台坐标→屏幕坐标：原点在中心，Y 轴向上翻成向下
    const cx = W / 2 + actor.x;
    const cy = H / 2 - actor.y;

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate((-actor.rotation * Math.PI) / 180);
    // 旋转中心（style.centerPoint，Y 向上）对齐角色坐标
    ctx.drawImage(img, -cp.x - dw / 2, cp.y - dh / 2, dw, dh);
    ctx.restore();
    drawn++;
  }

  return { drawn, missing };
}

/** 画布尺寸按舞台比例适配容器 */
export function fitCanvas(canvas: HTMLCanvasElement, project: Project): number {
  const { width: W, height: H } = project.stage;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const maxW = canvas.parentElement?.clientWidth ?? W;
  const maxH = canvas.parentElement?.clientHeight ?? H;
  const k = Math.min(maxW / W, maxH / H, 2);
  canvas.style.width = `${Math.round(W * k)}px`;
  canvas.style.height = `${Math.round(H * k)}px`;
  canvas.width = Math.round(W * dpr);
  canvas.height = Math.round(H * dpr);
  return dpr;
}

/** 收集一个作品要用到的全部素材 URL */
export function collectAssetUrls(project: Project): string[] {
  const urls: string[] = [];
  for (const s of project.styles.values()) urls.push(s.url);
  // 音频不进图片池：AssetPool 用 Image 探测，音频必然报失败，
  // 体检面板就会平白显示「素材缺失 8」，音频由 world.audio 单独加载
  return urls.filter(isImageUrl);
}

const AUDIO_EXT = /\.(mp3|wav|ogg|m4a|aac|flac|mp4|webm)(\?|#|$)/i;

function isImageUrl(url: string): boolean {
  if (!url) return false;
  if (url.startsWith('data:image/')) return true;
  return !AUDIO_EXT.test(url);
}
