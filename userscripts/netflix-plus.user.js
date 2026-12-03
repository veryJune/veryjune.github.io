// ==UserScript==
// @name         넷플릭스 플러스 (마우스 조작)
// @namespace    https://github.com/veryJune/veryjune.github.io
// @version      1.1.0
// @description  넷플릭스를 마우스만으로: 휠 = 배속, Shift+휠 = 10초 이동, 마우스 옆 버튼 = 10초 뒤/앞, 화면 좌·우 더블클릭 = 10초 뒤/앞, 가운데 더블클릭 = 1배속, 우클릭 = 원형 메뉴(재생·이동·배속·다음 화·전체 화면)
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

  const SEEK = 10, STEP = 0.1, MENU_STEP = 0.25;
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
  function seek(sec) {
    const p = nf();
    if (p) {
      const dur = p.getDuration?.() || Infinity;
      p.seek(Math.max(0, Math.min(dur - 1000, p.getCurrentTime() + sec * 1000)));
    } else { // 대체: 넷플릭스 기본 단축키(←/→ = 10초)를 보냄
      const key = sec < 0 ? 'ArrowLeft' : 'ArrowRight';
      for (let n = 0; n < Math.max(1, Math.round(Math.abs(sec) / 10)); n++) {
        document.dispatchEvent(new KeyboardEvent('keydown', { key, code: key, keyCode: sec < 0 ? 37 : 39, which: sec < 0 ? 37 : 39, bubbles: true }));
      }
    }
    osd(`${sec < 0 ? '−' : '+'}${Math.abs(sec)}초`, sec < 0 ? '⏪' : '⏩');
  }
  function togglePlay() {
    const p = nf(), v = video();
    if (p) { (p.isPaused?.() ?? v?.paused) ? p.play() : p.pause(); }
    else if (v) { v.paused ? v.play() : v.pause(); }
    setTimeout(() => { const vv = video(); osd(vv?.paused ? '일시정지' : '재생', vv?.paused ? '⏸' : '▶'); }, 60);
  }
  function setRate(r, quiet) {
    const v = video();
    wantRate = Math.round(Math.min(4, Math.max(0.25, r)) * 100) / 100;
    store.set('rate', wantRate);
    if (v) v.playbackRate = wantRate;
    if (!quiet) osd(`${wantRate.toFixed(2)}×`, '⚡');
  }
  const clickUia = (...names) => { for (const n of names) { const b = document.querySelector(`[data-uia="${n}"]`); if (b) { b.click(); return true; } } return false; };
  function nextEpisode() { if (!clickUia('control-next', 'next-episode-seamless-button', 'next-episode-seamless-button-draining')) osd('다음 화 버튼이 없습니다', '⏭'); }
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
  .osd{position:fixed;left:50%;top:18%;transform:translate(-50%,0) scale(.96);z-index:2147483647;display:flex;align-items:center;gap:10px;padding:12px 20px;border-radius:16px;
    background:rgba(20,20,22,.72);backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px);color:#fff;font:600 22px/1 -apple-system,"Pretendard","Malgun Gothic",sans-serif;
    font-variant-numeric:tabular-nums;opacity:0;transition:opacity .18s,transform .18s;pointer-events:none}
  .osd.on{opacity:1;transform:translate(-50%,0) scale(1)} .osd i{font-style:normal;font-size:20px}
  .ring{position:fixed;z-index:2147483647;width:260px;height:260px;margin:-130px 0 0 -130px;border-radius:50%;pointer-events:auto;
    background:radial-gradient(circle,rgba(20,20,22,.0) 0 38px,rgba(18,18,20,.88) 39px 100%);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);
    box-shadow:0 18px 50px rgba(0,0,0,.45),inset 0 0 0 1px rgba(255,255,255,.12);animation:pop .14s ease-out;user-select:none}
  @keyframes pop{from{opacity:0;transform:scale(.85)}}
  .hub{position:absolute;left:50%;top:50%;width:72px;height:72px;margin:-36px 0 0 -36px;border-radius:50%;display:grid;place-items:center;text-align:center;
    background:rgba(20,20,22,.9);box-shadow:inset 0 0 0 1px rgba(255,255,255,.15);color:#fff;font:700 16px/1.1 -apple-system,"Pretendard","Malgun Gothic",sans-serif;font-variant-numeric:tabular-nums}
  .hub small{display:block;font-size:10px;font-weight:500;color:rgba(255,255,255,.55);margin-top:3px}
  .it{position:absolute;width:72px;height:58px;margin:-29px 0 0 -36px;border-radius:14px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;
    color:rgba(255,255,255,.88);font:600 11.5px/1.1 -apple-system,"Pretendard","Malgun Gothic",sans-serif;text-align:center;cursor:pointer;transition:background .1s,transform .1s}
  .it b{font-size:19px;font-weight:600;line-height:1}
  .it.on{background:#e50914;color:#fff;transform:scale(1.08)}
  .it.off{opacity:.35}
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
  let osdT = 0;
  function osd(text, ico) {
    ensure();
    let o = root.querySelector('.osd');
    if (!o) { o = document.createElement('div'); o.className = 'osd'; root.append(o); }
    o.replaceChildren(Object.assign(document.createElement('i'), { textContent: ico || '' }), text);
    o.classList.add('on'); clearTimeout(osdT); osdT = setTimeout(() => o.classList.remove('on'), 900);
  }

  /* ───────── 휠: 배속 / Shift+휠: 10초 이동 ───────── */
  let acc = 0;
  const lastWheel = { rate: 0, seek: 0 };
  window.addEventListener('wheel', (e) => {
    if (ring || !inVideo(e.clientX, e.clientY)) return;
    e.preventDefault(); e.stopPropagation();
    // 윈도우 크롬은 Shift+휠을 가로 스크롤(deltaX)로 바꿔 보냄
    const d = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
    const dd = e.deltaMode === 1 ? d * 40 : d;
    if (acc && Math.sign(dd) !== Math.sign(acc)) acc = 0; // 방향이 바뀌면 새로 셈
    acc += dd;
    const now = performance.now(), mode = e.shiftKey ? 'seek' : 'rate';
    if (Math.abs(acc) < 50 || now - lastWheel[mode] < (mode === 'seek' ? 220 : 70)) return; // 트랙패드 연속 신호 정리 (배속·이동 따로)
    lastWheel[mode] = now;
    const dir = acc < 0 ? 1 : -1; acc = 0;
    if (e.shiftKey) seek(dir * SEEK); else setRate((video()?.playbackRate || wantRate) + dir * STEP);
  }, { capture: true, passive: false });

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

  /* ───────── 화면 더블클릭: 왼쪽 30% = −10초, 오른쪽 30% = +10초, 가운데 = 1배속 / 한 번 클릭 = 재생·정지 ───────── */
  const zone = (x, v) => { const r = v.getBoundingClientRect(), f = (x - r.left) / r.width; return f < 0.3 ? -1 : f > 0.7 ? 1 : 0; };
  // 진짜 조작 버튼(재생바·볼륨 등 작은 것)만 양보. 화면 전체를 덮는 넷플릭스 투명 레이어는 버튼으로 보지 않음
  const onControl = (t, v) => {
    const c = t?.closest?.('button,a,input,select,textarea,[role="button"],[role="slider"],[data-uia*="control"]');
    if (!c) return false;
    const r = c.getBoundingClientRect(), vr = v.getBoundingClientRect();
    return r.width * r.height < vr.width * vr.height * 0.5;
  };
  const ours = (e, v) => e.button === 0 && !ring && v && inVideo(e.clientX, e.clientY, v) && !onControl(e.composedPath?.()[0] || e.target, v) && !(host && e.composedPath().includes(host));
  let clickT = 0;
  window.addEventListener('click', (e) => {
    const v = video();
    if (!ours(e, v)) return;
    // 클릭을 직접 처리: 한 번이면 재생/정지, 두 번이면 이동·1배속 (넷플릭스가 두 번 토글하며 끊기는 것 방지)
    e.preventDefault(); e.stopImmediatePropagation();
    if (e.detail >= 2) {
      clearTimeout(clickT);
      const z = zone(e.clientX, v);
      if (z) seek(z * SEEK); else setRate(1);
      return;
    }
    clickT = setTimeout(togglePlay, 240);
  }, true);
  window.addEventListener('dblclick', (e) => {
    const v = video();
    if (!ours(e, v)) return;
    e.preventDefault(); e.stopImmediatePropagation(); // 넷플릭스의 더블클릭 전체 화면 전환 대신 우리 동작 (전체 화면은 원형 메뉴·F 키)
  }, true);
  // 넷플릭스가 mousedown/pointerdown 단계에서 재생을 토글하는 경우까지 막음
  ['mousedown', 'pointerdown', 'mouseup', 'pointerup'].forEach((t) => window.addEventListener(t, (e) => { if (ours(e, video())) e.stopImmediatePropagation(); }, true));

  /* ───────── 우클릭 원형 메뉴 ───────── */
  // 위쪽부터 시계 방향 8칸
  const ITEMS = [
    { k: 'play', ico: '⏯', label: () => (video()?.paused ? '재생' : '일시정지'), run: togglePlay },
    { k: 'fwd', ico: '⏩', label: () => `+${SEEK}초`, run: () => seek(SEEK) },
    { k: 'up', ico: '⚡', label: () => `+${MENU_STEP}`, run: () => setRate(wantRate + MENU_STEP) },
    { k: 'next', ico: '⏭', label: () => '다음 화', run: nextEpisode, off: () => !document.querySelector('[data-uia="control-next"],[data-uia^="next-episode-seamless-button"]') },
    { k: 'reset', ico: '1×', label: () => '배속 초기화', run: () => setRate(1) },
    { k: 'down', ico: '🐢', label: () => `−${MENU_STEP}`, run: () => setRate(wantRate - MENU_STEP) },
    { k: 'back', ico: '⏪', label: () => `−${SEEK}초`, run: () => seek(-SEEK) },
    { k: 'fs', ico: '⛶', label: () => (document.fullscreenElement ? '창 모드' : '전체 화면'), run: fullscreen },
  ];
  let ring = null;
  function openRing(x, y) {
    ensure();
    closeRing();
    const el = document.createElement('div');
    el.className = 'ring';
    const cx = Math.min(Math.max(x, 140), innerWidth - 140), cy = Math.min(Math.max(y, 140), innerHeight - 140);
    Object.assign(el.style, { left: `${cx}px`, top: `${cy}px` });
    const hub = document.createElement('div');
    hub.className = 'hub';
    hub.append(`${(video()?.playbackRate || wantRate).toFixed(2)}×`, Object.assign(document.createElement('small'), { textContent: '현재 배속' }));
    el.append(hub);
    const its = ITEMS.map((it, n) => {
      const a = (n * 45 - 90) * (Math.PI / 180), R = 92;
      const b = document.createElement('div');
      b.className = `it${it.off?.() ? ' off' : ''}`;
      Object.assign(b.style, { left: `${130 + Math.cos(a) * R}px`, top: `${130 + Math.sin(a) * R}px` });
      b.append(Object.assign(document.createElement('b'), { textContent: it.ico }), it.label());
      b.addEventListener('mouseenter', () => pick(n));
      b.addEventListener('click', (e) => { e.stopPropagation(); run(n); });
      el.append(b);
      return b;
    });
    root.append(el);
    ring = { el, its, cx, cy, sel: -1, x0: x, y0: y, moved: false };
  }
  function pick(n) { if (!ring) return; ring.sel = n; ring.its.forEach((b, k) => b.classList.toggle('on', k === n)); }
  function pickAt(x, y) {
    const dx = x - ring.cx, dy = y - ring.cy;
    if (Math.hypot(dx, dy) < 36) { pick(-1); return; } // 가운데 = 취소
    const ang = (Math.atan2(dy, dx) * 180) / Math.PI + 90; // 위 = 0도
    pick(((Math.round(ang / 45) % 8) + 8) % 8);
  }
  function run(n) {
    const it = ITEMS[n];
    closeRing();
    if (it && !it.off?.()) it.run();
  }
  function closeRing() { ring?.el.remove(); ring = null; }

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
    } else if (ring && e.button === 0 && !e.composedPath().includes(host)) { e.preventDefault(); e.stopPropagation(); closeRing(); } // 바깥 클릭 = 닫기
  }, true);
  window.addEventListener('mousemove', (e) => {
    if (!ring || !(e.buttons & 2)) return;
    if (Math.hypot(e.clientX - ring.x0, e.clientY - ring.y0) > 12) ring.moved = true;
    if (ring.moved) pickAt(e.clientX, e.clientY);
  }, true);
  window.addEventListener('mouseup', (e) => {
    if (!ring || e.button !== 2) return;
    e.preventDefault(); e.stopPropagation();
    if (ring.moved) { if (ring.sel >= 0) run(ring.sel); else closeRing(); } // 끌어서 놓기 = 실행
    // 짧게 누르고 뗐으면 메뉴를 남겨 두고 왼쪽 클릭으로 고름
  }, true);
  window.addEventListener('keydown', (e) => {
    if (!ring || typing(e)) return;
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeRing(); }
  }, true);
  document.addEventListener('fullscreenchange', () => { closeRing(); if (host) ensure(); });
})();
