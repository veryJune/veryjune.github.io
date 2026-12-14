// ==UserScript==
// @name         넷플릭스 플러스 (마우스 조작)
// @namespace    https://github.com/veryJune/veryjune.github.io
// @version      1.8.0
// @description  넷플릭스를 마우스만으로: 우클릭 = 원형 메뉴(재생·다음 화/오프닝 넘기기·±10초·배속·전체 화면, 가운데 클릭 = 1배속 ↔ 이전 배속, 가운데 휠·잡고 돌리기 = 배속), 마우스 옆 버튼 = 10초 뒤/앞, 화면 좌·우 더블클릭 = 10초 뒤/앞, 단축키 [ ] ↑ ↓ = 배속 ±0.1, \ · 숫자패드 0 = 1배속 ↔ 이전 배속
// @author       veryJune
// @match        https://www.netflix.com/*
// @run-at       document-start
// @grant        none
// @updateURL    https://raw.githubusercontent.com/veryJune/veryjune.github.io/main/userscripts/netflix-plus.user.js
// @downloadURL  https://raw.githubusercontent.com/veryJune/veryjune.github.io/main/userscripts/netflix-plus.user.js
// ==/UserScript==

// 넷플릭스 플레이어 객체에 닿으려고 페이지 안에서 실행(@grant none). 설정은 localStorage에 저장.
(() => {
  'use strict';

  const SEEK = 10, MENU_STEP = 0.25, KEY_STEP = 0.1;
  const store = {
    get: (k, d) => { try { const v = localStorage.getItem(`nfplus.${k}`); return v == null ? d : JSON.parse(v); } catch (_) { return d; } },
    set: (k, v) => { try { localStorage.setItem(`nfplus.${k}`, JSON.stringify(v)); } catch (_) { /* noop */ } },
  };
  let wantRate = store.get('rate', 1);

  /* ───────── 플레이어 ───────── */
  const video = () => {
    const vs = [...document.querySelectorAll('video')].filter((v) => v.getBoundingClientRect().width > 200);
    return vs.sort((a, b) => b.clientWidth - a.clientWidth)[0] || null;
  };
  const inVideo = (x, y, v = video()) => { if (!v) return false; const r = v.getBoundingClientRect(); return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom; };
  const typing = (e) => { const t = e.composedPath?.()[0] || e.target; return t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)); };

  // 넷플릭스 자체 플레이어 API (영상 시간을 직접 바꾸면 M7375 오류가 나므로 이동은 반드시 이쪽으로)
  function nf() {
    try {
      const vp = window.netflix.appContext.state.playerApp.getAPI().videoPlayer;
      const ids = vp.getAllPlayerSessionIds();
      const id = ids.find((s) => s.startsWith('watch')) || ids[0];
      return id ? vp.getVideoPlayerBySessionId(id) : null;
    } catch (_) { return null; }
  }
  // 대체: 넷플릭스 기본 단축키(←/→ = 10초)를 n번 보냄 (음수 = 뒤로)
  function seekKeys(n) {
    const key = n < 0 ? 'ArrowLeft' : 'ArrowRight';
    for (let k = 0; k < Math.abs(n); k++) document.dispatchEvent(new KeyboardEvent('keydown', { key, code: key, keyCode: n < 0 ? 37 : 39, which: n < 0 ? 37 : 39, bubbles: true }));
  }
  function seek(sec) {
    const p = nf();
    if (p) {
      const dur = p.getDuration?.() || Infinity;
      p.seek(Math.max(0, Math.min(dur - 1000, p.getCurrentTime() + sec * 1000)));
    } else seekKeys(sec < 0 ? -Math.max(1, Math.round(-sec / 10)) : Math.max(1, Math.round(sec / 10)));
    osd(`${sec < 0 ? '−' : '+'}${Math.abs(sec)}초`, sec < 0 ? 'back' : 'fwd');
  }
  function togglePlay() {
    const p = nf(), v = video();
    if (p) { (p.isPaused?.() ?? v?.paused) ? p.play() : p.pause(); }
    else if (v) { v.paused ? v.play() : v.pause(); }
    setTimeout(() => { const vv = video(); osd(vv?.paused ? '일시정지' : '재생', vv?.paused ? 'pause' : 'play'); }, 60);
  }
  function setRate(r, quiet) {
    const v = video();
    wantRate = Math.round(Math.min(4, Math.max(0.25, r)) * 100) / 100;
    store.set('rate', wantRate);
    if (v) v.playbackRate = wantRate;
    if (!quiet) osd(`${wantRate.toFixed(2)}×`, 'speed');
  }
  // 1배속 ↔ 이전 배속: 1배속이 아니면 지금 배속을 기억하고 1배속, 1배속이면 기억한 배속으로
  function toggleNormal() {
    const cur = video()?.playbackRate || wantRate;
    if (Math.abs(cur - 1) > 0.001) { store.set('prevRate', cur); setRate(1); }
    else setRate(store.get('prevRate', 1.5));
  }
  const clickUia = (...names) => { for (const n of names) { const b = document.querySelector(`[data-uia="${n}"]`); if (b) { b.click(); return true; } } return false; };
  // 오프닝·요약 건너뛰기 버튼 (넷플릭스가 띄워 줄 때만 있음)
  function skipBtn() {
    const b = document.querySelector('[data-uia^="player-skip"]')
      || [...document.querySelectorAll('button')].find((x) => /건너뛰기|skip (intro|recap|credits)/i.test(x.textContent || '') && x.getClientRects().length);
    if (!b) return null;
    const t = `${b.getAttribute('data-uia') || ''} ${b.textContent || ''}`;
    return { b, label: /recap|요약/i.test(t) ? '요약 넘김' : /intro|오프닝|인트로/i.test(t) ? '오프닝 넘김' : '넘기기', full: (b.textContent || '건너뛰기').trim() };
  }
  function nextEpisode() { if (!clickUia('control-next', 'next-episode-seamless-button', 'next-episode-seamless-button-draining')) osd('다음 화 버튼이 없습니다', 'next'); }
  function fullscreen() {
    if (clickUia(document.fullscreenElement ? 'control-fullscreen-exit' : 'control-fullscreen-enter')) return;
    if (document.fullscreenElement) document.exitFullscreen(); else (document.querySelector('[data-uia="watch-video"]') || document.documentElement).requestFullscreen();
  }

  // 넷플릭스가 회차 전환 등에서 배속을 1로 되돌리면 다시 맞춤
  document.addEventListener('ratechange', (e) => { const v = e.target; if (v.tagName === 'VIDEO' && Math.abs(v.playbackRate - wantRate) > 0.001 && !v.__nfplusLock) { v.__nfplusLock = true; v.playbackRate = wantRate; setTimeout(() => { v.__nfplusLock = false; }, 0); } }, true);
  document.addEventListener('loadeddata', (e) => { if (e.target.tagName === 'VIDEO') e.target.playbackRate = wantRate; }, true);

  /* ───────── 화면 표시 (OSD) ───────── */
  let host = null, root = null;
  const CSS = `
  :host{all:initial}
  /* 알림: 오른쪽 위 모서리, 아주 옅은 유리 */
  .osd{position:fixed;top:14px;right:16px;z-index:2147483647;display:flex;align-items:center;gap:8px;padding:7px 12px 7px 10px;border-radius:12px;
    background:rgba(12,12,14,.26);backdrop-filter:blur(14px) saturate(1.4);-webkit-backdrop-filter:blur(14px) saturate(1.4);
    box-shadow:inset 0 0 0 1px rgba(255,255,255,.1);color:rgba(255,255,255,.94);font:600 14px/1 -apple-system,BlinkMacSystemFont,"Pretendard","Malgun Gothic",sans-serif;
    font-variant-numeric:tabular-nums;letter-spacing:-.01em;text-shadow:0 1px 2px rgba(0,0,0,.45);opacity:0;transform:translateX(10px);transition:opacity .18s,transform .22s cubic-bezier(.2,.8,.2,1);pointer-events:none}
  .osd.on{opacity:1;transform:none}
  .osd svg{width:16px;height:16px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round;opacity:.9}
  /* 원형 메뉴: 반투명 유리 + 부채꼴 칸 */
  .ring{position:fixed;z-index:2147483647;width:248px;height:248px;margin:-124px 0 0 -124px;border-radius:50%;user-select:none;pointer-events:auto;
    background:rgba(16,16,20,.34);backdrop-filter:blur(18px) saturate(1.5);-webkit-backdrop-filter:blur(18px) saturate(1.5);
    box-shadow:0 24px 60px rgba(0,0,0,.38),inset 0 0 0 1px rgba(255,255,255,.14),inset 0 1px 0 rgba(255,255,255,.16);
    animation:pop .2s cubic-bezier(.2,.9,.3,1.25);font-family:-apple-system,BlinkMacSystemFont,"Pretendard","Malgun Gothic",sans-serif}
  @keyframes pop{from{opacity:0;transform:scale(.86)}}
  .ring svg.w{position:absolute;inset:0;width:100%;height:100%;overflow:visible}
  .ring .seg{fill:rgba(255,255,255,.025);transition:fill .12s}
  .ring .seg.on{fill:rgba(255,255,255,.15)}
  .ring .edge{fill:none;stroke:#e50914;stroke-width:3;stroke-linecap:round;opacity:0;transition:opacity .12s}
  .ring .edge.on{opacity:1;filter:drop-shadow(0 0 6px rgba(229,9,20,.7))}
  .ring .seg.off{fill:rgba(0,0,0,0)}
  .it{position:absolute;width:64px;margin-left:-32px;display:flex;flex-direction:column;align-items:center;gap:5px;transform:translateY(-50%);
    color:rgba(255,255,255,.78);font-size:11px;font-weight:500;letter-spacing:-.01em;text-align:center;pointer-events:none;transition:color .12s,transform .12s;
    text-shadow:0 1px 3px rgba(0,0,0,.65);filter:drop-shadow(0 1px 2px rgba(0,0,0,.45))}
  .it svg{width:22px;height:22px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round;transition:transform .14s cubic-bezier(.2,.9,.3,1.3)}
  .it .tx{font-size:18px;font-weight:700;line-height:22px;height:22px;letter-spacing:-.02em}
  .it.on{color:#fff} .it.on svg,.it.on .tx{transform:scale(1.15)}
  .it.off{opacity:.28}
  .hub{cursor:pointer;position:absolute;left:50%;top:50%;width:84px;height:84px;margin:-42px 0 0 -42px;border-radius:50%;display:flex;flex-direction:column;align-items:center;justify-content:center;
    background:rgba(10,10,12,.42);box-shadow:inset 0 0 0 1px rgba(255,255,255,.12);color:#fff}
  .hub b{font-size:18px;font-weight:700;letter-spacing:-.02em;font-variant-numeric:tabular-nums}
  .hub .dir{position:absolute;left:50%;top:50%;width:0;height:0;opacity:0;transition:opacity .12s}
  .hub .dir::after{content:"";position:absolute;left:-5px;top:-48px;border:5px solid transparent;border-bottom:7px solid #e50914}
  .hub .dir.on{opacity:1}
  .hub:hover{box-shadow:inset 0 0 0 1px rgba(255,255,255,.12),0 0 0 2px rgba(229,9,20,.32)}
  .hub.jog{cursor:grabbing;box-shadow:inset 0 0 0 1px rgba(255,255,255,.18),0 0 0 2px rgba(229,9,20,.75),0 0 18px rgba(229,9,20,.35)}
  .hub .kn{position:absolute;left:50%;top:50%;width:0;height:0;opacity:0;transition:opacity .12s}
  .hub .kn::after{content:"";position:absolute;left:-3.5px;top:-38px;width:7px;height:7px;border-radius:50%;background:#e50914;box-shadow:0 0 8px rgba(229,9,20,.9)}
  .hub.jog .kn{opacity:1}
  /* 상황별 칸 (오프닝·요약 넘기기): 붉은 기운으로 바뀐 걸 알림 */
  .ring .seg.ctx{fill:rgba(229,9,20,.16)} .ring .seg.ctx.on{fill:rgba(229,9,20,.3)}
  .it.ctx{color:#fff} .it.ctx svg{stroke:#ff4d55}
  `;
  function ensure() {
    const parent = document.fullscreenElement || document.body || document.documentElement;
    if (!host) {
      host = document.createElement('div');
      host.setAttribute('data-nfplus', '');
      root = host.attachShadow({ mode: 'open' });
      const st = document.createElement('style'); st.textContent = CSS; root.append(st);
    }
    if (host.parentNode !== parent) parent.append(host); // 전체 화면에서도 보이게
  }
  const NS = 'http://www.w3.org/2000/svg';
  const ICON = {
    play: 'M8 5.5l11 6.5-11 6.5z', pause: 'M8.5 5.5v13M15.5 5.5v13',
    next: 'M5.5 5.5l9 6.5-9 6.5zM18.5 5.5v13',
    fwd: 'M19.5 12a7.5 7.5 0 1 1-2.2-5.3M19.5 4v4h-4', back: 'M4.5 12a7.5 7.5 0 1 0 2.2-5.3M4.5 4v4h4',
    up: 'M6 15l6-6 6 6', down: 'M6 9l6 6 6-6',
    fs: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5', fsx: 'M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5',
    speed: 'M12 20a8 8 0 1 1 8-8M12 12l4-3', skip: 'M5 6l6 6-6 6M13 6l6 6-6 6',
  };
  const svgIcon = (d) => { const sv = document.createElementNS(NS, 'svg'); sv.setAttribute('viewBox', '0 0 24 24'); const pa = document.createElementNS(NS, 'path'); pa.setAttribute('d', d); sv.append(pa); return sv; };
  let osdT = 0;
  function osd(text, ico) {
    ensure();
    let o = root.querySelector('.osd');
    if (!o) { o = document.createElement('div'); o.className = 'osd'; root.append(o); }
    o.replaceChildren(...(ICON[ico] ? [svgIcon(ICON[ico])] : []), text);
    o.classList.add('on'); clearTimeout(osdT); osdT = setTimeout(() => o.classList.remove('on'), 1000);
  }

  /* ───────── 마우스 옆 버튼: 10초 뒤/앞 (브라우저 뒤로 가기 막음) ───────── */
  const side = (e) => e.button === 3 || e.button === 4;
  ['mousedown', 'pointerdown', 'auxclick'].forEach((t) => window.addEventListener(t, (e) => { if (side(e) && video()) { e.preventDefault(); e.stopPropagation(); } }, true));
  const lastSide = { '-1': 0, 1: 0 };
  const sideSeek = (dir) => { const now = performance.now(); if (now - lastSide[dir] < 150) return; lastSide[dir] = now; seek(dir * SEEK); }; // 같은 누름이 여러 신호(mouseup·pointerup·키)로 와도 한 번만
  ['mouseup', 'pointerup'].forEach((t) => window.addEventListener(t, (e) => {
    if (!side(e) || !video()) return;
    e.preventDefault(); e.stopPropagation();
    sideSeek(e.button === 3 ? -1 : 1);
  }, true));
  // Logi Options+ 등 마우스 프로그램이 옆 버튼을 "뒤로 가기 키"나 Alt+←/→ 로 바꿔 보내는 경우
  window.addEventListener('keydown', (e) => {
    if (!video() || typing(e)) return;
    const back = e.key === 'BrowserBack' || (e.altKey && !e.ctrlKey && !e.shiftKey && e.key === 'ArrowLeft');
    const fwd = e.key === 'BrowserForward' || (e.altKey && !e.ctrlKey && !e.shiftKey && e.key === 'ArrowRight');
    if (!back && !fwd) return;
    e.preventDefault(); e.stopImmediatePropagation();
    sideSeek(back ? -1 : 1);
  }, true);

  /* ───────── 단축키: [ ] ↑ ↓ = 배속 ±0.1, \ · 숫자패드 0 = 1배속 ↔ 이전 배속 ─────────
     (넷플릭스 기본 ↑/↓ 음량 조절 대신 배속. 숫자패드 0은 NumLock이 꺼져 있어도 동작) */
  const RATE_KEYS = {
    BracketLeft: () => setRate(wantRate - KEY_STEP), BracketRight: () => setRate(wantRate + KEY_STEP),
    ArrowDown: () => setRate(wantRate - KEY_STEP), ArrowUp: () => setRate(wantRate + KEY_STEP),
    Backslash: toggleNormal, Numpad0: toggleNormal,
  };
  const rateKey = (e) => !e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && RATE_KEYS[e.code] && video() && !typing(e);
  window.addEventListener('keydown', (e) => {
    if (!rateKey(e)) return;
    e.preventDefault(); e.stopImmediatePropagation(); // 넷플릭스 음량 조절 등으로 새지 않게
    if (e.repeat && (e.code === 'Backslash' || e.code === 'Numpad0')) return; // 누르고 있어도 한 번만 전환
    RATE_KEYS[e.code]();
    setTimeout(refreshRing, 60);
  }, true);
  window.addEventListener('keyup', (e) => { if (rateKey(e)) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);

  /* ───────── 화면 더블클릭: 왼쪽 30% = −10초, 오른쪽 30% = +10초, 가운데 = 1배속 / 한 번 클릭 = 재생·정지 ───────── */
  const zone = (x, v) => { const r = v.getBoundingClientRect(), f = (x - r.left) / r.width; return f < 0.3 ? -1 : f > 0.7 ? 1 : 0; };
  // 진짜 조작 버튼(재생바·볼륨 등 작은 것)만 양보. 화면 전체를 덮는 넷플릭스 투명 레이어는 버튼으로 보지 않음
  const onControl = (t, v) => {
    const c = t?.closest?.('button,a,input,select,textarea,[role="button"],[role="slider"],[data-uia*="control"]');
    if (!c) return false;
    const r = c.getBoundingClientRect(), vr = v.getBoundingClientRect();
    return r.width * r.height < vr.width * vr.height * 0.5;
  };
  // 좌·우 30%만 직접 처리. 가운데는 넷플릭스 기본(한 번 = 재생/정지, 더블클릭 = 전체 화면)
  const ours = (e, v) => e.button === 0 && !ring && v && inVideo(e.clientX, e.clientY, v) && !!zone(e.clientX, v) && !onControl(e.composedPath?.()[0] || e.target, v) && !(host && e.composedPath().includes(host));
  let clickT = 0;
  window.addEventListener('click', (e) => {
    if (performance.now() - swallow < 600) { e.preventDefault(); e.stopImmediatePropagation(); return; } // 메뉴를 닫은 클릭은 여기서 끝
    const v = video();
    if (!ours(e, v)) return;
    // 좌·우 클릭을 직접 처리: 한 번이면 재생/정지, 두 번이면 10초 이동 (넷플릭스가 두 번 토글하며 끊기는 것 방지)
    e.preventDefault(); e.stopImmediatePropagation();
    if (e.detail >= 2) {
      clearTimeout(clickT);
      const z = zone(e.clientX, v);
      seek(z * SEEK);
      return;
    }
    clickT = setTimeout(togglePlay, 240);
  }, true);
  window.addEventListener('dblclick', (e) => {
    const v = video();
    if (!ours(e, v)) return;
    e.preventDefault(); e.stopImmediatePropagation(); // 좌·우에서는 넷플릭스 전체 화면 전환 대신 10초 이동
  }, true);
  // 넷플릭스가 mousedown/pointerdown 단계에서 재생을 토글하는 경우까지 막음
  ['mousedown', 'pointerdown', 'mouseup', 'pointerup'].forEach((t) => window.addEventListener(t, (e) => { if (ours(e, video())) e.stopImmediatePropagation(); }, true));

  /* ───────── 우클릭 원형 메뉴 ───────── */
  // 위쪽부터 시계 방향 8칸
  const hasNext = () => !!document.querySelector('[data-uia="control-next"],[data-uia^="next-episode-seamless-button"]');
  const ITEMS = [
    { icon: () => (video()?.paused ? 'play' : 'pause'), label: () => (video()?.paused ? '재생' : '일시정지'), run: togglePlay },
    // 상황별 칸: 넷플릭스가 "오프닝/요약 건너뛰기"를 띄우면 그걸로, 아니면 다음 화
    { icon: () => (skipBtn() ? 'skip' : 'next'), label: () => skipBtn()?.label || '다음 화', ctx: () => !!skipBtn(),
      run: () => { const s = skipBtn(); if (s) { s.b.click(); osd(s.full, 'skip'); } else nextEpisode(); }, off: () => !skipBtn() && !hasNext() },
    { icon: () => 'fwd', label: () => `+${SEEK}초`, run: () => seek(SEEK) },
    { icon: () => 'up', label: () => `+${MENU_STEP}`, run: () => setRate(wantRate + MENU_STEP) },
    { text: '1×', label: () => '배속 초기화', run: () => setRate(1) },
    { icon: () => 'down', label: () => `−${MENU_STEP}`, run: () => setRate(wantRate - MENU_STEP) },
    { icon: () => 'back', label: () => `−${SEEK}초`, run: () => seek(-SEEK) },
    { icon: () => (document.fullscreenElement ? 'fsx' : 'fs'), label: () => (document.fullscreenElement ? '창 모드' : '전체 화면'), run: fullscreen },
  ];
  let ring = null, swallow = -Infinity; // 0으로 두면 페이지 열린 직후 0.6초 동안 클릭이 먹히지 않음
  const SZ = 248, C = SZ / 2, R1 = 46, R2 = 120, RI = 83;
  const pt = (r, deg) => { const a = ((deg - 90) * Math.PI) / 180; return `${(C + r * Math.cos(a)).toFixed(2)} ${(C + r * Math.sin(a)).toFixed(2)}`; };
  function openRing(x, y) {
    ensure();
    closeRing();
    const el = document.createElement('div');
    el.className = 'ring';
    const cx = Math.min(Math.max(x, C + 12), innerWidth - C - 12), cy = Math.min(Math.max(y, C + 12), innerHeight - C - 12);
    Object.assign(el.style, { left: `${cx}px`, top: `${cy}px` });
    const w = document.createElementNS(NS, 'svg');
    w.setAttribute('class', 'w'); w.setAttribute('viewBox', `0 0 ${SZ} ${SZ}`);
    const segs = [], edges = [];
    ITEMS.forEach((it, n) => { // 부채꼴 칸 (칸 사이 3도 틈)
      const a0 = n * 45 - 21, a1 = n * 45 + 21;
      const seg = document.createElementNS(NS, 'path');
      seg.setAttribute('d', `M ${pt(R2, a0)} A ${R2} ${R2} 0 0 1 ${pt(R2, a1)} L ${pt(R1, a1)} A ${R1} ${R1} 0 0 0 ${pt(R1, a0)} Z`);
      seg.setAttribute('class', `seg${it.off?.() ? ' off' : ''}${it.ctx?.() ? ' ctx' : ''}`);
      const edge = document.createElementNS(NS, 'path');
      edge.setAttribute('d', `M ${pt(R2 - 2, a0 + 3)} A ${R2 - 2} ${R2 - 2} 0 0 1 ${pt(R2 - 2, a1 - 3)}`);
      edge.setAttribute('class', 'edge');
      w.append(seg, edge); segs.push(seg); edges.push(edge);
    });
    const its = ITEMS.map((it, n) => {
      const a = ((n * 45 - 90) * Math.PI) / 180;
      const b = document.createElement('div');
      b.className = `it${it.off?.() ? ' off' : ''}${it.ctx?.() ? ' ctx' : ''}`;
      Object.assign(b.style, { left: `${C + Math.cos(a) * RI}px`, top: `${C + Math.sin(a) * RI}px` });
      fillItem(b, it);
      return b;
    });
    const dir = document.createElement('div'); dir.className = 'dir';
    const hub = document.createElement('div'); hub.className = 'hub';
    const kn = document.createElement('div'); kn.className = 'kn';
    hub.append(Object.assign(document.createElement('b'), { textContent: `${(video()?.playbackRate || wantRate).toFixed(2)}×` }), dir, kn);
    el.append(w, ...its, hub);
    hub.addEventListener('pointerdown', (e) => jogStart(e, hub, kn));
    // 가운데 클릭: 1배속 ↔ 이전 배속
    hub.addEventListener('click', (e) => {
      e.stopPropagation();
      if (jog || performance.now() - jogEnd < 300) return; // 방금 돌렸으면 무시
      toggleNormal();
      hub.animate?.([{ transform: 'scale(.92)' }, { transform: 'scale(1)' }], { duration: 160, easing: 'ease-out' });
      setTimeout(refreshRing, 60);
    });
    // 가운데 원 위에서 휠: 위로 = 빠르게, 아래로 = 느리게 (한 칸 = 0.1, 부드러운 스크롤 휠도 0.05 단위로 쌓아서)
    let wheelAcc = 0;
    hub.addEventListener('wheel', (e) => {
      e.preventDefault(); e.stopPropagation();
      wheelAcc += e.deltaMode === 1 ? e.deltaY * 33 : e.deltaY;
      const steps = Math.trunc(wheelAcc / 50);
      if (!steps) return;
      wheelAcc -= steps * 50;
      setRate(Math.round((wantRate - steps * 0.05) * 20) / 20, true);
      hub.querySelector('b').textContent = `${wantRate.toFixed(2)}×`;
    }, { passive: false });
    // 마우스를 올린 방향의 칸이 반응 (버튼을 누르지 않고 고를 때)
    el.addEventListener('mousemove', (e) => { if (!(e.buttons & 2) && !jog) pickAt(e.clientX, e.clientY); });
    el.addEventListener('mouseleave', () => { if (ring && !ring.moved) pick(-1); });
    el.addEventListener('click', (e) => { e.stopPropagation(); if (jog || performance.now() - jogEnd < 300) return; if (ring.sel >= 0) run(ring.sel); }); // 메뉴는 바깥을 클릭해야 닫힘
    root.append(el);
    ring = { el, its, segs, edges, dir, cx, cy, sel: -1, x0: x, y0: y, moved: false, tick: setInterval(refreshRing, 500) }; // 건너뛰기 버튼이 생기고 사라지는 걸 따라감
  }

  /* ── 조그 다이얼: 가운데 원을 잡고 시계 방향 = 빠르게, 반시계 = 느리게 (한 바퀴 = 5배속만큼, 0.05 단위) ── */
  const JOG_TURN = 5, RMIN = 0.25, RMAX = 4;
  let jog = null, jogEnd = -Infinity;
  function jogStart(e, hub, kn) {
    if (e.button !== 0 || !ring) return;
    e.preventDefault();
    try { hub.setPointerCapture(e.pointerId); } catch (_) { /* noop */ }
    jog = { hub, kn, x0: e.clientX, y0: e.clientY, last: null, deg: 0, live: false, r0: wantRate, rate: wantRate };
    const move = (ev) => jogMove(ev);
    const up = () => { hub.removeEventListener('pointermove', move); hub.removeEventListener('pointerup', up); hub.removeEventListener('pointercancel', up); jogStop(); };
    hub.addEventListener('pointermove', move); hub.addEventListener('pointerup', up); hub.addEventListener('pointercancel', up);
  }
  function jogMove(e) {
    if (!jog || !ring) return;
    const dx = e.clientX - ring.cx, dy = e.clientY - ring.cy;
    if (!jog.live && Math.hypot(e.clientX - jog.x0, e.clientY - jog.y0) < 6) return; // 살짝 떨린 건 클릭으로 봄
    if (Math.hypot(dx, dy) < 12) return; // 중심에 너무 가까우면 각도가 튀므로 건너뜀
    const a = (Math.atan2(dy, dx) * 180) / Math.PI;
    if (jog.last != null) { let d = a - jog.last; if (d > 180) d -= 360; if (d < -180) d += 360; jog.deg += d; }
    jog.last = a;
    // 끝(0.25× / 4×)에 닿으면 더 돌려도 쌓이지 않게 → 반대로 돌리면 바로 반응
    const k = JOG_TURN / 360;
    jog.deg = Math.min((RMAX - jog.r0) / k, Math.max((RMIN - jog.r0) / k, jog.deg));
    if (!jog.live) { jog.live = true; jog.hub.classList.add('jog'); pick(-1); }
    jog.kn.style.transform = `rotate(${a + 90}deg)`;
    const r = Math.round((jog.r0 + jog.deg * k) * 20) / 20;
    if (r !== jog.rate) { jog.rate = r; setRate(r, true); }
    jog.hub.querySelector('b').textContent = `${jog.rate.toFixed(2)}×`;
  }
  function jogStop() {
    if (!jog) return;
    const j = jog;
    if (j.live) {
      jogEnd = performance.now();
      j.hub.classList.remove('jog');
      if (j.rate !== j.r0) osd(`${j.rate.toFixed(2)}×`, 'speed');
    }
    jog = null;
    refreshRing();
  }
  function pick(n) {
    if (!ring || ring.sel === n) return;
    ring.sel = n;
    ring.its.forEach((b, k) => b.classList.toggle('on', k === n && !ITEMS[k].off?.()));
    ring.segs.forEach((g, k) => g.classList.toggle('on', k === n && !ITEMS[k].off?.()));
    ring.edges.forEach((g, k) => g.classList.toggle('on', k === n && !ITEMS[k].off?.()));
    ring.dir.classList.toggle('on', n >= 0);
    if (n >= 0) ring.dir.style.transform = `rotate(${n * 45}deg)`;
  }
  function pickAt(x, y) {
    const dx = x - ring.cx, dy = y - ring.cy;
    if (Math.hypot(dx, dy) < R1 - 4) { pick(-1); return; } // 가운데 = 취소
    const ang = (Math.atan2(dy, dx) * 180) / Math.PI + 90; // 위 = 0도
    pick(((Math.round(ang / 45) % 8) + 8) % 8);
  }
  function fillItem(b, it) {
    b.replaceChildren(it.text ? Object.assign(document.createElement('span'), { className: 'tx', textContent: it.text }) : svgIcon(ICON[it.icon()]), it.label());
  }
  // 실행해도 메뉴는 그대로 두고 표시만 갱신 (배속 숫자·재생/일시정지·전체 화면 등)
  function refreshRing() {
    if (!ring) return;
    if (!jog) ring.el.querySelector('.hub b').textContent = `${(video()?.playbackRate || wantRate).toFixed(2)}×`;
    ITEMS.forEach((it, k) => {
      const off = !!it.off?.(), ctx = !!it.ctx?.();
      fillItem(ring.its[k], it);
      ring.its[k].classList.toggle('ctx', ctx);
      ring.segs[k].classList.toggle('ctx', ctx);
      ring.its[k].classList.toggle('off', off);
      ring.segs[k].classList.toggle('off', off);
      ring.its[k].classList.toggle('on', k === ring.sel && !off);
    });
  }
  function run(n) {
    const it = ITEMS[n];
    if (!it || it.off?.()) return;
    it.run();
    ring?.its[n].animate?.([{ transform: 'translateY(-50%) scale(.9)' }, { transform: 'translateY(-50%) scale(1)' }], { duration: 160, easing: 'ease-out' }); // 눌림 피드백
    setTimeout(refreshRing, 120);
  }
  function closeRing() { if (ring) { clearInterval(ring.tick); ring.el.remove(); } ring = null; jog = null; }

  // 윈도우는 우클릭 메뉴를 버튼을 "뗄 때" 띄움 → 그 순간 마우스가 원형 메뉴 위에 있어도 막아야 함
  let ringAt = 0;
  window.addEventListener('contextmenu', (e) => {
    const onOurs = host && e.composedPath().includes(host);
    if (e.shiftKey && !onOurs && !ring) return; // Shift+우클릭 = 브라우저 기본 메뉴
    if (onOurs || ring || performance.now() - ringAt < 1500 || inVideo(e.clientX, e.clientY)) { e.preventDefault(); e.stopPropagation(); }
  }, true);
  window.addEventListener('mousedown', (e) => {
    if (e.button === 2 && !e.shiftKey && inVideo(e.clientX, e.clientY) && !(host && e.composedPath().includes(host))) {
      e.preventDefault(); e.stopPropagation();
      ringAt = performance.now();
      openRing(e.clientX, e.clientY);
    } else if (ring && e.button === 0 && !e.composedPath().includes(host)) { e.preventDefault(); e.stopPropagation(); closeRing(); swallow = performance.now(); } // 바깥 클릭 = 닫기만 (재생 토글 안 함)
  }, true);
  window.addEventListener('mousemove', (e) => {
    if (!ring || !(e.buttons & 2)) return;
    if (Math.hypot(e.clientX - ring.x0, e.clientY - ring.y0) > 12) ring.moved = true;
    if (ring.moved) pickAt(e.clientX, e.clientY);
  }, true);
  window.addEventListener('mouseup', (e) => {
    if (!ring || e.button !== 2) return;
    e.preventDefault(); e.stopPropagation();
    if (ring.moved && ring.sel >= 0) run(ring.sel); // 끌어서 놓기 = 실행 (메뉴는 그대로)
    ring.moved = false;
    // 짧게 누르고 뗐으면 메뉴를 남겨 두고 왼쪽 클릭으로 고름
  }, true);
  window.addEventListener('keydown', (e) => {
    if (!ring || typing(e)) return;
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeRing(); }
  }, true);
  document.addEventListener('fullscreenchange', () => { if (host) ensure(); setTimeout(refreshRing, 60); }); // 전체 화면 전환에도 메뉴 유지
})();
