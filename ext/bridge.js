/** 扩展页壳：宿主(content.js) <-> sandbox 播放页 双向转发 */
(() => {
  const frame = document.getElementById('pp-sandbox');
  const host = window.parent;
  const inner = () => { try { return frame.contentWindow; } catch { return null; } };

  window.addEventListener('message', (ev) => {
    const d = ev.data;
    if (!d || typeof d !== 'object') return;
    if (ev.source === host) {
      const w = inner();
      if (w) { try { w.postMessage(d, '*'); } catch {} }
      return;
    }
    if (ev.source === inner()) {
      try { host.postMessage(d, '*'); } catch {}
    }
  });

  frame.addEventListener('load', () => {
    try { host.postMessage({ __pp: 'shell-ready' }, '*'); } catch {}
  });
})();
