// ==UserScript==
// @name         네이버 블로그 리더 (Naver Blog Clean Reader)
// @namespace    https://github.com/veryJune/veryjune.github.io
// @version      1.1.0
// @description  네이버 블로그 iframe 벗기기 + 본문만 보기 리더 모드 + 우클릭·드래그·복사 제한 해제
// @author       veryJune
// @match        https://blog.naver.com/*
// @match        https://m.blog.naver.com/*
// @run-at       document-start
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_setClipboard
// @grant        GM_download
// @grant        GM_registerMenuCommand
// @updateURL    https://raw.githubusercontent.com/veryJune/veryjune.github.io/main/userscripts/naver-blog-reader.user.js
// @downloadURL  https://raw.githubusercontent.com/veryJune/veryjune.github.io/main/userscripts/naver-blog-reader.user.js
// ==/UserScript==

(() => {
  'use strict';

  /* ───────── 설정 (Tampermonkey 메뉴에서 토글, 브라우저에 저장) ───────── */
  const CFG = {
    autoUnwrap: GM_getValue('autoUnwrap', true),   // blog.naver.com/ID/글번호 → iframe 없는 단독 페이지로 이동
    autoReader: GM_getValue('autoReader', true),   // 글을 열면 리더 모드 자동 실행
    unblockCopy: GM_getValue('unblockCopy', true), // 우클릭·드래그·복사 방지 해제
  };

  const SEL = {
    content: ['.se-main-container', '.se_component_wrap.sect_dsc', '#postViewArea', '.post_ct', '.se_component_wrap'],
    title: ['.se-title-text', '.se_title .se_textarea', '.se-documentTitle .se-text-paragraph', '.pcol1', '.htitle', '.tit_h3'],
    date: ['.se_publishDate', '.blog_date', '.se-date', '.date'],
    author: ['.blog_author .nick', '.writer .nick', '.nick', '.blog_name'],
    noise: ['script', 'style', 'iframe[src*="ad"]', '.ssp-adcontent', '.ssp_ad_area', '.revenue_unit_wrap', '.se-oglink-ad', '.btn_like', '.post_btn'],
  };

  const isTop = window.top === window.self;
  const $ = (list, root = document) => {
    for (const s of list) { const el = root.querySelector(s); if (el) return el; }
    return null;
  };

  /* ───────── 1. iframe 벗기기 ───────── */
  function postViewUrl() {
    if (location.hostname !== 'blog.naver.com') return null;
    const path = location.pathname;
    if (/^\/PostView\.naver/i.test(path)) return null;
    let blogId, logNo;
    const m = path.match(/^\/([A-Za-z0-9_-]+)\/(\d{5,})\/?$/);              // /ID/223xxxxxxxxx
    if (m) { blogId = m[1]; logNo = m[2]; }
    else {
      const id = path.match(/^\/([A-Za-z0-9_-]+)\/?$/);                     // /ID?logNo=...
      const q = new URLSearchParams(location.search);
      if (id && q.get('logNo')) { blogId = id[1]; logNo = q.get('logNo'); }
    }
    if (!blogId || /\.naver$/i.test(blogId)) return null;
    return `https://blog.naver.com/PostView.naver?blogId=${encodeURIComponent(blogId)}&logNo=${encodeURIComponent(logNo)}`;
  }

  if (isTop && CFG.autoUnwrap) {
    const url = postViewUrl();
    if (url) { location.replace(url); return; }
  }

  /* ───────── 2. 복사·우클릭·드래그 제한 해제 ───────── */
  // 캡처 단계 최상단(window)에서 이벤트 전파만 끊어 사이트 차단 스크립트가 못 받게 함.
  // 기본 동작(preventDefault)은 건드리지 않으므로 브라우저 고유 기능은 그대로 동작.
  if (CFG.unblockCopy) {
    const stop = (e) => e.stopImmediatePropagation();
    ['contextmenu', 'selectstart', 'dragstart', 'copy', 'cut'].forEach((t) =>
      window.addEventListener(t, stop, true));
    window.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && ['KeyC', 'KeyA', 'KeyX'].includes(e.code)) e.stopImmediatePropagation();
    }, true);
    addStyle('nbr-unblock', `html,body,body *{-webkit-user-select:text!important;user-select:text!important}`);
  }

  /* ───────── 3. 리더 모드 ───────── */
  const CSS = `
  #nbr-root{
    --nbr-bg:#f7f6f3; --nbr-paper:#ffffff; --nbr-fg:#1d1d1f; --nbr-sub:#6e6e73; --nbr-line:rgba(0,0,0,.08);
    --nbr-accent:#03c75a; --nbr-shadow:0 1px 2px rgba(0,0,0,.04),0 12px 40px rgba(0,0,0,.06);
    --nbr-font:"Pretendard Variable",Pretendard,-apple-system,"Apple SD Gothic Neo","Malgun Gothic",sans-serif;
    position:fixed; inset:0; z-index:2147483646; overflow-y:auto; background:var(--nbr-bg);
    color:var(--nbr-fg); font-family:var(--nbr-font); -webkit-font-smoothing:antialiased;
    animation:nbr-in .28s cubic-bezier(.2,.7,.2,1);
  }
  @media (prefers-color-scheme:dark){
    #nbr-root{ --nbr-bg:#111113; --nbr-paper:#1a1a1d; --nbr-fg:#e8e8ea; --nbr-sub:#9a9aa1; --nbr-line:rgba(255,255,255,.08);
      --nbr-shadow:0 1px 2px rgba(0,0,0,.3),0 12px 40px rgba(0,0,0,.35); }
    #nbr-root .nbr-content *{ color:var(--nbr-fg)!important; background-color:transparent!important; }
  }
  @keyframes nbr-in{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}
  #nbr-root .nbr-bar{ position:sticky; top:0; z-index:2; display:flex; align-items:center; gap:8px; flex-wrap:wrap;
    padding:10px 16px; background:color-mix(in srgb,var(--nbr-bg) 82%,transparent);
    backdrop-filter:saturate(1.4) blur(14px); -webkit-backdrop-filter:saturate(1.4) blur(14px);
    border-bottom:1px solid var(--nbr-line); font-size:13px; }
  #nbr-root .nbr-stat{ color:var(--nbr-sub); margin-right:auto; letter-spacing:-.01em; }
  #nbr-root .nbr-stat b{ color:var(--nbr-accent); font-weight:600; }
  #nbr-root .nbr-btn{ all:unset; cursor:pointer; padding:6px 12px; border-radius:999px; font-size:12.5px; font-weight:500;
    border:1px solid var(--nbr-line); background:var(--nbr-paper); color:var(--nbr-fg); transition:transform .12s, border-color .12s; }
  #nbr-root .nbr-btn:hover{ border-color:var(--nbr-accent); transform:translateY(-1px); }
  #nbr-root .nbr-article{ max-width:740px; margin:28px auto 96px; padding:44px clamp(20px,5vw,56px) 56px;
    background:var(--nbr-paper); border-radius:18px; box-shadow:var(--nbr-shadow); box-sizing:border-box; }
  #nbr-root h1.nbr-title{ font:700 clamp(24px,3.4vw,32px)/1.35 var(--nbr-font); letter-spacing:-.025em; margin:0 0 12px; color:var(--nbr-fg); }
  #nbr-root .nbr-meta{ color:var(--nbr-sub); font-size:13.5px; padding-bottom:22px; margin-bottom:28px; border-bottom:1px solid var(--nbr-line); }
  #nbr-root .nbr-content, #nbr-root .nbr-content *{ font-family:var(--nbr-font)!important; max-width:100%!important; box-sizing:border-box; }
  #nbr-root .nbr-content{ font-size:17px; line-height:1.85; word-break:keep-all; overflow-wrap:anywhere; }
  #nbr-root .nbr-content .se-text-paragraph, #nbr-root .nbr-content p{ line-height:1.85!important; }
  #nbr-root .nbr-shell{ width:auto!important; float:none!important; margin:0!important; padding:0!important; border:0!important; }
  #nbr-root .nbr-content .se-component-content, #nbr-root .nbr-content .se-section{ width:auto!important; }
  #nbr-root .nbr-content img{ height:auto!important; border-radius:10px; display:inline-block; }
  #nbr-root .nbr-content a{ color:var(--nbr-accent)!important; }
  #nbr-root .nbr-video-note{ display:block; padding:14px 16px; margin:12px 0; border-radius:10px; border:1px dashed var(--nbr-line);
    color:var(--nbr-sub)!important; font-size:14px; }
  #nbr-fab{ all:unset; position:fixed; right:20px; bottom:20px; z-index:2147483645; cursor:pointer;
    padding:10px 16px; border-radius:999px; background:#1d1d1f; color:#fff; font:600 13px/1 -apple-system,"Malgun Gothic",sans-serif;
    box-shadow:0 6px 24px rgba(0,0,0,.25); opacity:.85; transition:opacity .15s, transform .15s; }
  #nbr-fab:hover{ opacity:1; transform:translateY(-2px); }
  #nbr-toast{ position:fixed; left:50%; bottom:32px; transform:translateX(-50%); z-index:2147483647; padding:10px 18px;
    border-radius:999px; background:#1d1d1f; color:#fff; font:500 13px/1.2 -apple-system,"Malgun Gothic",sans-serif;
    box-shadow:0 6px 24px rgba(0,0,0,.25); animation:nbr-in .2s ease; }
  `;

  let srcEl = null, root = null, fab = null;

  function addStyle(id, css) {
    const parent = document.head || document.documentElement;
    if (!parent) { // document-start 시점엔 <html>도 아직 없을 수 있음 → 생기면 삽입
      const obs = new MutationObserver(() => { if (document.documentElement) { obs.disconnect(); addStyle(id, css); } });
      obs.observe(document, { childList: true });
      return;
    }
    if (document.getElementById(id)) return;
    const s = document.createElement('style');
    s.id = id; s.textContent = css;
    parent.appendChild(s);
  }

  function addFont() {
    if (document.getElementById('nbr-font')) return;
    const l = document.createElement('link');
    l.id = 'nbr-font'; l.rel = 'stylesheet';
    l.href = 'https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css';
    document.head.appendChild(l); // 차단돼도 시스템 폰트로 대체됨
  }

  function toast(msg) {
    document.getElementById('nbr-toast')?.remove();
    const t = document.createElement('div');
    t.id = 'nbr-toast'; t.textContent = msg;
    document.body.appendChild(t);
    setTimeout(() => t.remove(), 1600);
  }

  // 네이버 CSS가 조상 클래스(.se-viewer 등)에 묶여 있어, 조상 클래스 껍데기를 재현해 레이아웃을 유지
  function wrapWithAncestorShells(node, from) {
    let wrapped = node, cur = from.parentElement, depth = 0;
    while (cur && cur !== document.body && depth < 4) {
      if (cur.className && typeof cur.className === 'string') {
        const shell = document.createElement('div');
        shell.className = `${cur.className} nbr-shell`;
        shell.appendChild(wrapped);
        wrapped = shell;
      }
      cur = cur.parentElement; depth++;
    }
    return wrapped;
  }

  function cleanClone(src) {
    const c = src.cloneNode(true);
    c.querySelectorAll(SEL.noise.join(',')).forEach((n) => n.remove());
    c.querySelectorAll('[id]').forEach((n) => n.removeAttribute('id'));
    c.querySelectorAll('img').forEach((img) => {
      const real = img.getAttribute('data-lazy-src') || img.getAttribute('data-src') || img.src;
      if (real) img.src = real;
      img.removeAttribute('data-lazy-src');
      img.classList.remove('egjs-visible');
      img.loading = 'lazy';
    });
    c.querySelectorAll('.se-video, .se-module-video, ._video_player').forEach((v) => {
      const note = document.createElement('span');
      note.className = 'nbr-video-note';
      note.textContent = '🎬 영상은 원문에서 재생됩니다 (Esc 또는 Alt+R로 원문 보기)';
      v.replaceWith(note);
    });
    c.querySelectorAll('a[href]').forEach((a) => { a.target = '_blank'; a.rel = 'noopener'; });
    return c;
  }

  function imageUrls(node) {
    const set = new Set();
    node.querySelectorAll('img').forEach((img) => {
      if (/pstatic\.net|naver\.net/.test(img.src) && !/sticker|emoticon/i.test(img.src)) set.add(img.src);
    });
    return [...set];
  }

  function build() {
    addStyle('nbr-style', CSS);
    addFont();
    const title = $(SEL.title)?.innerText.trim() || document.title.replace(/ : 네이버 블로그$/, '');
    const date = $(SEL.date)?.innerText.trim() || '';
    const author = $(SEL.author)?.innerText.trim() || new URLSearchParams(location.search).get('blogId') || '';
    const content = cleanClone(srcEl);

    root = document.createElement('div');
    root.id = 'nbr-root';
    root.innerHTML = `
      <div class="nbr-bar">
        <span class="nbr-stat"></span>
        <button class="nbr-btn" data-act="text">텍스트 복사</button>
        <button class="nbr-btn" data-act="imgs">이미지 링크 복사</button>
        <button class="nbr-btn" data-act="save">이미지 전체 저장</button>
        <button class="nbr-btn" data-act="close">원문 보기 · Esc</button>
      </div>
      <article class="nbr-article">
        <h1 class="nbr-title"></h1>
        <div class="nbr-meta"></div>
        <div class="nbr-content"></div>
      </article>`;
    root.querySelector('.nbr-title').textContent = title;
    root.querySelector('.nbr-meta').textContent = [author, date].filter(Boolean).join(' · ');
    root.querySelector('.nbr-content').appendChild(wrapWithAncestorShells(content, srcEl));

    const chars = content.innerText.replace(/\s/g, '').length;
    const imgs = imageUrls(content);
    root.querySelector('.nbr-stat').innerHTML =
      `<b>${Math.max(1, Math.round(chars / 500))}분</b> · ${chars.toLocaleString()}자 · 이미지 ${imgs.length}장`;

    root.addEventListener('click', (e) => {
      const act = e.target.closest('[data-act]')?.dataset.act;
      if (act === 'text') {
        const body = [...content.querySelectorAll('.se-text-paragraph, p, h2, h3, li, blockquote')]
          .filter((n) => !n.parentElement.closest('.se-text-paragraph, p, li, blockquote'))
          .map((n) => n.innerText.trim()).filter(Boolean).join('\n\n') || content.innerText.trim();
        GM_setClipboard(`${title}\n\n${body}\n\n출처: ${location.href}`, 'text');
        toast('본문 텍스트를 복사했습니다');
      }
      if (act === 'imgs') { GM_setClipboard(imgs.join('\n'), 'text'); toast(`이미지 링크 ${imgs.length}개를 복사했습니다`); }
      if (act === 'save') {
        const q = new URLSearchParams(location.search);
        const base = `${q.get('blogId') || 'naverblog'}_${q.get('logNo') || Date.now()}`;
        imgs.forEach((url, i) => setTimeout(() => GM_download({
          url, name: `${base}_${String(i + 1).padStart(2, '0')}.${(url.split('?')[0].match(/\.(\w{3,4})$/) || [, 'jpg'])[1]}`,
          onerror: () => window.open(url, '_blank'),
        }), i * 250));
        toast(`이미지 ${imgs.length}장 저장을 시작합니다`);
      }
      if (act === 'close') close();
    });
  }

  function open() {
    if (!srcEl) return;
    if (!root) build();
    document.body.appendChild(root);
    root.scrollTop = 0;
    document.documentElement.style.overflow = 'hidden';
    fab?.remove();
  }

  function close() {
    root?.remove();
    document.documentElement.style.overflow = '';
    showFab();
  }

  const isOpen = () => !!root?.isConnected;

  function showFab() {
    if (!srcEl) return;
    addStyle('nbr-style', CSS);
    if (!fab) {
      fab = document.createElement('button');
      fab.id = 'nbr-fab';
      fab.textContent = '📖 본문만 보기';
      fab.title = 'Alt+R';
      fab.addEventListener('click', open);
    }
    document.body.appendChild(fab);
  }

  // 단축키: Alt+R 토글 / Esc 닫기 (e.code 기준이라 맥 Option 키에서도 동작)
  window.addEventListener('keydown', (e) => {
    if (e.altKey && e.code === 'KeyR') { e.preventDefault(); isOpen() ? close() : open(); }
    else if (e.key === 'Escape' && isOpen()) close();
  });

  function waitFor(list, timeout = 8000) {
    return new Promise((resolve) => {
      const found = $(list);
      if (found) return resolve(found);
      const obs = new MutationObserver(() => { const el = $(list); if (el) { obs.disconnect(); resolve(el); } });
      obs.observe(document.documentElement, { childList: true, subtree: true });
      setTimeout(() => { obs.disconnect(); resolve($(list)); }, timeout);
    });
  }

  async function init() {
    srcEl = await waitFor(SEL.content);
    if (!srcEl) return;
    CFG.autoReader ? open() : showFab();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
  else init();

  /* ───────── 4. Tampermonkey 메뉴 ───────── */
  const toggle = (key, label) => GM_registerMenuCommand(`${CFG[key] ? '✅' : '⬜'} ${label}`, () => {
    GM_setValue(key, !CFG[key]); location.reload();
  });
  GM_registerMenuCommand('📖 리더 열기/닫기 (Alt+R)', () => (isOpen() ? close() : open()));
  toggle('autoReader', '글 열면 리더 자동 실행');
  toggle('autoUnwrap', 'iframe 자동 벗기기');
  toggle('unblockCopy', '복사·우클릭 제한 해제');
})();
