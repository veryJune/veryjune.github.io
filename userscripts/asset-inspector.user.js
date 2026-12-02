// ==UserScript==
// @name         페이지 에셋 인스펙터 (미디어 다운로드 + 폰트·컬러 스포이드)
// @namespace    https://github.com/veryJune/veryjune.github.io
// @version      1.8.0
// @description  어떤 페이지든 이미지·배경·영상·SVG·스트림을 한 패널에 모아 원본 화질로 일괄 저장, Alt 호버 원본 미리보기·Alt+클릭 라이트박스(휠 줌·더블클릭 100%·←→ 넘기기), 우클릭 해제, 스포이드·페이지 팔레트·CSS 변수, 폰트 검사·사용 폰트 목록. 오른쪽 위 플로팅 아이콘 또는 Alt+I
// @author       veryJune
// @match        *://*/*
// @exclude      *://docs.google.com/*
// @exclude      *://mail.google.com/*
// @exclude      *://*.figma.com/*
// @exclude      *://*.canva.com/*
// @run-at       document-start
// @noframes
// @grant        GM_download
// @grant        GM_xmlhttpRequest
// @grant        GM_setClipboard
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_registerMenuCommand
// @connect      *
// @updateURL    https://raw.githubusercontent.com/veryJune/veryjune.github.io/main/userscripts/asset-inspector.user.js
// @downloadURL  https://raw.githubusercontent.com/veryJune/veryjune.github.io/main/userscripts/asset-inspector.user.js
// ==/UserScript==

(() => {
  'use strict';

  const HOST = location.hostname.replace(/^www\./, '');
  const unblockHosts = GM_getValue('unblockHosts', []);
  const unblockOn = unblockHosts.includes(HOST);
  const fabHidden = GM_getValue('fabHiddenHosts', []);
  const fabOn = GM_getValue('fabOn', true) && !fabHidden.includes(HOST);

  const HELP = `페이지 에셋 인스펙터

오른쪽 위 아이콘   패널 열기 (위아래로 끌어서 위치 이동)
Alt+I        패널 열기/닫기 (미디어 · 컬러 · 폰트)
Alt 누른 채 이미지 위   최대 해상도 전체 화면 미리보기 (Alt 떼면 닫힘)
Alt+클릭     라이트박스 (투명 막·배경 이미지까지)
             휠: 커서 지점 확대·축소 · 드래그: 이동 · 더블클릭: 화면 맞춤 ↔ 100%
             ← → 또는 화면 좌우 가장자리 클릭: 이전·다음 (본문 이미지끼리)
             C 또는 CC 버튼: 자막(이미지 제목·설명·출처) 켜기/끄기
             툴바는 화면 아래쪽에 마우스를 가져가면 나타남
             하단 썸네일 줄: 클릭으로 바로 이동, 휠로 가로 스크롤 (툴바 버튼으로 켜고 끄기)
             F 맞춤 · 1 100% · R 회전 · H 반전 · Esc/바깥 클릭 닫기
             유튜브 썸네일(재생 미리보기 중이어도)은 최고화질 썸네일로
Alt+K        스포이드 (화면 어디서나 색 추출)
Alt+T        글꼴 검사 모드 (클릭=CSS 복사, Esc=종료)
Alt+G        이 페이지 이미지로 레퍼런스 보드 (라이트박스에서는 G)
             보드: 비율·최소 크기 필터, 타일 크기(Ctrl+휠, +/-), 끌어서 순서 변경,
             Ctrl+클릭/Shift+클릭 선택 · Delete 빼기 · Ctrl+Z 되돌리기
             P 발표 모드(사진 클릭 = 그 자리에서 크게, ← → 보드 순서) · 보드 저장(폴더 선택 / ZIP)

맥은 Alt 대신 Option.`;

  GM_registerMenuCommand('🧰 패널 열기 (Alt+I)', () => togglePanel());
  GM_registerMenuCommand(`${fabOn ? '✅' : '⬜'} 플로팅 아이콘 — 이 사이트 (${HOST})`, () => {
    const list = GM_getValue('fabHiddenHosts', []);
    GM_setValue('fabHiddenHosts', list.includes(HOST) ? list.filter((x) => x !== HOST) : [...list, HOST]);
    if (!GM_getValue('fabOn', true)) GM_setValue('fabOn', true);
    location.reload();
  });
  GM_registerMenuCommand(`${GM_getValue('fabOn', true) ? '✅' : '⬜'} 플로팅 아이콘 — 모든 사이트`, () => { GM_setValue('fabOn', !GM_getValue('fabOn', true)); location.reload(); });
  GM_registerMenuCommand(`${unblockOn ? '✅' : '⬜'} 이 사이트 우클릭·복사 제한 해제 (${HOST})`, () => {
    GM_setValue('unblockHosts', unblockOn ? unblockHosts.filter((h) => h !== HOST) : [...unblockHosts, HOST]);
    location.reload();
  });
  GM_registerMenuCommand('⌨️ 사용법 보기', () => alert(HELP));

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
    [/^(https:\/\/thumbnail\d*\.coupangcdn\.com\/thumbnails\/remote\/)\d+x\d+ex\/(.+)$/, (m) => `${m[1]}1000x1000ex/${m[2]}`],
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


  function describe(el) {
    const cs = getComputedStyle(el);
    const col = rgbToHex(cs.color);
    const lh = cs.lineHeight === 'normal' ? 'normal' : `${(parseFloat(cs.lineHeight) / parseFloat(cs.fontSize)).toFixed(2)} (${cs.lineHeight})`;
    const ls = cs.letterSpacing === 'normal' ? '0' : `${(parseFloat(cs.letterSpacing) / parseFloat(cs.fontSize)).toFixed(3)}em`;
    return { cs, col, lh, ls, font: rendered(cs.fontFamily) };
  }

  /* ───────── 아이콘 ───────── */
  const ICON = {
    layers: 'M12 3l9 5-9 5-9-5zM3 13l9 5 9-5M3 17.5l9 5 9-5',
    refresh: 'M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7',
    scroll: 'M12 4v14M6 12l6 6 6-6M5 21h14',
    close: 'M6 6l12 12M18 6L6 18',
    help: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM9.5 9a2.6 2.6 0 1 1 3.6 2.4c-.7.3-1.1.8-1.1 1.6v.5M12 17h.01',
    download: 'M12 4v11M7 10l5 5 5-5M5 20h14',
    open: 'M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5',
    copy: 'M9 9h10v11H9zM5 15V4h10',
    check: 'M5 12.5l4.5 4.5L19 7.5',
    pipette: 'M14.5 4.5l5 5M17 2l5 5-3 3-5-5zM14 7l-9 9-1 4 4-1 9-9',
    type: 'M4 7V5h16v2M9 19h6M12 5v14',
    image: 'M4 5h16v14H4zM4 15l5-5 5 5M13 13l2-2 5 5M15.5 8.5h.01',
    left: 'M15 5l-7 7 7 7',
    minus: 'M5 12h14',
    strip: 'M3 6h18v12H3zM8 6v12M16 6v12',
    grid: 'M4 4h7v9H4zM13 4h7v5h-7zM13 11h7v9h-7zM4 15h7v5H4z',
    plus: 'M12 5v14M5 12h14',
    right: 'M9 5l7 7-7 7',
    rotate: 'M20 12a8 8 0 1 1-2.3-5.7M20 4v5h-5',
    flip: 'M12 3v18M8 7l-5 5 5 5zM16 7l5 5-5 5z',
    fit: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5',
  };
  const icon = (name, size = 16) => {
    const NS = 'http://www.w3.org/2000/svg';
    const s = document.createElementNS(NS, 'svg');
    s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('width', size); s.setAttribute('height', size);
    const p = document.createElementNS(NS, 'path'); p.setAttribute('d', ICON[name]); s.append(p);
    return s;
  };
  const ib = (name, label, fn, cls = '', title = '') => h('button', { class: cls, title: title || label || '', onclick: (e) => { e.stopPropagation(); fn(e); } }, icon(name), label ? h('span', { text: label }) : null);

  /* ───────── 스타일 ───────── */
  const CSS = `
  :host{all:initial}
  *{box-sizing:border-box}
  svg{fill:none;stroke:currentColor;stroke-width:1.9;stroke-linecap:round;stroke-linejoin:round;flex:none}
  .t{--bg:#ffffff;--bg2:#f5f5f7;--bg3:#ebebef;--fg:#1d1d1f;--sub:#6e6e73;--line:rgba(0,0,0,.08);--acc:#0a84ff;--acc2:rgba(10,132,255,.12);--ok:#30d158;
    font:13px/1.45 -apple-system,BlinkMacSystemFont,"Pretendard","Malgun Gothic",sans-serif;color:var(--fg);-webkit-font-smoothing:antialiased}
  @media (prefers-color-scheme:dark){.t{--bg:#1c1c1e;--bg2:#2a2a2d;--bg3:#343438;--fg:#f2f2f7;--sub:#98989f;--line:rgba(255,255,255,.09);--acc2:rgba(10,132,255,.22)}}
  button{all:unset;cursor:pointer;box-sizing:border-box;display:inline-flex;align-items:center;justify-content:center;gap:6px;height:32px;padding:0 12px;border-radius:9px;
    font:inherit;font-size:12.5px;font-weight:550;color:var(--fg);background:var(--bg2);white-space:nowrap;transition:background .12s,transform .12s}
  button:hover{background:var(--bg3)} button:active{transform:scale(.97)}
  button.pri{background:var(--acc);color:#fff} button.pri:hover{filter:brightness(1.08)}
  button.ghost{background:transparent;color:var(--sub);padding:0 8px} button.ghost:hover{background:var(--bg2);color:var(--fg)}
  button.icon{width:32px;padding:0}

  /* 플로팅 아이콘 */
  .fab{position:fixed;right:14px;z-index:2147483644;width:34px;height:34px;padding:0;border-radius:11px;color:#fff;
    background:rgba(28,28,30,.34);backdrop-filter:blur(10px) saturate(1.4);-webkit-backdrop-filter:blur(10px) saturate(1.4);
    border:1px solid rgba(255,255,255,.22);box-shadow:0 4px 14px rgba(0,0,0,.14);opacity:.5;transition:opacity .18s,background .18s,transform .18s;touch-action:none}
  .fab:hover{opacity:1;background:rgba(28,28,30,.78);transform:scale(1.04)}
  .fab.drag{cursor:grabbing;transition:none}

  /* 패널 */
  .panel{position:fixed;top:0;right:0;z-index:2147483646;width:min(440px,100vw);height:100vh;display:flex;flex-direction:column;
    background:var(--bg);border-left:1px solid var(--line);box-shadow:-24px 0 60px rgba(0,0,0,.16);animation:in .22s cubic-bezier(.2,.7,.2,1)}
  @keyframes in{from{transform:translateX(24px);opacity:0}}
  .hd{display:flex;align-items:center;gap:10px;padding:14px 14px 10px}
  .logo{width:30px;height:30px;border-radius:9px;display:grid;place-items:center;background:var(--fg);color:var(--bg)}
  .ttl{margin-right:auto;line-height:1.2} .ttl b{display:block;font-size:14px;letter-spacing:-.01em} .ttl small{color:var(--sub);font-size:11.5px}
  .seg{display:grid;grid-template-columns:repeat(3,1fr);gap:2px;margin:0 14px 12px;padding:3px;border-radius:11px;background:var(--bg2)}
  .seg button{height:30px;background:transparent;color:var(--sub);border-radius:8px}
  .seg button.on{background:var(--bg);color:var(--fg);box-shadow:0 1px 3px rgba(0,0,0,.12)}
  .seg .n{font-size:11px;padding:0 6px;border-radius:999px;background:var(--bg3);color:var(--sub)}
  .body{flex:1;overflow:auto;padding:0 14px 14px}
  .ft{display:flex;align-items:center;gap:6px;padding:10px 14px;border-top:1px solid var(--line);background:var(--bg)}
  .ft .msg{margin-right:auto;font-size:12px;color:var(--sub)} .ft .msg b{color:var(--fg)}
  .bar{display:flex;align-items:center;gap:6px;margin-bottom:10px}
  .bar .sp{margin-left:auto}
  .mini-seg{display:inline-flex;padding:2px;border-radius:8px;background:var(--bg2)}
  .mini-seg button{height:26px;padding:0 9px;font-size:11.5px;background:transparent;color:var(--sub)}
  .mini-seg button.on{background:var(--bg);color:var(--fg);box-shadow:0 1px 2px rgba(0,0,0,.1)}
  .box{padding:12px;border-radius:12px;background:var(--bg2);margin-bottom:12px}
  .lbl{display:flex;align-items:baseline;gap:8px;margin-bottom:6px;font-size:12px;color:var(--sub)}
  .lbl b{color:var(--fg);font-size:13px} .lbl .r{margin-left:auto}
  input[type=range]{width:100%;accent-color:var(--acc);margin:4px 0 10px}
  .chips{display:flex;flex-wrap:wrap;gap:6px}
  .chip{height:28px;padding:0 10px;border-radius:999px;font-size:12px;background:var(--bg);color:var(--sub);border:1px solid var(--line)}
  .chip.on{background:var(--acc2);color:var(--acc);border-color:transparent}
  .chip i{font-style:normal;opacity:.7}
  .grid{display:grid;gap:8px}
  .card{position:relative;border-radius:12px;overflow:hidden;background:var(--bg2);cursor:pointer;outline:2px solid transparent;outline-offset:-2px;transition:outline-color .12s}
  .card.sel{outline-color:var(--acc)}
  .tw{position:relative;aspect-ratio:1;background:repeating-conic-gradient(rgba(127,127,127,.13) 0 25%,transparent 0 50%) 0 0/14px 14px}
  .tw img{position:absolute;inset:0;width:100%;height:100%;object-fit:contain}
  .tw .ph{position:absolute;inset:0;display:grid;place-items:center;color:var(--sub)}
  .dot{position:absolute;top:7px;left:7px;width:22px;height:22px;border-radius:50%;display:grid;place-items:center;
    background:rgba(0,0,0,.28);border:1.5px solid rgba(255,255,255,.9);color:transparent;transition:background .12s}
  .card.sel .dot{background:var(--acc);border-color:var(--acc);color:#fff}
  .orig{position:absolute;top:8px;right:8px;padding:2px 7px;border-radius:999px;font-size:10.5px;font-weight:650;background:var(--ok);color:#06280f}
  .acts{position:absolute;left:6px;right:6px;bottom:6px;display:flex;gap:4px;justify-content:center;opacity:0;transform:translateY(4px);transition:opacity .15s,transform .15s}
  .card:hover .acts{opacity:1;transform:none}
  .acts button{height:28px;padding:0 9px;font-size:11.5px;background:rgba(20,20,22,.78);color:#fff;backdrop-filter:blur(8px)}
  .acts button:hover{background:rgba(20,20,22,.95)}
  .info{display:flex;justify-content:space-between;gap:6px;padding:7px 9px;font-size:11px;color:var(--sub);font-variant-numeric:tabular-nums}
  .info b{color:var(--fg);font-weight:600}
  .empty{padding:28px 10px;text-align:center;color:var(--sub);font-size:12.5px}
  details{margin-top:14px;border-radius:12px;background:var(--bg2);padding:4px 12px}
  summary{cursor:pointer;padding:8px 0;font-weight:600;font-size:12.5px}
  table{width:100%;border-collapse:collapse;font-size:12px;margin-bottom:8px} td{padding:7px 4px;border-top:1px solid var(--line);vertical-align:top} td:first-child{width:36%;color:var(--sub)}
  code{font:11.5px ui-monospace,Consolas,monospace;background:var(--bg3);padding:1px 5px;border-radius:4px;word-break:break-all}
  h5{margin:16px 0 8px;font-size:12.5px;display:flex;align-items:center;gap:8px} h5 .r{margin-left:auto}
  .hero{display:flex;align-items:center;gap:12px;padding:14px;border-radius:14px;background:var(--bg2);margin-bottom:12px}
  .hero .tx{flex:1;font-size:12px;color:var(--sub);line-height:1.4} .hero .tx b{display:block;color:var(--fg);font-size:13px;margin-bottom:2px}
  .pick{display:flex;gap:12px;padding:12px;border-radius:14px;background:var(--bg2);margin-bottom:10px}
  .pick .big{width:84px;height:84px;border-radius:12px;flex:none;border:1px solid var(--line)}
  .pick .vals{flex:1;display:flex;flex-direction:column;gap:4px;min-width:0}
  .vrow{display:flex;align-items:center;gap:6px;font:12px ui-monospace,Consolas,monospace}
  .vrow span{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .vrow button{height:24px;padding:0 8px;font:11px -apple-system,"Malgun Gothic",sans-serif;background:var(--bg)}
  .ctr{display:flex;gap:6px;margin-top:4px}
  .ctr span{display:inline-flex;align-items:center;gap:5px;padding:3px 8px;border-radius:999px;font-size:11px;background:var(--bg);font-family:-apple-system,"Malgun Gothic",sans-serif}
  .ctr i{font-style:normal;font-weight:700} .ctr .ok i{color:#1f9d4c} .ctr .no i{color:#d70015}
  .hist{display:flex;flex-wrap:wrap;gap:6px}
  .hist button{width:28px;height:28px;padding:0;border-radius:8px;border:1px solid var(--line)}
  .hist button.on{outline:2px solid var(--acc);outline-offset:1px}
  .pal{display:grid;grid-template-columns:repeat(4,1fr);gap:6px}
  .sw{flex-direction:column;height:auto;padding:0;gap:0;overflow:hidden;background:var(--bg);border:1px solid var(--line)}
  .sw i{display:block;width:100%;height:44px}
  .sw span{padding:5px 0;font:10.5px ui-monospace,Consolas,monospace}
  .vars{max-height:220px;overflow:auto}
  .var{display:flex;align-items:center;gap:8px;padding:5px 0;border-top:1px solid var(--line);font:11.5px ui-monospace,Consolas,monospace}
  .var i{width:16px;height:16px;border-radius:5px;border:1px solid var(--line);flex:none} .var span{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .font{padding:12px;border-radius:12px;background:var(--bg2);margin-bottom:8px}
  .font .top{display:flex;align-items:center;gap:8px} .font .top b{margin-right:auto;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .font .pct{font-size:11px;color:var(--sub)}
  .font .s{font-size:24px;line-height:1.3;margin:6px 0 4px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
  .font .m{font-size:11.5px;color:var(--sub)}
  .font .top button{height:24px;padding:0 8px;font-size:11px;background:var(--bg)}
  .muted{color:var(--sub);font-size:12px}
  .toast{position:fixed;left:50%;bottom:28px;transform:translateX(-50%);z-index:2147483647;padding:9px 16px;border-radius:999px;background:#1d1d1f;color:#fff;
    font:500 13px -apple-system,"Pretendard","Malgun Gothic",sans-serif;box-shadow:0 8px 24px rgba(0,0,0,.3);pointer-events:none;animation:up .18s}
  @keyframes up{from{opacity:0;transform:translate(-50%,6px)}}
  .vw{position:fixed;inset:0;z-index:2147483646;background:rgba(10,10,12,.9);backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);overflow:hidden;animation:vin .15s ease}
  .vw.pv{pointer-events:none;background:rgba(10,10,12,.84)}
  @keyframes vin{from{opacity:0}}
  .vw img.main{position:absolute;left:0;top:0;transform-origin:50% 50%;max-width:none;max-height:none;user-select:none;-webkit-user-drag:none;box-shadow:0 20px 60px rgba(0,0,0,.45)}
  .vw.lb img.main{cursor:grab} .vw.lb img.main.drag{cursor:grabbing} .vw img.main.pixel{image-rendering:pixelated}
  .vcap{position:absolute;left:50%;bottom:16px;transform:translateX(-50%);padding:7px 14px;border-radius:999px;background:rgba(28,28,30,.86);color:#f2f2f7;font-size:12.5px;white-space:nowrap}
  .vload{position:absolute;top:16px;left:50%;transform:translateX(-50%);padding:6px 12px;border-radius:999px;background:rgba(28,28,30,.82);color:#e5e5ea;font-size:12px}
  .vbar button:disabled{opacity:.35;cursor:default}
  .vw.lb .vbar{opacity:0;transform:translateY(12px);pointer-events:none;transition:opacity .2s,transform .2s}
  .vw.lb.bar-on .vbar{opacity:1;transform:none;pointer-events:auto}
  .vw.lb.has-strip .vbar{bottom:88px}
  .vcapt{position:absolute;left:50%;bottom:22px;transform:translateX(-50%);max-width:min(860px,calc(100% - 220px));display:none;flex-direction:column;align-items:center;gap:2px;
    padding:8px 14px;border-radius:12px;background:rgba(0,0,0,.62);backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);color:#fff;text-align:center;pointer-events:none;transition:bottom .2s}
  .vw.lb.cap-on .vcapt.has{display:flex}
  .vw.lb.has-strip .vcapt{bottom:96px}
  .vw.lb.bar-on .vcapt{bottom:92px} .vw.lb.has-strip.bar-on .vcapt{bottom:162px}
  .vcapt .ct{font-size:15px;line-height:1.5;font-weight:500;word-break:keep-all;overflow-wrap:anywhere;text-shadow:0 1px 2px rgba(0,0,0,.5)}
  .vcapt .cc{font-size:11.5px;color:rgba(255,255,255,.65)} .vcapt .cc:empty,.vcapt .ct:empty{display:none}
  .vbar{position:absolute;left:14px;right:14px;bottom:14px;width:fit-content;margin:0 auto;display:flex;align-items:center;gap:6px;padding:7px;border-radius:18px;max-width:calc(100% - 28px);flex-wrap:wrap;justify-content:center;
    background:rgba(30,30,33,.86);backdrop-filter:blur(18px) saturate(1.4);-webkit-backdrop-filter:blur(18px) saturate(1.4);border:1px solid rgba(255,255,255,.12);
    box-shadow:0 18px 50px rgba(0,0,0,.45);color:#f2f2f7;font-size:13.5px}
  .vbar .grp{display:flex;align-items:center;gap:2px;padding:0 4px;border-left:1px solid rgba(255,255,255,.1)} .vbar .grp:first-child{border-left:0}
  .vbar button{height:38px;padding:0 12px;border-radius:11px;background:transparent;color:#f2f2f7;font-size:13.5px}
  .vbar button.icon{width:38px;padding:0} .vbar button svg{width:19px;height:19px}
  .vbar button:hover{background:rgba(255,255,255,.13)}
  .vbar button.pri{background:#0a84ff;color:#fff;font-weight:600;margin-left:4px} .vbar button.pri:hover{background:#2b95ff}
  .vbar button.zoom{min-width:64px;font-weight:650;font-variant-numeric:tabular-nums;background:rgba(255,255,255,.08)}
  .vbar button.txt{font-weight:650;font-variant-numeric:tabular-nums}
  .vbar .info{display:flex;flex-direction:column;padding:2px 10px 2px 8px;line-height:1.25;min-width:118px}
  .vbar .info .l1{display:flex;align-items:center;gap:7px} .vbar .info b{font-size:14.5px;font-weight:700;font-variant-numeric:tabular-nums;color:#fff}
  .vbar .info .l2{display:flex;gap:8px;margin-top:2px;font-size:11.5px;color:#a1a1aa;font-variant-numeric:tabular-nums}
  .vbar .badge{padding:1px 7px;border-radius:999px;font-size:11px;font-weight:650;background:rgba(255,255,255,.12);color:#d4d4d8}
  .vbar .badge:empty{display:none} .vbar .badge.ok{background:rgba(48,209,88,.2);color:#4ade80}
  .board{position:fixed;inset:0;z-index:2147483646;display:flex;flex-direction:column;background:#111113;color:#e8e8ea;animation:vin .15s ease}
  .bhd{flex:none;display:flex;flex-wrap:wrap;align-items:center;gap:8px 12px;padding:10px 14px;background:rgba(17,17,19,.94);border-bottom:1px solid rgba(255,255,255,.08)}
  .board button{background:rgba(255,255,255,.08);color:#e8e8ea} .board button:hover{background:rgba(255,255,255,.15)}
  .board button.pri{background:#0a84ff;color:#fff} .board button.ghost{background:transparent;color:#a1a1aa} .board button.ghost:hover{color:#fff;background:rgba(255,255,255,.08)}
  .board button:disabled{opacity:.4;cursor:default}
  .btitle{display:flex;flex-direction:column;line-height:1.25;margin-right:6px} .btitle b{font-size:14px} .bcount{font-size:11.5px;color:#a1a1aa;font-variant-numeric:tabular-nums}
  .bgrp{display:flex;align-items:center;gap:6px;color:#a1a1aa} .bgrp b{color:#fff;font-size:12.5px} .blbl,.bval{font-size:11.5px;color:#a1a1aa} .bval{min-width:46px}
  .bseg{display:inline-flex;padding:2px;border-radius:9px;background:rgba(255,255,255,.08)}
  .bseg button{height:26px;padding:0 10px;font-size:12px;background:transparent;color:#a1a1aa} .bseg button.on{background:#3a3a3e;color:#fff}
  .board input[type=range]{width:110px;margin:0;accent-color:#0a84ff}
  .bhd .sp{margin-left:auto}
  .bgrid{flex:1;overflow-y:auto;padding:14px;scrollbar-width:thin;scrollbar-color:rgba(255,255,255,.25) transparent}
  .bin{position:relative}
  .tile{position:absolute;border-radius:10px;overflow:hidden;background:#1c1c1e;cursor:zoom-in;transition:left .22s,top .22s,width .22s,height .22s;user-select:none;touch-action:none}
  .tile img{width:100%;height:100%;object-fit:cover;display:block;pointer-events:none}
  .tile.dragging{transition:none;z-index:5;cursor:grabbing;box-shadow:0 18px 40px rgba(0,0,0,.6);opacity:.92}
  .tile.sel{outline:3px solid #0a84ff;outline-offset:-3px}
  .board .tsel,.board .tx{position:absolute;top:7px;width:26px;height:26px;padding:0;border-radius:50%;background:rgba(0,0,0,.5);color:#fff;opacity:0;transition:opacity .15s}
  .board .tsel{left:7px;color:transparent;border:1.5px solid rgba(255,255,255,.9)} .board .tx{right:7px}
  .tile:hover .tsel,.tile:hover .tx,.tile.sel .tsel{opacity:1}
  .board .tile.sel .tsel{background:#0a84ff;border-color:#0a84ff;color:#fff}
  .tinfo{position:absolute;left:7px;bottom:7px;padding:1px 7px;border-radius:6px;background:rgba(0,0,0,.62);font-size:11px;color:#e8e8ea;opacity:0;transition:opacity .15s;pointer-events:none}
  .tinfo:empty{display:none} .tile:hover .tinfo{opacity:1}
  .board.present{background:#000} .board.present .bhd{display:none} .board.present .bgrid{padding:6px}
  .board.present .tsel,.board.present .tx,.board.present .tinfo{display:none}
  .bhint{position:absolute;left:50%;top:18px;transform:translateX(-50%);padding:7px 14px;border-radius:999px;background:rgba(28,28,30,.88);color:#fff;font-size:12.5px;opacity:0;transition:opacity .3s;pointer-events:none}
  .bhint.show{opacity:1}
  .pview{position:absolute;inset:0;z-index:6;display:none;align-items:center;justify-content:center;background:#000;cursor:pointer}
  .pview.on{display:flex} .pview img{max-width:100%;max-height:100%;object-fit:contain;animation:vin .2s ease}
  .pcount{position:absolute;bottom:14px;left:50%;transform:translateX(-50%);color:rgba(255,255,255,.45);font-size:12px;font-variant-numeric:tabular-nums}
  .board.present.idle,.board.present.idle *{cursor:none!important}
  .bmodal{position:absolute;inset:0;z-index:7;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.55)}
  .bbox{width:min(460px,92vw);display:flex;flex-direction:column;gap:12px;padding:18px;border-radius:16px;background:#1c1c1e;border:1px solid rgba(255,255,255,.1);box-shadow:0 24px 60px rgba(0,0,0,.5)}
  .bbox b{font-size:15px} .bbox label{display:flex;flex-direction:column;gap:6px;font-size:12px;color:#a1a1aa}
  .bbox input{height:38px;padding:0 11px;border-radius:10px;border:1px solid rgba(255,255,255,.14);background:#111113;color:#fff;font:inherit;font-size:13.5px;outline:none}
  .bbox input:focus{border-color:#0a84ff} .bbox p{margin:0;font-size:12px;line-height:1.55;color:#a1a1aa}
  .bmsg{min-height:18px;font-size:12.5px;color:#7cc0ff} .brow{display:flex;gap:8px;justify-content:flex-end}
  .vstrip{position:absolute;left:14px;right:14px;bottom:10px;width:fit-content;max-width:calc(100% - 28px);margin:0 auto;display:none;gap:6px;padding:6px;border-radius:14px;overflow-x:auto;
    background:rgba(30,30,33,.72);backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px);border:1px solid rgba(255,255,255,.1);scrollbar-width:thin;scrollbar-color:rgba(255,255,255,.25) transparent}
  .has-strip .vstrip{display:flex}
  .vstrip .st{flex:none;width:76px;height:54px;padding:0;border-radius:8px;overflow:hidden;opacity:.5;border:2px solid transparent;background:#111;transition:opacity .12s,border-color .12s}
  .vstrip .st img{width:100%;height:100%;object-fit:cover;display:block}
  .vstrip .st:hover{opacity:.9} .vstrip .st.on{opacity:1;border-color:#0a84ff}
  .vbar button.on{background:rgba(10,132,255,.25);color:#7cc0ff}
  .has-strip .vzone{bottom:92px}
  .vzone{position:absolute;top:70px;bottom:24px;width:96px;display:flex;align-items:center;justify-content:center;cursor:pointer}
  .vzone.l{left:0} .vzone.r{right:0}
  .vzone .arrow{width:52px;height:84px;border-radius:16px;display:grid;place-items:center;color:#fff;background:rgba(30,30,33,.5);backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);
    border:1px solid rgba(255,255,255,.1);transition:background .15s,transform .15s}
  .vzone:hover .arrow{background:rgba(30,30,33,.88);transform:scale(1.06)}
  .vx{position:absolute;top:16px;right:16px;width:42px;height:42px;padding:0;border-radius:50%;background:rgba(30,30,33,.75);color:#fff;border:1px solid rgba(255,255,255,.12)}
  .vx:hover{background:rgba(30,30,33,.95)} .vx svg{width:19px;height:19px}
  .hl{position:fixed;z-index:2147483645;pointer-events:none;border:2px solid #0a84ff;background:rgba(10,132,255,.08);border-radius:3px}
  .ftip{position:fixed;z-index:2147483647;pointer-events:none;width:280px;padding:11px 13px;border-radius:12px;background:rgba(22,22,24,.95);color:#f2f2f7;
    font:12px/1.55 -apple-system,"Pretendard","Malgun Gothic",sans-serif;box-shadow:0 12px 32px rgba(0,0,0,.35)}
  .ftip b{font-size:13.5px} .ftip .k{color:#98989f} .ftip i{display:inline-block;width:10px;height:10px;border-radius:3px;vertical-align:-1px;margin-right:4px;border:1px solid rgba(255,255,255,.3)}
  `;

  /* ───────── 루트 ───────── */
  let hostEl = null, root = null, wrap = null, panel = null, fab = null, tab = 'media';
  let media = [], sel = new Set(), cardEls = new Map();
  const filt = { min: GM_getValue('minSize', 0), types: new Set(['img', 'bg', 'video', 'audio', 'svg', 'canvas', 'stream']) };
  let cols = GM_getValue('cols', 2);

  function ensureRoot() {
    if (hostEl) { if (!hostEl.isConnected) document.documentElement.append(hostEl); return; }
    hostEl = h('div', { 'data-pai': '' });
    root = hostEl.attachShadow({ mode: 'open' });
    try { const s = new CSSStyleSheet(); s.replaceSync(CSS); root.adoptedStyleSheets = [s]; } catch (_) { root.append(h('style', { text: CSS })); }
    wrap = h('div', { class: 't' });
    root.append(wrap);
    document.documentElement.append(hostEl);
  }

  function toast(msg) {
    ensureRoot();
    wrap.querySelector('.toast')?.remove();
    const t = h('div', { class: 'toast', text: msg });
    wrap.append(t); setTimeout(() => t.remove(), 1800);
  }

  /* ───────── 플로팅 아이콘 ───────── */
  function showFab() {
    if (!fabOn) return;
    ensureRoot();
    if (!fab) {
      fab = h('button', { class: 'fab', title: '에셋 인스펙터 (Alt+I) · 위아래로 끌어서 이동' }, icon('layers', 17));
      const y0 = GM_getValue('fabY', 96);
      fab.style.top = `${Math.min(y0, innerHeight - 50)}px`;
      let start = null, moved = false;
      fab.addEventListener('pointerdown', (e) => { start = { y: e.clientY, top: fab.offsetTop }; moved = false; fab.setPointerCapture(e.pointerId); });
      fab.addEventListener('pointermove', (e) => {
        if (!start) return;
        const dy = e.clientY - start.y;
        if (Math.abs(dy) > 4) { moved = true; fab.classList.add('drag'); }
        if (moved) fab.style.top = `${Math.max(8, Math.min(innerHeight - 44, start.top + dy))}px`;
      });
      fab.addEventListener('pointerup', () => {
        if (moved) GM_setValue('fabY', fab.offsetTop); else togglePanel(true);
        start = null; fab.classList.remove('drag');
      });
    }
    wrap.append(fab);
  }

  /* ───────── 패널 ───────── */
  function togglePanel(force) {
    ensureRoot();
    const open = force ?? !panel?.isConnected;
    if (!open) { panel?.remove(); showFab(); return; }
    fab?.remove();
    if (!panel) { panel = h('div', { class: 'panel' }); panel.addEventListener('keydown', (e) => e.stopPropagation()); }
    wrap.append(panel);
    if (tab === 'media' && !media.length) media = scanMedia();
    render();
  }

  function render() {
    if (!panel) return;
    const body = h('div', { class: 'body' });
    const ft = h('div', { class: 'ft' });
    const tabBtn = (k, label, n) => h('button', { class: tab === k ? 'on' : '', onclick: () => { tab = k; render(); } }, label, n ? h('span', { class: 'n', text: n }) : null);
    panel.replaceChildren(
      h('div', { class: 'hd' },
        h('div', { class: 'logo' }, icon('layers', 16)),
        h('div', { class: 'ttl' }, h('b', { text: '에셋 인스펙터' }), h('small', { text: HOST })),
        ib('help', '', () => alert(HELP), 'ghost icon', '사용법'),
        ib('close', '', () => togglePanel(false), 'ghost icon', '닫기 (Alt+I)')),
      h('div', { class: 'seg' }, tabBtn('media', '미디어', media.length || null), tabBtn('color', '컬러'), tabBtn('font', '폰트')),
      body);
    if (tab === 'media') { renderMedia(body, ft); panel.append(ft); }
    if (tab === 'color') renderColor(body);
    if (tab === 'font') renderFont(body);
  }

  /* ── 미디어 탭 ── */
  const sizeOf = (it) => Math.max(it.w || 0, it.h || 0, it.boxW || 0, it.boxH || 0);
  const isVisible = (it) => filt.types.has(it.type) && (filt.min === 0 || sizeOf(it) >= filt.min);
  let ftRef = null, countRef = null, minRef = null;

  function renderMedia(body, ft) {
    ftRef = ft;
    const counts = {}; media.forEach((it) => { counts[it.type] = (counts[it.type] || 0) + 1; });

    body.append(h('div', { class: 'bar' },
      ib('refresh', '다시 스캔', () => { media = scanMedia(); sel.clear(); render(); }),
      ib('scroll', '전체 불러오기', autoScroll, '', '페이지 끝까지 스크롤해 지연 로딩 이미지까지 수집'),
      h('span', { class: 'sp' }),
      h('div', { class: 'mini-seg' }, [2, 3].map((n) => h('button', { class: cols === n ? 'on' : '', onclick: () => { cols = n; GM_setValue('cols', n); render(); } }, `${n}열`)))));

    minRef = h('b');
    countRef = h('span', { class: 'r' });
    const range = h('input', { type: 'range', min: 0, max: 2000, step: 50, value: filt.min });
    range.addEventListener('input', () => { filt.min = +range.value; applyFilter(); });
    range.addEventListener('change', () => GM_setValue('minSize', filt.min));
    body.append(h('div', { class: 'box' },
      h('div', { class: 'lbl' }, h('span', { text: '최소 크기' }), minRef, countRef),
      range,
      h('div', { class: 'chips' }, Object.keys(TYPE_LABEL).filter((t) => counts[t]).map((t) =>
        h('button', { class: `chip ${filt.types.has(t) ? 'on' : ''}`, onclick: (e) => { filt.types.has(t) ? filt.types.delete(t) : filt.types.add(t); e.currentTarget.classList.toggle('on'); applyFilter(); } },
          TYPE_LABEL[t], h('i', { text: counts[t] }))))));

    const grid = h('div', { class: 'grid', style: `grid-template-columns:repeat(${cols},1fr)` });
    cardEls = new Map();
    media.slice(0, 500).forEach((it, i) => { const c = card(it, i); cardEls.set(it, c); grid.append(c); });
    body.append(grid);
    if (!media.length) body.append(h('div', { class: 'empty', text: '찾은 미디어가 없습니다. "전체 불러오기"를 눌러보세요.' }));
    body.append(guide());
    applyFilter();
  }

  function applyFilter() {
    let n = 0;
    cardEls.forEach((el, it) => { const v = isVisible(it); el.style.display = v ? '' : 'none'; if (v) n++; });
    if (minRef) minRef.textContent = filt.min ? `${filt.min}px 이상` : '전체';
    if (countRef) countRef.textContent = `${n} / ${media.length}개`;
    renderFooter();
  }

  const visibleItems = () => [...cardEls.keys()].filter(isVisible);

  function renderFooter() {
    if (!ftRef) return;
    const vis = visibleItems();
    const picked = vis.filter((it) => sel.has(it.url));
    const target = picked.length ? picked : vis;
    ftRef.replaceChildren(
      h('span', { class: 'msg' }, picked.length ? h('b', { text: `${picked.length}개 선택` }) : '카드를 눌러 선택 · 선택 없으면 보이는 전체'),
      h('button', { class: 'ghost', onclick: () => { const all = vis.length && vis.every((it) => sel.has(it.url)); vis.forEach((it) => (all ? sel.delete(it.url) : sel.add(it.url))); syncSel(); } },
        vis.length && vis.every((it) => sel.has(it.url)) ? '선택 해제' : '전체 선택'),
      ib('copy', '링크', () => copy(target.map((it) => it.orig || it.url).join('\n'), `링크 ${target.length}개 복사`), '', '선택(또는 보이는 전체) 링크 복사'),
      ib('download', `저장 ${target.filter((it) => it.type !== 'stream').length}`, () => downloadMany(target), 'pri'));
  }

  function syncSel() {
    cardEls.forEach((el, it) => el.classList.toggle('sel', sel.has(it.url)));
    renderFooter();
  }

  function card(it, i) {
    const c = h('div', { class: `card ${sel.has(it.url) ? 'sel' : ''}`, title: '클릭해서 선택' });
    c.addEventListener('click', () => { sel.has(it.url) ? sel.delete(it.url) : sel.add(it.url); syncSel(); });
    const dim = h('b', { text: it.w ? `${it.w}×${it.h}` : it.boxW ? `칸 ${it.boxW}×${it.boxH}` : '—' });
    const tw = h('div', { class: 'tw' });
    if (/^(img|bg|svg|canvas)$/.test(it.type)) {
      const img = h('img', { src: it.url, loading: 'lazy', alt: '' });
      img.addEventListener('load', () => { it.w = img.naturalWidth; it.h = img.naturalHeight; dim.textContent = `${it.w}×${it.h}`; if (filt.min) applyFilter(); });
      tw.append(img);
    } else tw.append(h('div', { class: 'ph' }, icon(it.type === 'stream' ? 'download' : 'image', 28)));
    tw.append(h('div', { class: 'dot' }, icon('check', 13)));
    if (it.orig) tw.append(h('span', { class: 'orig', title: `원본 후보: ${it.orig}`, text: '원본' }));
    tw.append(h('div', { class: 'acts' },
      it.type === 'stream'
        ? ib('copy', '명령 복사', () => copy(streamCmd(it.url), '명령 복사 — 터미널에서 실행'))
        : ib('download', '저장', () => download(it, i).then((ok) => toast(ok ? '저장 시작' : '새 탭으로 열었습니다 (직접 저장)'))),
      /^(img|bg|svg|canvas)$/.test(it.type)
        ? ib('image', '', () => {
          const list = visibleItems().filter((x) => /^(img|bg|svg|canvas)$/.test(x.type));
          togglePanel(false);
          openLightbox(list.map((x) => ({ sources: [x.orig, x.url].filter(Boolean), thumb: x.url, baseW: x.w, boxW: x.w, boxH: x.h })), Math.max(0, list.indexOf(it)));
        }, 'icon', '크게 보기 (라이트박스)')
        : ib('open', '', () => window.open(it.orig || it.url, '_blank'), 'icon', '새 탭에서 열기'),
      ib('copy', '', () => copy(it.orig || it.url), 'icon', '링크 복사')));
    c.append(tw, h('div', { class: 'info' }, dim, h('span', { text: `${it.note || TYPE_LABEL[it.type]} · ${extOf(it).toUpperCase()}` })));
    return c;
  }

  async function autoScroll() {
    toast('끝까지 스크롤하며 불러오는 중…');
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
    media = scanMedia(); sel.clear(); render(); toast(`${media.length}개 찾음`);
  }

  const streamCmd = (u) => (/\.(m3u8|mpd)(\?|$)/i.test(u)
    ? `ffmpeg -headers "Referer: ${location.origin}/" -i "${u}" -c copy "${HOST}_${today()}.mp4"`
    : `yt-dlp "${u}"`);

  async function downloadMany(list) {
    list = list.filter((it) => it.type !== 'stream');
    if (!list.length) { toast('저장할 항목이 없습니다'); return; }
    toast(`${list.length}개 저장 시작`);
    let ok = 0;
    for (let i = 0; i < list.length; i++) { if (await download(list[i], i)) ok++; await new Promise((r) => setTimeout(r, 220)); }
    toast(`${ok}/${list.length}개 저장 완료`);
  }

  function guide() {
    const rows = [
      ['우클릭 막힘', '탬퍼몽키 메뉴 → "이 사이트 우클릭·복사 제한 해제"'],
      ['이미지 위에 투명 막', 'Alt+클릭 → 막 아래 이미지를 찾아 라이트박스로 (최대 해상도)'],
      ['작은 썸네일만 받아짐', '초록 "원본" 표시 = 주소 규칙으로 큰 원본을 시도. 실패하면 원래 주소로 자동 재시도'],
      ['스크롤해야 뜨는 이미지', '"전체 불러오기"'],
      ['영상이 blob: 으로 시작', '스트리밍 조각 방식 → <code>yt-dlp "페이지주소"</code>'],
      ['m3u8 / mpd 스트림', '스트림 카드의 "명령 복사" → ffmpeg로 저장'],
      ['인스타·X·핀터레스트 통째로', '<code>gallery-dl "페이지주소"</code>'],
      ['저장 버튼이 무반응', 'Tampermonkey 설정(고급) → Downloads BETA → Browser API + 확장자 허용'],
      ['DRM 영상', '기술적으로 저장 불가'],
    ];
    const rich = (s) => s.split(/<code>(.*?)<\/code>/).map((part, i) => (i % 2 ? h('code', { text: part }) : part));
    const tbl = h('table');
    rows.forEach(([a, b]) => tbl.append(h('tr', {}, h('td', { text: a }), h('td', {}, rich(b)))));
    return h('details', {}, h('summary', { text: '저장이 안 될 때' }), tbl);
  }

  /* ───────── 이미지 뷰어: Alt 호버 = 전체 화면 미리보기, Alt+클릭 = 라이트박스 ───────── */
  const IMG_EXT = /\.(jpe?g|png|webp|gif|avif|bmp)(\?|#|$)/i;
  const ZOOM_ATTRS = ['data-zoom-image', 'data-zoom-src', 'data-large', 'data-large-src', 'data-full', 'data-full-src', 'data-hires', 'data-original', 'data-src-large'];
  const IS_YT_HOST = /(^|\.)youtube\.com$/.test(location.hostname);

  // 링크가 유튜브 영상이면 영상 ID
  const ytIdOf = (el) => {
    const a = el.closest?.('a[href]');
    if (!a) return null;
    const m = a.href.match(/(?:youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/)|youtu\.be\/)([\w-]{11})/);
    return m ? m[1] : null;
  };

  // 같은 이미지의 다른 크기 주소 (네이버: 원본 → w966 → 원래 주소)
  const variants = (u) => {
    const m = u.match(/^(https:\/\/[^?]*pstatic\.net\/[^?]+)\?type=(\w+)$/);
    if (m) return [m[1], `${m[1]}?type=w966`, u];
    const up = /^https?:/.test(u) ? upgrade(u) : null;
    return up ? [up, u] : [u];
  };

  // 요소 하나에서 고를 수 있는 이미지 주소를 "클 가능성이 높은 순"으로
  function sourcesOf(el) {
    const list = [];
    const add = (u) => {
      if (!u) return;
      const a = u.startsWith('data:') ? u : abs(u);
      if (!a) return;
      for (const v of variants(a)) if (!list.includes(v)) list.push(v);
    };
    const yt = ytIdOf(el);
    if (yt) ['maxresdefault', 'sddefault', 'hqdefault'].forEach((n) => add(`https://i.ytimg.com/vi/${yt}/${n}.jpg`));
    // 사이트 자체 뷰어가 쓰는 큰 이미지 (네이버 블로그 data-linkdata 등)
    const ld = el.closest?.('[data-linkdata]');
    if (ld) { try { const j = JSON.parse(ld.getAttribute('data-linkdata')); add(j.src || j.originalSrc || j.imgSrc); } catch (_) { /* noop */ } }
    const link = el.closest?.('a[href]');
    if (link && IMG_EXT.test(link.href)) add(link.href);          // 썸네일 → 원본 링크
    ZOOM_ATTRS.forEach((k) => add(el.getAttribute?.(k)));           // 쇼핑몰 확대 이미지
    const img = el.tagName === 'IMG' ? el : el.querySelector?.('img');
    if (img) {
      add(bestFromSrcset(img.srcset));
      if (img.parentElement?.tagName === 'PICTURE') img.parentElement.querySelectorAll('source[srcset]').forEach((s) => add(bestFromSrcset(s.srcset)));
      add(bestFromSrcset(img.getAttribute('data-srcset')));
      add(img.getAttribute('data-src') || img.getAttribute('data-lazy-src'));
      add(img.currentSrc || img.src);
    } else if (el.tagName === 'VIDEO') add(el.poster);
    else {
      const bg = getComputedStyle(el).backgroundImage;
      if (bg && bg.includes('url(')) for (const m of bg.matchAll(/url\(["']?(.*?)["']?\)/g)) add(m[1]);
    }
    return list.filter((u) => !/blur|placeholder|spacer|blank\.gif/i.test(u) || list.length === 1);
  }

  const okBox = (el) => { const r = el.getBoundingClientRect(); return r.width >= 40 && r.height >= 40 && !el.closest('[data-pai],[data-vrt]'); };
  const hasBg = (el) => { const bg = getComputedStyle(el).backgroundImage; return /url\(/.test(bg) && !/gradient/.test(bg); };

  // 커서 지점의 이미지 요소 (투명 막·유튜브 호버 미리보기 아래까지)
  function imageElAt(x, y) {
    const els = [...document.elementsFromPoint(x, y)];
    document.querySelectorAll('img').forEach((el) => { const r = el.getBoundingClientRect(); if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom && !els.includes(el)) els.push(el); });
    if (IS_YT_HOST) { // 썸네일 위에서 재생되는 미리보기 영상 대신, 그 아래 영상 링크의 썸네일을 씀
      const a = els.map((el) => el.closest?.('a[href*="watch?v="], a[href*="/shorts/"]')).find((x) => x && okBox(x));
      if (a) return a;
    }
    return els.find((el) => el.tagName === 'IMG' && (el.currentSrc || el.src) && okBox(el))
      || els.find((el) => el.tagName === 'VIDEO' && el.poster && okBox(el))
      || els.find((el) => el !== document.documentElement && el !== document.body && okBox(el) && hasBg(el));
  }

  /* ── 이미지 제목·설명 찾기 (자막) ── */
  const clean = (t) => (t || '').replace(/\s+/g, ' ').replace(/^[▲△▶▷◀◁▼▽■□●○◆◇※\-–—·\s]+/, '').trim();
  const CREDIT_RE = /\s*(?:[ⓒ©]|\(c\)|사진\s*[=:：]|출처\s*[=:：]|photo\s*(?:by)?\s*[:：]?|image\s*[:：])\s*([^\n]{1,40})$/i;
  const looksFile = (t) => /\.(jpe?g|png|gif|webp|avif)$/i.test(t) || /^(image|img|photo|사진|이미지|thumbnail|썸네일)\s*\d*$/i.test(t) || /^[\w-]{20,}$/.test(t);
  function splitCredit(t) {
    const m = t.match(CREDIT_RE);
    const trim = (x) => x.replace(/[\s/|·,\-–—]+$/, '').trim();
    return m ? { title: trim(t.slice(0, m.index)), credit: m[0].trim() } : { title: t, credit: '' };
  }
  function captionOf(el) {
    if (!el?.closest) return null;
    let t = '';
    const yt = ytIdOf(el);
    if (yt) { // 유튜브: 영상 제목
      const card = el.closest('ytd-rich-item-renderer, ytd-video-renderer, ytd-compact-video-renderer, ytd-grid-video-renderer, ytd-playlist-video-renderer, yt-lockup-view-model, ytd-reel-item-renderer') || el.parentElement;
      t = card?.querySelector('#video-title, #video-title-link, h3, [title]')?.textContent || el.getAttribute('title') || '';
    }
    if (!t) t = el.closest('figure')?.querySelector('figcaption')?.textContent || '';
    if (!t) t = el.closest('.se-component, .se-section-image, .se_component')?.querySelector('.se-caption, .se_textarea.se_caption, .se-image-caption')?.textContent || ''; // 네이버 블로그
    if (!t) { // 이미지 둘레(3단계)에서 캡션 같은 요소, 또는 바로 아래의 짧은 설명 줄
      let box = el;
      for (let k = 0; k < 3 && box && !t; k++) {
        box = box.parentElement;
        if (!box || box === document.body) break;
        if (box.querySelectorAll('img').length > 1) break; // 다른 사진까지 품은 넓은 범위면 그 사진의 설명일 수 있음
        const c = box.querySelector('[class*="caption" i], [class*="figcap" i], [class*="desc" i], [class*="cap" i]:not([class*="capture" i]), [class*="photo_tit" i], [class*="pic_tit" i], [class*="exp" i]:not([class*="expand" i])');
        if (c && !c.contains(el) && c.textContent.trim().length > 3 && c.textContent.length < 400) t = c.textContent;
        const nx = box.nextElementSibling;
        if (!t && nx && !nx.querySelector('img') && /^\s*[▲△▶▷※]/.test(nx.textContent) && nx.textContent.length < 400) t = nx.textContent;
      }
    }
    const im = el.tagName === 'IMG' ? el : el.querySelector?.('img');
    if (!t) { const a = (im?.getAttribute('alt') || im?.getAttribute('title') || el.getAttribute?.('aria-label') || '').trim(); if (a.length > 3 && !looksFile(a)) t = a; }
    t = clean(t);
    if (!t) return null;
    return splitCredit(t.slice(0, 300));
  }

  function entryOf(el) {
    const img = el.tagName === 'IMG' ? el : el.querySelector?.('img');
    const r = el.getBoundingClientRect();
    return {
      el,
      sources: sourcesOf(el),
      thumb: img ? (img.currentSrc || img.src) : null,
      // 표시 크기도 기준에 넣음: 아직 안 불러온 흐린 임시 이미지(가로 80px 등)를 원본으로 착각하지 않게
      baseW: Math.max(img?.naturalWidth || 0, Math.round(r.width)),
      boxW: Math.round(r.width), boxH: Math.round(r.height),
      cap: captionOf(el),
    };
  }

  // 넘기기 목록: 열어 본 이미지가 속한 본문 안에서만 (블로그 옆 썸네일·광고 제외)
  const SCOPES = ['.se-main-container', '#postViewArea', '.post_ct', '[itemprop="articleBody"]', 'article', '[role="main"]', 'main'];
  function galleryFor(el) {
    const collect = (root) => {
      const out = [];
      let n = 0;
      for (const e of root.querySelectorAll('*')) {
        if (++n > 8000) break;
        if (e.closest('[data-pai],[data-vrt]')) continue;
        const r = e.getBoundingClientRect();
        if (e.tagName === 'IMG') { if ((r.width >= 120 && r.height >= 90) || e.naturalWidth >= 400) out.push(e); }
        else if (r.width >= 200 && r.height >= 140 && hasBg(e)) out.push(e);
      }
      return out;
    };
    for (const sel of SCOPES) {
      const scope = el.closest?.(sel);
      if (scope) { const g = collect(scope); if (g.length >= 2) return g; }
    }
    return collect(document.body);
  }

  // 유튜브: 화면의 영상 썸네일 링크들을 넘기기 목록으로 (같은 영상 중복 제거)
  function ytGallery(el) {
    const seen = new Set(), out = [];
    document.querySelectorAll('a[href*="watch?v="], a[href*="/shorts/"]').forEach((a) => {
      const id = ytIdOf(a), r = a.getBoundingClientRect();
      if (!id || seen.has(id) || r.width < 120 || r.height < 60 || !a.querySelector('img')) return;
      seen.add(id); out.push(a);
    });
    if (!out.includes(el)) out.unshift(el);
    return out;
  }

  const loadImg = (u) => new Promise((res) => {
    const i = new Image();
    const t = setTimeout(() => res(null), 8000);
    i.onload = () => { clearTimeout(t); res(i); };
    i.onerror = () => { clearTimeout(t); res(null); };
    i.src = u;
  });
  // 앞에서부터 불러 보고, 표시 크기보다 작지 않은 첫 후보를 채택 (없으면 불러온 것 중 최대)
  async function bestOf(entry) {
    let fallback = null;
    for (const u of entry.sources) {
      const img = await loadImg(u);
      if (!img) continue;
      if (/ytimg\.com/.test(u) && img.naturalWidth <= 120) continue; // 유튜브 "썸네일 없음" 회색 이미지
      if (!fallback || img.naturalWidth > fallback.w) fallback = { url: u, w: img.naturalWidth, h: img.naturalHeight };
      if (img.naturalWidth >= (entry.baseW || 0) * 0.98) return { url: u, w: img.naturalWidth, h: img.naturalHeight };
    }
    return fallback;
  }

  /* ── 미리보기 (Alt 누르고 있는 동안) ── */
  let altDown = false, pvTimer = 0, pv = null, pvEntry = null, mx = -1, my = -1, pvCheckAt = 0;
  function showPreview(el) {
    ensureRoot();
    hidePreview();
    pvEntry = entryOf(el);
    const img = h('img', { class: 'main', alt: '' });
    const cap = h('div', { class: 'vcap', text: '원본 찾는 중… · 클릭 = 라이트박스 · Alt 떼면 닫힘' });
    pv = h('div', { class: 'vw pv' }, img, cap);
    wrap.append(pv);
    const fitTo = (w, hh) => {
      const s = Math.min(1, (innerWidth - 48) / w, (innerHeight - 90) / hh);
      Object.assign(img.style, { width: `${w * s}px`, height: `${hh * s}px`, left: `${(innerWidth - w * s) / 2}px`, top: `${(innerHeight - 50 - hh * s) / 2}px`, transform: 'none' });
    };
    if (pvEntry.thumb) { img.src = pvEntry.thumb; fitTo(pvEntry.boxW, pvEntry.boxH); }
    const mine = pv;
    bestOf(pvEntry).then((b) => {
      if (pv !== mine) return;
      if (!b) { cap.textContent = '이미지를 불러오지 못했습니다'; return; }
      img.src = b.url; fitTo(b.w, b.h);
      pvEntry.best = b;
      cap.textContent = `${pvEntry.cap?.title ? `${pvEntry.cap.title.slice(0, 60)}${pvEntry.cap.title.length > 60 ? '…' : ''} · ` : ''}${b.w}×${b.h} · ${b.w > pvEntry.boxW * 1.05 ? '원본' : '표시 이미지가 최대'} · 클릭 = 라이트박스`;
    });
  }
  function hidePreview() { clearTimeout(pvTimer); pv?.remove(); pv = null; }
  function checkHover() {
    if (!altDown || pv || lb || fontMode || performance.now() - pvCheckAt < 100) return;
    pvCheckAt = performance.now();
    const el = imageElAt(mx, my);
    if (el) showPreview(el);
  }
  document.addEventListener('mousemove', (e) => { mx = e.clientX; my = e.clientY; if (altDown) checkHover(); }, { capture: true, passive: true });
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Alt') {
      if (!e.repeat && !lb) { altDown = true; clearTimeout(pvTimer); pvTimer = setTimeout(checkHover, 160); }
      return;
    }
    if (altDown) { altDown = false; hidePreview(); } // Alt+I, Alt+K 등 다른 조합이면 미리보기 취소
  }, true);
  window.addEventListener('keyup', (e) => {
    if (e.key !== 'Alt') return;
    const had = !!pv;
    altDown = false; hidePreview();
    if (had || lb) e.preventDefault(); // 윈도우 크롬의 Alt 메뉴 포커스 이동 억제 시도
  }, true);
  window.addEventListener('blur', () => { altDown = false; hidePreview(); });

  // Alt+클릭 → 라이트박스 (크롬의 "Alt+링크 클릭 = 다운로드"보다 먼저 가로챔)
  document.addEventListener('click', (e) => {
    if (!e.altKey || e.shiftKey || e.ctrlKey || e.metaKey || fontMode || lb) return;
    if (hostEl && e.composedPath().includes(hostEl)) return;
    const el = pvEntry && pv ? pvEntry.el : imageElAt(e.clientX, e.clientY);
    if (!el) return;
    e.preventDefault(); e.stopImmediatePropagation();
    const first = pv && pvEntry.el === el ? pvEntry : entryOf(el);
    hidePreview(); altDown = false;
    const gal = el.tagName === 'A' ? ytGallery(el) : galleryFor(el);
    let idx = gal.indexOf(el);
    if (idx < 0) { gal.splice(0, 0, el); idx = 0; }
    gal[idx] = first;
    openLightbox(gal, idx);
  }, true);

  /* ── 라이트박스 ── */
  let lb = null;
  function openLightbox(items, index) {
    ensureRoot();
    closeLightbox();
    fab?.remove(); // 보는 동안 플로팅 아이콘 숨김
    const S = { items, i: index, w: 1, h: 1, s: 1, cx: 0, cy: 0, rot: 0, flip: 1, fit: 1, best: null, token: 0 };
    // 툴바는 숨겨 두고 겹쳐 띄우므로 자리를 비워 두지 않음 → 이미지가 더 크게
    const stageH = () => innerHeight - (lb?.root.classList.contains('has-strip') ? 80 : 0);
    const img = h('img', { class: 'main', alt: '', draggable: 'false' });
    const loading = h('div', { class: 'vload', text: '원본 찾는 중…' });
    const res = h('b');
    const fmtTxt = h('span', { class: 'dim' });
    const badge = h('span', { class: 'badge' });
    const count = h('span', { class: 'count' });
    const zoomTxt = h('button', { class: 'zoom', title: '클릭: 화면 맞춤 ↔ 100%' }, '100%');
    const nav = (d) => {
      const L = S.navList && S.navList.includes(S.i) ? S.navList : null; // 보드에서 왔으면 보드 순서·필터대로
      if (L) { if (L.length > 1) show(L[(L.indexOf(S.i) + d + L.length) % L.length]); }
      else if (S.items.length > 1) show((S.i + d + S.items.length) % S.items.length);
    };
    // 좌우 가장자리 전체가 넘기기 영역 (버튼만 정확히 누르지 않아도 됨)
    const zoneL = h('div', { class: 'vzone l', title: '이전 (←)' }, h('span', { class: 'arrow' }, icon('left', 26)));
    const zoneR = h('div', { class: 'vzone r', title: '다음 (→)' }, h('span', { class: 'arrow' }, icon('right', 26)));
    zoneL.addEventListener('click', (e) => { e.stopPropagation(); nav(-1); });
    zoneR.addEventListener('click', (e) => { e.stopPropagation(); nav(1); });
    // 하단 썸네일 줄: 클릭으로 바로 이동, 휠은 가로 스크롤
    const strip = h('div', { class: 'vstrip' });
    const thumbOf = (it) => {
      if (it.thumb) return it.thumb;
      const el = it.el || it;
      const im = el.tagName === 'IMG' ? el : el.querySelector?.('img');
      if (im) return im.getAttribute('data-lazy-src') || im.getAttribute('data-src') || im.currentSrc || im.src;
      return (getComputedStyle(el).backgroundImage.match(/url\(["']?(.*?)["']?\)/) || [])[1] || '';
    };
    strip.addEventListener('wheel', (e) => { e.preventDefault(); e.stopPropagation(); strip.scrollLeft += e.deltaY + e.deltaX; }, { passive: false });
    const stripBtn = ib('strip', '', () => {
      const on = !root2.classList.contains('has-strip');
      GM_setValue('strip', on);
      root2.classList.toggle('has-strip', on);
      stripBtn.classList.toggle('on', on);
      fitView(); markStrip();
    }, 'icon', '썸네일 줄 켜기/끄기');
    function markStrip() {
      [...strip.children].forEach((b, j) => b.classList.toggle('on', j === S.i));
      strip.children[S.i]?.scrollIntoView({ block: 'nearest', inline: 'center' });
    }
    const grp = (...k) => h('div', { class: 'grp' }, ...k);
    const bar = h('div', { class: 'vbar' },
      grp(h('div', { class: 'info' }, h('div', { class: 'l1' }, res, badge), h('div', { class: 'l2' }, fmtTxt, count))),
      grp(ib('minus', '', () => lb.zoomCenter(0.8), 'icon', '축소 (-)'), zoomTxt, ib('plus', '', () => lb.zoomCenter(1.25), 'icon', '확대 (+)'),
        ib('fit', '', () => fitView(), 'icon', '화면 맞춤 (F)'), h('button', { class: 'txt', title: '실제 크기 100% (1)', onclick: (e) => { e.stopPropagation(); lb.oneToOne(); } }, '1:1')),
      grp(ib('rotate', '', () => lb.rotate(), 'icon', '90° 회전 (R)'), ib('flip', '', () => lb.flip(), 'icon', '좌우 반전 (H)'), ...(items.length > 1 ? [stripBtn, ib('grid', '보드', () => openBoard(), '', '레퍼런스 보드 (G)')] : [])),
      grp(ib('download', '저장', () => { if (S.best) download({ url: S.best.url, type: 'img' }, S.i).then(() => toast('저장 시작')); }, 'pri', '원본 저장'),
        ib('copy', '', () => S.best && copy(S.best.url, '이미지 링크 복사'), 'icon', '링크 복사'),
        ib('open', '', () => S.best && window.open(S.best.url, '_blank'), 'icon', '새 탭에서 열기')));
    zoomTxt.addEventListener('click', (e) => { e.stopPropagation(); Math.abs(S.s - S.fit) < 1e-3 && S.fit < 1 ? lb.oneToOne() : fitView(); });
    const xBtn = ib('close', '', () => closeLightbox(), 'vx', '닫기 (Esc)');
    // 자막(이미지 제목·설명): C 키 / CC 버튼으로 켜고 끄기
    const capTitle = h('span', { class: 'ct' }), capCredit = h('span', { class: 'cc' });
    const capBox = h('div', { class: 'vcapt' }, capTitle, capCredit);
    const ccBtn = h('button', { class: 'txt', title: '자막(이미지 제목·설명) 켜기/끄기 (C)', onclick: (e) => { e.stopPropagation(); lb.toggleCap(); } }, 'CC');
    bar.children[2].prepend(ccBtn); // 회전·반전 옆
    const root2 = h('div', { class: 'vw lb' }, img, loading, zoneL, zoneR, xBtn, capBox, strip, bar);
    root2.classList.toggle('cap-on', GM_getValue('caption', true));
    ccBtn.classList.toggle('on', GM_getValue('caption', true));
    // 툴바 자동 숨김: 화면 아래쪽에 마우스가 오거나 툴바 위에 있을 때만
    let barT = 0;
    const showBar = (ms = 900) => { root2.classList.add('bar-on'); clearTimeout(barT); barT = setTimeout(() => { if (!bar.matches(':hover')) root2.classList.remove('bar-on'); }, ms); };
    root2.addEventListener('mousemove', (e) => { if (e.clientY > innerHeight - 170 || bar.contains(e.composedPath()[0])) showBar(); });
    bar.addEventListener('mouseleave', () => showBar(500));
    setTimeout(() => showBar(1400), 50); // 처음 열 때 잠깐 보여서 위치를 알림
    lb = { root: root2, S };
    wrap.append(root2);
    if (items.length > 1) {
      strip.append(...items.map((it, j) => h('button', { class: 'st', title: `${j + 1} / ${items.length}`, onclick: (e) => { e.stopPropagation(); show(j); } },
        h('img', { src: thumbOf(it), loading: 'lazy', alt: '' }))));
      const on = GM_getValue('strip', true);
      root2.classList.toggle('has-strip', on);
      stripBtn.classList.toggle('on', on);
    }

    const fitScale = () => {
      const [rw, rh] = S.rot % 180 ? [S.h, S.w] : [S.w, S.h];
      return Math.min(1, (innerWidth - 200) / rw, (stageH() - 40) / rh);
    };
    function layout() {
      Object.assign(img.style, { width: `${S.w}px`, height: `${S.h}px`, transform: `translate(${S.cx - S.w / 2}px, ${S.cy - S.h / 2}px) rotate(${S.rot}deg) scale(${S.s * S.flip}, ${S.s})` });
      img.classList.toggle('pixel', S.s >= 3); // 크게 확대하면 픽셀 그대로 (흐림 없이)
      zoomTxt.textContent = `${Math.round(S.s * 100)}%`;
    }
    function fitView() { S.fit = fitScale(); S.s = S.fit; S.cx = innerWidth / 2; S.cy = stageH() / 2; layout(); }
    function zoomAt(px, py, ns) {
      ns = Math.min(32, Math.max(Math.min(S.fit, 1) * 0.2, ns));
      S.cx = px - ((px - S.cx) * ns) / S.s;
      S.cy = py - ((py - S.cy) * ns) / S.s;
      S.s = ns; layout();
    }
    Object.assign(lb, {
      fitView, nav, show, thumbOf,
      toggleCap: () => { const on = !root2.classList.contains('cap-on'); GM_setValue('caption', on); root2.classList.toggle('cap-on', on); ccBtn.classList.toggle('on', on); },
      rotate: () => { S.rot = (S.rot + 90) % 360; fitView(); },
      flip: () => { S.flip *= -1; layout(); },
      zoomCenter: (f) => zoomAt(innerWidth / 2, stageH() / 2, S.s * f),
      oneToOne: () => zoomAt(innerWidth / 2, stageH() / 2, 1),
    });

    async function show(i) {
      S.i = i; S.rot = 0; S.flip = 1;
      const tok = ++S.token;
      const raw = S.items[i];
      const entry = raw && raw.sources ? raw : entryOf(raw);
      S.items[i] = entry;
      S.best = entry.best || null;
      const L = S.navList && S.navList.includes(i) ? S.navList : null;
      count.textContent = L ? `${L.indexOf(i) + 1} / ${L.length}` : S.items.length > 1 ? `${i + 1} / ${S.items.length}` : '';
      markStrip();
      zoneL.style.display = zoneR.style.display = S.items.length > 1 ? '' : 'none';
      // 1) 지금 보이는 이미지를 "표시 크기"로 먼저 띄우고 2) 원본을 찾으면 같은 화면 크기로 교체
      if (!S.best && entry.thumb) {
        img.src = entry.thumb;
        S.w = entry.boxW || 400; S.h = entry.boxH || 300; fitView();
      }
      loading.style.display = S.best ? 'none' : '';
      res.textContent = '원본 찾는 중…'; badge.textContent = ''; fmtTxt.textContent = '';
      if (entry.cap === undefined && entry.el) entry.cap = captionOf(entry.el);
      capTitle.textContent = entry.cap?.title || ''; capCredit.textContent = entry.cap?.credit || '';
      capBox.classList.toggle('has', !!(entry.cap?.title || entry.cap?.credit));
      ccBtn.disabled = !(entry.cap?.title || entry.cap?.credit);
      const b = S.best || await bestOf(entry);
      if (tok !== S.token || !lb) return;
      loading.style.display = 'none';
      if (!b) { res.textContent = '이미지를 불러오지 못했습니다'; return; }
      S.best = b; entry.best = b;
      const shownW = S.w * S.s, wasFit = Math.abs(S.s - S.fit) < 1e-6 || !entry.thumb;
      img.src = b.url; S.w = b.w; S.h = b.h;
      if (wasFit) fitView(); else { S.s = shownW / S.w; S.fit = fitScale(); layout(); }
      res.textContent = `${b.w} × ${b.h}`;
      const big = b.w > (entry.boxW || 0) * 1.05;
      badge.textContent = big ? '원본' : '최대 크기';
      badge.className = `badge ${big ? 'ok' : ''}`;
      const ext = (b.url.split('?')[0].match(/\.(\w{3,4})$/) || [, ''])[1].toUpperCase();
      fmtTxt.textContent = ext || '이미지';
      // 앞뒤 이미지 원본을 미리 찾아 둠 → 넘길 때 바로 큰 이미지
      [1, -1].forEach((d) => {
        if (S.items.length < 2) return;
        const j = (i + d + S.items.length) % S.items.length;
        const it = S.items[j];
        if (it.best) return;
        const ne = it.sources ? it : entryOf(it);
        S.items[j] = ne;
        bestOf(ne).then((bb) => { ne.best = bb; });
      });
    }

    // 휠 = 커서 지점 기준 확대·축소
    root2.addEventListener('wheel', (e) => { e.preventDefault(); zoomAt(e.clientX, e.clientY, S.s * Math.exp(-e.deltaY * 0.0015)); }, { passive: false });
    // 드래그 = 이동
    let drag = null, moved = false;
    img.addEventListener('pointerdown', (e) => { if (e.button) return; drag = { x: e.clientX, y: e.clientY, cx: S.cx, cy: S.cy }; moved = false; img.setPointerCapture(e.pointerId); img.classList.add('drag'); });
    img.addEventListener('pointermove', (e) => {
      if (!drag) return;
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (Math.abs(dx) + Math.abs(dy) > 3) moved = true;
      S.cx = drag.cx + dx; S.cy = drag.cy + dy; layout();
    });
    img.addEventListener('pointerup', () => { drag = null; img.classList.remove('drag'); });
    // 더블클릭: 화면 맞춤 ↔ 커서 지점 100%
    img.addEventListener('dblclick', (e) => {
      e.stopPropagation();
      if (Math.abs(S.s - S.fit) < 1e-3 && S.fit < 1) zoomAt(e.clientX, e.clientY, 1);
      else fitView();
    });
    // 이미지 바깥(가장자리 넘기기 영역 제외) 클릭 = 닫기, 드래그 직후 클릭은 무시
    root2.addEventListener('click', (e) => {
      if (moved) { moved = false; return; }
      const t = e.composedPath()[0];
      if (t === root2 || t === loading) closeLightbox();
    });
    window.addEventListener('resize', lb.onResize = () => { if (lb) fitView(); });
    show(index);
  }

  function closeLightbox() {
    if (!lb) return;
    closeBoard();
    window.removeEventListener('resize', lb.onResize);
    lb.root.remove();
    lb = null;
    if (!panel?.isConnected) showFab();
  }

  /* ───────── 레퍼런스 보드 (라이트박스 위 핀터레스트형 그리드) ───────── */
  const AR = { all: '전체', h: '가로', v: '세로', sq: '정방형' };
  // 같은 이미지의 다른 크기 주소를 하나로 보기 위한 키
  const dupKey = (u) => {
    if (!u) return '';
    try {
      const x = new URL(upgrade(u) || u);
      ['w', 'h', 'width', 'height', 'type', 'name', 'format', 'quality', 'q', 'size', 'resize', 'fit', 'dpr', 'crop', 'sqp', 'rs', 'auto'].forEach((k) => x.searchParams.delete(k));
      const path = x.pathname.replace(/-\d{2,4}x\d{2,4}(?=\.\w+$)/, '').replace(/\/(?:default|hqdefault|mqdefault|sddefault|maxresdefault|hq720)\.(?:jpg|webp)$/, '/yt');
      return `${x.host}${path}${x.search}`.toLowerCase();
    } catch (_) { return u; }
  };

  /* ── 이미지 원본 바이트 받기 (다른 사이트 이미지도: Tampermonkey 통로 사용) ── */
  function fetchBlob(url) {
    if (!url) return Promise.resolve(null);
    if (/^(data|blob):/.test(url)) return fetch(url).then((r) => r.blob()).catch(() => null);
    return new Promise((res) => {
      try {
        GM_xmlhttpRequest({
          method: 'GET', url, responseType: 'blob', timeout: 30000,
          headers: { Referer: location.href },
          onload: (r) => res(r.status >= 200 && r.status < 300 && r.response && r.response.size > 0 ? r.response : null),
          onerror: () => res(null), ontimeout: () => res(null),
        });
      } catch (_) { res(null); }
    });
  }
  const extFrom = (type, url) => {
    const m = (type || '').match(/image\/(jpeg|png|webp|gif|avif|svg\+xml)/);
    if (m) return { jpeg: 'jpg', 'svg+xml': 'svg' }[m[1]] || m[1];
    return ((url || '').split('?')[0].match(/\.(jpe?g|png|webp|gif|avif)$/i) || [, 'jpg'])[1].toLowerCase().replace('jpeg', 'jpg');
  };

  /* ── ZIP 만들기 (압축 없이 보관만: 이미지는 이미 압축돼 있어 크기 차이 거의 없음, 빠름) ── */
  const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  const crc32 = (u8) => { let c = 0xffffffff; for (let i = 0; i < u8.length; i++) c = CRC[(c ^ u8[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  async function makeZip(entries) {
    const enc = new TextEncoder(), parts = [], central = [];
    let off = 0;
    const d = new Date(), dt = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate(), tm = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
    for (const e of entries) {
      const name = enc.encode(e.name), data = new Uint8Array(await e.blob.arrayBuffer()), crc = crc32(data);
      const lh = new DataView(new ArrayBuffer(30));
      lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true); // UTF-8 파일명
      lh.setUint16(8, 0, true); lh.setUint16(10, tm, true); lh.setUint16(12, dt, true);
      lh.setUint32(14, crc, true); lh.setUint32(18, data.length, true); lh.setUint32(22, data.length, true);
      lh.setUint16(26, name.length, true); lh.setUint16(28, 0, true);
      parts.push(lh.buffer, name, data);
      const ch = new DataView(new ArrayBuffer(46));
      ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true);
      ch.setUint16(10, 0, true); ch.setUint16(12, tm, true); ch.setUint16(14, dt, true);
      ch.setUint32(16, crc, true); ch.setUint32(20, data.length, true); ch.setUint32(24, data.length, true);
      ch.setUint16(28, name.length, true); ch.setUint32(42, off, true);
      central.push(ch.buffer, name);
      off += 30 + name.length + data.length;
    }
    const csize = central.reduce((a, p) => a + (p.byteLength ?? p.length), 0);
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true); end.setUint16(8, entries.length, true); end.setUint16(10, entries.length, true);
    end.setUint32(12, csize, true); end.setUint32(16, off, true);
    return new Blob([...parts, ...central, end.buffer], { type: 'application/zip' });
  }

  let bd = null;
  function openBoard() {
    if (!lb || bd) return;
    const S = lb.S;
    S.items = S.items.map((it) => (it && it.sources ? it : entryOf(it)));
    const items = S.items;
    // 같은 라이트박스 안에서는 보드 상태(순서·뺀 것·필터) 유지
    const fresh = !S.board;
    const B = S.board || (S.board = {
      order: items.map((_, i) => i), removed: new Set(), sel: new Set(), undo: [],
      ar: 'all', min: 0, W: GM_getValue('boardW', 220), present: false, dup: new Set(),
    });
    B.present = false;
    // 중복: 먼저 나온 것을 남김
    const seen = new Map();
    if (fresh) items.forEach((it, i) => { const k = dupKey(lb.thumbOf(it) || it.sources[0]); if (!k) return; if (seen.has(k)) B.dup.add(i); else seen.set(k, i); });

    const grid = h('div', { class: 'bgrid' });
    const inner = h('div', { class: 'bin' });
    grid.append(inner);
    const tiles = items.map((it, i) => {
      const im = h('img', { src: lb.thumbOf(it) || '', loading: 'lazy', decoding: 'async', alt: '', draggable: 'false' });
      const info = h('span', { class: 'tinfo' });
      const capT = it.cap ? [it.cap.title, it.cap.credit].filter(Boolean).join(' · ') : '';
      const t = h('div', { class: 'tile', 'data-i': i, title: capT || null }, im,
        h('button', { class: 'tsel', title: '선택 (Ctrl+클릭)' }, icon('check', 13)),
        h('button', { class: 'tx', title: '보드에서 빼기 (Delete)' }, icon('close', 13)),
        info);
      im.addEventListener('load', () => { if (!it.best || im.src !== it.best.url) it.nat = { w: im.naturalWidth, h: im.naturalHeight }; tileInfo(i); scheduleLayout(); });
      return t;
    });
    inner.append(...tiles);

    const dims = (i) => { const it = items[i]; return it.best ? { w: it.best.w, h: it.best.h } : it.nat || (it.boxW ? { w: it.boxW, h: it.boxH } : null); };
    const ratio = (i) => { const d = dims(i); return d && d.w && d.h ? d.w / d.h : null; };
    function tileInfo(i) {
      const d = dims(i), it = items[i];
      tiles[i].querySelector('.tinfo').textContent = d ? `${d.w}×${d.h}${it.best && it.best.w > (it.boxW || 0) * 1.05 ? ' · 원본' : ''}` : '';
    }
    const visible = (i) => {
      if (B.removed.has(i) || B.dup.has(i)) return false;
      const r = ratio(i), d = dims(i);
      if (B.ar !== 'all' && r) { if (B.ar === 'h' && r < 1.15) return false; if (B.ar === 'v' && r > 0.87) return false; if (B.ar === 'sq' && (r < 0.87 || r > 1.15)) return false; }
      if (B.min && d && Math.max(d.w, d.h) < B.min) return false;
      return true;
    };

    // 배치: 가장 짧은 열부터 채움 (왼→오 순서 유지)
    let raf = 0;
    function scheduleLayout() { if (!raf) raf = requestAnimationFrame(() => { raf = 0; layout(); }); }
    function layout() {
      const gap = B.present ? 6 : 10;
      const cw = inner.clientWidth;
      const cols = Math.max(1, Math.floor((cw + gap) / (B.W + gap)));
      const colW = (cw - gap * (cols - 1)) / cols;
      const hts = new Array(cols).fill(0);
      let n = 0;
      for (const i of B.order) {
        const t = tiles[i];
        if (!visible(i)) { t.style.display = 'none'; continue; }
        n++;
        const hh = colW / (ratio(i) || 1);
        const c = hts.indexOf(Math.min(...hts));
        Object.assign(t.style, { display: '', left: `${c * (colW + gap)}px`, top: `${hts[c]}px`, width: `${colW}px`, height: `${hh}px` });
        t.classList.toggle('sel', B.sel.has(i));
        hts[c] += hh + gap;
      }
      inner.style.height = `${Math.max(0, ...hts)}px`;
      countTxt.textContent = `${n}장${B.dup.size ? ` · 중복 ${B.dup.size} 숨김` : ''}${B.removed.size ? ` · 뺀 것 ${B.removed.size}` : ''}`;
      selTxt.textContent = B.sel.size ? `${B.sel.size}개 선택` : '';
      selGrp.style.display = B.sel.size ? '' : 'none';
      undoBtn.disabled = !B.undo.length;
      upgradeQueue();
    }

    // 타일이 커지면 그 타일만 원본으로 (보이는 것만, 동시에 3개까지)
    const io = new IntersectionObserver((ents) => ents.forEach((e) => { const i = +e.target.dataset.i; if (e.isIntersecting) wantHi.add(i); else wantHi.delete(i); }), { root: grid, rootMargin: '300px' });
    tiles.forEach((t) => io.observe(t));
    const wantHi = new Set(); let busy = 0;
    function upgradeQueue() {
      for (const i of wantHi) {
        if (busy >= 3) return;
        const it = items[i], t = tiles[i];
        if (it.best || it.hiTried || t.style.display === 'none') continue;
        const im = t.querySelector('img');
        if (im.naturalWidth && im.naturalWidth >= t.offsetWidth * devicePixelRatio * 0.9) continue;
        it.hiTried = true; busy++;
        bestOf(it).then((b) => {
          busy--;
          if (b) { it.best = b; if (b.w > (im.naturalWidth || 0)) im.src = b.url; tileInfo(i); scheduleLayout(); }
          upgradeQueue();
        });
      }
    }
    grid.addEventListener('scroll', () => setTimeout(upgradeQueue, 120), { passive: true });

    // 상단 막대
    const countTxt = h('span', { class: 'bcount' });
    const selTxt = h('b');
    const arSeg = h('div', { class: 'bseg' }, Object.entries(AR).map(([k, l]) => h('button', { class: B.ar === k ? 'on' : '', onclick: (e) => { B.ar = k; [...arSeg.children].forEach((b) => b.classList.toggle('on', b === e.currentTarget)); layout(); } }, l)));
    const minLbl = h('span', { class: 'bval', text: B.min ? `${B.min}px↑` : '전체' });
    const minR = h('input', { type: 'range', min: 0, max: 1600, step: 100, value: B.min, title: '최소 크기' });
    minR.addEventListener('input', () => { B.min = +minR.value; minLbl.textContent = B.min ? `${B.min}px↑` : '전체'; layout(); });
    const sizeR = h('input', { type: 'range', min: 120, max: 520, step: 10, value: B.W, title: '타일 크기 (Ctrl+휠, +/-)' });
    const setW = (w) => { B.W = Math.max(120, Math.min(520, Math.round(w))); sizeR.value = B.W; GM_setValue('boardW', B.W); layout(); };
    sizeR.addEventListener('input', () => setW(+sizeR.value));
    const removeSel = () => { if (!B.sel.size) return; B.undo.push([...B.sel]); B.sel.forEach((i) => B.removed.add(i)); B.sel.clear(); layout(); };
    const undo = () => { const last = B.undo.pop(); if (!last) return; last.forEach((i) => B.removed.delete(i)); layout(); };
    const undoBtn = h('button', { title: '되돌리기 (Ctrl+Z)', onclick: undo }, '되돌리기');
    const selGrp = h('div', { class: 'bgrp' }, selTxt,
      h('button', { onclick: removeSel, title: 'Delete' }, '빼기'),
      h('button', { class: 'ghost', onclick: () => { B.sel.clear(); layout(); } }, '해제'));
    const saveBtn = h('button', { class: 'pri', onclick: () => saveDialog() }, icon('download'), h('span', { text: '보드 저장' }));
    const top = h('div', { class: 'bhd' },
      h('button', { class: 'ghost', title: '크게 보기로 (G)', onclick: closeBoard }, icon('left'), h('span', { text: '크게 보기' })),
      h('div', { class: 'btitle' }, h('b', { text: '레퍼런스 보드' }), countTxt),
      h('div', { class: 'bgrp' }, arSeg),
      h('label', { class: 'bgrp' }, h('span', { class: 'blbl', text: '최소' }), minR, minLbl),
      h('label', { class: 'bgrp' }, icon('image', 14), sizeR, icon('image', 19)),
      selGrp, h('span', { class: 'sp' }), undoBtn,
      h('button', { title: '발표 모드 (P)', onclick: () => present(true) }, '발표'),
      saveBtn,
      ib('close', '', () => closeLightbox(), 'ghost icon', '모두 닫기'));
    const hint = h('div', { class: 'bhint' });
    // 발표 모드 안에서 크게 보기 (전체 화면 유지, 보드 순서대로 넘김)
    const pvImg = h('img', { alt: '', draggable: 'false' }), pvCount = h('div', { class: 'pcount' });
    const pview = h('div', { class: 'pview', title: '왼쪽·오른쪽 클릭: 이전·다음 / 가운데 클릭: 그리드로' }, pvImg, pvCount);
    const root3 = h('div', { class: 'board' }, top, grid, pview, hint);
    wrap.append(root3);
    const visList = () => B.order.filter(visible);
    let pvI = -1;
    function pvShow(i) {
      const L = visList(); if (!L.length) return;
      pvI = i; const it = items[i];
      pvImg.src = it.best?.url || lb.thumbOf(it);
      pview.classList.add('on');
      pvCount.textContent = `${L.indexOf(i) + 1} / ${L.length}`;
      if (!it.best) bestOf(it).then((b) => { if (b) { it.best = b; if (pvI === i) pvImg.src = b.url; } });
      [1, -1].forEach((d) => { const ni = items[L[(L.indexOf(i) + d + L.length) % L.length]]; if (!ni.best && !ni.hiTried) { ni.hiTried = true; bestOf(ni).then((b) => { if (b) ni.best = b; }); } });
    }
    const pvNav = (d) => { const L = visList(), k = L.indexOf(pvI); if (L.length) pvShow(L[(k + d + L.length) % L.length]); };
    const pvClose = () => { pview.classList.remove('on'); pvI = -1; };
    pview.addEventListener('click', (e) => { const x = e.clientX / innerWidth; if (x < 0.3) pvNav(-1); else if (x > 0.7) pvNav(1); else pvClose(); });
    // 발표 모드: 마우스가 2초 멈추면 커서 숨김
    let idleT = 0;
    root3.addEventListener('mousemove', () => { root3.classList.remove('idle'); clearTimeout(idleT); if (B.present) idleT = setTimeout(() => root3.classList.add('idle'), 2000); });
    bd = { root: root3, B, layout, removeSel, undo, setW, present, items, pvOn: () => pview.classList.contains('on'), pvNav, pvClose };

    // 타일 조작: 클릭 = 크게 보기, Ctrl/Shift/동그라미 = 선택, ✕ = 빼기, 끌기 = 순서 바꾸기
    let drag = null, lastSel = -1;
    inner.addEventListener('pointerdown', (e) => {
      const t = e.target.closest('.tile');
      if (!t || e.button || e.target.closest('button')) return;
      drag = { t, i: +t.dataset.i, x: e.clientX, y: e.clientY, moved: false };
    });
    window.addEventListener('pointermove', bd.onMove = (e) => {
      if (!drag) return;
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (!drag.moved && Math.abs(dx) + Math.abs(dy) < 6) return;
      if (!drag.moved) { drag.moved = true; drag.t.classList.add('dragging'); drag.t.setPointerCapture?.(e.pointerId); }
      drag.t.style.transform = `translate(${dx}px, ${dy}px)`;
      // 애니메이션 중인 위치가 아니라 각 타일의 "도착 자리"(style 값)로 판단 → 순서가 흔들리지 않음
      const ir = inner.getBoundingClientRect(), px = e.clientX - ir.left, py = e.clientY - ir.top;
      const over = tiles.find((t) => t !== drag.t && t.style.display !== 'none' && px >= parseFloat(t.style.left) && px <= parseFloat(t.style.left) + parseFloat(t.style.width)
        && py >= parseFloat(t.style.top) && py <= parseFloat(t.style.top) + parseFloat(t.style.height));
      if (!over) return;
      const j = +over.dataset.i, after = px > parseFloat(over.style.left) + parseFloat(over.style.width) / 2;
      const want = B.order.filter((k) => k !== drag.i);
      want.splice(want.indexOf(j) + (after ? 1 : 0), 0, drag.i);
      if (want.join() === B.order.join()) return;
      B.order = want;
      const bx = parseFloat(drag.t.style.left), by = parseFloat(drag.t.style.top);
      layout();
      drag.x += parseFloat(drag.t.style.left) - bx; drag.y += parseFloat(drag.t.style.top) - by;
      drag.t.style.transform = `translate(${e.clientX - drag.x}px, ${e.clientY - drag.y}px)`;
    });
    window.addEventListener('pointerup', bd.onUp = () => {
      if (!drag) return;
      const d = drag; drag = null;
      d.t.classList.remove('dragging'); d.t.style.transform = '';
      if (d.moved) { d.t.dataset.justDragged = '1'; setTimeout(() => delete d.t.dataset.justDragged, 0); layout(); }
    });
    inner.addEventListener('click', (e) => {
      const t = e.target.closest('.tile');
      if (!t || t.dataset.justDragged) return;
      const i = +t.dataset.i;
      if (e.target.closest('.tx')) { B.undo.push([i]); B.removed.add(i); B.sel.delete(i); layout(); return; }
      if (e.target.closest('.tsel') || e.ctrlKey || e.metaKey) { B.sel.has(i) ? B.sel.delete(i) : B.sel.add(i); lastSel = i; layout(); return; }
      if (e.shiftKey && lastSel >= 0) {
        const vis = B.order.filter(visible), a = vis.indexOf(lastSel), b2 = vis.indexOf(i);
        vis.slice(Math.min(a, b2), Math.max(a, b2) + 1).forEach((k) => B.sel.add(k)); layout(); return;
      }
      if (B.present) { pvShow(i); return; }
      lb.S.navList = visList(); // 라이트박스에서도 보드 순서·필터대로 넘김
      closeBoard(); lb.show(i);
    });
    grid.addEventListener('wheel', (e) => { e.stopPropagation(); if (e.ctrlKey) { e.preventDefault(); setW(B.W * Math.exp(-e.deltaY * 0.002)); } }, { passive: false });

    function present(on) {
      B.present = on;
      root3.classList.toggle('present', on);
      if (on) {
        root3.requestFullscreen?.().then(() => navigator.keyboard?.lock?.(['Escape']).catch(() => {})).catch(() => {});
        hint.textContent = '발표 모드 · 사진 클릭 = 크게 · ← → 넘기기 · Esc = 그리드로 · Esc 길게 = 나가기';
        hint.classList.add('show'); setTimeout(() => hint.classList.remove('show'), 3200);
      } else {
        pvClose();
        navigator.keyboard?.unlock?.();
        if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
      }
      setTimeout(layout, 60);
    }
    document.addEventListener('fullscreenchange', bd.onFs = () => { if (!document.fullscreenElement && B.present) present(false); });
    window.addEventListener('resize', bd.onResize = scheduleLayout);
    layout();

    /* ── 저장: 폴더를 직접 골라 저장(기본) 또는 ZIP 한 파일 ── */
    function saveDialog() {
      const list = (B.sel.size ? B.order.filter((i) => B.sel.has(i)) : B.order).filter(visible);
      if (!list.length) { toast('저장할 이미지가 없습니다'); return; }
      root3.querySelector('.bmodal')?.remove();
      const stamp = new Date().toISOString().slice(0, 16).replace(/[-T:]/g, '').replace(/^(\d{8})/, '$1_');
      const inp = h('input', { value: `ref_${HOST.replace(/[^\w.-]/g, '')}_${stamp}`, spellcheck: 'false' });
      const msg = h('div', { class: 'bmsg' });
      const canPick = typeof window.showDirectoryPicker === 'function';
      const run = async (mode) => {
        const folder = inp.value.replace(/[\\/:*?"<>|]+/g, '_').trim().slice(0, 80) || 'board';
        let dir = null;
        if (mode === 'img') {
          btns.forEach((b) => { b.disabled = true; });
          try { const r = await exportImage(list, inp.value.trim() || 'board', (t) => { msg.textContent = t; }); modal.remove(); toast(r); }
          catch (e) { msg.textContent = `저장 실패: ${e.message}`; btns.forEach((b) => { b.disabled = false; }); }
          return;
        }
        if (mode === 'dir') { // 클릭 직후에 바로 호출해야 함 (사용자 동작 유효 시간)
          try { dir = await window.showDirectoryPicker({ id: 'refboard', mode: 'readwrite' }); } catch (_) { return; }
        }
        btns.forEach((b) => { b.disabled = true; });
        try {
          const r = await saveBoard(list, folder, dir, (t) => { msg.textContent = t; });
          modal.remove();
          toast(r);
        } catch (e) {
          msg.textContent = `저장 실패: ${e.message}`;
          btns.forEach((b) => { b.disabled = false; });
        }
      };
      const btns = [
        canPick ? h('button', { class: 'pri', onclick: () => run('dir') }, '폴더 골라서 저장') : null,
        h('button', { onclick: () => run('zip') }, 'ZIP 파일로'),
        h('button', { onclick: () => run('img'), title: '지금 보드 배치 그대로 가로 2400px JPG 한 장 (메신저·메일 공유용)' }, '이미지 한 장'),
        h('button', { class: 'ghost', onclick: () => modal.remove() }, '취소'),
      ].filter(Boolean);
      const modal = h('div', { class: 'bmodal' }, h('div', { class: 'bbox' },
        h('b', { text: `보드 저장 · ${list.length}장${B.sel.size ? ' (선택분)' : ''}` }),
        h('label', {}, h('span', { text: '폴더 이름' }), inp),
        h('p', { text: `${canPick ? '폴더: 고른 위치 안에 이 이름의 폴더를 만들고 원본 이미지와 board.html(같은 배치로 열리는 보드)을 넣습니다. ' : ''}ZIP: 같은 폴더를 한 파일로. 이미지 한 장: 지금 배치 그대로 JPG 한 장.` }),
        msg, h('div', { class: 'brow' }, btns)));
      modal.addEventListener('click', (e) => { if (e.target === modal) modal.remove(); });
      root3.append(modal);
      inp.focus(); inp.select();
    }

    /* ── 보드를 이미지 한 장으로 (지금 열 구성·순서 그대로) ── */
    async function exportImage(list, title, progress) {
      const cols = Math.max(1, Math.floor((inner.clientWidth + 10) / (B.W + 10)));
      const plan = (TW) => {
        const pad = Math.round(TW * 0.02), gap = Math.round(TW * 0.007), head = Math.round(TW * 0.04);
        const colW = (TW - pad * 2 - gap * (cols - 1)) / cols, hts = new Array(cols).fill(0), rects = [];
        for (const i of list) {
          const hh = colW / (ratio(i) || 1), c = hts.indexOf(Math.min(...hts));
          rects.push({ i, x: pad + c * (colW + gap), y: pad + head + hts[c], w: colW, h: hh });
          hts[c] += hh + gap;
        }
        return { TW, pad, head, rects, H: Math.ceil(pad * 2 + head + Math.max(...hts) - gap) };
      };
      let P = plan(2400);
      if (P.H > 16000) P = plan(Math.floor(2400 * (16000 / P.H))); // 브라우저 캔버스 한계 안으로
      const cv = document.createElement('canvas'); cv.width = P.TW; cv.height = P.H;
      const ctx = cv.getContext('2d');
      ctx.fillStyle = '#111113'; ctx.fillRect(0, 0, P.TW, P.H);
      const fs = Math.round(P.TW * 0.014);
      ctx.fillStyle = '#f2f2f7'; ctx.font = `700 ${fs}px -apple-system,"Pretendard","Malgun Gothic",sans-serif`; ctx.textBaseline = 'middle';
      ctx.fillText(title, P.pad, P.pad + P.head * 0.4);
      ctx.fillStyle = '#8e8e93'; ctx.font = `500 ${Math.round(fs * 0.62)}px -apple-system,"Pretendard","Malgun Gothic",sans-serif`;
      ctx.fillText(`${list.length}장 · ${new Date().toLocaleDateString('ko-KR')} · ${HOST}`, P.pad + ctx.measureText(title).width * 1.62 + fs, P.pad + P.head * 0.42);
      let fail = 0;
      for (let n = 0; n < P.rects.length; n++) {
        const r = P.rects[n], it = items[r.i];
        progress(`그리는 중 ${n + 1} / ${P.rects.length}`);
        const b = it.best || (await bestOf(it)) || null;
        let blob = null;
        for (const u of [b?.url, lb.thumbOf(it)].filter(Boolean)) { blob = await fetchBlob(u); if (blob) break; }
        let bmp = null;
        try { bmp = blob && (await createImageBitmap(blob)); } catch (_) { bmp = null; }
        ctx.save(); ctx.beginPath(); ctx.roundRect(r.x, r.y, r.w, r.h, Math.round(P.TW * 0.004)); ctx.clip();
        if (bmp) { // 칸에 꽉 차게 (비율 차이는 가운데 기준으로 살짝 잘라냄)
          const s = Math.max(r.w / bmp.width, r.h / bmp.height), dw = bmp.width * s, dh = bmp.height * s;
          ctx.drawImage(bmp, r.x + (r.w - dw) / 2, r.y + (r.h - dh) / 2, dw, dh); bmp.close?.();
        } else { ctx.fillStyle = '#2a2a2d'; ctx.fillRect(r.x, r.y, r.w, r.h); fail++; }
        ctx.restore();
      }
      progress('JPG 만드는 중…');
      const out = await new Promise((res) => cv.toBlob(res, 'image/jpeg', 0.9));
      const safe = title.replace(/[\\/:*?"<>|]+/g, '_');
      const fname = `${/^[\x20-\x7e]+$/.test(safe) ? safe : `board_${new Date().toISOString().slice(0, 10).replace(/-/g, '')}`}.jpg`;
      const a = h('a', { href: URL.createObjectURL(out), download: fname });
      document.documentElement.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 60000);
      return `이미지 저장 · ${fname} (${P.TW}×${P.H}px${fail ? ` · 못 불러온 ${fail}장은 빈칸` : ''})`;
    }

    async function saveBoard(list, folder, dir, progress) {
      const files = [], out = [];
      let fail = 0;
      for (let n = 0; n < list.length; n++) {
        const it = items[list[n]];
        progress(`이미지 받는 중 ${n + 1} / ${list.length}`);
        const b = it.best || (await bestOf(it)) || null;
        const urls = [b?.url, lb.thumbOf(it)].filter(Boolean);
        let blob = null, used = urls[0];
        for (const u of urls) { blob = await fetchBlob(u); if (blob) { used = u; break; } }
        const ext = extFrom(blob?.type, used);
        const file = `${String(n + 1).padStart(3, '0')}.${ext}`;
        if (blob) files.push({ name: file, blob }); else fail++;
        const d = b ? { w: b.w, h: b.h } : dims(list[n]) || { w: 1, h: 1 };
        out.push({ file: blob ? file : null, remote: used, w: d.w, h: d.h, cap: it.cap ? [it.cap.title, it.cap.credit].filter(Boolean).join(' · ') : '' });
      }
      files.push({ name: 'board.html', blob: new Blob([boardHtml(folder, out)], { type: 'text/html' }) });
      if (dir) {
        progress('폴더에 쓰는 중…');
        const sub = await dir.getDirectoryHandle(folder, { create: true });
        for (const f of files) {
          const fh = await sub.getFileHandle(f.name, { create: true });
          const w = await fh.createWritable(); await w.write(f.blob); await w.close();
        }
        return `저장 완료 · ${dir.name}/${folder}/ (${list.length - fail}장 + board.html${fail ? ` · 실패 ${fail}` : ''})`;
      }
      progress('ZIP 만드는 중…');
      const zip = await makeZip(files.map((f) => ({ name: `${folder}/${f.name}`, blob: f.blob })));
      // 한글 파일명은 크롬이 a[download]에서 무시하므로 ZIP 파일명만 영문 (안의 폴더명은 그대로)
      const zipName = `${/^[\x20-\x7e]+$/.test(folder) ? folder : `board_${new Date().toISOString().slice(0, 10).replace(/-/g, '')}`}.zip`;
      const a = h('a', { href: URL.createObjectURL(zip), download: zipName });
      document.documentElement.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 60000);
      return `ZIP 저장 · ${zipName} (${list.length - fail}장 + board.html${fail ? ` · 실패 ${fail}` : ''})`;
    }
  }

  function boardHtml(title, items) {
    const data = JSON.stringify({ title, src: location.href, page: document.title, at: new Date().toLocaleString('ko-KR'), items }).replace(/</g, '\\u003c');
    return `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title.replace(/</g, '')}</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#111113;color:#e8e8ea;font:13px/1.5 -apple-system,"Pretendard","Malgun Gothic",sans-serif}
header{position:sticky;top:0;z-index:2;display:flex;flex-wrap:wrap;gap:8px 16px;align-items:center;padding:12px 18px;background:rgba(17,17,19,.86);backdrop-filter:blur(12px);border-bottom:1px solid rgba(255,255,255,.08)}
header b{font-size:15px}header a{color:#7cc0ff;text-decoration:none}header .sp{margin-left:auto}header input{accent-color:#0a84ff}
main{position:relative;margin:14px 18px}.t{position:absolute;border-radius:8px;overflow:hidden;background:#1c1c1e;cursor:zoom-in}
.t img{width:100%;height:100%;object-fit:cover;display:block}.t span{position:absolute;left:6px;bottom:6px;padding:1px 6px;border-radius:6px;background:rgba(0,0,0,.6);font-size:11px;opacity:0;transition:opacity .15s}
.t:hover span{opacity:1}#lb{position:fixed;inset:0;z-index:9;display:none;background:rgba(0,0,0,.92);align-items:center;justify-content:center}#lb img{max-width:96vw;max-height:94vh}
#lb.on{display:flex}#cap{position:fixed;left:50%;bottom:20px;transform:translateX(-50%);max-width:80vw;padding:8px 14px;border-radius:10px;background:rgba(0,0,0,.65);font-size:14px;text-align:center;z-index:10;display:none}
#lb.on~#cap.has{display:block}
</style></head><body><header><b></b><span id="c"></span><a id="s" target="_blank" rel="noopener">원본 페이지</a><span id="d"></span><span class="sp"></span><label>크기 <input id="z" type="range" min="120" max="520" value="240"></label></header>
<main id="m"></main><div id="lb"><img alt=""></div><div id="cap"></div>
<script>
const D=${data};document.querySelector('header b').textContent=D.title;document.getElementById('c').textContent=D.items.length+'장';
const s=document.getElementById('s');s.href=D.src;s.title=D.page;document.getElementById('d').textContent=D.at;
const m=document.getElementById('m'),z=document.getElementById('z'),lb=document.getElementById('lb'),li=lb.querySelector('img');let cur=0;
const T=D.items.map((it,i)=>{const t=document.createElement('div');t.className='t';const im=document.createElement('img');im.loading='lazy';im.src=it.file||it.remote;
im.onerror=()=>{if(it.file&&im.src.indexOf(it.remote)<0)im.src=it.remote};const c=document.createElement('span');c.textContent=it.w+'×'+it.h;if(it.cap)t.title=it.cap;t.append(im,c);t.onclick=()=>open(i);m.append(t);return t});
function lay(){const W=+z.value,g=10,cw=m.clientWidth,n=Math.max(1,Math.floor((cw+g)/(W+g))),cwid=(cw-g*(n-1))/n,h=new Array(n).fill(0);
D.items.forEach((it,i)=>{const hh=cwid*(it.h/it.w||1),c=h.indexOf(Math.min(...h));Object.assign(T[i].style,{left:c*(cwid+g)+'px',top:h[c]+'px',width:cwid+'px',height:hh+'px'});h[c]+=hh+g});m.style.height=Math.max(...h)+'px'}
function open(i){cur=(i+D.items.length)%D.items.length;const it=D.items[cur];li.src=it.file||it.remote;li.onerror=()=>{if(li.src.indexOf(it.remote)<0)li.src=it.remote};lb.classList.add('on');const cp=document.getElementById('cap');cp.textContent=it.cap||'';cp.classList.toggle('has',!!it.cap)}
lb.onclick=()=>lb.classList.remove('on');addEventListener('keydown',e=>{if(!lb.classList.contains('on'))return;if(e.key==='Escape')lb.classList.remove('on');if(e.key==='ArrowRight')open(cur+1);if(e.key==='ArrowLeft')open(cur-1)});
z.oninput=lay;addEventListener('resize',lay);lay();
</` + `script></body></html>`;
  }

  function closeBoard() {
    if (!bd) return;
    window.removeEventListener('pointermove', bd.onMove);
    window.removeEventListener('pointerup', bd.onUp);
    window.removeEventListener('resize', bd.onResize);
    document.removeEventListener('fullscreenchange', bd.onFs);
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    bd.root.remove();
    bd = null;
  }

  // 보드 단축키 (라이트박스 단축키보다 먼저 처리)
  window.addEventListener('keydown', (e) => {
    if (!bd || e.altKey) return;
    const k = e.key.toLowerCase();
    const B = bd.B;
    if (isTyping(e)) { if (k === 'escape') { e.preventDefault(); e.stopImmediatePropagation(); bd.root.querySelector('.bmodal')?.remove(); } return; }
    if (bd.pvOn()) { // 발표 모드에서 크게 보는 중
      const f = { escape: bd.pvClose, arrowleft: () => bd.pvNav(-1), arrowright: () => bd.pvNav(1), ' ': () => bd.pvNav(1), arrowup: bd.pvClose }[k];
      if (f) { e.preventDefault(); e.stopImmediatePropagation(); f(); }
      return;
    }
    let act = null;
    if ((e.ctrlKey || e.metaKey) && k === 'z') act = bd.undo;
    else if ((e.ctrlKey || e.metaKey) && k === 'a') act = () => { B.order.forEach((i) => { if (bd.root.querySelector(`.tile[data-i="${i}"]`).style.display !== 'none') B.sel.add(i); }); bd.layout(); };
    else if (!e.ctrlKey && !e.metaKey) act = {
      escape: () => (B.present ? bd.present(false) : B.sel.size ? (B.sel.clear(), bd.layout()) : closeBoard()),
      g: closeBoard, p: () => bd.present(!B.present), delete: bd.removeSel, backspace: bd.removeSel,
      '+': () => bd.setW(B.W * 1.15), '=': () => bd.setW(B.W * 1.15), '-': () => bd.setW(B.W / 1.15),
    }[k];
    if (!act) return;
    e.preventDefault(); e.stopImmediatePropagation();
    act();
  }, true);

  // 라이트박스 단축키 (열려 있는 동안 사이트 단축키는 막음)
  window.addEventListener('keydown', (e) => {
    if (!lb || e.ctrlKey || e.metaKey || e.altKey || isTyping(e)) return;
    const k = e.key.toLowerCase();
    const map = {
      escape: closeLightbox, arrowleft: () => lb.nav(-1), arrowright: () => lb.nav(1),
      f: lb.fitView, 1: lb.oneToOne, r: lb.rotate, h: lb.flip, g: () => lb.S.items.length > 1 && openBoard(), c: () => lb.toggleCap(),
      '+': () => lb.zoomCenter(1.25), '=': () => lb.zoomCenter(1.25), '-': () => lb.zoomCenter(0.8),
    };
    if (!map[k]) return;
    e.preventDefault(); e.stopImmediatePropagation();
    map[k]();
  }, true);

  /* ── 컬러 탭 ── */
  const pickedList = () => GM_getValue('pickedColors', []);
  let curColor = null;
  async function eyedrop() {
    const ED = window.EyeDropper || (typeof unsafeWindow !== 'undefined' && unsafeWindow.EyeDropper);
    if (!ED) { toast('이 브라우저는 스포이드를 지원하지 않습니다'); return; }
    try {
      const { sRGBHex } = await new ED().open();
      const hx = sRGBHex.startsWith('#') ? sRGBHex.toLowerCase() : rgbToHex(sRGBHex).hex;
      GM_setValue('pickedColors', [hx, ...pickedList().filter((c) => c !== hx)].slice(0, 40));
      curColor = hx;
      GM_setClipboard(hx, 'text');
      toast(`${hx} 복사됨`);
      if (panel?.isConnected && tab === 'color') render();
    } catch (_) { /* 취소 */ }
  }

  function renderColor(body) {
    body.append(h('div', { class: 'hero' },
      h('div', { class: 'tx' }, h('b', { text: '화면에서 색 뽑기' }), '이미지·영상 위 어디든 클릭 · HEX가 바로 복사됩니다'),
      ib('pipette', '스포이드', eyedrop, 'pri', 'Alt+K')));

    const hist = pickedList();
    if (hist.length) {
      const hx = curColor && hist.includes(curColor) ? curColor : hist[0];
      const rgb = hexToRgb(hx);
      const badge = (label, bg) => {
        const r = contrast(rgb, bg);
        const grade = r >= 7 ? 'AAA' : r >= 4.5 ? 'AA' : r >= 3 ? '큰 글자만' : '부족';
        return h('span', { class: r >= 4.5 ? 'ok' : 'no', title: '대비 4.5 이상 = 자막·본문용 안전' }, `${label} ${r.toFixed(1)}`, h('i', { text: grade }));
      };
      const vrow = (v) => h('div', { class: 'vrow' }, h('span', { text: v }), h('button', { onclick: () => copy(v) }, '복사'));
      body.append(h('div', { class: 'pick' },
        h('div', { class: 'big', style: `background:${hx}` }),
        h('div', { class: 'vals' }, vrow(hx.toUpperCase()), vrow(`rgb(${rgb.join(', ')})`), vrow(hsl(rgb)),
          h('div', { class: 'ctr' }, badge('흰 글자', [255, 255, 255]), badge('검은 글자', [0, 0, 0])))));
      const row = h('div', { class: 'hist' });
      hist.slice(0, 24).forEach((c) => row.append(h('button', { class: c === hx ? 'on' : '', title: c, style: `background:${c}`, onclick: () => { curColor = c; render(); } })));
      body.append(h('h5', {}, '최근 색', h('span', { class: 'r' }, h('button', { class: 'ghost', onclick: () => { GM_setValue('pickedColors', []); curColor = null; render(); } }, '지우기'))), row);
    }

    const pal = pagePalette();
    const grid = h('div', { class: 'pal' });
    pal.forEach((c) => grid.append(h('button', { class: 'sw', title: '클릭 = 복사', onclick: () => copy(c.hex, `${c.hex} 복사`) }, h('i', { style: `background:${c.hex}` }), h('span', { text: c.hex }))));
    body.append(h('h5', {}, '이 페이지 팔레트', h('span', { class: 'r' },
      h('button', { class: 'ghost', onclick: () => copy(pal.map((c) => c.hex).join(' '), 'HEX 목록 복사') }, 'HEX'),
      h('button', { class: 'ghost', onclick: () => copy(`:root {\n${pal.map((c, i) => `  --color-${i + 1}: ${c.hex};`).join('\n')}\n}`, 'CSS 변수로 복사') }, 'CSS'))), grid);

    const vars = cssVars();
    if (vars.length) {
      const list = h('div', { class: 'vars' });
      vars.forEach(([k, v]) => list.append(h('div', { class: 'var' }, h('i', { style: `background:${v}` }), h('span', { title: k, text: k }), h('span', { text: v, style: 'flex:none;color:var(--sub)' }))));
      body.append(h('details', {}, h('summary', { text: `사이트 색 변수 ${vars.length}개` }), list,
        h('div', { style: 'padding:8px 0' }, h('button', { onclick: () => copy(vars.map(([k, v]) => `${k}: ${v};`).join('\n')) }, '변수 전체 복사'))));
    }
  }

  /* ── 폰트 탭 ── */
  function renderFont(body) {
    body.append(h('div', { class: 'hero' },
      h('div', { class: 'tx' }, h('b', { text: '글꼴 검사 모드' }), '글자에 마우스를 올리면 폰트·크기·행간·색 · 클릭하면 CSS 복사 · Esc 종료'),
      ib('type', '검사 시작', () => { togglePanel(false); setFontMode(true); }, 'pri', 'Alt+T')));
    const fonts = pageFonts();
    const total = fonts.reduce((a, [, e]) => a + e.chars, 0) || 1;
    body.append(h('h5', { text: `이 페이지 폰트 ${fonts.length}개 · 글자 비중순` }));
    fonts.slice(0, 12).forEach(([f, e]) => body.append(h('div', { class: 'font' },
      h('div', { class: 'top' }, h('b', { text: f }), h('span', { class: 'pct', text: `${Math.round((e.chars / total) * 100)}%` }), h('button', { onclick: () => copy(`font-family: ${e.stack};`) }, 'CSS 복사')),
      h('div', { class: 's', style: `font-family:${e.stack}`, text: '숏폼 자막 Aa 0123 가나다' }),
      h('div', { class: 'm', text: `굵기 ${[...e.weights].sort().join(' / ')} · 크기 ${[...e.sizes].sort((a, b) => a - b).slice(0, 8).join(', ')}px` }))));
    const faces = [...document.fonts].filter((f) => f.status === 'loaded');
    if (faces.length) {
      const names = [...new Set(faces.map((f) => `${f.family.replace(/"/g, '')} ${f.weight}`))].slice(0, 40);
      body.append(h('details', {}, h('summary', { text: `내려받은 웹폰트 ${names.length}종` }),
        h('p', { class: 'muted', text: names.join(' · ') }),
        h('p', { class: 'muted', text: '정확한 렌더링 폰트: Chrome 개발자도구 → Computed → Rendered Fonts. 상업적 사용은 라이선스를 직접 확인하세요.' })));
    }
  }

  /* ── 글꼴 검사 모드 ── */
  let fontMode = false, hl = null, ftip = null, fTarget = null;
  function setFontMode(on) {
    fontMode = on;
    ensureRoot();
    if (on) {
      hl = h('div', { class: 'hl' }); ftip = h('div', { class: 'ftip', style: 'display:none' });
      wrap.append(hl, ftip);
      toast('글꼴 검사 모드 — 클릭: CSS 복사 · Esc: 종료');
    } else { hl?.remove(); ftip?.remove(); hl = ftip = fTarget = null; }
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
      h('span', { class: 'k', text: `<${el.tagName.toLowerCase()}> 클릭 = CSS 복사` }));
    ftip.style.display = 'block';
    ftip.style.left = `${Math.min(e.clientX + 16, innerWidth - 300)}px`;
    ftip.style.top = `${Math.min(e.clientY + 16, innerHeight - 150)}px`;
  }, true);
  document.addEventListener('click', (e) => {
    if (!fontMode || (hostEl && e.composedPath().includes(hostEl))) return;
    e.preventDefault(); e.stopImmediatePropagation();
    const d = describe(fTarget || e.target);
    copy(`font-family: ${d.cs.fontFamily};\nfont-size: ${d.cs.fontSize};\nfont-weight: ${d.cs.fontWeight};\nline-height: ${d.cs.lineHeight};\nletter-spacing: ${d.cs.letterSpacing};\ncolor: ${d.col?.hex || d.cs.color};`, 'CSS 복사');
  }, true);

  /* ───────── 단축키 · 시작 ───────── */
  window.addEventListener('keydown', (e) => {
    if (fontMode && e.key === 'Escape') { e.preventDefault(); setFontMode(false); return; }
    if (!e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || isTyping(e)) return;
    const act = {
      KeyI: () => togglePanel(), KeyK: eyedrop, KeyT: () => setFontMode(!fontMode),
      KeyG: () => { // 페이지 이미지로 바로 레퍼런스 보드
        const g = galleryFor(document.body);
        if (g.length < 2) { toast('보드로 볼 이미지가 2장 이상 필요합니다'); return; }
        openLightbox(g, 0); openBoard();
      },
    }[e.code];
    if (!act) return;
    e.preventDefault(); e.stopImmediatePropagation();
    act();
  }, true);

  const boot = () => showFab();
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, { once: true }); else boot();
})();
