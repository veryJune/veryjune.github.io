// ==UserScript==
// @name         영상 레퍼런스 툴킷 (Video Reference Toolkit)
// @namespace    https://github.com/veryJune/veryjune.github.io
// @version      2.10.0
// @description  모든 사이트 영상(유튜브·릴스·틱톡·X 등)에 미니 HUD — 배속(길게 누르기·휠·직접 입력)·프레임 이동·A-B 반복·원본 프레임 PNG·컬러 팔레트·다운로드 안내 + 릴스 탐색바
// @author       veryJune
// @match        *://*/*
// @exclude      *://docs.google.com/*
// @exclude      *://mail.google.com/*
// @exclude      *://*.figma.com/*
// @exclude      *://*.canva.com/*
// @exclude      *://*.netflix.com/*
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
    scrubber: GM_getValue('scrubber', true),
    fps: GM_getValue('fps', 30),
    pinMode: GM_getValue('pinMode', GM_getValue('pinned', false) ? 2 : 0), // 📌 0 해제 · 1 고정(배속만) · 2 확장 고정
    wheelSpeed: GM_getValue('wheelSpeed', false),
    wheelStep: GM_getValue('wheelStep', 0.05), // 휠 한 칸당 배속 변화량 (📌 고정 시 툴바에서 조절)
  };
  const barPosAll = GM_getValue('barPos', {}); // 사이트별 툴바 위치 [가로 0~1, 세로 0~1]
  const disabledHosts = GM_getValue('disabledHosts', []);
  const siteOff = disabledHosts.includes(HOST);

  // 사용법: [구역, [[조작, 결과], …]] — `…`는 키 모양으로 표시
  const HELP_DATA = [
    ['배속', [
      ['`1.00x` 클릭', '1x ↔ 이전 배속 (우클릭도)'],
      ['`1.00x` 더블클릭', '직접 입력 (Enter · Esc)'],
      ['`1.00x` 휠', '휠 단위만큼 ± (기본 0.05)'],
      ['`[` `]`', '−0.1 / +0.1'],
      ['`↓` `↑`', '−0.1 / +0.1 · 영상 위에서'],
      ['`\\` `Num 0`', '1x ↔ 이전 배속'],
      ['`−` `+` 길게', '계속 조절 · 📌 확장 시'],
      ['`± 0.05`', '휠 단위 조절 · 📌 확장 시'],
    ]],
    ['프레임 · 반복 · 캡처', [
      ['`,` `.`', '1프레임 뒤 / 앞 (유튜브 제외)'],
      ['`Alt+A` `Alt+B`', '반복 시작 / 끝'],
      ['`Alt+L`', '반복 해제'],
      ['`Alt+S`', '현재 프레임 원본 PNG 저장'],
    ]],
    ['툴바', [
      ['`📌` 클릭', '고정 → 확장 → 해제'],
      ['`📌` 우클릭', '바로 해제'],
      ['`⋯`', '팔레트 · 다운로드 · 사용법'],
      ['툴바 끌기', '위치 이동 (사이트별 기억)'],
      ['`Space`', '재생 / 정지 (탐색바 붙은 곳)'],
      ['영상 위 휠', '배속 조절 (메뉴에서 켜기)'],
    ]],
  ];
  const HELP_NOTE = '영상 위에 마우스를 올리고 사용 · 맥은 Alt = Option';
  const HELP = `영상 레퍼런스 툴킷 사용법\n\n${HELP_DATA.map(([sec, rows]) => `■ ${sec}\n${rows.map(([k, d]) => `   ${k.replace(/`/g, '')}   →   ${d}`).join('\n')}`).join('\n\n')}\n\n${HELP_NOTE}`;

  /* ───────── 메뉴 ───────── */
  GM_registerMenuCommand(`${siteOff ? '⬜' : '✅'} 이 사이트에서 사용 (${HOST})`, () => {
    GM_setValue('disabledHosts', siteOff ? disabledHosts.filter((h) => h !== HOST) : [...disabledHosts, HOST]);
    location.reload();
  });
  GM_registerMenuCommand(`${CFG.scrubber ? '✅' : '⬜'} 탐색바 추가 (사이트 탐색바 없는 곳만: 릴스 등)`, () => { GM_setValue('scrubber', !CFG.scrubber); location.reload(); });
  GM_registerMenuCommand(`🎞 프레임 이동 기준: ${CFG.fps}fps (클릭해 변경)`, () => {
    const list = [24, 25, 30, 50, 60];
    GM_setValue('fps', list[(list.indexOf(CFG.fps) + 1) % list.length]); location.reload();
  });
  GM_registerMenuCommand(`${CFG.wheelSpeed ? '✅' : '⬜'} 영상 위 아무 데서나 휠 = 배속`, () => { GM_setValue('wheelSpeed', !CFG.wheelSpeed); location.reload(); });
  if (barPosAll[HOST]) GM_registerMenuCommand('↺ 툴바 위치 초기화 (이 사이트)', () => { const all = GM_getValue('barPos', {}); delete all[HOST]; GM_setValue('barPos', all); location.reload(); });
  GM_registerMenuCommand('⌨️ 사용법 보기', () => alert(HELP));
  // 안 뜨는 사이트 원인 찾기: 영상이 어디(이 페이지·iframe·Shadow DOM)에 있는지, iframe 안에서 툴킷이 실행되는지 보여줌
  const IS_TOP = window === window.top;
  function diagText() {
    const sz = (el) => { const r = el.getBoundingClientRect(); return `${Math.round(r.width)}×${Math.round(r.height)}`; };
    const shadowVids = [];
    const walk = (root, d) => { if (d > 4) return; for (const el of root.querySelectorAll('*')) if (el.shadowRoot) { shadowVids.push(...el.shadowRoot.querySelectorAll('video')); walk(el.shadowRoot, d + 1); } };
    try { walk(document, 0); } catch (_) { /* noop */ }
    const vids = [...document.querySelectorAll('video')];
    const bigFrames = [...document.querySelectorAll('iframe')].filter((f) => { const r = f.getBoundingClientRect(); return r.width >= 200 && r.height >= 120; });
    const fdesc = (f) => {
      let host = '(주소 없음)';
      try { host = f.src ? new URL(f.src, location.href).hostname : (f.srcdoc ? 'srcdoc' : 'about:blank'); } catch (_) { /* noop */ }
      const lim = [f.hasAttribute('sandbox') ? `sandbox="${f.getAttribute('sandbox')}"` : '', f.hasAttribute('credentialless') ? 'credentialless' : ''].filter(Boolean).join(' ');
      return `${host} ${sz(f)}${lim ? ` [${lim}]` : ''}`;
    };
    return {
      frames: bigFrames,
      text: [
        `■ ${IS_TOP ? '최상위 페이지' : 'iframe'} (${HOST}) — 툴킷 ${siteOff ? '꺼져 있음 (메뉴에서 켜기)' : '실행 중'}`,
        `  영상: ${vids.length ? vids.map(sz).join(', ') : '없음'} / Shadow DOM 속 영상: ${shadowVids.length ? shadowVids.map(sz).join(', ') : '없음'}`,
        `  큰 iframe: ${bigFrames.length ? bigFrames.map(fdesc).join(', ') : '없음'}`,
      ].join('\n'),
    };
  }
  // 하위 iframe에 물어보고 답을 모음 (답이 없으면 그 iframe에선 툴킷이 실행되지 않는 것)
  function diagCollect(timeout) {
    const me = diagText();
    if (!me.frames.length) return Promise.resolve(me.text);
    return new Promise((done) => {
      const id = Math.random().toString(36).slice(2), got = new Map();
      const on = (e) => { const d = e.data; if (d && d.__vrt === 'diag' && d.id === id) { const f = me.frames.find((x) => x.contentWindow === e.source); if (f) got.set(f, String(d.text)); } };
      window.addEventListener('message', on);
      me.frames.forEach((f) => { try { f.contentWindow.postMessage({ __vrt: 'diag?', id, timeout: timeout - 300 }, '*'); } catch (_) { /* noop */ } });
      setTimeout(() => {
        window.removeEventListener('message', on);
        const parts = me.frames.map((f, k) => got.get(f) || `■ iframe ${k + 1}: 응답 없음 → 이 iframe 안에서는 툴킷(Tampermonkey)이 실행되지 않음`);
        done([me.text, ...parts].join('\n'));
      }, timeout);
    });
  }
  window.addEventListener('message', (e) => {
    const d = e.data;
    if (!d || d.__vrt !== 'diag?' || e.source !== window.parent || IS_TOP) return;
    diagCollect(Math.max(300, d.timeout || 600)).then((text) => { try { window.parent.postMessage({ __vrt: 'diag', id: d.id, text }, '*'); } catch (_) { /* noop */ } });
  });
  if (IS_TOP) GM_registerMenuCommand('🩺 영상 진단', () => diagCollect(1500).then((t) => alert(`영상 진단\n\n${t}\n\n이 화면을 캡처해서 보내 주세요.`)));
  if (siteOff) return;

  // 스트림 주소(m3u8/mpd)를 다운로드 안내 때 찾을 수 있게 기록 버퍼만 늘려 둠 (감시 비용 없음)
  try { performance.setResourceTimingBufferSize(3000); } catch (_) { /* noop */ }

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
  const ICON = {
    minus: 'M5 12h14',
    plus: 'M12 5v14M5 12h14',
    camera: 'M4 8h3l2-3h6l2 3h3v11H4zM12 16.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z',
    pin: 'M9 3h6l-1 7 3 3H7l3-3zM12 13v8',
    back: 'M14 6l-6 6 6 6M18 6v12',
    fwd: 'M10 6l6 6-6 6M6 6v12',
    loop: 'M17 2l4 4-4 4M3 12V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4M21 12v3a3 3 0 0 1-3 3H3',
    palette: 'M12 3a9 9 0 1 0 0 18c1 0 1.6-.8 1.6-1.6 0-.5-.2-.9-.5-1.2-.3-.3-.5-.7-.5-1.2 0-.9.7-1.6 1.6-1.6H16a5 5 0 0 0 5-5C21 6.6 17 3 12 3zM7.5 12h.01M10 7.5h.01M14.5 7.5h.01',
    download: 'M12 4v11M7 10l5 5 5-5M5 20h14',
    help: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM9.5 9a2.6 2.6 0 1 1 3.6 2.4c-.7.3-1.1.8-1.1 1.6v.5M12 17h.01',
    more: 'M6 12h.01M12 12h.01M18 12h.01',
    play: 'M8 5.5l11 6.5-11 6.5z',
    pause: 'M8.5 5.5v13M15.5 5.5v13',
  };
  const icon = (name) => {
    const NS = 'http://www.w3.org/2000/svg';
    const s = document.createElementNS(NS, 'svg');
    s.setAttribute('viewBox', '0 0 24 24');
    const p = document.createElementNS(NS, 'path');
    p.setAttribute('d', ICON[name]);
    s.append(p);
    return s;
  };
  const clamp = (n, a, b) => Math.min(b, Math.max(a, n));
  const fmt = (t) => {
    if (!isFinite(t)) return '--:--.--';
    const m = Math.floor(t / 60), s = t - m * 60;
    return `${String(m).padStart(2, '0')}:${s.toFixed(2).padStart(5, '0')}`;
  };
  // 파일명은 영문만: Chrome은 <a download>에 한글이 섞이면 이름을 버리고 "download"로 저장함
  const slug = (s) => (s || '').normalize('NFKD').replace(/[^A-Za-z0-9._-]+/g, '_').replace(/_+/g, '_').replace(/^_|_$/g, '').slice(0, 40);
  const hex = (r, g, b) => '#' + [r, g, b].map((n) => Math.round(n).toString(16).padStart(2, '0')).join('');
  const saveBlob = (blob, name) => {
    const a = h('a', { href: URL.createObjectURL(blob), download: name });
    document.documentElement.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  };
  const copy = (text, msg) => { GM_setClipboard(text, 'text'); toast(msg || '복사했습니다'); };

  /* ───────── HUD ───────── */
  const CSS = `
  :host{all:initial}
  .wrap{position:fixed;pointer-events:none;z-index:2147483640;font:500 12px/1.25 -apple-system,BlinkMacSystemFont,"Pretendard","Malgun Gothic",sans-serif;color:#f5f5f7;-webkit-font-smoothing:antialiased}
  .bar{position:absolute;top:8px;right:8px;display:flex;flex-direction:column;align-items:flex-end;max-width:calc(100% - 16px);padding:2px;border-radius:9px;font-size:11px;
    background:rgba(16,16,18,.38);backdrop-filter:blur(10px) saturate(1.3);-webkit-backdrop-filter:blur(10px) saturate(1.3);border:1px solid rgba(255,255,255,.12);
    box-shadow:0 4px 18px rgba(0,0,0,.18);pointer-events:auto;transition:opacity .22s,transform .22s,background .18s}
  .bar.moved{translate:var(--tx) var(--ty)} .bar.drag{cursor:grabbing;transition:none} .bar:not(.drag) .main{cursor:grab}
  .bar:hover,.expanded .bar{background:rgba(16,16,18,.74);box-shadow:0 8px 28px rgba(0,0,0,.35)}
  .idle .bar,.idle .scrub{opacity:0;transform:translateY(-3px);pointer-events:none}
  .idle.mini .bar,.idle.expanded .bar{opacity:.45;transform:none;pointer-events:auto} .idle.mini .bar:hover,.idle.expanded .bar:hover{opacity:1}
  .main,.g{display:flex;align-items:center;gap:1px}
  .bar .px{display:none} .expanded .bar .px{display:inline-flex}
  /* 확장 고정 = 한 줄:  − 1.00x + | ±0.20 | ◀ ▶ | A B ↻ 📷 ⋯ 📌 */
  .vsep{width:1px;height:14px;margin:0 2px;background:rgba(255,255,255,.18)}
  /* 좁은 영상에선 두 줄:  [− 1.00x +][±][📷 ⋯ 📌] / [◀ ▶][A B ↻] */
  .expanded.narrow .main{display:grid;grid-template-columns:auto auto auto;grid-template-areas:"spd step tool" "frame loop loop";justify-content:end;justify-items:start;align-items:center;gap:2px 4px}
  .expanded.narrow .bar .vsep{display:none}
  .g-spd{grid-area:spd} .g-step{grid-area:step} .g-frame{grid-area:frame} .g-loop{grid-area:loop} .g-tool{grid-area:tool;justify-self:end}
  .step{height:20px;padding:0 1px 0 4px;border-radius:6px;box-shadow:inset 0 0 0 1px rgba(255,255,255,.14);color:#d1d1d6}
  .stepin{all:unset;box-sizing:border-box;width:29px;height:18px;border-radius:5px;color:inherit;text-align:center;font:600 10.5px ui-monospace,Consolas,monospace;cursor:ns-resize;transition:background .15s}
  .stepin:hover{background:rgba(255,255,255,.16)} .stepin:focus{background:#fff;color:#111;cursor:text}
  button{all:unset;cursor:pointer;height:26px;min-width:26px;padding:0 5px;box-sizing:border-box;border-radius:8px;display:inline-flex;align-items:center;justify-content:center;gap:4px;font:inherit;color:inherit;opacity:.88}
  button:hover{background:rgba(255,255,255,.14);opacity:1}
  button.on{background:#0a84ff;opacity:1}
  button.half{box-shadow:inset 0 0 0 1.5px #0a84ff;color:#64b5ff;opacity:1}
  svg{width:16px;height:16px;fill:none;stroke:currentColor;stroke-width:1.9;stroke-linecap:round;stroke-linejoin:round}
  .bar button{height:24px;min-width:24px;padding:0 2px;border-radius:6px} .bar svg{width:14px;height:14px} .bar .more svg{stroke-width:3}
  .bar .spd{min-width:38px;padding:0 1px;font-variant-numeric:tabular-nums;font-weight:600;cursor:ns-resize}
  .spdin{all:unset;box-sizing:border-box;width:38px;height:20px;padding:0 1px;border-radius:6px;background:#fff;color:#111;text-align:center;font:600 11px ui-monospace,Consolas,monospace}
  .ab{font-weight:700}
  .status{position:absolute;bottom:44px;left:12px;padding:4px 8px;border-radius:7px;background:rgba(16,16,18,.62);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);
    font-variant-numeric:tabular-nums;font-size:11px;white-space:pre;opacity:0;transition:opacity .2s}
  .status.show{opacity:1}
  .scrub{position:absolute;left:6px;right:58px;bottom:4px;height:24px;display:none;align-items:center;gap:6px;pointer-events:auto;cursor:pointer;transition:opacity .2s}
  .scrub .play{width:24px;height:24px;min-width:24px;padding:0;border-radius:50%;background:rgba(16,16,18,.45);opacity:1}
  .scrub .play svg{width:13px;height:13px;fill:currentColor;stroke-width:1.6}
  .scrub.show{display:flex}
  .track{position:relative;flex:1;height:3px;border-radius:3px;background:rgba(255,255,255,.32);transition:height .12s}
  .scrub:hover .track{height:6px}
  .fill{position:absolute;inset:0 auto 0 0;border-radius:3px;background:#fff}
  .abm{position:absolute;top:-1px;bottom:-1px;border-radius:2px;background:rgba(10,132,255,.65)}
  .time{position:absolute;left:30px;bottom:20px;font-size:10.5px;font-variant-numeric:tabular-nums;text-shadow:0 1px 3px rgba(0,0,0,.8);white-space:nowrap;opacity:.9}
  .tip{position:absolute;bottom:18px;transform:translateX(-50%);padding:2px 6px;border-radius:5px;background:rgba(16,16,18,.88);font-size:10.5px;font-variant-numeric:tabular-nums;display:none;white-space:nowrap}
  .pop{position:absolute;top:44px;right:8px;width:min(300px,calc(100% - 16px));max-height:calc(100% - 60px);overflow:auto;box-sizing:border-box;padding:12px;border-radius:12px;
    background:rgba(24,24,27,.94);backdrop-filter:blur(16px);-webkit-backdrop-filter:blur(16px);border:1px solid rgba(255,255,255,.12);box-shadow:0 14px 40px rgba(0,0,0,.5);pointer-events:auto;line-height:1.5}
  .pop h4{margin:0 0 8px;font-size:13px;font-weight:650}
  .pop p{margin:6px 0;color:#c7c7cc}
  .pop code{display:block;margin:4px 0;padding:6px 8px;border-radius:6px;background:rgba(255,255,255,.08);font:11px/1.45 ui-monospace,Consolas,monospace;word-break:break-all;white-space:pre-wrap;color:#e5e5ea}
  .hsec{margin:11px 0 5px;font-size:10.5px;font-weight:650;letter-spacing:.04em;color:#8e8e93} .pop h4 + .hsec{margin-top:4px}
  .hk{display:grid;grid-template-columns:98px 1fr;gap:5px 10px;align-items:center}
  .hkey{display:flex;align-items:center;gap:4px;white-space:nowrap;color:#aeaeb2;font-size:11px}
  .hdesc{color:#e5e5ea;font-size:11.5px;line-height:1.4}
  kbd{display:inline-block;min-width:12px;padding:1px 5px;border-radius:5px;background:rgba(255,255,255,.1);box-shadow:inset 0 -1px 0 rgba(255,255,255,.14);
    color:#f5f5f7;text-align:center;font:600 11px/1.45 ui-monospace,Consolas,monospace}
  .hnote{margin-top:12px;padding-top:8px;border-top:1px solid rgba(255,255,255,.08);font-size:10.5px;color:#8e8e93}
  .pop.menu{width:max-content;padding:4px;display:flex;flex-direction:column;gap:2px}
  .pop.menu button{justify-content:flex-start;gap:8px;height:28px;padding:0 12px 0 8px}
  .row{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}
  .row button{height:28px;padding:0 10px;background:rgba(255,255,255,.1)}
  .sw{display:grid;grid-template-columns:repeat(3,1fr);gap:6px}
  .sw button{height:auto;padding:0;flex-direction:column;gap:0;overflow:hidden;border:1px solid rgba(255,255,255,.12)}
  .sw i{display:block;width:100%;height:40px}
  .sw span{padding:4px 0;font:11px ui-monospace,Consolas,monospace}
  .toast{position:absolute;right:8px;padding:4px 9px;border-radius:7px;background:rgba(16,16,18,.78);font-size:11px;white-space:nowrap;animation:fade .15s}
  @keyframes fade{from{opacity:0;transform:translateY(-3px)}}
  `;

  const ST = new WeakMap();
  const st = (v) => { if (!ST.has(v)) ST.set(v, { a: null, b: null }); return ST.get(v); };

  let active = null, hostEl = null, ui = null, idleTimer = 0, fitCache = 'contain', popKind = null, dragging = false, rafOn = false, lastPointerIn = 0;

  // 썸네일·미리보기 영상(목록 위 호버 재생)에는 툴바를 띄우지 않음
  // 유튜브 목록 미리보기는 크기와 상관없이 제외, 링크·썸네일 안의 영상은 작을 때만 제외
  // (인스타 피드처럼 큰 영상이 링크로 감싸진 경우는 툴바를 띄움)
  const YT_PREVIEW = 'ytd-thumbnail, ytd-video-preview, #video-preview, ytd-rich-grid-media, ytd-reel-item-renderer, ytd-playlist-thumbnail, ytm-shorts-lockup-view-model';
  const THUMB_SEL = 'a[href], [class*="thumbnail" i]';
  function isMainVideo(v) {
    const r = v.getBoundingClientRect();
    if (r.width < 280 || r.height < 160) return false;
    if (v.closest(YT_PREVIEW)) return false;
    return !(r.width < 420 && v.closest(THUMB_SEL));
  }

  function btn(name, title, fn, cls) {
    return h('button', { title, class: cls, onclick: (e) => { e.stopPropagation(); fn(); } }, ICON[name] ? icon(name) : name);
  }

  // 누르고 있으면 점점 빨라지며 반복
  function holdBtn(name, title, delta) {
    const b = h('button', { title }, icon(name));
    let t1 = 0, t2 = 0, n = 0;
    const stop = () => { clearTimeout(t1); clearInterval(t2); };
    b.addEventListener('pointerdown', (e) => {
      e.stopPropagation(); b.setPointerCapture(e.pointerId);
      speed(active, delta); n = 0;
      t1 = setTimeout(() => { t2 = setInterval(() => { n++; speed(active, delta * (n > 12 ? 1 : 0.5), true); }, 90); }, 380);
    });
    ['pointerup', 'pointercancel', 'lostpointercapture'].forEach((t) => b.addEventListener(t, stop));
    return b;
  }

  function mount() {
    if (hostEl) return;
    hostEl = h('div', { 'data-vrt': '' });
    const root = hostEl.attachShadow({ mode: 'open' });
    try { const sh = new CSSStyleSheet(); sh.replaceSync(CSS); root.adoptedStyleSheets = [sh]; }
    catch (_) { root.append(h('style', { text: CSS })); }

    ui = {};
    ui.spd = h('button', { class: 'spd' }, '1.00x');
    // 클릭 = 바로 1x ↔ 이전 배속. 0.25초 안에 두 번 누르면 직접 입력 (두 번째 클릭이 배속을 원래대로 돌려놓음)
    let clickAt = -Infinity;
    ui.spd.addEventListener('click', (e) => {
      e.stopPropagation();
      const dbl = e.timeStamp - clickAt < 250;
      clickAt = dbl ? -Infinity : e.timeStamp;
      toggleNormal(active, dbl);
      if (dbl) editSpeed();
    });
    ui.spd.addEventListener('contextmenu', (e) => { e.preventDefault(); e.stopPropagation(); toggleNormal(active); });
    ui.spd.addEventListener('wheel', (e) => { e.preventDefault(); e.stopPropagation(); const n = notches(e); if (n) speed(active, n * CFG.wheelStep, true); }, { passive: false });
    // 휠 단위 입력칸 (📌 고정 시): 위에서 휠 = ±0.05, 클릭하면 직접 입력
    ui.step = h('input', { class: 'stepin', value: CFG.wheelStep.toFixed(2), inputmode: 'decimal', title: '휠 한 칸당 배속 변화량\n위에서 휠: ±0.05 · 클릭해 직접 입력 (0.01~1)' });
    ui.step.addEventListener('wheel', (e) => { e.preventDefault(); e.stopPropagation(); const n = notches(e); if (n) setWheelStep(clamp(Math.round((CFG.wheelStep + n * 0.05) / 0.05) * 0.05, 0.05, 1), true); }, { passive: false });
    ui.step.addEventListener('focus', () => ui.step.select());
    ui.step.addEventListener('blur', () => setWheelStep(parseFloat(ui.step.value.replace(',', '.'))));
    ui.A = btn('A', '반복 시작점 (Alt+A)', () => setA(active), 'ab');
    ui.B = btn('B', '반복 끝점 (Alt+B)', () => setB(active), 'ab');
    ui.pin = btn('pin', '클릭: 고정 → 확장 → 해제 · 우클릭: 해제', () => setPinMode((CFG.pinMode + 1) % 3));
    ui.pin.addEventListener('contextmenu', (e) => { e.preventDefault(); e.stopPropagation(); setPinMode(0); });
    ui.clear = btn('loop', '반복 해제 (Alt+L)', () => clearLoop(active));
    ui.clear.style.visibility = 'hidden'; // 반복 지점이 있을 때만 보임 (자리는 유지해 다른 버튼이 밀리지 않게)
    ui.more = btn('more', '팔레트 · 다운로드 · 사용법', () => togglePop(popKind || 'more'), 'more');
    const minus = holdBtn('minus', '배속 -0.1 (길게 누르면 계속)', -0.1), plus = holdBtn('plus', '배속 +0.1 (길게 누르면 계속)', 0.1);
    const cam = btn('camera', '프레임 PNG 저장 (Alt+S)', () => snapshot(active));
    [minus, plus, cam, ui.more].forEach((b) => b.classList.add('px'));
    const vsep = () => h('span', { class: 'vsep px' });
    ui.bar = h('div', { class: 'bar' },
      h('div', { class: 'main' },
        h('div', { class: 'g g-spd' }, minus, ui.spd, plus),
        vsep(),
        h('div', { class: 'g step g-step px', title: '휠 한 칸당 배속 변화량' }, '±', ui.step),
        vsep(),
        h('div', { class: 'g g-frame px' }, btn('back', '1프레임 뒤 ( , )', () => step(active, -1)), btn('fwd', '1프레임 앞 ( . )', () => step(active, 1))),
        vsep(),
        h('div', { class: 'g g-loop px' }, ui.A, ui.B, ui.clear),
        h('div', { class: 'g g-tool' }, cam, ui.more, ui.pin)));

    ui.status = h('div', { class: 'status' });
    ui.fill = h('div', { class: 'fill' });
    ui.marks = h('div');
    ui.track = h('div', { class: 'track' }, ui.marks, ui.fill);
    ui.tip = h('div', { class: 'tip' });
    ui.time = h('span', { class: 'time' });
    ui.play = h('button', { class: 'play', title: '재생 / 일시정지 (영상 위에서 Space)' }, icon('pause'));
    ui.play.addEventListener('pointerdown', (e) => e.stopPropagation()); // 탐색바 이동으로 번지지 않게
    ui.play.addEventListener('click', (e) => { e.stopPropagation(); togglePlay(active); });
    ui.scrub = h('div', { class: 'scrub' }, ui.play, ui.track, ui.time, ui.tip);
    ui.pop = h('div', { class: 'pop', style: 'display:none' });
    ui.wrap = h('div', { class: 'wrap idle' }, ui.status, ui.bar, ui.scrub, ui.pop);
    applyPinMode();
    root.append(ui.wrap);

    // HUD 조작이 사이트(일시정지 토글 등)로 새지 않게
    ['pointerdown', 'mousedown', 'click', 'dblclick'].forEach((t) => ui.wrap.addEventListener(t, (e) => e.stopPropagation()));

    // 툴바 끌어서 옮기기 (5px 넘게 움직여야 이동으로 봄 → 그냥 클릭은 그대로 동작)
    let drag = null, dragEnd = -Infinity;
    ui.bar.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || ui.editing || e.composedPath()[0]?.tagName === 'INPUT') return;
      const wr = ui.wrap.getBoundingClientRect(), br = ui.bar.getBoundingClientRect();
      drag = { id: e.pointerId, x0: e.clientX, y0: e.clientY, l0: br.left - wr.left, t0: br.top - wr.top, on: false };
      window.addEventListener('pointermove', dragMove, true);
      ['pointerup', 'pointercancel'].forEach((t) => window.addEventListener(t, endDrag, true));
    });
    const dragMove = (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      const dx = e.clientX - drag.x0, dy = e.clientY - drag.y0;
      if (!drag.on) {
        if (Math.hypot(dx, dy) < 5) return;
        drag.on = true; ui.bar.classList.add('drag');
      }
      const wr = ui.wrap.getBoundingClientRect(), bw = ui.bar.offsetWidth, bh = ui.bar.offsetHeight;
      const fx = wr.width > bw ? clamp((drag.l0 + dx) / (wr.width - bw), 0, 1) : 0;
      const fy = wr.height > bh ? clamp((drag.t0 + dy) / (wr.height - bh), 0, 1) : 0;
      barPos = [Math.round(fx * 1000) / 1000, Math.round(fy * 1000) / 1000];
      applyBarPos(); wake();
    };
    const endDrag = () => {
      window.removeEventListener('pointermove', dragMove, true);
      ['pointerup', 'pointercancel'].forEach((t) => window.removeEventListener(t, endDrag, true));
      if (!drag) return;
      if (drag.on) { dragEnd = performance.now(); ui.bar.classList.remove('drag'); const all = GM_getValue('barPos', {}); all[HOST] = barPos; GM_setValue('barPos', all); }
      drag = null;
    };
    ui.bar.addEventListener('click', (e) => { if (performance.now() - dragEnd < 250) { e.stopPropagation(); e.preventDefault(); } }, true); // 옮기고 놓을 때 버튼이 눌리지 않게
    applyBarPos();

    const seekAt = (e) => {
      const r = ui.track.getBoundingClientRect();
      return clamp((e.clientX - r.left) / r.width, 0, 1) * (active?.duration || 0);
    };
    ui.scrub.addEventListener('pointerdown', (e) => { if (!active) return; dragging = true; ui.scrub.setPointerCapture(e.pointerId); active.currentTime = seekAt(e); });
    ui.scrub.addEventListener('pointermove', (e) => {
      const t = seekAt(e), r = ui.track.getBoundingClientRect();
      ui.tip.style.display = 'block'; ui.tip.style.left = `${clamp(e.clientX - r.left, 20, r.width - 20)}px`; ui.tip.textContent = fmt(t);
      if (dragging && active) active.currentTime = t;
    });
    ui.scrub.addEventListener('pointerup', () => { dragging = false; });
    ui.scrub.addEventListener('pointerleave', () => { ui.tip.style.display = 'none'; });
  }

  function attach() {
    if (!hostEl) return;
    const fs = document.fullscreenElement;
    const parent = fs && fs.tagName !== 'VIDEO' && active && fs.contains(active) ? fs : document.documentElement;
    if (hostEl.parentNode !== parent) parent.append(hostEl);
  }
  document.addEventListener('fullscreenchange', attach);

  // 영상 위 오른쪽 위에 사이트 버튼(프로필 줄의 ···, 임베드 공유 버튼 등)이 겹쳐 있으면 그 아래로 툴바를 내림
  let insetAt = 0, barPos = barPosAll[HOST] || null;
  function applyBarPos() {
    if (!ui) return;
    const b = ui.bar;
    b.classList.toggle('moved', !!barPos);
    if (!barPos) { b.style.left = ''; b.style.right = ''; return; }
    const [fx, fy] = barPos;
    Object.assign(b.style, { left: `${fx * 100}%`, top: `${fy * 100}%`, right: 'auto' });
    b.style.setProperty('--tx', `${-fx * 100}%`); b.style.setProperty('--ty', `${-fy * 100}%`);
  }
  function placeBar(force) {
    if (!ui || !active || barPos || (!force && performance.now() - insetAt < 800)) return; // 직접 옮긴 위치가 있으면 자동 배치 안 함
    insetAt = performance.now();
    const r = active.getBoundingClientRect();
    let bottom = 0;
    for (const dx of [22, 60, 100]) {
      const x = r.right - dx, y = r.top + 22;
      if (x < 0 || y < 0 || x > innerWidth || y > innerHeight) continue;
      for (const el of document.elementsFromPoint(x, y)) {
        if (el === hostEl || el === active || el.contains(active)) continue;
        const hit = el.closest('a,button,[role="button"]');
        if (hit && !hit.contains(active)) { bottom = Math.max(bottom, hit.getBoundingClientRect().bottom - r.top); break; }
      }
    }
    const top = bottom > 0 && bottom < r.height * 0.4 ? Math.round(bottom + 6) : 8;
    ui.bar.style.top = `${top}px`;
  }

  function setActive(v) {
    if (v === active) return;
    active = v;
    mount(); attach(); closePop(); placeBar(true);
    fitCache = getComputedStyle(v).objectFit;
    updateScrub();
    if (!v.__vrtLoop) {
      v.__vrtLoop = true;
      v.addEventListener('timeupdate', () => { const s = st(v); if (s.a != null && s.b != null && v.currentTime >= s.b) v.currentTime = s.a; });
    }
    renderMarks();
  }

  // 사이트 자체 탐색바가 있으면 우리 탐색바는 숨김 (인스타 릴스처럼 탐색바가 없는 곳에만 표시)
  // 영상을 감싼 플레이어 영역 안에서 "영상 폭의 40% 이상인 가로 막대형 조작부"를 찾음 (음량 슬라이더 같은 작은 건 제외)
  const SEEK_SEL = 'input[type="range"],[role="slider"],progress,[aria-valuemax],[class*="progress" i],[class*="seek" i],[class*="scrub" i],[class*="timeline" i],[class*="timebar" i],[class*="slider" i],[aria-label*="seek" i],[aria-label*="탐색"],[aria-label*="재생 위치"]';
  const seekCache = new WeakMap();
  const up = (el) => el.parentElement || el.getRootNode?.().host || null;
  function hasOwnSeekbar(v) {
    if (v.controls || NATIVE_SCRUB) return true;
    const c = seekCache.get(v);
    if (c && (c.has || performance.now() - c.at < 3000)) return c.has; // 한 번 찾으면 유지 (사이트 조작부가 숨었다 나타나도 깜빡이지 않게)
    const vr = v.getBoundingClientRect(), area = vr.width * vr.height;
    const roots = [];
    for (let el = up(v), k = 0; el && el !== document.body && el !== document.documentElement && k < 8; el = up(el), k++) {
      const r = el.getBoundingClientRect();
      if (r.width * r.height > area * 1.6) break; // 플레이어 바깥(목록·페이지)으로 나가면 멈춤
      roots.push(el);
      if (el.shadowRoot) roots.push(el.shadowRoot);
    }
    if (v.getRootNode() instanceof ShadowRoot) roots.push(v.getRootNode());
    let has = false;
    for (const root of roots) {
      for (const el of root.querySelectorAll(SEEK_SEL)) {
        if (el === v || (hostEl && (el === hostEl || hostEl.contains(el)))) continue;
        const r = el.getBoundingClientRect();
        if (r.width >= vr.width * 0.4 && r.height <= Math.max(40, vr.height * 0.15)) { has = true; break; }
      }
      if (has) break;
    }
    seekCache.set(v, { has, at: performance.now() });
    return has;
  }
  function updateScrub(force) {
    if (!ui || !active) return;
    ui.scrub.classList.toggle('show', CFG.scrubber && !hasOwnSeekbar(active));
  }

  // 마우스가 툴바 위에 머무는 동안은 숨기지 않음 (클릭으로 배속을 비교할 때 클릭이 영상으로 빠지지 않게)
  function goIdle() {
    if (ui.bar.matches(':hover') || ui.step.matches(':focus')) { idleTimer = setTimeout(goIdle, 600); return; }
    if (!popKind && !dragging && !ui.editing) ui.wrap.classList.add('idle');
  }
  function wake() {
    if (!ui) return;
    updateScrub();
    lastPointerIn = performance.now();
    ui.wrap.classList.remove('idle');
    placeBar();
    clearTimeout(idleTimer);
    idleTimer = setTimeout(goIdle, 1800);
    startTick();
  }

  function applyPinMode() {
    ui.wrap.classList.toggle('mini', CFG.pinMode === 1);
    ui.wrap.classList.toggle('expanded', CFG.pinMode === 2);
    ui.pin.classList.toggle('half', CFG.pinMode === 1);
    ui.pin.classList.toggle('on', CFG.pinMode === 2);
  }
  function setPinMode(mode) {
    CFG.pinMode = mode;
    GM_setValue('pinMode', mode);
    applyPinMode();
    if (mode !== 2) closePop();
  }

  // 화면 갱신 루프는 HUD가 보이는 동안만 돈다 (숨으면 즉시 정지)
  function startTick() { if (!rafOn) { rafOn = true; requestAnimationFrame(tick); } }
  function tick() {
    if (!active || !active.isConnected) { rafOn = false; active = null; if (ui) ui.wrap.style.display = 'none'; return; }
    const idle = ui.wrap.classList.contains('idle');
    const s = st(active);
    if (idle && !CFG.pinMode && s.a == null) { rafOn = false; ui.wrap.style.display = 'none'; return; }
    requestAnimationFrame(tick);
    const r = active.getBoundingClientRect();
    if (r.width < 80 || r.bottom < 0 || r.top > innerHeight) { ui.wrap.style.display = 'none'; return; }
    ui.wrap.style.display = '';
    Object.assign(ui.wrap.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` });
    ui.wrap.classList.toggle('narrow', r.width < 372); // 한 줄 툴바(355px) + 양옆 여백
    const v = active, d = v.duration || 0;
    if (!ui.editing) ui.spd.textContent = `${v.playbackRate.toFixed(2)}x`;
    ui.fill.style.width = d ? `${(v.currentTime / d) * 100}%` : '0';
    ui.time.textContent = `${fmt(v.currentTime)} / ${fmt(d)}`;
    const want = v.paused ? ICON.play : ICON.pause, path = ui.play.querySelector('path');
    if (path.getAttribute('d') !== want) path.setAttribute('d', want);
    if (s.a != null && s.b != null && v.currentTime >= s.b) v.currentTime = s.a;
    const lines = (s.a != null || s.b != null) ? `⟲ ${s.a != null ? fmt(s.a) : '…'} → ${s.b != null ? fmt(s.b) : '…'}` : '';
    ui.status.textContent = lines;
    ui.status.classList.toggle('show', !!lines);
    ui.A.classList.toggle('on', s.a != null);
    ui.B.classList.toggle('on', s.b != null);
    ui.clear.style.visibility = s.a != null || s.b != null ? '' : 'hidden';
  }

  function renderMarks() {
    if (!ui || !active) return;
    const s = st(active), d = active.duration || 0;
    ui.marks.replaceChildren();
    if (d && s.a != null && s.b != null) ui.marks.append(h('div', { class: 'abm', style: `left:${(s.a / d) * 100}%;width:${((s.b - s.a) / d) * 100}%` }));
  }

  // 툴바 바로 아래(아래 공간이 모자라면 위)에 붙일 위치 — 툴바를 옮겨도 따라감
  function belowBar(el, need) {
    const wr = ui.wrap.getBoundingClientRect(), br = ui.bar.getBoundingClientRect();
    const below = br.bottom - wr.top + 6;
    el.style.right = `${Math.max(8, wr.right - br.right)}px`;
    if (barPos && below + need > wr.height && br.top - wr.top > need) { el.style.top = 'auto'; el.style.bottom = `${wr.bottom - br.top + 6}px`; }
    else { el.style.bottom = ''; el.style.top = `${below}px`; }
  }
  function toast(msg) {
    if (!ui) return;
    ui.wrap.querySelector('.toast')?.remove();
    const t = h('div', { class: 'toast', text: msg });
    belowBar(t, 30); // 툴바 바로 아래
    ui.wrap.append(t);
    setTimeout(() => t.remove(), 1200);
  }

  /* ───────── 동작 ───────── */
  function setSpeed(v, r, quiet) {
    if (!v) return;
    v.playbackRate = clamp(Math.round(r * 100) / 100, 0.1, 16);
    if (ui && !ui.editing) ui.spd.textContent = `${v.playbackRate.toFixed(2)}x`;
    if (!quiet && !ui) toast(`${v.playbackRate.toFixed(2)}x`);
  }
  function speed(v, d, quiet) { if (v) setSpeed(v, v.playbackRate + d, quiet); }
  // 1.0x ↔ 이전 배속 (클릭·우클릭·\\·숫자패드 0): 1.0x가 아니면 지금 배속을 기억하고 1.0x, 1.0x면 기억한 배속으로
  // 이 영상의 기억이 없으면 마지막에 쓰던 값, 그것도 없으면 1.5x
  function toggleNormal(v, quiet) {
    if (!v) return;
    const s = st(v);
    if (Math.abs(v.playbackRate - 1) > 0.001) {
      s.prev = v.playbackRate; GM_setValue('prevRate', s.prev); setSpeed(v, 1, true);
      if (!quiet) toast(`1.00x · 한 번 더 → ${s.prev.toFixed(2)}x`);
    } else setSpeed(v, s.prev || GM_getValue('prevRate', 1.5), true);
  }
  // 휠 한 번(마우스 휠 한 칸) = 1, 트랙패드처럼 잘게 오는 휠은 한 칸(100) 분량씩 쌓아서
  let notchAcc = 0;
  function notches(e) {
    const dy = e.deltaMode === 1 ? e.deltaY * 33 : e.deltaY;
    if (Math.abs(dy) >= 50) { notchAcc = 0; return -Math.sign(dy) * Math.max(1, Math.round(Math.abs(dy) / 120)); }
    notchAcc += dy;
    const n = Math.trunc(notchAcc / 100);
    notchAcc -= n * 100;
    return -n;
  }
  function setWheelStep(val, keepFocus) {
    if (val > 0) {
      CFG.wheelStep = clamp(Math.round(val * 100) / 100, 0.01, 1);
      GM_setValue('wheelStep', CFG.wheelStep);
    }
    if (ui && (keepFocus || ui.step.getRootNode().activeElement !== ui.step)) ui.step.value = CFG.wheelStep.toFixed(2);
  }
  function togglePlay(v) { if (!v) return; v.paused ? v.play().catch(() => {}) : v.pause(); }
  function step(v, dir) { if (!v) return; v.pause(); v.currentTime = clamp(v.currentTime + dir / CFG.fps, 0, v.duration || 1e9); }

  function editSpeed() {
    if (!active || ui.editing) return;
    ui.editing = true;
    const input = h('input', { class: 'spdin', value: active.playbackRate.toFixed(2), inputmode: 'decimal' });
    const done = (apply) => {
      if (!ui.editing) return;
      ui.editing = false;
      const val = parseFloat(input.value.replace(',', '.'));
      input.replaceWith(ui.spd);
      if (apply && val > 0) setSpeed(active, val);
      wake();
    };
    ui.editDone = done; // Enter/Esc는 아래 window 키 핸들러에서 처리 (사이트 단축키 차단과 함께)
    input.addEventListener('blur', () => done(true));
    ui.spd.replaceWith(input);
    input.focus(); input.select();
  }

  function setA(v) { if (!v) return; const s = st(v); s.a = v.currentTime; if (s.b != null && s.b <= s.a) s.b = null; renderMarks(); toast(`A ${fmt(s.a)}`); }
  function setB(v) { if (!v) return; const s = st(v); if (s.a == null || v.currentTime <= s.a) { toast('A 지점을 먼저 찍어주세요'); return; } s.b = v.currentTime; renderMarks(); toast(`반복 ${fmt(s.a)} → ${fmt(s.b)}`); }
  function clearLoop(v) { if (!v) return; const s = st(v); s.a = s.b = null; renderMarks(); toast('반복 해제'); }

  function pageUrlFor(v) {
    if (/instagram\.com$/.test(HOST)) {
      const a = v.closest('article, [role="dialog"], main')?.querySelector('a[href*="/reel/"], a[href*="/p/"]');
      if (a) return a.href.split('?')[0];
    }
    return location.href;
  }
  const mediaId = () => {
    const yt = IS_YT && new URLSearchParams(location.search).get('v');
    if (yt) return yt;
    const code = ((active && pageUrlFor(active)) || location.href).match(/\/(?:reel|p|video|shorts)\/([\w-]+)/);
    return code ? code[1] : slug(document.title) || 'video';
  };
  const baseName = () => `${HOST}_${mediaId()}`;

  function snapshot(v) {
    if (!v || !v.videoWidth) { toast('영상이 아직 로드되지 않았습니다'); return; }
    const c = h('canvas'); c.width = v.videoWidth; c.height = v.videoHeight;
    c.getContext('2d').drawImage(v, 0, 0);
    try {
      c.toBlob((blob) => {
        if (!blob) return;
        saveBlob(blob, `${baseName()}_${fmt(v.currentTime).replace(':', 'm')}s.png`);
        toast(`${v.videoWidth}×${v.videoHeight} 저장`);
      }, 'image/png');
    } catch (_) {
      toast('캡처가 막힌 영상입니다 → OS 캡처 사용');
    }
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

  /* ───────── 팝업 ───────── */
  function togglePop(kind) { popKind = popKind === kind ? null : kind; renderPop(); wake(); }
  function closePop() { popKind = null; if (ui) { ui.pop.style.display = 'none'; ui.more.classList.remove('on'); } }
  const rowBtn = (label, fn) => h('button', { onclick: (e) => { e.stopPropagation(); fn(); } }, label);

  function renderPop() {
    if (!ui) return;
    const p = ui.pop;
    p.replaceChildren();
    p.style.display = popKind ? '' : 'none';
    p.classList.toggle('menu', popKind === 'more');
    ui.more.classList.toggle('on', !!popKind);
    belowBar(p, popKind === 'more' ? 100 : 220);
    const v = active;
    if (!popKind || !v) return;

    if (popKind === 'more') {
      [['palette', '컬러 팔레트'], ['download', '다운로드'], ['help', '사용법']].forEach(([kind, label]) =>
        p.append(h('button', { onclick: (e) => { e.stopPropagation(); togglePop(kind); } }, icon(kind), label)));
    }

    if (popKind === 'help') {
      p.append(h('h4', { text: '사용법' }));
      for (const [sec, rows] of HELP_DATA) {
        p.append(h('div', { class: 'hsec', text: sec }), h('div', { class: 'hk' }, rows.flatMap(([k, d]) => [
          h('div', { class: 'hkey' }, k.split(/`([^`]+)`/).map((t, n) => (n % 2 ? h('kbd', { text: t }) : t.trim() && h('span', { text: t.trim() })))),
          h('div', { class: 'hdesc', text: d })])));
      }
      p.append(h('div', { class: 'hnote', text: HELP_NOTE }));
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
        const cmd = `yt-dlp "${pageUrl}"`;
        p.append(h('p', { text: '스트리밍(조각) 방식이라 브라우저에서 바로 저장되지 않습니다. PC 터미널에서 실행하세요 (yt-dlp 설치 필요).' }),
          h('code', { text: cmd }), h('div', { class: 'row' }, rowBtn('명령 복사', () => copy(cmd))));
      }
      const streams = [...new Set(performance.getEntriesByType('resource').map((e) => e.name).filter((u) => /\.(m3u8|mpd)(\?|$)/i.test(u)))];
      if (streams.length) {
        p.append(h('p', { text: `감지된 스트림 주소 ${streams.length}개 (m3u8/mpd):` }));
        streams.slice(-3).forEach((u) => {
          const ff = `ffmpeg -headers "Referer: ${location.origin}/" -i "${u}" -c copy "${baseName()}.mp4"`;
          p.append(h('code', { text: u }), h('div', { class: 'row' }, rowBtn('ffmpeg 명령 복사', () => copy(ff)), rowBtn('yt-dlp 명령 복사', () => copy(`yt-dlp --referer "${location.href}" "${u}"`))));
        });
      }
      if (v.poster) p.append(h('div', { class: 'row' }, rowBtn('🖼 포스터 이미지 열기', () => window.open(v.poster, '_blank'))));
      const yt = IS_YT && new URLSearchParams(location.search).get('v');
      if (yt) p.append(h('div', { class: 'row' }, rowBtn('🖼 최고화질 썸네일', () => window.open(`https://i.ytimg.com/vi/${yt}/maxresdefault.jpg`, '_blank'))));
      p.append(h('p', { style: 'font-size:11px;opacity:.7', text: 'DRM 영상(넷플릭스 등)은 어떤 방법으로도 저장되지 않습니다. 저작권·약관 판단은 사용자 몫입니다.' }));
    }
  }

  /* ───────── 입력 ───────── */
  const VIDEOS = document.getElementsByTagName('video'); // 살아있는 목록: 길이 확인 비용 ≈ 0
  const FRAMES = document.getElementsByTagName('iframe');
  const IN_FRAME = window !== window.parent;
  let lastMove = -Infinity, px = -1, py = -1, lastShadow = null;
  const pointerOver = (v) => { const r = v.getBoundingClientRect(); return px >= r.left && px <= r.right && py >= r.top && py <= r.bottom; };
  // Shadow DOM 안에 숨은 영상 (웹 컴포넌트 플레이어)
  function deepVideo(els, x, y, d = 0) {
    if (d > 3) return null;
    for (const el of els) {
      if (!el.shadowRoot) continue;
      const inner = el.shadowRoot.elementsFromPoint(x, y);
      const v = inner.find((n) => n.tagName === 'VIDEO') || deepVideo(inner.filter((n) => n !== el), x, y, d + 1);
      if (v) return v;
    }
    return null;
  }
  // 영상이 iframe 안에 있고 위를 투명 레이어(광고·클릭 가로채기)가 덮어 마우스 신호가 iframe까지 안 가는 사이트 대비:
  // 바깥 페이지가 마우스 위치를 iframe 속 툴킷에 전달 (영상이 있다고 답한 iframe에만 단축키도 전달)
  let lastFrame = null, lastFrameAt = -Infinity;
  const frameHasVideo = new WeakSet();
  function frameAt(els) {
    for (const el of els) {
      if (el.tagName !== 'IFRAME') continue;
      const r = el.getBoundingClientRect();
      if (r.width >= 280 && r.height >= 160) return { f: el, r };
    }
    return null;
  }
  function handlePoint(x, y, path) {
    px = x; py = y;
    const now = performance.now();
    if (now - lastMove < 100) return false;
    lastMove = now;
    if (hostEl && path?.includes(hostEl)) { wake(); return true; }
    const els = document.elementsFromPoint(x, y);
    let v = els.find((el) => el.tagName === 'VIDEO') || deepVideo(els, x, y);
    if (!v && VIDEOS.length) { // pointer-events:none 영상 대비
      v = [...VIDEOS].find((n) => { const r = n.getBoundingClientRect(); return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom; });
    }
    if (v && isMainVideo(v)) { if (!v.isConnected || !document.contains(v)) lastShadow = v; setActive(v); wake(); return true; }
    const fr = FRAMES.length && frameAt(els);
    if (fr) {
      lastFrame = fr.f; lastFrameAt = now;
      try { fr.f.contentWindow.postMessage({ __vrt: 'ptr', x: x - fr.r.left - fr.f.clientLeft, y: y - fr.r.top - fr.f.clientTop }, '*'); } catch (_) { /* noop */ }
    }
    return false;
  }
  let realMoveAt = -Infinity;
  document.addEventListener('pointermove', (e) => {
    if (!VIDEOS.length && !FRAMES.length && !lastShadow && !hasShadowHosts()) return; // 영상 없는 페이지는 즉시 종료
    realMoveAt = performance.now();
    handlePoint(e.clientX, e.clientY, e.composedPath());
  }, { capture: true, passive: true });
  // Shadow DOM 플레이어가 있는 페이지인지 (5초마다 한 번만 가볍게 확인)
  let shadowCheckAt = -Infinity, shadowHosts = false;
  function hasShadowHosts() {
    const now = performance.now();
    if (now - shadowCheckAt < 5000) return shadowHosts;
    shadowCheckAt = now;
    shadowHosts = false;
    for (const el of document.querySelectorAll('body *')) if (el.shadowRoot?.querySelector('video')) { shadowHosts = true; break; }
    return shadowHosts;
  }
  window.addEventListener('message', (e) => {
    const d = e.data;
    if (!d || typeof d !== 'object' || !d.__vrt) return;
    if (d.__vrt === 'has') { // 자식 iframe: "여기 영상 있음"
      for (const f of FRAMES) if (f.contentWindow === e.source) { frameHasVideo.add(f); break; }
      if (IN_FRAME) { try { window.parent.postMessage({ __vrt: 'has' }, '*'); } catch (_) { /* noop */ } } // iframe 속 iframe이면 위로도 알림
      return;
    }
    if (!IN_FRAME || e.source !== window.parent) return; // 바깥 페이지가 보낸 것만
    if (d.__vrt === 'ptr' && typeof d.x === 'number' && typeof d.y === 'number') {
      if (performance.now() - realMoveAt < 400) return; // 진짜 마우스 신호가 오고 있으면 그걸로 충분
      if (handlePoint(d.x, d.y, null)) { try { window.parent.postMessage({ __vrt: 'has' }, '*'); } catch (_) { /* noop */ } }
    } else if (d.__vrt === 'key' && typeof d.code === 'string') { if (!runKey(d.code, !!d.alt)) forwardKey(d.code, !!d.alt); }
    else if (d.__vrt === 'wheel' && typeof d.dy === 'number' && CFG.wheelSpeed) { const v = target(); if (v) wheelSpeed(v, d.dy); else if (lastFrame && frameHasVideo.has(lastFrame)) { try { lastFrame.contentWindow.postMessage({ __vrt: 'wheel', dy: d.dy }, '*'); } catch (_) { /* noop */ } } }
  });

  // 옵션: 영상 위 아무 데서나 휠 = 배속 (한 칸 ± 휠 단위, 부드러운 스크롤은 쌓아서)
  function wheelSpeed(v, dy) {
    const n = notches({ deltaY: dy, deltaMode: 0 });
    if (!n) return;
    setActive(v); speed(v, n * CFG.wheelStep, true); wake();
  }
  if (CFG.wheelSpeed) window.addEventListener('wheel', (e) => {
    if (e.ctrlKey || e.shiftKey || e.altKey || e.metaKey || !e.deltaY) return; // Ctrl+휠 확대 등은 그대로
    if (hostEl && e.composedPath().includes(hostEl)) return; // 툴바 위 휠은 툴바가 처리
    if (!VIDEOS.length && !FRAMES.length && !lastShadow) return;
    const x = e.clientX, y = e.clientY, dy = e.deltaMode === 1 ? e.deltaY * 33 : e.deltaY;
    const inside = (n) => { const r = n.getBoundingClientRect(); return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom; };
    let v = active?.isConnected && inside(active) ? active : null;
    let els = null;
    if (!v) {
      els = document.elementsFromPoint(x, y);
      v = els.find((n) => n.tagName === 'VIDEO') || deepVideo(els, x, y) || [...VIDEOS].find(inside) || null;
    }
    if (v && isMainVideo(v)) { e.preventDefault(); e.stopImmediatePropagation(); wheelSpeed(v, dy); return; }
    const fr = FRAMES.length && frameAt(els || document.elementsFromPoint(x, y)); // 영상이 iframe 안에 있으면 그쪽으로 전달
    if (fr && frameHasVideo.has(fr.f)) {
      e.preventDefault(); e.stopImmediatePropagation();
      lastFrame = fr.f; lastFrameAt = performance.now();
      try { fr.f.contentWindow.postMessage({ __vrt: 'wheel', dy }, '*'); } catch (_) { /* noop */ }
    }
  }, { capture: true, passive: false });

  function target() {
    if (active?.isConnected && performance.now() - lastPointerIn < 15000) return active;
    const vids = [...VIDEOS, ...(lastShadow?.isConnected ? [lastShadow] : [])].filter((v) => { const r = v.getBoundingClientRect(); return isMainVideo(v) && r.bottom > 0 && r.top < innerHeight; });
    const v = vids.find((x) => !x.paused) || vids.sort((a, b) => b.clientWidth * b.clientHeight - a.clientWidth * a.clientHeight)[0];
    if (v) setActive(v);
    return v || null;
  }
  function forwardKey(code, alt) {
    if (!(lastFrame?.isConnected && frameHasVideo.has(lastFrame) && performance.now() - lastFrameAt < 15000)) return false;
    if (ARROWS.includes(code)) { const r = lastFrame.getBoundingClientRect(); if (!(px >= r.left && px <= r.right && py >= r.top && py <= r.bottom)) return false; } // 화살표는 마우스가 그 영상 위에 있을 때만
    try { lastFrame.contentWindow.postMessage({ __vrt: 'key', code, alt }, '*'); } catch (_) { return false; }
    return true;
  }
  // ↑/↓는 페이지 스크롤·사이트 음량 키이기도 해서 마우스가 영상 위에 있을 때(또는 영상 전체 화면)만 배속으로 씀
  const ARROWS = ['ArrowUp', 'ArrowDown'];
  const KEYS_PLAIN = ['BracketLeft', 'BracketRight', 'Backslash', 'Numpad0', ...ARROWS, ...(IS_YT ? [] : ['Comma', 'Period'])];
  const KEYS_ALT = ['KeyS', 'KeyA', 'KeyB', 'KeyL'];
  function runKey(code, alt) {
    if (!(alt ? KEYS_ALT : KEYS_PLAIN).includes(code)) return false;
    const v = target();
    if (!v) return false;
    if (ARROWS.includes(code) && !(pointerOver(v) || (document.fullscreenElement && (document.fullscreenElement === v || document.fullscreenElement.contains(v))))) return false;
    wake();
    if (!alt) ({ BracketLeft: () => speed(v, -0.1), BracketRight: () => speed(v, 0.1), ArrowDown: () => speed(v, -0.1), ArrowUp: () => speed(v, 0.1), Backslash: () => toggleNormal(v), Numpad0: () => toggleNormal(v), Comma: () => step(v, -1), Period: () => step(v, 1) })[code]();
    else ({ KeyS: () => snapshot(v), KeyA: () => setA(v), KeyB: () => setB(v), KeyL: () => clearLoop(v) })[code]();
    return true;
  }

  window.addEventListener('keydown', (e) => {
    const t = e.composedPath()[0];
    if (hostEl && e.composedPath().includes(hostEl)) { // 배속 입력 중: 사이트 단축키 차단, 글자 입력은 그대로
      e.stopImmediatePropagation();
      if (ui?.editing && (e.key === 'Enter' || e.key === 'Escape')) { e.preventDefault(); ui.editDone(e.key === 'Enter'); }
      else if (t === ui?.step && (e.key === 'Enter' || e.key === 'Escape')) { e.preventDefault(); if (e.key === 'Escape') ui.step.value = CFG.wheelStep.toFixed(2); ui.step.blur(); }
      return;
    }
    if ((!VIDEOS.length && !FRAMES.length && !lastShadow) || (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) || e.ctrlKey || e.metaKey) return;
    const plain = !e.altKey && !e.shiftKey;
    const alt = e.altKey && !e.shiftKey;
    // 탐색바를 붙인 사이트(인스타 등)는 영상 위에 마우스가 있을 때 Space = 재생/일시정지 (원래는 페이지가 넘어감)
    if (plain && e.code === 'Space' && active && ui?.scrub.classList.contains('show') && pointerOver(active)) {
      e.preventDefault(); e.stopImmediatePropagation(); togglePlay(active); wake(); return;
    }
    if (!plain && !alt) return;
    if (!(alt ? KEYS_ALT : KEYS_PLAIN).includes(e.code)) return;
    if (e.repeat && (e.code === 'Backslash' || e.code === 'Numpad0') && target()) { e.preventDefault(); e.stopImmediatePropagation(); return; } // 누르고 있어도 한 번만 전환
    if (runKey(e.code, alt)) { e.preventDefault(); e.stopImmediatePropagation(); return; }
    // 이 페이지엔 영상이 없고, 방금 마우스가 올라가 있던 iframe에 영상이 있으면 그쪽으로 전달 (포커스가 바깥에 있을 때)
    if (forwardKey(e.code, alt)) { e.preventDefault(); e.stopImmediatePropagation(); }
  }, true);
})();
