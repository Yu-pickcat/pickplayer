/** 声音层：按作品声明的音效表懒加载 WebAudio，支持并发播放与按 id 停止。
 *  浏览器要求用户手势后才能出声，这里在首次播放时 resume，静音环境下也只是不出声、不报错。 */

import type { AudioAsset } from '../core/model';

interface Voice {
  src: AudioBufferSourceNode;
  startedAt: number;
  /** 播放时长（秒），用于「等待播放完毕」 */
  duration: number;
}

export class AudioBank {
  private ctx: AudioContext | null = null;
  private buffers = new Map<string, AudioBuffer>();
  private pending = new Map<string, Promise<AudioBuffer | null>>();
  private voices = new Map<string, Voice>();
  readonly missing: string[] = [];

  constructor(private readonly audios: Map<string, AudioAsset>) {}

  /** 音频上下文（懒建，失败返回 null，后续一律静默降级） */
  private context(): AudioContext | null {
    if (this.ctx) return this.ctx;
    const Ctor = (globalThis as unknown as { AudioContext?: typeof AudioContext }).AudioContext;
    if (!Ctor) return null;
    try {
      this.ctx = new Ctor();
    } catch {
      this.ctx = null;
    }
    return this.ctx;
  }

  /** 把 id 或名字解析成音效资源 */
  private assetOf(idOrName: string): AudioAsset | undefined {
    const direct = this.audios.get(idOrName);
    if (direct) return direct;
    for (const a of this.audios.values()) if (a.name === idOrName) return a;
    return undefined;
  }

  private async load(asset: AudioAsset): Promise<AudioBuffer | null> {
    const hit = this.buffers.get(asset.id);
    if (hit) return hit;
    const inflight = this.pending.get(asset.id);
    if (inflight) return inflight;
    const task = (async () => {
      const ac = this.context();
      if (!ac || !asset.url) return null;
      try {
        const res = await fetch(asset.url);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const buf = await res.arrayBuffer();
        const decoded = await ac.decodeAudioData(buf);
        this.buffers.set(asset.id, decoded);
        return decoded;
      } catch {
        if (!this.missing.includes(asset.name || asset.id)) this.missing.push(asset.name || asset.id);
        return null;
      } finally {
        this.pending.delete(asset.id);
      }
    })();
    this.pending.set(asset.id, task);
    return task;
  }

  /** 预加载所有音效（启动阶段调用，失败不影响画面） */
  async preloadAll(): Promise<void> {
    await Promise.all([...this.audios.values()].map((a) => this.load(a)));
  }

  /** 播放：volume 0–100，rate 1 为原速。返回播放时长（秒），出错返回 0 */
  play(idOrName: string, volume = 100, rate = 1): number {
    const asset = this.assetOf(idOrName);
    if (!asset) return 0;
    const cached = this.buffers.get(asset.id);
    if (cached) return this.spawn(asset.id, cached, volume, rate);
    // 没解码完就先解码，完成后补播一次（不等，避免卡住调用方）
    void this.load(asset).then((buf) => {
      if (buf) this.spawn(asset.id, buf, volume, rate);
    });
    return 0;
  }

  private spawn(id: string, buffer: AudioBuffer, volume: number, rate: number): number {
    const ac = this.context();
    if (!ac) return 0;
    if (ac.state === 'suspended') void ac.resume();
    try {
      const src = ac.createBufferSource();
      src.buffer = buffer;
      src.playbackRate.value = Math.max(0.05, rate || 1);
      const gain = ac.createGain();
      gain.gain.value = Math.max(0, Math.min(1, volume / 100));
      src.connect(gain).connect(ac.destination);
      src.start();
      const duration = buffer.duration / Math.max(0.05, rate || 1);
      this.voices.set(id, { src, startedAt: ac.currentTime, duration });
      src.onended = () => {
        if (this.voices.get(id)?.src === src) this.voices.delete(id);
      };
      return duration;
    } catch {
      return 0;
    }
  }

  stop(idOrName: string): void {
    const asset = this.assetOf(idOrName);
    const key = asset?.id ?? idOrName;
    const v = this.voices.get(key);
    if (!v) return;
    try {
      v.src.stop();
    } catch {
      /* 已停止 */
    }
    this.voices.delete(key);
  }

  stopAll(): void {
    for (const [k, v] of this.voices) {
      try {
        v.src.stop();
      } catch {
        /* 已停止 */
      }
      this.voices.delete(k);
    }
  }

  /** 某个音效剩余播放时间（秒），供「播放并等待」 */
  remaining(idOrName: string): number {
    const asset = this.assetOf(idOrName);
    const v = this.voices.get(asset?.id ?? idOrName);
    if (!v) return 0;
    const ac = this.context();
    if (!ac) return 0;
    return Math.max(0, v.duration - (ac.currentTime - v.startedAt));
  }
}
