/** 声音层实测：打开作品 → 看音频表大小、解码成功数、播放调用与活跃声部。
 *  用法：node tools/audio-check.mjs <sample.json> [等待秒数] */
import { chromium } from 'playwright-core';

const sample = process.argv[2];
const wait = Number(process.argv[3] ?? 6);
if (!sample) {
  console.error('用法：node tools/audio-check.mjs <sample.json> [等待秒数]');
  process.exit(1);
}

const browser = await chromium.launch({
  executablePath: 'C:/Users/Administrator/AppData/Local/Google/Chrome/Application/chrome.exe',
  headless: true,
  // 放开自动播放限制，否则 AudioContext 永远 suspended，无法验证发声链路
  args: ['--autoplay-policy=no-user-gesture-required', '--mute-audio'],
  ignoreDefaultArgs: ['--no-sandbox', '--disable-blink-features=AutomationControlled'],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
// 无头 Chrome 默认不禁音；显式放开自动播放，保证 AudioContext 能跑起来
await page.addInitScript(() => {
  try {
    Object.defineProperty(window.HTMLMediaElement.prototype, 'play', { value: () => Promise.resolve() });
  } catch { /* ignore */ }
});
await page.goto(`http://127.0.0.1:4173/?sample=/works/${sample}&auto=1`, { waitUntil: 'load', timeout: 90000 });
await page.waitForTimeout(wait * 1000);

const info = await page.evaluate(() => {
  const w = (window.__pp || {}).world;
  if (!w) return { error: 'world 没起来' };
  const bank = w.audio;
  // 主动打一枪：拿第一个已解码音效播放，看声部是否真的起来
  const firstId = [...(bank?.buffers?.keys?.() ?? [])][0];
  let fired = 0;
  if (firstId) fired = w.playAudio(firstId, 100, 1);
  return {
    declared: w.project.audios.size,
    decoded: bank?.buffers?.size ?? 0,
    pending: bank?.pending?.size ?? 0,
    voices: bank?.voices?.size ?? 0,
    firedDuration: fired,
    missing: (bank?.missing ?? []).slice(0, 8),
    hasCtx: !!bank?.ctx,
    ctxState: bank?.ctx?.state ?? '',
    logs: w.logs.slice(-3),
  };
});
console.log(JSON.stringify(info, null, 1));
await browser.close();
