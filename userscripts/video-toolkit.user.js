// ==UserScript==
// @name         영상 레퍼런스 툴킷 (Video Reference Toolkit)
// @namespace    https://github.com/veryJune/veryjune.github.io
// @version      1.0.0
// @description  모든 사이트 영상(유튜브·릴스·틱톡·X 등)에 분석 HUD — 탐색바·미세 배속·프레임 이동·A-B 반복·원본 프레임 캡처·컷 리듬 측정·세이프존·리프레임 가이드·컬러 팔레트·다운로드 안내 + 쇼츠→일반 플레이어
// @author       veryJune
// @match        *://*/*
// @run-at       document-start
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_setClipboard
// @grant        GM_download
// @grant        GM_registerMenuCommand
// @updateURL    https://raw.githubusercontent.com/veryJune/veryjune.github.io/main/userscripts/video-toolkit.user.js
// @downloadURL  https://raw.githubusercontent.com/veryJune/veryjune.github.io/main/userscripts/video-toolkit.user.js
// ==/UserScript==

(() => {
  'use strict';

  const HOST = location.hostname.replace(/^www\./, '');
  const IS_YT = /(^|\.)youtube\.com$/.test(location.hostname);
  const NATIVE_SCRUB = /(^|\.)(youtube\.com|vimeo\.com|tv\.naver\.com)$/.test(location.hostname);
  const CFG = {
    shortsRedirect: GM_getValue('shortsRedirect', true),
    scrubber: GM_getValue('scrubber', true),
    fps: GM_getValue('fps', 30),
  };
  const disabledHosts = GM_getValue('disabledHosts', []);
  const siteOff = disabledHosts.includes(HOST);

  const HELP = `영상 레퍼런스 툴킷 단축키 (영상 위에 마우스를 올린 상태)

[  /  ]     배속 -0.1 / +0.1   ( \\ 는 1.0x )
,  /  .     1프레임 뒤 / 앞 (유튜브는 자체 기능 사용)
Alt+S      현재 프레임 원본 해상도 PNG 저장
Alt+C      컷 지점 찍기 (컷 리듬 측정)
Alt+A / B  반복 구간 시작 / 끝,  Alt+L 반복 해제
Alt+G      세이프존 가이드 (릴스→쇼츠→틱톡→끔)
Alt+9      리프레임 가이드 (9:16→4:5→1:1→끔, 드래그로 이동)

맥은 Alt 대신 Option.`;

  /* ───────── 메뉴 ───────── */
  GM_registerMenuCommand(`${siteOff ? '⬜' : '✅'} 이 사이트에서 사용 (${HOST})`, () => {
    GM_setValue('disabledHosts', siteOff ? disabledHosts.filter((h) => h !== HOST) : [...disabledHosts, HOST]);
    location.reload();
  });
  GM_registerMenuCommand(`${CFG.shortsRedirect ? '✅' : '⬜'} 유튜브 쇼츠 → 일반 플레이어`, () => { GM_setValue('shortsRedirect', !CFG.shortsRedirect); location.reload(); });
  GM_registerMenuCommand(`${CFG.scrubber ? '✅' : '⬜'} 탐색바 추가 (릴스·틱톡 등)`, () => { GM_setValue('scrubber', !CFG.scrubber); location.reload(); });
  GM_registerMenuCommand(`🎞 프레임 이동 기준: ${CFG.fps}fps (클릭해 변경)`, () => {
    const list = [24, 25, 30, 50, 60];
    GM_setValue('fps', list[(list.indexOf(CFG.fps) + 1) % list.length]); location.reload();
  });
  GM_registerMenuCommand('⌨️ 단축키 보기', () => alert(HELP));
  if (siteOff) return;


  /* ───────── 1. 유튜브 쇼츠 → 일반 플레이어 ───────── */
  if (IS_YT && CFG.shortsRedirect) {
    const check = () => {
      const m = location.pathname.match(/^\/shorts\/([\w-]{6,})/);
      if (m) location.replace(`https://www.youtube.com/watch?v=${m[1]}`);
    };
    check();
    let last = location.href;
    setInterval(() => { if (location.href !== last) { last = location.href; check(); } }, 400);
  }

  /* ───────── 2. 스트리밍 주소 수집 (다운로드 안내용) ───────── */
  const streamUrls = new Set();
  try { performance.setResourceTimingBufferSize(3000); } catch (_) { /* noop */ }
  try {
    new PerformanceObserver((list) => list.getEntries().forEach((e) => {
      if (/\.(m3u8|mpd)(\?|$)/i.test(e.name)) streamUrls.add(e.name);
    })).observe({ type: 'resource', buffered: true });
  } catch (_) { /* noop */ }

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
  const clamp = (n, a, b) => Math.min(b, Math.max(a, n));
  const fmt = (t) => {
    if (!isFinite(t)) return '--:--.--';
    const m = Math.floor(t / 60), s = t - m * 60;
    return `${String(m).padStart(2, '0')}:${s.toFixed(2).padStart(5, '0')}`;
  };
  // 파일명은 영문만: Chrome은 <a download>에 한글이 섞이면 이름을 버리고 "download"로 저장함
  const slug = (s) => (s || '').normalize('NFKD').replace(/[^A-Za-z0-9._-]+/g, '_').replace(/_+/g, '_').replace(/^_|_$/g, '').slice(0, 40);
  const mediaId = () => {
    const yt = IS_YT && new URLSearchParams(location.search).get('v');
    if (yt) return yt;
    const code = (active && pageUrlFor(active) || location.href).match(/\/(?:reel|p|video|shorts)\/([\w-]+)/);
    return code ? code[1] : slug(document.title) || 'video';
  };
  const baseName = () => `${HOST}_${mediaId()}`;
  const hex = (r, g, b) => '#' + [r, g, b].map((n) => Math.round(n).toString(16).padStart(2, '0')).join('');
  const isTyping = (e) => {
    const t = e.composedPath()[0];
    return t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
  };
  const saveBlob = (blob, name) => {
    const a = h('a', { href: URL.createObjectURL(blob), download: name });
    document.documentElement.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  };
  const copy = (text, msg) => { GM_setClipboard(text, 'text'); toast(msg || '복사했습니다'); };

  /* ───────── 3. HUD ───────── */
  const CSS = `
  :host{all:initial}
  .wrap{position:fixed;pointer-events:none;z-index:2147483640;font:500 12px/1.25 -apple-system,BlinkMacSystemFont,"Pretendard","Malgun Gothic",sans-serif;color:#f5f5f7;-webkit-font-smoothing:antialiased}
  .bar{position:absolute;top:8px;right:8px;display:flex;flex-wrap:wrap;justify-content:flex-end;align-items:center;gap:1px;max-width:calc(100% - 16px);padding:4px;border-radius:12px;
    background:rgba(18,18,20,.72);backdrop-filter:blur(14px) saturate(1.4);-webkit-backdrop-filter:blur(14px) saturate(1.4);
    border:1px solid rgba(255,255,255,.12);box-shadow:0 8px 28px rgba(0,0,0,.35);pointer-events:auto;transition:opacity .2s,transform .2s}
  .idle .bar,.idle .scrub{opacity:0;transform:translateY(-4px);pointer-events:none}
  button{all:unset;cursor:pointer;min-width:26px;height:26px;padding:0 6px;box-sizing:border-box;border-radius:8px;display:inline-flex;align-items:center;justify-content:center;gap:4px;font:inherit;color:inherit;white-space:nowrap}
  button:hover{background:rgba(255,255,255,.13)}
  button.on{background:#0a84ff}
  .sep{width:1px;height:16px;background:rgba(255,255,255,.16);margin:0 3px}
  .spd{min-width:44px;font-variant-numeric:tabular-nums}
  .status{position:absolute;bottom:46px;left:10px;padding:5px 9px;border-radius:8px;background:rgba(18,18,20,.72);backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px);
    font-variant-numeric:tabular-nums;white-space:pre;opacity:0;transition:opacity .2s}
  .status.show{opacity:1}
  .scrub{position:absolute;left:10px;right:10px;bottom:8px;height:28px;display:none;align-items:center;gap:8px;pointer-events:auto;cursor:pointer;transition:opacity .2s}
  .scrub.show{display:flex}
  .track{position:relative;flex:1;height:4px;border-radius:4px;background:rgba(255,255,255,.3);transition:height .12s}
  .scrub:hover .track{height:7px}
  .fill{position:absolute;inset:0 auto 0 0;border-radius:4px;background:#fff}
  .abm{position:absolute;top:-2px;bottom:-2px;border-radius:2px;background:rgba(10,132,255,.6)}
  .cutm{position:absolute;top:-4px;bottom:-4px;width:2px;background:#ffd60a}
  .time{font-size:11px;font-variant-numeric:tabular-nums;text-shadow:0 1px 3px rgba(0,0,0,.7);white-space:nowrap}
  .tip{position:absolute;bottom:16px;transform:translateX(-50%);padding:3px 6px;border-radius:6px;background:rgba(18,18,20,.9);font-size:11px;font-variant-numeric:tabular-nums;display:none;white-space:nowrap}
  .pop{position:absolute;top:48px;right:8px;width:min(310px,calc(100% - 16px));max-height:calc(100% - 64px);overflow:auto;box-sizing:border-box;padding:12px;border-radius:12px;
    background:rgba(24,24,27,.94);backdrop-filter:blur(16px);-webkit-backdrop-filter:blur(16px);border:1px solid rgba(255,255,255,.12);box-shadow:0 14px 40px rgba(0,0,0,.5);pointer-events:auto;line-height:1.5}
  .pop h4{margin:0 0 8px;font-size:13px;font-weight:650}
  .pop p{margin:6px 0;color:#c7c7cc}
  .pop code{display:block;margin:4px 0;padding:6px 8px;border-radius:6px;background:rgba(255,255,255,.08);font:11px/1.45 ui-monospace,Consolas,monospace;word-break:break-all;color:#e5e5ea}
  .pop table{width:100%;border-collapse:collapse;font-variant-numeric:tabular-nums}
  .pop td{padding:2px 4px;border-bottom:1px solid rgba(255,255,255,.06)}
  .row{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}
  .row button{height:28px;padding:0 10px;background:rgba(255,255,255,.1)}
  .sw{display:grid;grid-template-columns:repeat(3,1fr);gap:6px}
  .sw button{height:auto;padding:0;flex-direction:column;gap:0;overflow:hidden;border:1px solid rgba(255,255,255,.12)}
  .sw i{display:block;width:100%;height:40px}
  .sw span{padding:4px 0;font:11px ui-monospace,Consolas,monospace}
  .zone,.guide{position:absolute;overflow:hidden}
  .mask{position:absolute;background:rgba(255,59,48,.26);outline:1px dashed rgba(255,90,80,.95);outline-offset:-1px}
  .zlbl{position:absolute;left:50%;top:40%;transform:translateX(-50%);padding:3px 8px;border-radius:6px;background:rgba(255,59,48,.88);font-size:11px;white-space:nowrap}
  .frame{position:absolute;top:0;bottom:0;box-sizing:border-box;border:2px solid #ffd60a;box-shadow:0 0 0 9999px rgba(0,0,0,.55);pointer-events:auto;cursor:ew-resize}
  .glbl{position:absolute;top:6px;left:50%;transform:translateX(-50%);padding:2px 7px;border-radius:6px;background:#ffd60a;color:#000;font-size:11px;white-space:nowrap}
  .toast{position:absolute;left:50%;bottom:48px;transform:translateX(-50%);padding:7px 13px;border-radius:999px;background:rgba(18,18,20,.9);white-space:nowrap;animation:fade .2s}
  @keyframes fade{from{opacity:0;transform:translate(-50%,4px)}}
  `;

  const ST = new WeakMap();
  const st = (v) => { if (!ST.has(v)) ST.set(v, { a: null, b: null, cuts: [] }); return ST.get(v); };

  let active = null, hostEl = null, ui = null, idleTimer = 0, fitCache = 'contain';
  let zoneMode = 0, guideMode = 0, guideX = 0.5, popKind = null, dragging = false;
  const ZONES = [null,
    { name: '릴스', top: 0.12, bottom: 0.30, left: 0.05, right: 0.14 },
    { name: '쇼츠', top: 0.10, bottom: 0.25, left: 0.05, right: 0.15 },
    { name: '틱톡', top: 0.08, bottom: 0.26, left: 0.05, right: 0.14 }];
  const GUIDES = [null, { name: '9:16', r: 9 / 16 }, { name: '4:5', r: 4 / 5 }, { name: '1:1', r: 1 }];

  function mount() {
    if (hostEl) return;
    hostEl = h('div', { 'data-vrt': '' });
    const root = hostEl.attachShadow({ mode: 'open' });
    try { const sh = new CSSStyleSheet(); sh.replaceSync(CSS); root.adoptedStyleSheets = [sh]; }
    catch (_) { root.append(h('style', { text: CSS })); }

    const b = (label, title, fn, cls) => h('button', { title, class: cls, onclick: (e) => { e.stopPropagation(); fn(); } }, label);
    ui = {};
    ui.spd = b('1.00x', '배속 초기화 ( \\ )', () => setSpeed(active, 1), 'spd');
    ui.A = b('A', '반복 시작점 (Alt+A)', () => setA(active));
    ui.B = b('B', '반복 끝점 (Alt+B)', () => setB(active));
    ui.cut = b('✂', '컷 지점 찍기 (Alt+C)', () => markCut(active));
    ui.zone = b('▦', '세이프존 가이드 (Alt+G)', cycleZone);
    ui.guide = b('▯', '리프레임 가이드 (Alt+9)', cycleGuide);
    ui.bar = h('div', { class: 'bar' },
      b('−', '배속 -0.1 ( [ )', () => speed(active, -0.1)), ui.spd, b('+', '배속 +0.1 ( ] )', () => speed(active, 0.1)),
      h('span', { class: 'sep' }),
      b('◂1f', '1프레임 뒤 ( , )', () => step(active, -1)), b('1f▸', '1프레임 앞 ( . )', () => step(active, 1)),
      h('span', { class: 'sep' }),
      ui.A, ui.B, b('⟲', '반복 해제 (Alt+L)', () => clearLoop(active)),
      h('span', { class: 'sep' }),
      b('📸', '프레임 PNG 저장 (Alt+S)', () => snapshot(active)), ui.cut, b('☰', '컷 리듬 표', () => togglePop('cuts')),
      h('span', { class: 'sep' }),
      ui.zone, ui.guide, b('🎨', '이 프레임 컬러 팔레트', () => togglePop('palette')), b('⬇', '다운로드', () => togglePop('download')),
      b('?', '단축키', () => togglePop('help')));

    ui.status = h('div', { class: 'status' });
    ui.fill = h('div', { class: 'fill' });
    ui.marks = h('div');
    ui.track = h('div', { class: 'track' }, ui.marks, ui.fill);
    ui.tip = h('div', { class: 'tip' });
    ui.time = h('span', { class: 'time' });
    ui.scrub = h('div', { class: 'scrub' }, ui.track, ui.time, ui.tip);
    ui.zoneBox = h('div', { class: 'zone', style: 'display:none' });
    ui.guideBox = h('div', { class: 'guide', style: 'display:none' });
    ui.frame = h('div', { class: 'frame' }, h('span', { class: 'glbl' }));
    ui.guideBox.append(ui.frame);
    ui.pop = h('div', { class: 'pop', style: 'display:none' });
    ui.wrap = h('div', { class: 'wrap idle' }, ui.zoneBox, ui.guideBox, ui.status, ui.bar, ui.scrub, ui.pop);
    root.append(ui.wrap);

    // HUD 클릭이 사이트(일시정지 토글 등)로 새지 않게
    ['pointerdown', 'mousedown', 'click', 'dblclick'].forEach((t) => ui.wrap.addEventListener(t, (e) => e.stopPropagation()));

    // 탐색바
    const seekAt = (e) => {
      const r = ui.track.getBoundingClientRect();
      return clamp((e.clientX - r.left) / r.width, 0, 1) * (active?.duration || 0);
    };
    ui.scrub.addEventListener('pointerdown', (e) => {
      if (!active) return;
      dragging = true; ui.scrub.setPointerCapture(e.pointerId); active.currentTime = seekAt(e);
    });
    ui.scrub.addEventListener('pointermove', (e) => {
      const t = seekAt(e), r = ui.track.getBoundingClientRect();
      ui.tip.style.display = 'block'; ui.tip.style.left = `${e.clientX - r.left}px`; ui.tip.textContent = fmt(t);
      if (dragging && active) active.currentTime = t;
    });
    ui.scrub.addEventListener('pointerup', () => { dragging = false; });
    ui.scrub.addEventListener('pointerleave', () => { ui.tip.style.display = 'none'; });

    // 리프레임 가이드 드래그
    let gStart = null;
    ui.frame.addEventListener('pointerdown', (e) => { gStart = { x: e.clientX, g: guideX }; ui.frame.setPointerCapture(e.pointerId); });
    ui.frame.addEventListener('pointermove', (e) => {
      if (!gStart) return;
      const W = ui.guideBox.clientWidth, fw = ui.frame.offsetWidth;
      if (W > fw) guideX = clamp(gStart.g + (e.clientX - gStart.x) / (W - fw), 0, 1);
    });
    ui.frame.addEventListener('pointerup', () => { gStart = null; });

    requestAnimationFrame(tick);
  }

  function attach() {
    if (!hostEl) return;
    const fs = document.fullscreenElement;
    const parent = fs && fs.tagName !== 'VIDEO' && active && fs.contains(active) ? fs : document.documentElement;
    if (hostEl.parentNode !== parent) parent.append(hostEl);
  }
  document.addEventListener('fullscreenchange', attach);

  function setActive(v) {
    if (v === active) return;
    active = v;
    mount(); attach(); closePop();
    fitCache = getComputedStyle(v).objectFit;
    ui.scrub.classList.toggle('show', CFG.scrubber && !NATIVE_SCRUB && !v.controls);
    ensureLoopListener(v);
  }

  function wake() {
    if (!ui) return;
    ui.wrap.classList.remove('idle');
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => { if (!popKind && !dragging) ui.wrap.classList.add('idle'); }, 2000);
  }

  function contentRect(v, r) {
    const vw = v.videoWidth, vh = v.videoHeight;
    if (!vw || !vh || fitCache === 'cover' || fitCache === 'fill') return { x: 0, y: 0, w: r.width, h: r.height };
    const s = Math.min(r.width / vw, r.height / vh), w = vw * s, hh = vh * s;
    return { x: (r.width - w) / 2, y: (r.height - hh) / 2, w, h: hh };
  }

  const place = (el, c) => Object.assign(el.style, { left: `${c.x}px`, top: `${c.y}px`, width: `${c.w}px`, height: `${c.h}px` });

  function tick() {
    requestAnimationFrame(tick);
    if (!active) return;
    if (!active.isConnected) { active = null; ui.wrap.style.display = 'none'; return; }
    const r = active.getBoundingClientRect();
    if (r.width < 80 || r.bottom < 0 || r.top > innerHeight) { ui.wrap.style.display = 'none'; return; }
    ui.wrap.style.display = '';
    place(ui.wrap, { x: r.left, y: r.top, w: r.width, h: r.height });

    const v = active, s = st(v), d = v.duration || 0;
    ui.spd.textContent = `${v.playbackRate.toFixed(2)}x`;
    ui.fill.style.width = d ? `${(v.currentTime / d) * 100}%` : '0';
    ui.time.textContent = `${fmt(v.currentTime)} / ${fmt(d)}`;
    if (s.a != null && s.b != null && v.currentTime >= s.b) v.currentTime = s.a;

    const lines = [];
    if (s.a != null || s.b != null) lines.push(`⟲ ${s.a != null ? fmt(s.a) : '…'} → ${s.b != null ? fmt(s.b) : '…'}`);
    if (s.cuts.length) {
      const st2 = cutStats(s.cuts);
      lines.push(`✂ ${s.cuts.length}컷 · 평균 샷 ${st2.avg.toFixed(2)}s`);
    }
    ui.status.textContent = lines.join('\n');
    ui.status.classList.toggle('show', lines.length > 0);
    ui.A.classList.toggle('on', s.a != null);
    ui.B.classList.toggle('on', s.b != null);

    const c = contentRect(v, r);
    if (zoneMode) place(ui.zoneBox, c);
    if (guideMode) {
      place(ui.guideBox, c);
      const fw = Math.min(c.w, c.h * GUIDES[guideMode].r);
      ui.frame.style.width = `${fw}px`;
      ui.frame.style.left = `${guideX * (c.w - fw)}px`;
      ui.frame.firstChild.textContent = `${GUIDES[guideMode].name} · 중심 ${Math.round(((guideX * (c.w - fw)) + fw / 2) / c.w * 100)}%`;
    }
  }

  function renderMarks() {
    if (!ui || !active) return;
    const s = st(active), d = active.duration || 0;
    ui.marks.replaceChildren();
    if (!d) return;
    if (s.a != null && s.b != null) ui.marks.append(h('div', { class: 'abm', style: `left:${(s.a / d) * 100}%;width:${((s.b - s.a) / d) * 100}%` }));
    s.cuts.forEach((t) => ui.marks.append(h('div', { class: 'cutm', style: `left:${(t / d) * 100}%` })));
  }

  function toast(msg) {
    if (!ui) return;
    ui.wrap.querySelector('.toast')?.remove();
    const t = h('div', { class: 'toast', text: msg });
    ui.wrap.append(t);
    setTimeout(() => t.remove(), 1800);
  }

  /* ───────── 동작 ───────── */
  function setSpeed(v, r) { if (!v) return; v.playbackRate = clamp(Math.round(r * 100) / 100, 0.1, 4); toast(`${v.playbackRate.toFixed(2)}x`); }
  function speed(v, d) { if (v) setSpeed(v, v.playbackRate + d); }
  function step(v, dir) { if (!v) return; v.pause(); v.currentTime = clamp(v.currentTime + dir / CFG.fps, 0, v.duration || 1e9); }

  function ensureLoopListener(v) {
    if (v.__vrtLoop) return;
    v.__vrtLoop = true;
    v.addEventListener('timeupdate', () => { const s = st(v); if (s.a != null && s.b != null && v.currentTime >= s.b) v.currentTime = s.a; });
  }
  function setA(v) { if (!v) return; const s = st(v); s.a = v.currentTime; if (s.b != null && s.b <= s.a) s.b = null; renderMarks(); toast(`A ${fmt(s.a)}`); }
  function setB(v) { if (!v) return; const s = st(v); if (s.a == null || v.currentTime <= s.a) { toast('A 지점을 먼저 찍어주세요'); return; } s.b = v.currentTime; renderMarks(); toast(`반복 ${fmt(s.a)} → ${fmt(s.b)}`); }
  function clearLoop(v) { if (!v) return; const s = st(v); s.a = s.b = null; renderMarks(); toast('반복 해제'); }

  function snapshot(v) {
    if (!v || !v.videoWidth) { toast('영상이 아직 로드되지 않았습니다'); return; }
    const c = h('canvas'); c.width = v.videoWidth; c.height = v.videoHeight;
    c.getContext('2d').drawImage(v, 0, 0);
    try {
      c.toBlob((blob) => {
        if (!blob) return;
        saveBlob(blob, `${baseName()}_${fmt(v.currentTime).replace(':', 'm')}s.png`);
        toast(`📸 ${v.videoWidth}×${v.videoHeight} 저장`);
      }, 'image/png');
    } catch (_) {
      toast('이 사이트는 영상 캡처가 막혀 있습니다 → OS 캡처(Win+Shift+S)');
    }
  }

  function cutStats(cuts) {
    const pts = [0, ...cuts];
    const shots = pts.slice(1).map((t, i) => t - pts[i]);
    const avg = shots.reduce((a, b) => a + b, 0) / (shots.length || 1);
    return { shots, avg, min: Math.min(...shots), max: Math.max(...shots) };
  }
  function markCut(v) {
    if (!v) return;
    const s = st(v), t = Math.round(v.currentTime * 100) / 100;
    if (!s.cuts.some((c) => Math.abs(c - t) < 0.05)) s.cuts.push(t);
    s.cuts.sort((a, b) => a - b);
    renderMarks();
    toast(`✂ ${s.cuts.length}번째 컷 · ${fmt(t)}`);
    if (popKind === 'cuts') renderPop();
  }

  function cycleZone() {
    zoneMode = (zoneMode + 1) % ZONES.length;
    if (!ui) return;
    ui.zone.classList.toggle('on', !!zoneMode);
    ui.zoneBox.style.display = zoneMode ? '' : 'none';
    ui.zoneBox.replaceChildren();
    const z = ZONES[zoneMode];
    if (!z) { toast('세이프존 끔'); return; }
    const pct = (n) => `${n * 100}%`;
    ui.zoneBox.append(
      h('div', { class: 'mask', style: `left:0;right:0;top:0;height:${pct(z.top)}` }),
      h('div', { class: 'mask', style: `left:0;right:0;bottom:0;height:${pct(z.bottom)}` }),
      h('div', { class: 'mask', style: `left:0;top:${pct(z.top)};bottom:${pct(z.bottom)};width:${pct(z.left)}` }),
      h('div', { class: 'mask', style: `right:0;top:${pct(z.top)};bottom:${pct(z.bottom)};width:${pct(z.right)}` }),
      h('div', { class: 'zlbl', text: `${z.name} UI 가림 영역 (대략값)` }));
    toast(`세이프존: ${z.name}`);
  }

  function cycleGuide() {
    guideMode = (guideMode + 1) % GUIDES.length;
    if (!ui) return;
    ui.guide.classList.toggle('on', !!guideMode);
    ui.guideBox.style.display = guideMode ? '' : 'none';
    if (guideMode && active && active.videoWidth / active.videoHeight <= GUIDES[guideMode].r + 0.01) toast('이미 세로·정방형 영상이라 의미가 적습니다');
    else toast(guideMode ? `리프레임 가이드: ${GUIDES[guideMode].name} (드래그로 이동)` : '리프레임 가이드 끔');
  }

  function palette(v, k = 6) {
    const w = 96, hh = Math.max(1, Math.round((w * v.videoHeight) / v.videoWidth));
    const c = h('canvas'); c.width = w; c.height = hh;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(v, 0, 0, w, hh);
    const d = ctx.getImageData(0, 0, w, hh).data; // 교차 출처면 여기서 예외
    const px = [];
    for (let i = 0; i < d.length; i += 4) px.push([d[i], d[i + 1], d[i + 2]]);
    const lum = (p) => p[0] * 0.299 + p[1] * 0.587 + p[2] * 0.114;
    const sorted = [...px].sort((a, b) => lum(a) - lum(b));
    let cents = Array.from({ length: k }, (_, i) => sorted[Math.floor(((i + 0.5) / k) * sorted.length)].slice());
    let counts = [];
    for (let it = 0; it < 10; it++) {
      const sums = cents.map(() => [0, 0, 0]); counts = cents.map(() => 0);
      for (const p of px) {
        let bi = 0, bd = Infinity;
        cents.forEach((c2, j) => { const dd = (p[0] - c2[0]) ** 2 + (p[1] - c2[1]) ** 2 + (p[2] - c2[2]) ** 2; if (dd < bd) { bd = dd; bi = j; } });
        sums[bi][0] += p[0]; sums[bi][1] += p[1]; sums[bi][2] += p[2]; counts[bi]++;
      }
      cents = cents.map((c2, j) => (counts[j] ? sums[j].map((s) => s / counts[j]) : c2));
    }
    return cents.map((c2, j) => ({ hex: hex(...c2), share: counts[j] / px.length })).filter((x) => x.share > 0.01).sort((a, b) => b.share - a.share);
  }

  function pageUrlFor(v) {
    if (/instagram\.com$/.test(HOST)) {
      const a = v.closest('article, [role="dialog"], main')?.querySelector('a[href*="/reel/"], a[href*="/p/"]');
      if (a) return a.href.split('?')[0];
    }
    return location.href;
  }

  /* ───────── 팝업 ───────── */
  function togglePop(kind) { popKind = popKind === kind ? null : kind; renderPop(); wake(); }
  function closePop() { popKind = null; if (ui) ui.pop.style.display = 'none'; }
  const rowBtn = (label, fn) => h('button', { onclick: (e) => { e.stopPropagation(); fn(); } }, label);

  function renderPop() {
    if (!ui) return;
    const p = ui.pop;
    p.replaceChildren();
    p.style.display = popKind ? '' : 'none';
    const v = active;
    if (!popKind || !v) return;

    if (popKind === 'help') {
      p.append(h('h4', { text: '단축키' }), h('code', { style: 'white-space:pre-wrap', text: HELP }));
    }

    if (popKind === 'cuts') {
      const s = st(v);
      p.append(h('h4', { text: '컷 리듬 (Alt+C로 컷 지점 찍기)' }));
      if (!s.cuts.length) { p.append(h('p', { text: '영상을 보며 컷이 바뀔 때마다 Alt+C를 누르세요. 0.25x로 늦추면 정확합니다.' })); return; }
      const { shots, avg, min, max } = cutStats(s.cuts);
      p.append(h('p', { text: `샷 ${shots.length}개 · 평균 ${avg.toFixed(2)}s · 최단 ${min.toFixed(2)}s · 최장 ${max.toFixed(2)}s · 10초당 ${(shots.length / (s.cuts.at(-1) / 10)).toFixed(1)}컷` }));
      const tbl = h('table');
      const pts = [0, ...s.cuts];
      shots.forEach((len, i) => tbl.append(h('tr', {}, h('td', { text: `#${i + 1}` }), h('td', { text: `${fmt(pts[i])} → ${fmt(pts[i + 1])}` }), h('td', { text: `${len.toFixed(2)}s` }))));
      p.append(tbl, h('div', { class: 'row' },
        rowBtn('표 복사', () => copy(['샷\t시작\t끝\t길이(s)', ...shots.map((len, i) => `${i + 1}\t${fmt(pts[i])}\t${fmt(pts[i + 1])}\t${len.toFixed(2)}`)].join('\n'), '스프레드시트에 붙여넣을 수 있게 복사했습니다')),
        rowBtn('마지막 취소', () => { s.cuts.pop(); renderMarks(); renderPop(); }),
        rowBtn('초기화', () => { s.cuts = []; renderMarks(); renderPop(); })));
    }

    if (popKind === 'palette') {
      p.append(h('h4', { text: `이 프레임 팔레트 · ${fmt(v.currentTime)}` }));
      try {
        const cols = palette(v);
        const grid = h('div', { class: 'sw' });
        cols.forEach((c) => grid.append(h('button', { title: `${Math.round(c.share * 100)}%`, onclick: (e) => { e.stopPropagation(); copy(c.hex, `${c.hex} 복사`); } },
          h('i', { style: `background:${c.hex}` }), h('span', { text: c.hex }))));
        p.append(grid, h('div', { class: 'row' }, rowBtn('HEX 전체 복사', () => copy(cols.map((c) => c.hex).join(' '))), rowBtn('다시 추출', renderPop)));
      } catch (_) {
        p.append(h('p', { text: '이 사이트는 영상 픽셀 읽기가 막혀 있습니다(교차 출처). OS 캡처 후 이미지에서 추출하세요.' }));
      }
    }

    if (popKind === 'download') {
      const src = v.currentSrc || v.src || v.querySelector('source')?.src || '';
      const pageUrl = pageUrlFor(v);
      p.append(h('h4', { text: '다운로드' }));
      if (/^https?:/.test(src)) {
        p.append(h('p', { text: '직접 파일 주소가 있는 영상입니다.' }), h('div', { class: 'row' },
          rowBtn('⬇ 원본 파일 저장', () => GM_download({ url: src, name: `${baseName()}.mp4`, onerror: () => window.open(src, '_blank') })),
          rowBtn('주소 복사', () => copy(src))));
      } else {
        p.append(h('p', { text: '스트리밍(조각) 방식이라 브라우저에서 바로 저장되지 않습니다. 아래 명령을 PC 터미널에서 실행하세요 (yt-dlp 설치 필요).' }));
        const cmd = `yt-dlp "${pageUrl}"`;
        p.append(h('code', { text: cmd }), h('div', { class: 'row' }, rowBtn('명령 복사', () => copy(cmd))));
      }
      if (streamUrls.size) {
        p.append(h('p', { text: `감지된 스트림 주소 ${streamUrls.size}개 (m3u8/mpd):` }));
        [...streamUrls].slice(-3).forEach((u) => {
          const ff = `ffmpeg -headers "Referer: ${location.origin}/" -i "${u}" -c copy "${baseName()}.mp4"`;
          p.append(h('code', { text: u }), h('div', { class: 'row' }, rowBtn('ffmpeg 명령 복사', () => copy(ff)), rowBtn('yt-dlp 명령 복사', () => copy(`yt-dlp --referer "${location.href}" "${u}"`))));
        });
      }
      if (v.poster) p.append(h('div', { class: 'row' }, rowBtn('🖼 포스터 이미지 열기', () => window.open(v.poster, '_blank'))));
      const yt = IS_YT && new URLSearchParams(location.search).get('v');
      if (yt) p.append(h('div', { class: 'row' }, rowBtn('🖼 최고화질 썸네일', () => window.open(`https://i.ytimg.com/vi/${yt}/maxresdefault.jpg`, '_blank'))));
      p.append(h('p', { style: 'font-size:11px;opacity:.7', text: 'DRM이 걸린 영상(넷플릭스 등 유료 OTT)은 어떤 방법으로도 저장되지 않습니다. 저작권·약관 판단은 사용자 몫입니다.' }));
    }
  }

  /* ───────── 입력 ───────── */
  let lastMove = -Infinity;
  document.addEventListener('pointermove', (e) => {
    const now = performance.now();
    if (now - lastMove < 90) return;
    lastMove = now;
    if (hostEl && e.composedPath().includes(hostEl)) { wake(); return; }
    let v = document.elementsFromPoint(e.clientX, e.clientY).find((el) => el.tagName === 'VIDEO');
    if (!v) { // pointer-events:none 영상 대비
      v = [...document.querySelectorAll('video')].find((x) => { const r = x.getBoundingClientRect(); return e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom; });
    }
    if (v && v.getBoundingClientRect().width >= 160) { setActive(v); wake(); }
  }, { capture: true, passive: true });

  function target() {
    if (active?.isConnected) return active;
    const vids = [...document.querySelectorAll('video')].filter((v) => { const r = v.getBoundingClientRect(); return r.width >= 160 && r.bottom > 0 && r.top < innerHeight; });
    const v = vids.find((x) => !x.paused) || vids.sort((a, b) => b.clientWidth * b.clientHeight - a.clientWidth * a.clientHeight)[0];
    if (v) setActive(v);
    return v || null;
  }

  window.addEventListener('keydown', (e) => {
    if (isTyping(e) || e.ctrlKey || e.metaKey) return;
    const plain = !e.altKey && !e.shiftKey;
    const alt = e.altKey && !e.shiftKey;
    const keys = plain ? ['BracketLeft', 'BracketRight', 'Backslash', ...(IS_YT ? [] : ['Comma', 'Period'])]
      : alt ? ['KeyS', 'KeyC', 'KeyA', 'KeyB', 'KeyL', 'KeyG', 'Digit9'] : [];
    if (!keys.includes(e.code)) return;
    const v = target();
    if (!v) return;
    e.preventDefault(); e.stopImmediatePropagation(); wake();
    if (plain) ({ BracketLeft: () => speed(v, -0.1), BracketRight: () => speed(v, 0.1), Backslash: () => setSpeed(v, 1), Comma: () => step(v, -1), Period: () => step(v, 1) })[e.code]();
    else ({ KeyS: () => snapshot(v), KeyC: () => markCut(v), KeyA: () => setA(v), KeyB: () => setB(v), KeyL: () => clearLoop(v), KeyG: cycleZone, Digit9: cycleGuide })[e.code]();
  }, true);
})();
