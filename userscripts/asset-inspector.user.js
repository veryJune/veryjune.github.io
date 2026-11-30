// ==UserScript==
// @name         페이지 에셋 인스펙터 (미디어 다운로드 + 폰트·컬러 스포이드)
// @namespace    https://github.com/veryJune/veryjune.github.io
// @version      1.0.0
// @description  어떤 페이지든 이미지·배경·영상·SVG·스트림을 한 패널에 모아 원본 화질로 일괄 저장, 막힌 이미지 뚫기, 우클릭 해제, 스포이드·페이지 팔레트·CSS 변수, 폰트 검사·사용 폰트 목록
// @author       veryJune
// @match        *://*/*
// @run-at       document-start
// @noframes
// @grant        GM_download
// @grant        GM_setClipboard
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_registerMenuCommand
// @updateURL    https://raw.githubusercontent.com/veryJune/veryjune.github.io/main/userscripts/asset-inspector.user.js
// @downloadURL  https://raw.githubusercontent.com/veryJune/veryjune.github.io/main/userscripts/asset-inspector.user.js
// ==/UserScript==

(() => {
  'use strict';

  const HOST = location.hostname.replace(/^www\./, '');
  const unblockHosts = GM_getValue('unblockHosts', []);
  const unblockOn = unblockHosts.includes(HOST);

  const HELP = `페이지 에셋 인스펙터

Alt+I        패널 열기/닫기 (미디어 · 컬러 · 폰트)
Alt+클릭     커서 아래 이미지 뚫기 (투명 막·배경 이미지까지)
Alt+K        스포이드 (화면 어디서나 색 추출)
Alt+T        글꼴 검사 모드 (마우스 올린 글자의 폰트·크기·색, 클릭=CSS 복사, Esc=종료)

맥은 Alt 대신 Option.`;

  GM_registerMenuCommand('🧰 패널 열기 (Alt+I)', () => togglePanel());
  GM_registerMenuCommand(`${unblockOn ? '✅' : '⬜'} 이 사이트 우클릭·복사 제한 해제 (${HOST})`, () => {
    GM_setValue('unblockHosts', unblockOn ? unblockHosts.filter((h) => h !== HOST) : [...unblockHosts, HOST]);
    location.reload();
  });
  GM_registerMenuCommand('⌨️ 단축키 보기', () => alert(HELP));

  /* ───────── 우클릭·복사 제한 해제 (사이트별 선택) ───────── */
  if (unblockOn) {
    const stop = (e) => e.stopImmediatePropagation();
    ['contextmenu', 'selectstart', 'dragstart', 'copy', 'cut'].forEach((t) => window.addEventListener(t, stop, true));
    const css = 'html,body,body *{-webkit-user-select:text!important;user-select:text!important}';
    const put = () => { const s = document.createElement('style'); s.textContent = css; (document.head || document.documentElement).append(s); };
    document.documentElement ? put() : document.addEventListener('DOMContentLoaded', put, { once: true });
  }

  /* ───────── 유틸 ───────── */
  const h = (tag, attrs = {}, ...kids) => {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'text') el.textContent = v;
      else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v === true ? '' : v);
    }
    for (const c of kids.flat()) if (c != null && c !== false) el.append(c.nodeType ? c : String(c));
    return el;
  };
  const abs = (u) => { try { return new URL(u, location.href).href; } catch (_) { return null; } };
  const today = () => new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const copy = (text, msg) => { GM_setClipboard(text, 'text'); toast(msg || '복사했습니다'); };
  const isTyping = (e) => { const t = e.composedPath()[0]; return t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)); };
  const rgbToHex = (str) => {
    const m = str && str.match(/rgba?\(([\d.]+)[, ]+([\d.]+)[, ]+([\d.]+)(?:[,/ ]+([\d.]+%?))?\)/);
    if (!m) return null;
    let a = m[4] == null ? 1 : parseFloat(m[4]); if (String(m[4]).endsWith('%')) a /= 100;
    return { hex: '#' + [m[1], m[2], m[3]].map((n) => Math.round(+n).toString(16).padStart(2, '0')).join(''), a, rgb: [+m[1], +m[2], +m[3]] };
  };
  const hexToRgb = (hx) => [1, 3, 5].map((i) => parseInt(hx.slice(i, i + 2), 16));
  const lumin = ([r, g, b]) => { const f = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const contrast = (a, b) => { const [x, y] = [lumin(a), lumin(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  const hsl = ([r, g, b]) => {
    r /= 255; g /= 255; b /= 255;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2; let hh = 0, s = 0;
    if (mx !== mn) { const d = mx - mn; s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn); hh = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; hh *= 60; }
    return `hsl(${Math.round(hh)} ${Math.round(s * 100)}% ${Math.round(l * 100)}%)`;
  };

  /* ───────── 원본 화질 후보 규칙 ───────── */
  const UPGRADES = [
    [/^(https:\/\/pbs\.twimg\.com\/media\/[^?]+)\?(.+)$/, (m) => { const p = new URLSearchParams(m[2]); p.set('name', 'orig'); return `${m[1]}?${p}`; }],
    [/^(https:\/\/i\.pinimg\.com)\/\d+x\/(.+)$/, (m) => `${m[1]}/originals/${m[2]}`],
    [/^https:\/\/i\.ytimg\.com\/vi(?:_webp)?\/([\w-]+)\/\w+\.(?:jpg|webp)/, (m) => `https://i.ytimg.com/vi/${m[1]}/maxresdefault.jpg`],
    [/^(https:\/\/[^?]*pstatic\.net\/[^?]+)\?type=\w+$/, (m) => m[1]],
    [/^(.+?)-\d{2,4}x\d{2,4}(\.(?:jpe?g|png|webp|gif))(\?.*)?$/i, (m) => `${m[1]}${m[2]}`],
    [/^(https?:\/\/[^?]+\.(?:jpe?g|png|webp|avif|gif))\?(.+)$/i, (m) => {
      const p = new URLSearchParams(m[2]); let hit = false;
      ['w', 'h', 'width', 'height', 'resize', 'fit', 'quality', 'q', 'size', 'dpr', 'crop'].forEach((k) => { if (p.has(k)) { p.delete(k); hit = true; } });
      return hit ? (p.toString() ? `${m[1]}?${p}` : m[1]) : null;
    }],
  ];
  const upgrade = (u) => { for (const [re, fn] of UPGRADES) { const m = u.match(re); if (m) { const r = fn(m); if (r && r !== u) return r; } } return null; };

  const bestFromSrcset = (ss) => {
    if (!ss) return null;
    let best = null, bv = -1;
    ss.split(/,\s+/).forEach((part) => {
      const [u, d = '1x'] = part.trim().split(/\s+/);
      const v = parseFloat(d) * (d.endsWith('w') ? 1 : 1000);
      if (u && v > bv) { bv = v; best = u; }
    });
    return best && abs(best);
  };

  /* ───────── 미디어 수집 ───────── */
  const TYPE_LABEL = { img: '이미지', bg: '배경', video: '영상', audio: '오디오', svg: 'SVG', canvas: '캔버스', stream: '스트림' };

  function scanMedia() {
    const items = new Map();
    const add = (url, type, extra = {}) => {
      if (!url) return;
      if (!url.startsWith('data:')) url = abs(url);
      if (!url || !/^(https?:|data:image\/|blob:)/.test(url)) return;
      const ex = items.get(url);
      if (ex) { ex.w = Math.max(ex.w || 0, extra.w || 0); ex.h = Math.max(ex.h || 0, extra.h || 0); return; }
      items.set(url, { url, type, w: 0, h: 0, ...extra });
    };

    document.querySelectorAll('img').forEach((img) => {
      const cur = bestFromSrcset(img.srcset) || img.currentSrc || img.src;
      const lazy = img.getAttribute('data-src') || img.getAttribute('data-lazy-src') || img.getAttribute('data-original') || bestFromSrcset(img.getAttribute('data-srcset'));
      const placeholder = !cur || cur.startsWith('data:') || /blur|placeholder|spacer|blank/i.test(cur);
      if (lazy && placeholder) add(lazy, 'img');
      else add(cur, 'img', { w: img.naturalWidth, h: img.naturalHeight });
      if (lazy && !placeholder && abs(lazy) !== cur) add(lazy, 'img');
    });
    document.querySelectorAll('picture source[srcset]').forEach((s) => add(bestFromSrcset(s.srcset), 'img'));

    let n = 0;
    for (const el of document.querySelectorAll('body *')) {
      if (++n > 6000) break;
      const bg = getComputedStyle(el).backgroundImage;
      if (!bg || bg === 'none' || !bg.includes('url(')) continue;
      for (const m of bg.matchAll(/url\(["']?(.*?)["']?\)/g)) add(m[1], 'bg', { boxW: el.clientWidth, boxH: el.clientHeight });
    }

    document.querySelectorAll('video, audio').forEach((m) => {
      const type = m.tagName === 'VIDEO' ? 'video' : 'audio';
      const srcs = [m.currentSrc, m.src, ...[...m.querySelectorAll('source')].map((s) => s.src)].filter(Boolean);
      srcs.forEach((s) => (s.startsWith('blob:') ? add(location.href, 'stream', { note: '페이지 주소 (yt-dlp용)' }) : add(s, type, { w: m.videoWidth, h: m.videoHeight })));
      if (m.poster) add(m.poster, 'img', { note: '영상 포스터' });
    });

    let sv = 0;
    document.querySelectorAll('svg').forEach((svg) => {
      const r = svg.getBoundingClientRect();
      if (r.width < 24 || r.height < 24 || ++sv > 150 || svg.closest('[data-pai]')) return;
      const xml = new XMLSerializer().serializeToString(svg);
      add('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(xml), 'svg', { w: Math.round(r.width), h: Math.round(r.height) });
    });

    document.querySelectorAll('canvas').forEach((c) => {
      if (c.width < 100 || c.height < 100) return;
      try { add(c.toDataURL('image/png'), 'canvas', { w: c.width, h: c.height }); } catch (_) { /* 교차 출처로 오염된 캔버스 */ }
    });

    document.querySelectorAll('meta[property="og:image"], meta[name="twitter:image"], link[rel="apple-touch-icon"]').forEach((m) => add(m.content || m.href, 'img', { note: '메타' }));
    document.querySelectorAll('meta[property="og:video"], meta[property="og:video:url"]').forEach((m) => add(m.content, 'video', { note: '메타' }));

    performance.getEntriesByType('resource').forEach((e) => {
      const u = e.name;
      if (/\.(m3u8|mpd)(\?|$)/i.test(u)) add(u, 'stream');
      else if (/\.(mp4|webm|mov|m4v)(\?|$)/i.test(u)) add(u, 'video', { note: '네트워크' });
      else if (/\.(mp3|m4a|wav|ogg|aac)(\?|$)/i.test(u)) add(u, 'audio', { note: '네트워크' });
    });

    const list = [...items.values()];
    list.forEach((it) => { if (/^https?:/.test(it.url)) it.orig = upgrade(it.url); });
    return list;
  }

  const extOf = (it) => {
    if (it.type === 'svg') return 'svg';
    if (it.type === 'canvas') return 'png';
    const u = it.orig || it.url;
    const f = u.match(/[?&]format=(\w+)/); if (f) return f[1];
    const m = u.split('?')[0].match(/\.(\w{2,5})$/);
    return m ? m[1].toLowerCase() : ({ video: 'mp4', audio: 'mp3' }[it.type] || 'jpg');
  };

  function download(it, idx) {
    const url = it.orig || it.url;
    const name = `${HOST}_${today()}_${String(idx + 1).padStart(3, '0')}.${extOf(it)}`;
    if (/^(data|blob):/.test(url)) {
      const a = h('a', { href: url, download: name }); document.documentElement.append(a); a.click(); a.remove();
      return Promise.resolve(true);
    }
    return new Promise((res) => GM_download({
      url, name,
      onload: () => res(true),
      onerror: () => {
        if (it.orig) { GM_download({ url: it.url, name, onload: () => res(true), onerror: () => { window.open(it.url, '_blank'); res(false); } }); }
        else { window.open(url, '_blank'); res(false); }
      },
    }));
  }

  /* ───────── 패널 UI ───────── */
  const CSS = `
  :host{all:initial}
  *{box-sizing:border-box}
  .panel{--bg:#ffffff;--bg2:#f4f4f6;--fg:#1d1d1f;--sub:#6e6e73;--line:rgba(0,0,0,.09);--acc:#0a84ff;
    position:fixed;top:0;right:0;width:min(420px,100vw);height:100vh;z-index:2147483646;display:flex;flex-direction:column;
    background:var(--bg);color:var(--fg);border-left:1px solid var(--line);box-shadow:-18px 0 50px rgba(0,0,0,.14);
    font:13px/1.45 -apple-system,BlinkMacSystemFont,"Pretendard","Malgun Gothic",sans-serif;-webkit-font-smoothing:antialiased;animation:in .22s cubic-bezier(.2,.7,.2,1)}
  @media (prefers-color-scheme:dark){.panel{--bg:#1c1c1e;--bg2:#2c2c2e;--fg:#f2f2f7;--sub:#98989f;--line:rgba(255,255,255,.1);box-shadow:-18px 0 50px rgba(0,0,0,.5)}}
  @keyframes in{from{transform:translateX(24px);opacity:0}}
  header{display:flex;align-items:center;gap:6px;padding:12px 12px 0}
  header b{font-size:14px;margin-right:auto;letter-spacing:-.01em}
  .tabs{display:flex;gap:4px;padding:10px 12px;border-bottom:1px solid var(--line)}
  button{all:unset;cursor:pointer;box-sizing:border-box;display:inline-flex;align-items:center;justify-content:center;gap:5px;height:30px;padding:0 11px;border-radius:8px;font:inherit;font-size:12.5px;color:var(--fg);background:var(--bg2);white-space:nowrap}
  button:hover{filter:brightness(.96)} button.pri{background:var(--acc);color:#fff} button.ghost{background:transparent}
  .tabs button.on{background:var(--fg);color:var(--bg)}
  .body{flex:1;overflow:auto;padding:12px}
  .row{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin-bottom:10px}
  select{font:inherit;font-size:12.5px;height:30px;border-radius:8px;border:1px solid var(--line);background:var(--bg);color:var(--fg);padding:0 8px}
  .chips{display:flex;flex-wrap:wrap;gap:4px;margin-bottom:10px}
  .chip{height:26px;padding:0 9px;font-size:12px;border:1px solid var(--line);background:transparent}
  .chip.on{background:var(--acc);border-color:var(--acc);color:#fff}
  .grid{display:grid;grid-template-columns:1fr 1fr;gap:8px}
  .card{position:relative;border-radius:10px;overflow:hidden;background:var(--bg2);border:1px solid var(--line)}
  .card.sel{outline:2px solid var(--acc);outline-offset:-2px}
  .thumb{display:block;width:100%;aspect-ratio:1;object-fit:contain;background:repeating-conic-gradient(rgba(127,127,127,.12) 0 25%,transparent 0 50%) 0 0/16px 16px;cursor:pointer}
  .ph{display:flex;align-items:center;justify-content:center;aspect-ratio:1;font-size:28px;cursor:pointer}
  .meta{display:flex;align-items:center;gap:4px;padding:6px 8px;font-size:11px;color:var(--sub)}
  .meta .dim{margin-right:auto;font-variant-numeric:tabular-nums}
  .badge{position:absolute;top:6px;left:6px;padding:2px 6px;border-radius:6px;font-size:10.5px;background:rgba(0,0,0,.65);color:#fff}
  .badge.up{left:auto;right:6px;background:#30d158;color:#000}
  .chk{position:absolute;bottom:34px;right:6px;width:22px;height:22px;padding:0;border-radius:6px;background:rgba(0,0,0,.5);color:#fff;font-size:13px}
  .card.sel .chk{background:var(--acc)}
  .mini{height:24px;padding:0 7px;font-size:11px}
  details{margin-top:14px;border-top:1px solid var(--line);padding-top:10px} summary{cursor:pointer;font-weight:600}
  table{width:100%;border-collapse:collapse;font-size:12px;margin-top:8px} td{padding:6px 4px;border-bottom:1px solid var(--line);vertical-align:top} td:first-child{width:38%;color:var(--sub)}
  code{font:11.5px ui-monospace,Consolas,monospace;background:var(--bg2);padding:1px 5px;border-radius:4px;word-break:break-all}
  .sw{display:grid;grid-template-columns:repeat(4,1fr);gap:6px}
  .swc{flex-direction:column;height:auto;padding:0;gap:0;overflow:hidden;border:1px solid var(--line);background:var(--bg)}
  .swc i{display:block;width:100%;height:42px}
  .swc span{padding:4px 0 5px;font:10.5px ui-monospace,Consolas,monospace}
  .hist{display:flex;flex-direction:column;gap:6px}
  .hrow{display:flex;align-items:center;gap:8px;padding:6px;border-radius:8px;background:var(--bg2)}
  .hrow i{width:32px;height:32px;border-radius:6px;border:1px solid var(--line);flex:none}
  .hrow .t{flex:1;font:11.5px/1.4 ui-monospace,Consolas,monospace}
  .font{padding:10px;border-radius:10px;background:var(--bg2);margin-bottom:8px}
  .font .s{font-size:22px;line-height:1.3;margin:4px 0;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
  .muted{color:var(--sub);font-size:12px}
  h5{margin:14px 0 8px;font-size:12.5px}
  .toast{position:fixed;left:50%;bottom:28px;transform:translateX(-50%);z-index:2147483647;padding:9px 16px;border-radius:999px;background:#1d1d1f;color:#fff;
    font:500 13px -apple-system,"Malgun Gothic",sans-serif;box-shadow:0 8px 24px rgba(0,0,0,.3);pointer-events:none}
  .pierce{position:fixed;z-index:2147483647;width:280px;max-height:60vh;overflow:auto;padding:10px;border-radius:12px;background:var(--bg);color:var(--fg);border:1px solid var(--line);
    box-shadow:0 16px 40px rgba(0,0,0,.28);font:12.5px/1.4 -apple-system,"Pretendard","Malgun Gothic",sans-serif;--bg:#fff;--bg2:#f4f4f6;--fg:#1d1d1f;--sub:#6e6e73;--line:rgba(0,0,0,.09);--acc:#0a84ff}
  @media (prefers-color-scheme:dark){.pierce{--bg:#1c1c1e;--bg2:#2c2c2e;--fg:#f2f2f7;--sub:#98989f;--line:rgba(255,255,255,.1)}}
  .pierce .it{display:flex;gap:8px;align-items:center;padding:6px 0;border-bottom:1px solid var(--line)}
  .pierce img{width:56px;height:56px;object-fit:cover;border-radius:6px;background:var(--bg2);flex:none}
  .pierce .act{display:flex;flex-wrap:wrap;gap:4px}
  .hl{position:fixed;z-index:2147483645;pointer-events:none;border:2px solid #0a84ff;background:rgba(10,132,255,.08);border-radius:2px}
  .ftip{position:fixed;z-index:2147483647;pointer-events:none;width:270px;padding:10px 12px;border-radius:10px;background:rgba(22,22,24,.94);color:#f2f2f7;
    font:12px/1.5 -apple-system,"Pretendard","Malgun Gothic",sans-serif;box-shadow:0 12px 32px rgba(0,0,0,.35)}
  .ftip b{font-size:13px} .ftip .k{color:#98989f} .ftip i{display:inline-block;width:10px;height:10px;border-radius:3px;vertical-align:-1px;margin-right:4px;border:1px solid rgba(255,255,255,.3)}
  `;

  let hostEl = null, root = null, panel = null, tab = 'media';
  let media = [], sel = new Set(), filt = { min: 0, types: new Set(['img', 'bg', 'video', 'audio', 'svg', 'canvas', 'stream']) };

  function ensureRoot() {
    if (hostEl) { if (!hostEl.isConnected) document.documentElement.append(hostEl); return; }
    hostEl = h('div', { 'data-pai': '' });
    root = hostEl.attachShadow({ mode: 'open' });
    try { const s = new CSSStyleSheet(); s.replaceSync(CSS); root.adoptedStyleSheets = [s]; } catch (_) { root.append(h('style', { text: CSS })); }
    document.documentElement.append(hostEl);
  }

  function toast(msg) {
    ensureRoot();
    root.querySelector('.toast')?.remove();
    const t = h('div', { class: 'toast', text: msg });
    root.append(t); setTimeout(() => t.remove(), 1800);
  }

  function togglePanel(force) {
    ensureRoot();
    const open = force ?? !panel?.isConnected;
    if (!open) { panel?.remove(); return; }
    if (!panel) buildPanel();
    root.append(panel);
    if (tab === 'media' && !media.length) rescan();
    render();
  }

  function buildPanel() {
    panel = h('div', { class: 'panel' });
    panel.addEventListener('keydown', (e) => e.stopPropagation());
  }

  const TABS = [['media', '🖼 미디어'], ['color', '🎨 컬러'], ['font', '🔤 폰트']];

  function render() {
    if (!panel) return;
    const body = h('div', { class: 'body' });
    panel.replaceChildren(
      h('header', {}, h('b', { text: '페이지 에셋 인스펙터' }), h('button', { class: 'ghost', title: '단축키', onclick: () => alert(HELP) }, '?'), h('button', { class: 'ghost', title: '닫기 (Alt+I)', onclick: () => togglePanel(false) }, '✕')),
      h('div', { class: 'tabs' }, TABS.map(([k, l]) => h('button', { class: tab === k ? 'on' : '', onclick: () => { tab = k; render(); } }, k === 'media' && media.length ? `${l} ${media.length}` : l))),
      body);
    ({ media: renderMedia, color: renderColor, font: renderFont })[tab](body);
  }

  /* ── 미디어 탭 ── */
  function rescan() { media = scanMedia(); sel.clear(); }

  async function autoScroll() {
    toast('끝까지 스크롤하며 지연 로딩 이미지를 불러옵니다…');
    let lastH = 0;
    for (let i = 0; i < 80; i++) {
      window.scrollBy(0, innerHeight * 0.85);
      await new Promise((r) => setTimeout(r, 380));
      const atEnd = innerHeight + scrollY >= document.documentElement.scrollHeight - 4;
      if (atEnd && document.documentElement.scrollHeight === lastH) break;
      lastH = document.documentElement.scrollHeight;
    }
    window.scrollTo(0, 0);
    await new Promise((r) => setTimeout(r, 400));
    rescan(); render(); toast(`${media.length}개 찾음`);
  }

  const visible = () => media.filter((it) => filt.types.has(it.type) && (filt.min === 0 || (it.w || it.boxW || 0) >= filt.min || (it.h || it.boxH || 0) >= filt.min));

  function renderMedia(body) {
    const vis = visible();
    const counts = {}; media.forEach((it) => { counts[it.type] = (counts[it.type] || 0) + 1; });
    body.append(
      h('div', { class: 'row' },
        h('button', { onclick: () => { rescan(); render(); } }, '↻ 다시 스캔'),
        h('button', { onclick: autoScroll }, '⇣ 끝까지 스크롤 후 스캔'),
        h('select', { onchange: (e) => { filt.min = +e.target.value; render(); } },
          [[0, '모든 크기'], [200, '200px 이상'], [600, '600px 이상'], [1200, '1200px 이상']].map(([v, l]) => h('option', { value: v, selected: filt.min === v }, l)))),
      h('div', { class: 'chips' }, Object.keys(TYPE_LABEL).filter((t) => counts[t]).map((t) =>
        h('button', { class: `chip ${filt.types.has(t) ? 'on' : ''}`, onclick: () => { filt.types.has(t) ? filt.types.delete(t) : filt.types.add(t); render(); } }, `${TYPE_LABEL[t]} ${counts[t]}`))),
      h('div', { class: 'row' },
        h('button', { onclick: () => { const all = vis.every((it) => sel.has(it.url)); vis.forEach((it) => (all ? sel.delete(it.url) : sel.add(it.url))); render(); } }, '전체 선택'),
        h('button', { class: 'pri', onclick: downloadSelected }, `⬇ 선택 저장 (${sel.size})`),
        h('button', { onclick: () => copy(media.filter((it) => sel.has(it.url)).map((it) => it.orig || it.url).join('\n') || vis.map((it) => it.orig || it.url).join('\n'), 'URL 목록 복사') }, 'URL 복사')));

    const grid = h('div', { class: 'grid' });
    vis.slice(0, 400).forEach((it, i) => grid.append(card(it, i)));
    body.append(grid);
    if (!vis.length) body.append(h('p', { class: 'muted', text: '조건에 맞는 미디어가 없습니다. 크기 필터를 낮추거나 "끝까지 스크롤 후 스캔"을 눌러보세요.' }));
    body.append(guide());
  }

  function card(it, i) {
    const c = h('div', { class: `card ${sel.has(it.url) ? 'sel' : ''}` });
    const open = () => window.open(it.orig || it.url, '_blank');
    let vis;
    if (/^(img|bg|svg|canvas)$/.test(it.type)) {
      vis = h('img', { class: 'thumb', src: it.url, loading: 'lazy', referrerpolicy: 'no-referrer-when-downgrade', onclick: open });
      vis.addEventListener('load', () => {
        // 썸네일은 srcset 없이 로드되므로 naturalWidth = 실제 파일 픽셀 크기
        it.w = vis.naturalWidth; it.h = vis.naturalHeight; c.querySelector('.dim').textContent = `${it.w}×${it.h}`;
      });
    } else {
      vis = h('div', { class: 'ph', onclick: open }, it.type === 'stream' ? '📡' : it.type === 'audio' ? '🎵' : '🎬');
    }
    c.append(...[vis,
      h('span', { class: 'badge', text: it.note || TYPE_LABEL[it.type] }),
      it.orig ? h('span', { class: 'badge up', title: it.orig, text: '원본 후보' }) : null,
      h('button', { class: 'chk', onclick: () => { sel.has(it.url) ? sel.delete(it.url) : sel.add(it.url); render(); } }, sel.has(it.url) ? '✓' : ''),
      h('div', { class: 'meta' },
        h('span', { class: 'dim', text: it.w ? `${it.w}×${it.h}` : it.boxW ? `칸 ${it.boxW}×${it.boxH}` : '' }),
        it.type === 'stream'
          ? h('button', { class: 'mini', onclick: () => copy(streamCmd(it.url), '명령 복사 — 터미널에서 실행') }, '명령 복사')
          : h('button', { class: 'mini', onclick: () => download(it, i).then((ok) => toast(ok ? '저장 시작' : '새 탭으로 열었습니다 (직접 저장)')) }, '⬇'),
        h('button', { class: 'mini', onclick: () => copy(it.orig || it.url) }, '복사'))].filter(Boolean));
    return c;
  }

  const streamCmd = (u) => (/\.(m3u8|mpd)(\?|$)/i.test(u)
    ? `ffmpeg -headers "Referer: ${location.origin}/" -i "${u}" -c copy "${HOST}_${today()}.mp4"`
    : `yt-dlp "${u}"`);

  async function downloadSelected() {
    const list = media.filter((it) => sel.has(it.url) && it.type !== 'stream');
    if (!list.length) { toast('먼저 저장할 항목을 선택하세요'); return; }
    toast(`${list.length}개 저장 시작`);
    let ok = 0;
    for (let i = 0; i < list.length; i++) { if (await download(list[i], i)) ok++; await new Promise((r) => setTimeout(r, 220)); }
    toast(`${ok}/${list.length}개 저장 완료`);
  }

  function guide() {
    const rows = [
      ['우클릭 막힘', '탬퍼몽키 메뉴 → "이 사이트 우클릭·복사 제한 해제" 켜기'],
      ['이미지 위에 투명 막', 'Alt+클릭 → 커서 아래 이미지를 모두 뚫어서 표시'],
      ['작은 썸네일만 받아짐', '"원본 후보" 배지 = 주소 규칙으로 큰 원본을 시도. 실패하면 원래 주소로 자동 재시도'],
      ['스크롤해야 뜨는 이미지', '"끝까지 스크롤 후 스캔"'],
      ['영상이 blob: 으로 시작', '스트리밍 조각 방식. 카드의 "명령 복사" → <code>yt-dlp "페이지주소"</code>'],
      ['m3u8 / mpd 스트림', '<code>ffmpeg -i "주소" -c copy out.mp4</code> (Referer 헤더 포함해 복사됨)'],
      ['인스타·X·핀터레스트 갤러리 통째로', '<code>gallery-dl "페이지주소"</code> (로그인 필요 시 --cookies-from-browser chrome)'],
      ['캔버스·WebGL로 그린 그림', '캔버스 항목으로 PNG 저장. 교차 출처로 막히면 OS 캡처'],
      ['저장 버튼이 아무 반응 없음', 'Tampermonkey 설정 → 고급 → Downloads BETA → 허용 확장자에 jpg|png|webp|mp4 등 추가, 모드는 Browser API'],
      ['DRM 영상(넷플릭스 등)', '기술적으로 저장 불가. 저작권·약관 판단은 사용자 몫'],
    ];
    const tbl = h('table');
    // innerHTML 대신 노드 조립 (유튜브 등 Trusted Types 사이트에서 innerHTML은 차단됨)
    const rich = (s) => s.split(/<code>(.*?)<\/code>/).map((part, i) => (i % 2 ? h('code', { text: part }) : part));
    rows.forEach(([a, b]) => tbl.append(h('tr', {}, h('td', { text: a }), h('td', {}, rich(b)))));
    return h('details', {}, h('summary', { text: '저장이 안 될 때 (상황별 방법)' }), tbl);
  }

  /* ── 커서 아래 이미지 뚫기 (Alt+클릭) ── */
  function imagesAt(x, y) {
    const out = new Map();
    const push = (u, w, hh) => { const a = u && (u.startsWith('data:') ? u : abs(u)); if (a && !out.has(a)) out.set(a, { url: a, w, h: hh, orig: /^https?:/.test(a) ? upgrade(a) : null }); };
    const els = new Set(document.elementsFromPoint(x, y));
    document.querySelectorAll('img, video').forEach((el) => { const r = el.getBoundingClientRect(); if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) els.add(el); });
    for (const el of els) {
      if (el.closest?.('[data-pai]')) continue;
      if (el.tagName === 'IMG') push(bestFromSrcset(el.srcset) || el.currentSrc || el.src, el.naturalWidth, el.naturalHeight);
      if (el.tagName === 'VIDEO' && el.poster) push(el.poster);
      const bg = getComputedStyle(el).backgroundImage;
      if (bg && bg.includes('url(')) for (const m of bg.matchAll(/url\(["']?(.*?)["']?\)/g)) push(m[1]);
    }
    return [...out.values()];
  }

  function showPierce(list, x, y) {
    ensureRoot();
    root.querySelector('.pierce')?.remove();
    const box = h('div', { class: 'pierce' }, h('div', { style: 'display:flex;align-items:center;margin-bottom:4px' }, h('b', { text: `커서 아래 이미지 ${list.length}개`, style: 'margin-right:auto' }), h('button', { class: 'mini ghost', onclick: () => box.remove() }, '✕')));
    list.forEach((it, i) => box.append(h('div', { class: 'it' },
      h('img', { src: it.url, onload: (e) => { e.target.nextSibling.firstChild.textContent = `${e.target.naturalWidth}×${e.target.naturalHeight}${it.orig ? ' · 원본 후보 있음' : ''}`; } }),
      h('div', {}, h('div', { class: 'muted', text: it.orig ? '원본 후보 있음' : '' }),
        h('div', { class: 'act' },
          h('button', { class: 'mini', onclick: () => download({ ...it, type: 'img' }, i).then(() => toast('저장 시작')) }, '⬇ 저장'),
          h('button', { class: 'mini', onclick: () => window.open(it.orig || it.url, '_blank') }, '열기'),
          h('button', { class: 'mini', onclick: () => copy(it.orig || it.url) }, '복사'))))));
    box.style.left = `${Math.min(x + 12, innerWidth - 300)}px`;
    box.style.top = `${Math.min(y + 12, innerHeight - 200)}px`;
    root.append(box);
  }

  document.addEventListener('click', (e) => {
    if (!e.altKey || e.shiftKey || e.ctrlKey || e.metaKey || fontMode) return;
    if (hostEl && e.composedPath().includes(hostEl)) return;
    const list = imagesAt(e.clientX, e.clientY);
    if (!list.length) return;
    e.preventDefault(); e.stopImmediatePropagation();
    showPierce(list, e.clientX, e.clientY);
  }, true);

  /* ── 컬러 탭 ── */
  const picked = () => GM_getValue('pickedColors', []);
  async function eyedrop() {
    const ED = window.EyeDropper || (typeof unsafeWindow !== 'undefined' && unsafeWindow.EyeDropper);
    if (!ED) { toast('이 브라우저는 스포이드(EyeDropper)를 지원하지 않습니다'); return; }
    try {
      const { sRGBHex } = await new ED().open();
      const hx = sRGBHex.startsWith('#') ? sRGBHex.toLowerCase() : rgbToHex(sRGBHex).hex;
      GM_setValue('pickedColors', [hx, ...picked().filter((c) => c !== hx)].slice(0, 40));
      GM_setClipboard(hx, 'text');
      toast(`${hx} 복사됨`);
      if (panel?.isConnected && tab === 'color') render();
    } catch (_) { /* 취소 */ }
  }

  function pagePalette() {
    const acc = new Map();
    const addC = (str, w) => { const c = rgbToHex(str); if (!c || c.a < 0.15 || w <= 0) return; acc.set(c.hex, (acc.get(c.hex) || 0) + w); };
    let n = 0;
    for (const el of document.querySelectorAll('body *')) {
      if (++n > 5000) break;
      if (el.closest('[data-pai]')) continue;
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height) continue;
      const cs = getComputedStyle(el);
      addC(cs.backgroundColor, Math.min(r.width * r.height, 4e5));
      const own = [...el.childNodes].filter((t) => t.nodeType === 3).map((t) => t.textContent.trim()).join('');
      if (own) addC(cs.color, own.length * parseFloat(cs.fontSize) * 40);
      if (parseFloat(cs.borderTopWidth) > 0) addC(cs.borderTopColor, (r.width + r.height) * 2);
    }
    addC(getComputedStyle(document.body).backgroundColor, 5e5);
    const sorted = [...acc.entries()].sort((a, b) => b[1] - a[1]);
    const out = [];
    for (const [hx, w] of sorted) {
      const rgb = hexToRgb(hx);
      const near = out.find((o) => Math.hypot(...o.rgb.map((v, i) => v - rgb[i])) < 18);
      if (near) near.w += w; else out.push({ hex: hx, rgb, w });
      if (out.length >= 16) break;
    }
    return out.slice(0, 12);
  }

  function cssVars() {
    const vars = new Map();
    for (const sheet of document.styleSheets) {
      let rules; try { rules = sheet.cssRules; } catch (_) { continue; }
      for (const r of rules || []) {
        if (!r.style || !/^(:root|html|body)\b/.test(r.selectorText || '')) continue;
        for (const p of r.style) {
          if (!p.startsWith('--')) continue;
          const v = r.style.getPropertyValue(p).trim();
          if (/^(#[0-9a-f]{3,8}|rgba?\(|hsla?\(|oklch\(|lab\()/i.test(v)) vars.set(p, v);
        }
      }
    }
    return [...vars.entries()].slice(0, 80);
  }

  function swatchBtn(hx) {
    return h('button', { class: 'swc', title: '클릭=복사', onclick: () => copy(hx, `${hx} 복사`) }, h('i', { style: `background:${hx}` }), h('span', { text: hx }));
  }

  function renderColor(body) {
    body.append(h('div', { class: 'row' },
      h('button', { class: 'pri', onclick: eyedrop }, '🎯 스포이드 (Alt+K)'),
      h('button', { onclick: () => { GM_setValue('pickedColors', []); render(); } }, '기록 지우기')));
    const hist = picked();
    if (hist.length) {
      const box = h('div', { class: 'hist' });
      hist.slice(0, 12).forEach((hx) => {
        const rgb = hexToRgb(hx);
        const cw = contrast(rgb, [255, 255, 255]).toFixed(2), cb = contrast(rgb, [0, 0, 0]).toFixed(2);
        box.append(h('div', { class: 'hrow' }, h('i', { style: `background:${hx}` }),
          h('div', { class: 't' }, `${hx}  rgb(${rgb.join(', ')})`, h('br'), `${hsl(rgb)}`, h('br'), h('span', { class: 'muted', text: `흰 글자 대비 ${cw} · 검은 글자 ${cb}` })),
          h('button', { class: 'mini', onclick: () => copy(hx) }, '복사')));
      });
      body.append(h('h5', { text: '추출한 색 (최근 12개)' }), box);
    } else body.append(h('p', { class: 'muted', text: '스포이드로 화면 어디든(이미지·영상 포함) 클릭하면 HEX가 복사되고 여기 쌓입니다. 대비값 4.5 이상이면 자막·본문용으로 안전합니다.' }));

    body.append(h('h5', { text: '이 페이지 팔레트 (면적·글자 비중순)' }));
    const pal = pagePalette();
    const grid = h('div', { class: 'sw' }); pal.forEach((c) => grid.append(swatchBtn(c.hex)));
    body.append(grid, h('div', { class: 'row', style: 'margin-top:8px' },
      h('button', { onclick: () => copy(pal.map((c) => c.hex).join(' '), 'HEX 목록 복사') }, 'HEX 목록 복사'),
      h('button', { onclick: () => copy(`:root {\n${pal.map((c, i) => `  --color-${i + 1}: ${c.hex};`).join('\n')}\n}`, 'CSS 변수로 복사') }, 'CSS 변수로 복사')));

    const vars = cssVars();
    if (vars.length) {
      body.append(h('h5', { text: `사이트가 정의한 색 변수 ${vars.length}개` }));
      const tbl = h('table');
      vars.forEach(([k, v]) => tbl.append(h('tr', {}, h('td', {}, h('code', { text: k })), h('td', {}, h('span', { style: `display:inline-block;width:14px;height:14px;border-radius:4px;vertical-align:-2px;margin-right:6px;border:1px solid rgba(127,127,127,.3);background:${v}` }), v))));
      body.append(tbl, h('div', { class: 'row', style: 'margin-top:8px' }, h('button', { onclick: () => copy(vars.map(([k, v]) => `${k}: ${v};`).join('\n')) }, '변수 전체 복사')));
    }
  }

  /* ── 폰트 탭 ── */
  const fontCache = new Map();
  const GENERIC = /^(serif|sans-serif|monospace|cursive|fantasy|system-ui|ui-\w+|-apple-system|blinkmacsystemfont|emoji|math|inherit|initial)$/i;
  function available(name) {
    if (GENERIC.test(name)) return true;
    if (fontCache.has(name)) return fontCache.get(name);
    const c = document.createElement('canvas').getContext('2d');
    const txt = 'mmmmmmmmmmlli WQ 가나다라 0123';
    const ok = ['monospace', 'serif', 'sans-serif'].some((base) => {
      c.font = `72px ${base}`; const w0 = c.measureText(txt).width;
      c.font = `72px "${name}", ${base}`; return c.measureText(txt).width !== w0;
    });
    fontCache.set(name, ok);
    return ok;
  }
  const stack = (ff) => ff.split(',').map((s) => s.trim().replace(/^["']|["']$/g, '')).filter(Boolean);
  const rendered = (ff) => stack(ff).find(available) || stack(ff)[0];

  function pageFonts() {
    const acc = new Map();
    const tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    let n = 0, node;
    while ((node = tw.nextNode()) && n < 20000) {
      const t = node.textContent.trim(); if (!t) continue;
      const el = node.parentElement; if (!el || el.closest('script,style,noscript,[data-pai]')) continue;
      n++;
      const cs = getComputedStyle(el);
      const f = rendered(cs.fontFamily);
      const e = acc.get(f) || { chars: 0, weights: new Set(), sizes: new Set(), stack: cs.fontFamily };
      e.chars += t.length; e.weights.add(cs.fontWeight); e.sizes.add(Math.round(parseFloat(cs.fontSize)));
      acc.set(f, e);
    }
    return [...acc.entries()].sort((a, b) => b[1].chars - a[1].chars);
  }

  function renderFont(body) {
    body.append(h('div', { class: 'row' },
      h('button', { class: 'pri', onclick: () => { togglePanel(false); setFontMode(true); } }, '🔍 글꼴 검사 모드 (Alt+T)')),
      h('p', { class: 'muted', text: '검사 모드에서 글자에 마우스를 올리면 실제 쓰인 폰트·크기·행간·자간·색이 보이고, 클릭하면 CSS가 복사됩니다. Esc로 종료.' }));
    const fonts = pageFonts();
    const total = fonts.reduce((a, [, e]) => a + e.chars, 0) || 1;
    body.append(h('h5', { text: `이 페이지에 쓰인 폰트 ${fonts.length}개 (글자 비중순)` }));
    fonts.slice(0, 12).forEach(([f, e]) => body.append(h('div', { class: 'font' },
      h('div', { style: 'display:flex;align-items:center;gap:6px' }, h('b', { text: f, style: 'margin-right:auto' }), h('span', { class: 'muted', text: `${Math.round((e.chars / total) * 100)}%` }), h('button', { class: 'mini', onclick: () => copy(`font-family: ${e.stack};`) }, 'CSS')),
      h('div', { class: 's', style: `font-family:${e.stack}`, text: '숏폼 자막 Aa 0123 가나다' }),
      h('div', { class: 'muted', text: `굵기 ${[...e.weights].sort().join(' / ')} · 크기 ${[...e.sizes].sort((a, b) => a - b).slice(0, 8).join(', ')}px` }))));
    const faces = [...document.fonts].filter((f) => f.status === 'loaded');
    if (faces.length) {
      const names = [...new Set(faces.map((f) => `${f.family.replace(/"/g, '')} ${f.weight}`))].slice(0, 40);
      body.append(h('h5', { text: `내려받은 웹폰트 ${names.length}종` }), h('p', { class: 'muted', text: names.join(' · ') }),
        h('p', { class: 'muted', text: '정확한 렌더링 폰트는 Chrome 개발자도구 → Computed → Rendered Fonts에서 확인. 상업적 사용 여부는 폰트 라이선스를 직접 확인하세요.' }));
    }
  }

  /* ── 글꼴 검사 모드 ── */
  let fontMode = false, hl = null, ftip = null, fTarget = null;
  function setFontMode(on) {
    fontMode = on;
    ensureRoot();
    if (on) {
      hl = h('div', { class: 'hl' }); ftip = h('div', { class: 'ftip', style: 'display:none' });
      root.append(hl, ftip);
      toast('글꼴 검사 모드 — 클릭: CSS 복사 · Esc: 종료');
    } else { hl?.remove(); ftip?.remove(); hl = ftip = fTarget = null; }
  }
  function describe(el) {
    const cs = getComputedStyle(el);
    const col = rgbToHex(cs.color);
    const lh = cs.lineHeight === 'normal' ? 'normal' : `${(parseFloat(cs.lineHeight) / parseFloat(cs.fontSize)).toFixed(2)} (${cs.lineHeight})`;
    const ls = cs.letterSpacing === 'normal' ? '0' : `${(parseFloat(cs.letterSpacing) / parseFloat(cs.fontSize)).toFixed(3)}em`;
    return { cs, col, lh, ls, font: rendered(cs.fontFamily) };
  }
  document.addEventListener('mousemove', (e) => {
    if (!fontMode) return;
    const el = document.elementFromPoint(e.clientX, e.clientY);
    if (!el || el === hostEl) return;
    fTarget = el;
    const r = el.getBoundingClientRect();
    Object.assign(hl.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` });
    const d = describe(el);
    ftip.replaceChildren(
      h('b', { text: d.font }), h('br'),
      h('span', { class: 'k', text: d.cs.fontFamily.slice(0, 80) }), h('br'),
      `${d.cs.fontSize} · 굵기 ${d.cs.fontWeight} · 행간 ${d.lh}`, h('br'),
      `자간 ${d.ls} · `, h('i', { style: `background:${d.col?.hex}` }), `${d.col?.hex || d.cs.color}`, h('br'),
      h('span', { class: 'k', text: `<${el.tagName.toLowerCase()}> 클릭=CSS 복사` }));
    ftip.style.display = 'block';
    ftip.style.left = `${Math.min(e.clientX + 16, innerWidth - 290)}px`;
    ftip.style.top = `${Math.min(e.clientY + 16, innerHeight - 140)}px`;
  }, true);
  document.addEventListener('click', (e) => {
    if (!fontMode || (hostEl && e.composedPath().includes(hostEl))) return;
    e.preventDefault(); e.stopImmediatePropagation();
    const d = describe(fTarget || e.target);
    copy(`font-family: ${d.cs.fontFamily};\nfont-size: ${d.cs.fontSize};\nfont-weight: ${d.cs.fontWeight};\nline-height: ${d.cs.lineHeight};\nletter-spacing: ${d.cs.letterSpacing};\ncolor: ${d.col?.hex || d.cs.color};`, 'CSS 복사');
  }, true);

  /* ───────── 단축키 ───────── */
  window.addEventListener('keydown', (e) => {
    if (fontMode && e.key === 'Escape') { e.preventDefault(); setFontMode(false); return; }
    if (!e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || isTyping(e)) return;
    const act = { KeyI: () => togglePanel(), KeyK: eyedrop, KeyT: () => setFontMode(!fontMode) }[e.code];
    if (!act) return;
    e.preventDefault(); e.stopImmediatePropagation();
    act();
  }, true);
})();
