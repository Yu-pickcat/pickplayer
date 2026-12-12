/**
 * PickPlayer for PICKCAT — 内容脚本
 * 作用：把 PICKCAT 作品页里官方播放器 iframe（player.codemao.cn/new|old/<id>）
 *      换成 PickPlayer 自己的播放页，并把作品源码喂进去。
 *
 * 为什么由内容脚本取源码：源站接口只放行 Origin=https://player.codemao.cn，
 * 扩展页面自身发的请求改不了头；内容脚本的请求属于页面发起，规则才能改。
 */
(() => {
  const EXT = chrome.runtime.id;
  const PLAYER = `chrome-extension://${EXT}/player.html`;
  const SRC_RE = /player\.codemao\.cn\/(?:new|old)\/(\d+)/;
  const frames = new Map(); // contentWindow -> { workId, mounted }
  const mountedEls = new WeakMap(); // iframe -> workId

  const log = (...a) => console.log('[PickPlayer]', ...a);

  function workIdOf(src) {
    const m = SRC_RE.exec(src || '');
    return m ? m[1] : null;
  }

  function badge(iframe, text, tone) {
    const holder = iframe.parentElement;
    if (!holder) return;
    let el = holder.querySelector(':scope > .pp-badge');
    if (!el) {
      el = document.createElement('div');
      el.className = 'pp-badge';
      el.style.cssText =
        'position:absolute;left:8px;top:8px;z-index:9;padding:2px 8px;border-radius:6px;' +
        'font:12px/1.6 system-ui;color:#fff;pointer-events:none;background:rgba(0,0,0,.55)';
      if (getComputedStyle(holder).position === 'static') holder.style.position = 'relative';
      holder.appendChild(el);
    }
    el.textContent = text;
    el.style.background = tone === 'err' ? 'rgba(190,40,40,.75)' : 'rgba(0,0,0,.55)';
    el.style.opacity = '1';
    el.style.transition = 'opacity .4s ease';
    // 读条只在加载时露个脸，正常播放后自动淡出，别挡住作品左上角的血条/UI
    clearTimeout(el._ppHide);
    if (tone !== 'err') {
      el._ppHide = setTimeout(() => {
        el.style.opacity = '0';
      }, 2200);
    }
  }

  function mount(iframe) {
    const workId = workIdOf(iframe.src);
    if (!workId) return;
    if (mountedEls.get(iframe) === workId) return;
    mountedEls.set(iframe, workId);
    iframe.src = `${PLAYER}?embed=1&work=${workId}`;
    frames.set(iframe.contentWindow, { workId, iframe });
    badge(iframe, 'PickPlayer · 正在取作品源码…');
    log('已接管作品', workId);
  }

  function scan() {
    for (const f of document.querySelectorAll('iframe')) {
      const src = f.src || f.getAttribute('src') || '';
      if (workIdOf(src) && !src.startsWith(PLAYER)) mount(f);
    }
  }

  async function feed(win, workId, iframe) {
    try {
      badge(iframe, `PickPlayer · 取源码 ${workId}`);
      const meta = await fetch(
        `https://api-creation.codemao.cn/kitten/work/player/load/${workId}`
      ).then((r) => {
        if (!r.ok) throw new Error(`源站返回 ${r.status}`);
        return r.json();
      });
      const urls = Array.isArray(meta.source_urls) ? meta.source_urls : [];
      if (!urls.length) throw new Error('作品没有可用源码');
      const latest = urls[urls.length - 1];
      badge(iframe, `PickPlayer · 下载 ${meta.name ?? workId}`);
      const text = await fetch(latest).then((r) => r.text());
      win.postMessage({ __pp: 'work', text, name: meta.name, workId }, '*');
      badge(iframe, `PickPlayer · ${meta.name ?? workId}`);
    } catch (e) {
      const msg = String((e && e.message) || e);
      badge(iframe, `PickPlayer 取源码失败：${msg}`, 'err');
      try {
        win.postMessage({ __pp: 'error', message: msg }, '*');
      } catch {}
    }
  }

  window.addEventListener('message', (ev) => {
    const f = frames.get(ev.source);
    if (!f) return;
    const d = ev.data || {};
    if (d.__pp === 'ready') void feed(ev.source, f.workId, f.iframe);
    if (d.__pp === 'state' && f.iframe) badge(f.iframe, `PickPlayer · ${d.text}`);
  });

  // PICKCAT 是单页应用，路由切换/重渲染都会新建 iframe，持续扫描
  const mo = new MutationObserver(() => scan());
  mo.observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['src'] });
  scan();
  setInterval(scan, 800);
  log('已启动，扩展 ID', EXT);
})();
