// ==UserScript==
// @name         방해 요소 클리너 (Annoyance Cleaner)
// @namespace    https://github.com/veryJune/veryjune.github.io
// @version      1.0.0
// @description  Alt+X 한 번으로 쿠키 동의 팝업 거절, 뉴스레터·로그인 유도 모달, 앱 설치 배너, 화면 가리는 오버레이 제거 + 잠긴 스크롤 해제. 고른 사이트만 자동 실행. 평소엔 아무것도 감시하지 않아 가벼움
// @author       veryJune
// @match        *://*/*
// @exclude      *://docs.google.com/*
// @exclude      *://mail.google.com/*
// @exclude      *://*.figma.com/*
// @exclude      *://*.canva.com/*
// @run-at       document-idle
// @noframes
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_registerMenuCommand
// @updateURL    https://raw.githubusercontent.com/veryJune/veryjune.github.io/main/userscripts/annoyance-cleaner.user.js
// @downloadURL  https://raw.githubusercontent.com/veryJune/veryjune.github.io/main/userscripts/annoyance-cleaner.user.js
// ==/UserScript==

(() => {
  'use strict';

  const HOST = location.hostname.replace(/^www\./, '');
  const autoHosts = GM_getValue('autoHosts', []);
  const isAuto = autoHosts.includes(HOST);

  GM_registerMenuCommand('🧹 지금 걷어내기 (Alt+X)', () => clean(true));
  GM_registerMenuCommand(`${isAuto ? '✅' : '⬜'} 이 사이트는 자동으로 (${HOST})`, () => {
    GM_setValue('autoHosts', isAuto ? autoHosts.filter((x) => x !== HOST) : [...autoHosts, HOST]);
    location.reload();
  });
  GM_registerMenuCommand('↩️ 되돌리기 (새로고침)', () => location.reload());

  /* ───────── 판별 사전 ───────── */
  const REJECT_RE = /^(모두\s*거부|전체\s*거부|거부|거절|동의\s*안\s*함|필수\s*(쿠키)?만(\s*허용)?|reject\s*all|reject|decline(\s*all)?|deny|only\s*(necessary|essential)|necessary\s*only|refuse)/i;
  const CLOSE_RE = /^(닫기|오늘\s*하루\s*(보지|열지)\s*않기|다음에|괜찮아요|나중에|no\s*thanks|not\s*now|maybe\s*later|close|dismiss|×|✕|x)$/i;
  const CONSENT_RE = /(쿠키|cookie|consent|gdpr|개인정보\s*수집.*동의|privacy\s*preferences)/i;
  const APP_RE = /(앱으로\s*(보기|열기|이동)|앱\s*(설치|다운|받기)|앱에서\s*(보기|열기|더)|open\s*in\s*(the\s*)?app|get\s*the\s*app|download\s*(our|the)\s*app|use\s*the\s*app)/i;
  const NEWS_RE = /(뉴스레터|구독|newsletter|subscribe|sign\s*up|가입하고|회원가입|로그인하고|무료\s*체험|혜택\s*받기|이메일을\s*입력)/i;
  const WALL_RE = /(광고\s*차단|ad\s*block|로그인|log\s*in|sign\s*in|계속\s*읽|continue\s*reading|구독|subscribe|회원)/i;

  const vis = (el) => {
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden' || +cs.opacity === 0) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  };
  const isFloating = (el) => /^(fixed|sticky)$/.test(getComputedStyle(el).position);
  const area = (el) => { const r = el.getBoundingClientRect(); return (Math.min(r.right, innerWidth) - Math.max(r.left, 0)) * (Math.min(r.bottom, innerHeight) - Math.max(r.top, 0)); };
  const hide = (el, why, log) => {
    if (!el || el.dataset.acHidden) return;
    el.dataset.acHidden = why;
    el.style.setProperty('display', 'none', 'important');
    log.push(why);
  };
  const label = (b) => (b.innerText || b.value || b.getAttribute('aria-label') || '').trim().replace(/\s+/g, ' ');
  // 플로팅 요소의 바깥쪽 껍데기까지 올라감 (배경 막 + 내용 상자를 한 번에 숨기려고)
  const outerFloating = (el) => { let top = el; for (let e = el.parentElement; e && e !== document.body; e = e.parentElement) if (isFloating(e)) top = e; return top; };

  /* ───────── 본체 ───────── */
  function clean(manual) {
    const log = [];
    const floats = [...document.querySelectorAll('body *')].filter((el) => isFloating(el) && vis(el) && !el.closest('[data-pai],[data-vrt],[data-ac-hidden]'));
    const vw = innerWidth * innerHeight;

    // 1) 쿠키 동의: "거부" 계열 버튼을 눌러서 닫음 (숨기기만 하면 다음 페이지에서 또 뜸)
    const consentBoxes = new Set([
      ...document.querySelectorAll('[id*="cookie" i],[class*="cookie" i],[id*="consent" i],[class*="consent" i],[id*="gdpr" i],[class*="cmp" i],[aria-label*="cookie" i]'),
      ...floats.filter((el) => el.textContent.length < 3000 && CONSENT_RE.test(el.textContent)),
    ].filter((el) => vis(el)));
    for (const box of consentBoxes) {
      const btns = [...box.querySelectorAll('button,a,[role="button"],input[type="button"],input[type="submit"]')].filter(vis);
      const rej = btns.find((b) => REJECT_RE.test(label(b)));
      if (rej) { rej.click(); log.push('쿠키 동의 거절'); continue; }
      const top = outerFloating(box);
      if (isFloating(top)) hide(top, '쿠키 배너', log);
    }

    for (const el of floats) {
      if (el.dataset.acHidden || !vis(el)) continue;
      const text = el.textContent.replace(/\s+/g, ' ').trim();
      if (text.length > 2500) continue; // 본문 컨테이너는 건드리지 않음
      const a = area(el);

      // 2) 앱 설치 유도 배너
      if (text.length < 300 && APP_RE.test(text)) { hide(outerFloating(el), '앱 설치 배너', log); continue; }

      // 3) 뉴스레터·가입 유도 모달 (이메일 칸 + 구독류 문구)
      if (el.querySelector('input[type="email"], input[name*="email" i]') && NEWS_RE.test(text) && a > vw * 0.08) { hide(outerFloating(el), '구독 모달', log); continue; }

      // 4) 화면을 크게 덮는 막(오버레이·벽): 35% 이상 덮고 앞쪽에 떠 있으며 짧은 내용
      const z = parseInt(getComputedStyle(el).zIndex, 10) || 0;
      if (a > vw * 0.35 && z >= 10 && !el.querySelector('video') && (scrollLocked() || WALL_RE.test(text) || text.length < 40)) {
        // 닫기 버튼이 있으면 먼저 눌러 봄
        const close = [...el.querySelectorAll('button,a,[role="button"]')].filter(vis).find((b) => CLOSE_RE.test(label(b)) || /close|닫기/i.test(b.getAttribute('aria-label') || ''));
        if (close && manual !== 'quiet') close.click();
        hide(outerFloating(el), '오버레이', log);
      }
    }

    // 5) 스크롤 잠금 해제 + 본문 흐림 해제
    if (scrollLocked()) { unlock(); log.push('스크롤 잠금 해제'); }
    document.querySelectorAll('body > *').forEach((el) => {
      if (/blur\(/.test(getComputedStyle(el).filter)) { el.style.setProperty('filter', 'none', 'important'); log.push('흐림 해제'); }
    });

    if (manual === true) toast(log.length ? `🧹 ${summary(log)}` : '걷어낼 방해 요소를 찾지 못했습니다');
    return log;
  }

  function scrollLocked() {
    const he = getComputedStyle(document.documentElement), bo = getComputedStyle(document.body);
    return he.overflowY === 'hidden' || bo.overflowY === 'hidden' || bo.position === 'fixed';
  }

  function unlock() {
    const html = document.documentElement, body = document.body;
    const fixedTop = getComputedStyle(body).position === 'fixed' ? -parseInt(body.style.top || '0', 10) : null;
    [html, body].forEach((el) => {
      el.style.setProperty('overflow', 'auto', 'important');
      el.style.setProperty('overflow-y', 'auto', 'important');
      el.classList.remove('modal-open', 'no-scroll', 'noscroll', 'overflow-hidden', 'scroll-lock', 'is-locked', 'fixed');
    });
    if (fixedTop != null) {
      body.style.setProperty('position', 'static', 'important');
      body.style.setProperty('top', 'auto', 'important');
      window.scrollTo(0, fixedTop);
    }
  }

  function summary(log) {
    const c = {}; log.forEach((x) => { c[x] = (c[x] || 0) + 1; });
    return Object.entries(c).map(([k, n]) => (n > 1 ? `${k} ${n}` : k)).join(' · ');
  }

  function toast(msg) {
    document.getElementById('ac-toast')?.remove();
    const t = document.createElement('div');
    t.id = 'ac-toast'; t.textContent = msg;
    Object.assign(t.style, {
      position: 'fixed', left: '50%', bottom: '28px', transform: 'translateX(-50%)', zIndex: 2147483647,
      padding: '10px 16px', borderRadius: '999px', background: '#1d1d1f', color: '#fff',
      font: '500 13px -apple-system,"Pretendard","Malgun Gothic",sans-serif', boxShadow: '0 8px 24px rgba(0,0,0,.3)', pointerEvents: 'none',
    });
    document.body.append(t); setTimeout(() => t.remove(), 2600);
  }

  /* ───────── 실행 ───────── */
  window.addEventListener('keydown', (e) => {
    if (e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && e.code === 'KeyX') { e.preventDefault(); clean(true); }
  }, true);

  // 자동 사이트: 감시(Observer) 없이 늦게 뜨는 팝업 대비로 딱 네 번만 확인하고 끝
  if (isAuto) [300, 1500, 4000, 8000].forEach((ms) => setTimeout(() => clean('quiet'), ms));
})();
