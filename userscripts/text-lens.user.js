// ==UserScript==
// @name         텍스트 렌즈 (맞춤법·글자 수·낭독 시간)
// @namespace    https://github.com/veryJune/veryjune.github.io
// @version      1.0.0
// @description  글자를 선택하고 Alt+W → 미니 창에서 글자 수·바이트·읽기/나레이션 낭독 시간, 자주 틀리는 표현·띄어쓰기·번역투·긴 문장·광고 위험 표현 즉시 검사, 바른(Bareun) API 정밀 맞춤법 검사, 수정본 복사·바꿔 넣기
// @author       veryJune
// @match        *://*/*
// @exclude      *://docs.google.com/*
// @exclude      *://*.figma.com/*
// @exclude      *://*.canva.com/*
// @run-at       document-start
// @grant        GM_xmlhttpRequest
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_setClipboard
// @grant        GM_registerMenuCommand
// @connect      api.bareun.ai
// @updateURL    https://raw.githubusercontent.com/veryJune/veryjune.github.io/main/userscripts/text-lens.user.js
// @downloadURL  https://raw.githubusercontent.com/veryJune/veryjune.github.io/main/userscripts/text-lens.user.js
// ==/UserScript==

(() => {
  'use strict';
  if (typeof window !== 'undefined' && window.top !== window.self && innerWidth < 300) return; // 광고 등 작은 iframe 제외

  /* ═════════ 1. 계산 (네트워크 없음) ═════════ */
  const HANGUL = /[가-힣]/g;
  function stats(text, sps) {
    const t = text.replace(/\r/g, '');
    const noSpace = t.replace(/\s/g, '');
    let bytes = 0;
    for (const ch of t) bytes += ch.charCodeAt(0) > 0x7f ? 2 : 1; // 공모전·문자 기준(한글 2바이트)
    const words = (t.match(/\S+/g) || []).length;
    const sentences = (t.match(/[^.!?。…\n]+[.!?。…]+|[^.!?。…\n]+$/gm) || []).filter((s) => s.trim()).length;
    const paragraphs = t.split(/\n\s*\n/).filter((p) => p.trim()).length;
    // 낭독 음절: 한글 1음절, 숫자 1자리 ≈ 1음절, 영단어 ≈ 2음절 + 문장마다 쉼 0.3초
    const syl = (t.match(HANGUL) || []).length + (t.match(/\d/g) || []).length + (t.match(/[A-Za-z]+/g) || []).length * 2;
    return {
      chars: [...t].length, noSpace: [...noSpace].length, bytes, words, sentences, paragraphs,
      readSec: Math.round((noSpace.length / 500) * 60),
      speakSec: syl ? syl / sps + Math.max(0, sentences - 1) * 0.3 : 0,
    };
  }
  const fmtSec = (s) => (s < 60 ? `${s.toFixed(s < 10 ? 1 : 0)}초` : `${Math.floor(s / 60)}분 ${Math.round(s % 60)}초`);

  /* ═════════ 2. 내장 검사 규칙 ═════════ */
  // 받침 확인 (한글 음절 분해)
  const jong = (ch) => { const c = ch.charCodeAt(0) - 0xac00; return c >= 0 && c < 11172 ? c % 28 : -1; };
  const hasL = (ch) => jong(ch) === 8; // ㄹ 받침

  // [틀린 표현, 바른 표현] — 단어 경계 안에서만 맞춤
  const WORDS = [
    ['몇일', '며칠'], ['몇 일', '며칠'], ['금새', '금세'], ['웬지', '왠지'], ['왠만', '웬만'], ['왠일', '웬일'], ['왠 일', '웬일'],
    ['어의없', '어이없'], ['어의가 없', '어이가 없'], ['희안', '희한'], ['설겆이', '설거지'], ['오랫만', '오랜만'], ['역활', '역할'],
    ['일일히', '일일이'], ['깨끗히', '깨끗이'], ['곰곰히', '곰곰이'], ['틈틈히', '틈틈이'], ['간간히', '간간이'], ['번번히', '번번이'],
    ['일찌기', '일찍이'], ['더우기', '더욱이'], ['짜집기', '짜깁기'], ['내노라', '내로라'], ['바램', '바람'], ['구지', '굳이'],
    ['닥달', '닦달'], ['뒤치닥거리', '뒤치다꺼리'], ['넓직', '널찍'], ['어떻해', '어떡해'], ['어떻하', '어떡하'],
    ['됬', '됐'], ['됫', '됐'], ['되요', '돼요'], ['안되요', '안 돼요'], ['되서', '돼서'], ['않되', '안 되'], ['않해', '안 해'], ['않하', '안 하'],
    ['읍니다', '습니다'], ['거에요', '거예요'], ['아니예요', '아니에요'], ['할려고', '하려고'], ['할려면', '하려면'], ['갈려고', '가려고'],
    ['볼려고', '보려고'], ['궂이', '굳이'], ['곰곰이 생각', '곰곰이 생각'], ['연애인', '연예인'], ['배게', '베개'], ['육계장', '육개장'],
    ['찌게', '찌개'], ['가르키', '가리키'], ['개구장이', '개구쟁이'], ['예기치 않', '예기치 않'], ['오도방정', '오두방정'],
    ['얼만큼', '얼마큼'], ['제작년', '재작년'], ['요컨데', '요컨대'], ['건데기', '건더기'], ['설레임', '설렘'], ['헤메', '헤매'],
    ['무릎쓰', '무릅쓰'], ['폐쇠', '폐쇄'], ['쇄신', '쇄신'], ['발자욱', '발자국'], ['핼쓱', '핼쑥'], ['사겼', '사귀었'], ['바꼈', '바뀌었'],
  ].filter(([a, b]) => a !== b).sort((a, b) => b[0].length - a[0].length); // 긴 표현 먼저 ("안되요"가 "되요"보다 우선)
  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // 어미·받침처럼 단어 중간에 붙는 것들. 나머지는 단어 첫머리에서만 맞춤 ("대구지하철"의 "구지" 오탐 방지)
  const SUFFIX = new Set(['됬', '됫', '되요', '되서', '읍니다', '거에요', '아니예요', '않되', '않해', '않하', '바꼈', '사겼']);

  // 번역투·군더더기: 제안만
  const STYLE = [
    [/에 대한|에 대해서?/g, '번역투', '"~에 대한"은 빼거나 "~을/를"로 바꿀 수 있는지 보세요'],
    [/[을를] 통해서?/g, '번역투', '"~로/~에서" 등으로 줄일 수 있는지 보세요'],
    [/하는 것이 가능/g, '번역투', '"할 수 있다"로 줄이세요'],
    [/에 있어서?/g, '번역투', '"~에서/~에"로 줄이세요'],
    [/되어지|되어진|되어져/g, '이중 피동', '"되/된/돼"로 줄이세요'],
    [/[가-힣]+어지게 되/g, '이중 피동', '피동이 겹쳤습니다'],
    [/것이다\./g, '군더더기', '"~다."로 끝내면 더 단단해집니다'],
  ];
  const AD = /(업계\s*최초|국내\s*최초|세계\s*최초|최초|최고|최저가|유일|1위|넘버원|No\.?\s?1|100\s?%|완벽|무조건|절대)/gi;

  function localCheck(text) {
    const items = [];
    const push = (i, len, fix, cat, note, auto = true) => {
      if (items.some((x) => i < x.i + x.len && x.i < i + len)) return; // 겹치면 앞의 것 우선
      items.push({ i, len, orig: text.substr(i, len), fix, cat, note, auto });
    };
    for (const [wrong, right] of WORDS) {
      const re = new RegExp(esc(wrong), 'g');
      let m;
      while ((m = re.exec(text))) {
        if (!SUFFIX.has(wrong) && /[가-힣]/.test(text[m.index - 1] || '')) continue;
        push(m.index, wrong.length, right, '맞춤법', '자주 틀리는 표현');
      }
    }
    // ~ㄹ께 → ~ㄹ게
    for (const m of text.matchAll(/([가-힣])께(?=요|[\s.,!?~]|$)/g)) if (hasL(m[1])) push(m.index + 1, 1, '게', '맞춤법', '"~ㄹ게"가 맞습니다');
    // 띄어쓰기: ㄹ 수 있다/없다, ㄹ 때, ㄹ 것, 는 것, 것 같다
    // (일거리·길거리·물때처럼 붙여 쓰는 말을 피하려고 흔한 어미 형태만)
    for (const m of text.matchAll(/(할|될|볼|갈|줄|쓸|을)(것|때)(?=[가-힣\s.,!?]|$)/g)) push(m.index + m[1].length, 0, ' ', '띄어쓰기', `"${m[1]} ${m[2]}"로 띄어 씁니다`);
    for (const m of text.matchAll(/(는|은|던|한|할)것/g)) push(m.index + m[1].length, 0, ' ', '띄어쓰기', '"것"은 앞말과 띄어 씁니다');
    for (const m of text.matchAll(/것같/g)) push(m.index + 1, 0, ' ', '띄어쓰기', '"것 같다"로 띄어 씁니다');
    for (const m of text.matchAll(/수(있|없)/g)) if (m.index > 0 && /[가-힣]/.test(text[m.index - 1]) && hasL(text[m.index - 1])) push(m.index + 1, 0, ' ', '띄어쓰기', '"수 있다/없다"로 띄어 씁니다');
    // 문장부호·공백
    for (const m of text.matchAll(/ {2,}/g)) push(m.index, m[0].length, ' ', '공백', '공백이 여러 칸입니다');
    for (const m of text.matchAll(/ +([.,!?])/g)) push(m.index, m[0].length - 1, '', '공백', '문장부호 앞 공백');
    for (const m of text.matchAll(/([가-힣][.,!?])(?=[가-힣])/g)) push(m.index + 2, 0, ' ', '공백', '문장부호 뒤에 띄어 씁니다');
    // 같은 단어 연속
    for (const m of text.matchAll(/(^|\s)([가-힣A-Za-z]{2,})\s+\2(?=\s|[.,!?]|$)/g)) push(m.index + m[1].length, m[2].length + 1 + m[2].length, m[2], '반복', '같은 단어가 연달아 나옵니다');
    // 제안만 (자동 적용 안 함)
    for (const [re, cat, note] of STYLE) for (const m of text.matchAll(re)) push(m.index, m[0].length, null, cat, note, false);
    for (const m of text.matchAll(AD)) push(m.index, m[0].length, null, '광고 표현', '근거(출처·기준일)가 없으면 표시광고 위험', false);
    // 긴 문장
    let pos = 0;
    for (const s of text.split(/(?<=[.!?。])\s+|\n/)) {
      const at = text.indexOf(s, pos); pos = at + s.length;
      if (s.replace(/\s/g, '').length > 60) items.push({ i: at, len: s.length, orig: s, fix: null, cat: '긴 문장', note: `${s.replace(/\s/g, '').length}자 — 둘로 나누면 읽기 쉬워집니다`, auto: false, whole: true });
    }
    return items.sort((a, b) => a.i - b.i);
  }

  /* ═════════ 3. 바른(Bareun) 정밀 검사 ═════════ */
  const CAT = { GRAMMER: '문법', WORD: '단어', SPACING: '띄어쓰기', STANDARD: '표준어', TYPO: '오타', FOREIGN_WORD: '외래어', CONFUSABLE_WORDS: '혼동어', SENTENCE: '문장', CONFIRM: '확인 필요' };
  function bareunCheck(text, key) {
    return new Promise((resolve, reject) => {
      GM_xmlhttpRequest({
        method: 'POST',
        url: 'https://api.bareun.ai/bareun.RevisionService/CorrectError',
        headers: { 'Content-Type': 'application/json', 'Connect-Protocol-Version': '1', 'api-key': key },
        data: JSON.stringify({ document: { content: text, language: 'ko_KR' }, encodingType: 'UTF16' }),
        timeout: 20000,
        onload: (r) => {
          let j = null;
          try { j = JSON.parse(r.responseText); } catch (_) { /* noop */ }
          if (r.status !== 200 || !j) {
            const msg = j?.message || r.statusText || `HTTP ${r.status}`;
            reject(new Error(r.status === 401 || r.status === 403 || /key|unauth/i.test(msg) ? 'API 키를 확인하세요' : msg));
            return;
          }
          const flat = (blocks) => blocks.flatMap((b) => (b.nested?.length ? flat(b.nested) : [b]));
          const items = flat(j.revisedBlocks || []).map((b) => {
            const rv = b.revisions?.[0] || {};
            return {
              i: b.origin?.beginOffset || 0, len: b.origin?.length ?? (b.origin?.content || '').length,
              orig: b.origin?.content || '', fix: b.revised, cat: CAT[rv.category] || '맞춤법',
              note: (j.helps?.[rv.helpId]?.comment || '').replace(/<[^>]+>/g, '').slice(0, 140), auto: true, src: 'bareun',
            };
          }).filter((x) => x.fix != null && x.fix !== x.orig);
          resolve({ items, revised: j.revised, tokens: j.tokensCount });
        },
        onerror: () => reject(new Error('서버에 연결하지 못했습니다')),
        ontimeout: () => reject(new Error('응답 시간 초과')),
      });
    });
  }

  if (typeof module !== 'undefined' && module.exports) { module.exports = { stats, localCheck }; return; }

  /* ═════════ 4. 미니 창 ═════════ */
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

  GM_registerMenuCommand('✍️ 텍스트 렌즈 열기 (Alt+W)', () => openLens());
  GM_registerMenuCommand(`🔑 바른 API 키 ${GM_getValue('bareunKey', '') ? '변경' : '입력'}`, () => askKey());
  function askKey() {
    const v = prompt('바른(bareun.ai) API 키를 입력하세요 (koba-로 시작). 이 PC의 Tampermonkey에만 저장됩니다.\n비우면 삭제됩니다.', GM_getValue('bareunKey', ''));
    if (v === null) return;
    GM_setValue('bareunKey', v.trim());
  }

  const SPEEDS = [['느림', 4.5], ['보통', 5.5], ['빠름', 6.5]];

  const CSS = `
  :host{all:initial}
  *{box-sizing:border-box}
  .w{--bg:#fff;--bg2:#f5f5f7;--bg3:#ebebef;--fg:#1d1d1f;--sub:#6e6e73;--line:rgba(0,0,0,.09);--acc:#0a84ff;--ok:#1f9d4c;--warn:#c2410c;--mark:rgba(255,159,10,.28);
    position:fixed;z-index:2147483646;width:min(440px,calc(100vw - 24px));max-height:min(640px,calc(100vh - 24px));display:flex;flex-direction:column;border-radius:16px;overflow:hidden;
    background:var(--bg);color:var(--fg);border:1px solid var(--line);box-shadow:0 24px 64px rgba(0,0,0,.22),0 2px 6px rgba(0,0,0,.08);
    font:13px/1.5 -apple-system,BlinkMacSystemFont,"Pretendard","Malgun Gothic",sans-serif;-webkit-font-smoothing:antialiased;animation:in .16s ease}
  @media (prefers-color-scheme:dark){.w{--bg:#1c1c1e;--bg2:#2a2a2d;--bg3:#343438;--fg:#f2f2f7;--sub:#98989f;--line:rgba(255,255,255,.1);--ok:#4ade80;--warn:#fb923c;--mark:rgba(255,159,10,.3)}}
  @keyframes in{from{opacity:0;transform:translateY(6px)}}
  .hd{display:flex;align-items:center;gap:8px;padding:10px 12px;cursor:move;border-bottom:1px solid var(--line);user-select:none}
  .hd b{margin-right:auto;font-size:13.5px}
  button{all:unset;cursor:pointer;box-sizing:border-box;display:inline-flex;align-items:center;justify-content:center;gap:5px;height:30px;padding:0 11px;border-radius:9px;
    font:inherit;font-size:12.5px;font-weight:550;color:var(--fg);background:var(--bg2);white-space:nowrap}
  button:hover{background:var(--bg3)} button.pri{background:var(--acc);color:#fff} button.ghost{background:transparent;color:var(--sub)} button:disabled{opacity:.45;cursor:default}
  .body{overflow:auto;padding:12px;display:flex;flex-direction:column;gap:10px}
  textarea{width:100%;min-height:96px;max-height:220px;resize:vertical;padding:10px;border-radius:10px;border:1px solid var(--line);background:var(--bg2);color:var(--fg);font:13.5px/1.6 inherit;font-family:inherit;outline:none}
  textarea:focus{border-color:var(--acc)}
  .stats{display:grid;grid-template-columns:repeat(3,1fr);gap:6px}
  .st{padding:7px 9px;border-radius:10px;background:var(--bg2)} .st small{display:block;color:var(--sub);font-size:11px} .st b{font-size:15px;font-variant-numeric:tabular-nums}
  .time{display:flex;align-items:center;gap:8px;padding:8px 10px;border-radius:10px;background:var(--bg2);font-size:12.5px}
  .time b{font-variant-numeric:tabular-nums} .time .sp{margin-left:auto}
  .seg{display:inline-flex;padding:2px;border-radius:8px;background:var(--bg3)} .seg button{height:24px;padding:0 8px;font-size:11.5px;background:transparent;color:var(--sub)} .seg button.on{background:var(--bg);color:var(--fg)}
  .row{display:flex;flex-wrap:wrap;gap:6px;align-items:center}
  .sum{font-size:12px;color:var(--sub)} .sum b{color:var(--fg)}
  .pv{padding:10px;border-radius:10px;border:1px solid var(--line);font-size:13.5px;line-height:1.75;white-space:pre-wrap;word-break:keep-all;max-height:160px;overflow:auto}
  mark{background:var(--mark);color:inherit;border-radius:3px;padding:0 1px;cursor:pointer} mark.ins{background:none;border-left:2px solid var(--warn);padding:0;margin:0 1px}
  mark.style{background:none;text-decoration:underline wavy var(--sub) 1px;text-underline-offset:3px}
  .list{display:flex;flex-direction:column;gap:6px}
  .it{display:flex;gap:8px;align-items:flex-start;padding:8px 10px;border-radius:10px;background:var(--bg2)}
  .it .tag{flex:none;padding:1px 7px;border-radius:999px;font-size:10.5px;font-weight:650;background:var(--bg3);color:var(--sub);margin-top:1px}
  .it .tag.b{background:rgba(10,132,255,.14);color:var(--acc)}
  .it .tx{flex:1;min-width:0} .it .ch{font-size:13px} .it .ch s{color:var(--sub)} .it .ch ins{text-decoration:none;color:var(--ok);font-weight:650}
  .it .nt{font-size:11.5px;color:var(--sub)} .it button{height:26px;padding:0 9px;font-size:11.5px;background:var(--bg)}
  .ft{display:flex;flex-wrap:wrap;gap:6px;padding:10px 12px;border-top:1px solid var(--line)}
  .ft .sp{margin-left:auto}
  .keybox{padding:10px;border-radius:10px;background:var(--bg2);font-size:12px;color:var(--sub)} .keybox input{width:100%;margin:6px 0;height:30px;padding:0 9px;border-radius:8px;border:1px solid var(--line);background:var(--bg);color:var(--fg);font:inherit}
  .err{color:var(--warn);font-size:12px}
  .toast{position:absolute;left:50%;bottom:62px;transform:translateX(-50%);padding:6px 12px;border-radius:999px;background:#1d1d1f;color:#fff;font-size:12px;pointer-events:none}
  `;

  let host = null, root = null, win = null, state = null;

  function captureSource() {
    const a = document.activeElement;
    if (a && /^(TEXTAREA|INPUT)$/.test(a.tagName) && typeof a.selectionStart === 'number') {
      const s = a.selectionStart, e = a.selectionEnd;
      return { kind: 'field', el: a, s: s === e ? 0 : s, e: s === e ? a.value.length : e, text: s === e ? a.value : a.value.slice(s, e) };
    }
    const sel = getSelection();
    if (sel && sel.rangeCount && String(sel).trim()) {
      const range = sel.getRangeAt(0).cloneRange();
      const ce = (range.commonAncestorContainer.nodeType === 1 ? range.commonAncestorContainer : range.commonAncestorContainer.parentElement)?.closest('[contenteditable=""],[contenteditable="true"]');
      return { kind: ce ? 'editable' : 'page', range, el: ce, text: String(sel), rect: range.getBoundingClientRect() };
    }
    return { kind: 'none', text: '' };
  }

  function openLens() {
    const src = captureSource();
    if (!host) {
      host = h('div', { 'data-tlens': '' });
      root = host.attachShadow({ mode: 'open' });
      try { const sh = new CSSStyleSheet(); sh.replaceSync(CSS); root.adoptedStyleSheets = [sh]; } catch (_) { root.append(h('style', { text: CSS })); }
      document.documentElement.append(host);
    }
    win?.remove();
    state = { src, text: src.text, sps: GM_getValue('sps', 5.5), remote: null, busy: false, err: '' };
    build();
    // 위치: 선택 영역 아래 (없으면 오른쪽 위)
    const r = src.rect || src.el?.getBoundingClientRect?.();
    const W = Math.min(440, innerWidth - 24);
    const left = r ? Math.min(Math.max(12, r.left), innerWidth - W - 12) : innerWidth - W - 16;
    const top = r ? (r.bottom + 12 + 480 < innerHeight ? r.bottom + 12 : Math.max(12, r.top - 12 - Math.min(560, innerHeight - 24))) : 72;
    Object.assign(win.style, { left: `${left}px`, top: `${Math.max(12, top)}px` });
    win.querySelector('textarea').focus();
  }

  function closeLens() { win?.remove(); win = null; state = null; }

  function toast(msg) {
    if (!win) return;
    win.querySelector('.toast')?.remove();
    const t = h('div', { class: 'toast', text: msg });
    win.append(t); setTimeout(() => t.remove(), 1600);
  }

  function build() {
    const ta = h('textarea', { placeholder: '여기에 입력하거나 붙여넣으세요', spellcheck: 'false' });
    ta.value = state.text;
    const body = h('div', { class: 'body' });
    const ft = h('div', { class: 'ft' });
    const hd = h('div', { class: 'hd' }, h('b', { text: '텍스트 렌즈' }), h('button', { class: 'ghost', title: '닫기 (Esc)', onclick: closeLens }, '✕'));
    win = h('div', { class: 'w' }, hd, body, ft);
    root.append(win);

    // 헤더 드래그
    let d = null;
    hd.addEventListener('pointerdown', (e) => { if (e.target.closest('button')) return; d = { x: e.clientX - win.offsetLeft, y: e.clientY - win.offsetTop }; hd.setPointerCapture(e.pointerId); });
    hd.addEventListener('pointermove', (e) => { if (d) Object.assign(win.style, { left: `${e.clientX - d.x}px`, top: `${e.clientY - d.y}px` }); });
    hd.addEventListener('pointerup', () => { d = null; });

    const dyn = h('div', { style: 'display:contents' });
    body.append(ta, dyn);
    let t = 0;
    ta.addEventListener('input', () => { state.text = ta.value; state.remote = null; clearTimeout(t); t = setTimeout(renderDyn, 150); });
    state.ta = ta; state.dyn = dyn; state.ft = ft;
    renderDyn();
  }

  function allItems() {
    const local = localCheck(state.text);
    if (!state.remote) return local;
    // 바른 결과 우선, 겹치는 내장 결과는 제외
    const rem = state.remote.items;
    return [...rem, ...local.filter((x) => !rem.some((r) => x.i < r.i + Math.max(r.len, 1) && r.i < x.i + Math.max(x.len, 1)))].sort((a, b) => a.i - b.i);
  }

  function applyFixes(text, items) {
    let out = text;
    [...items].filter((x) => x.auto && x.fix != null).sort((a, b) => b.i - a.i).forEach((x) => { out = out.slice(0, x.i) + x.fix + out.slice(x.i + x.len); });
    return out;
  }

  function setText(v) { state.text = v; state.ta.value = v; state.remote = null; renderDyn(); }

  function renderDyn() {
    const { dyn, ft } = state;
    const s = stats(state.text, state.sps);
    const items = allItems();
    const fixable = items.filter((x) => x.auto && x.fix != null);
    const st = (label, v) => h('div', { class: 'st' }, h('small', { text: label }), h('b', { text: v.toLocaleString() }));
    dyn.replaceChildren(
      h('div', { class: 'stats' }, st('글자 (공백 포함)', s.chars), st('공백 제외', s.noSpace), st('바이트', s.bytes), st('단어', s.words), st('문장', s.sentences), st('문단', s.paragraphs)),
      h('div', { class: 'time' }, '읽기 ', h('b', { text: fmtSec(s.readSec) }), ' · 나레이션 ', h('b', { text: fmtSec(s.speakSec) }),
        h('span', { class: 'sp' }), h('div', { class: 'seg' }, SPEEDS.map(([l, v]) => h('button', { class: state.sps === v ? 'on' : '', title: `초당 ${v}음절`, onclick: () => { state.sps = v; GM_setValue('sps', v); renderDyn(); } }, l)))));

    if (state.text.trim()) {
      // 미리보기: 걸린 곳 표시
      const pv = h('div', { class: 'pv' });
      let pos = 0;
      for (const x of items.filter((y) => !y.whole)) {
        if (x.i < pos) continue;
        pv.append(state.text.slice(pos, x.i));
        const m = h('mark', { class: x.len === 0 ? 'ins' : x.auto ? '' : 'style', title: `${x.cat}: ${x.note || ''}${x.fix != null ? ` → "${x.fix}"` : ''}` }, x.len ? state.text.substr(x.i, x.len) : '');
        if (x.auto && x.fix != null) m.addEventListener('click', () => setText(applyFixes(state.text, [x])));
        pv.append(m); pos = x.i + x.len;
      }
      pv.append(state.text.slice(pos));
      const remoteNote = state.busy ? '바른 정밀 검사 중…' : state.remote ? `바른 정밀 검사 완료 (${state.remote.tokens || 0}어절)` : '내장 검사';
      dyn.append(...[h('div', { class: 'sum' }, h('b', { text: items.length ? `${items.length}곳 확인` : '걸린 곳 없음' }), ` · 자동 수정 가능 ${fixable.length} · ${remoteNote}`),
        state.err ? h('div', { class: 'err', text: `바른 검사 실패: ${state.err}` }) : null, pv].filter(Boolean));
      const list = h('div', { class: 'list' });
      items.slice(0, 80).forEach((x) => list.append(h('div', { class: 'it' },
        h('span', { class: `tag ${x.src === 'bareun' ? 'b' : ''}`, text: x.cat }),
        h('div', { class: 'tx' },
          h('div', { class: 'ch' }, x.whole ? `${x.orig.slice(0, 38)}…` : h('s', { text: x.orig || '∅' }), x.fix != null ? [' → ', h('ins', { text: x.fix === ' ' ? '(띄어쓰기)' : x.fix || '(삭제)' })] : null),
          x.note ? h('div', { class: 'nt', text: x.note }) : null),
        x.auto && x.fix != null ? h('button', { onclick: () => setText(applyFixes(state.text, [x])) }, '적용') : null)));
      dyn.append(list);
      if (!GM_getValue('bareunKey', '') ) {
        const inp = h('input', { placeholder: 'koba-로 시작하는 API 키' });
        dyn.append(h('div', { class: 'keybox' }, '정밀 맞춤법 검사는 바른(bareun.ai) API 키가 필요합니다. 가입·이메일 인증 후 "내정보"에서 확인. 키는 이 PC에만 저장됩니다.', inp,
          h('button', { onclick: () => { GM_setValue('bareunKey', inp.value.trim()); renderDyn(); } }, '키 저장')));
      }
    }

    const canReplace = ['field', 'editable'].includes(state.src.kind);
    ft.replaceChildren(...[
      h('button', { class: 'pri', disabled: !state.text.trim() || state.busy || !GM_getValue('bareunKey', ''), onclick: runRemote, title: '원문을 바른 서버로 보내 검사합니다' }, state.busy ? '검사 중…' : '정밀 검사 (바른)'),
      h('button', { disabled: !fixable.length, onclick: applyAll }, `모두 적용${fixable.length ? ` ${fixable.length}` : ''}`),
      h('span', { class: 'sp' }),
      h('button', { onclick: () => { GM_setClipboard(state.text, 'text'); toast('복사했습니다'); } }, '복사'),
      canReplace ? h('button', { onclick: replaceSource, title: '원래 입력칸의 선택 부분을 지금 글로 바꿉니다' }, '바꿔 넣기') : null,
      h('button', { class: 'ghost', title: 'Gemini/Claude 사이드패널에 붙여 넣을 교정 요청문', onclick: () => { GM_setClipboard(aiPrompt(state.text), 'text'); toast('AI 교정 요청문을 복사했습니다'); } }, 'AI 요청문')].filter(Boolean));
  }

  // 바른 결과가 있으면 그 교정문을 바탕으로, 남은 내장 자동 수정까지 한 번에
  function applyAll() {
    const base = state.remote?.revised || state.text;
    setText(applyFixes(base, localCheck(base).filter((x) => x.auto && x.fix != null)));
  }

  async function runRemote() {
    const key = GM_getValue('bareunKey', '');
    if (!key || !state.text.trim()) return;
    state.busy = true; state.err = ''; renderDyn();
    const text = state.text;
    try {
      const r = await bareunCheck(text.slice(0, 5000), key);
      if (state && state.text === text) state.remote = r;
      if (text.length > 5000) state.err = '5,000자까지만 검사했습니다';
    } catch (e) { if (state) state.err = e.message; }
    if (!state) return;
    state.busy = false; renderDyn();
  }

  function replaceSource() {
    const src = state.src, v = state.text;
    try {
      if (src.kind === 'field') {
        src.el.focus();
        src.el.setRangeText(v, src.s, src.e, 'end');
        src.el.dispatchEvent(new Event('input', { bubbles: true }));
      } else if (src.kind === 'editable') {
        const sel = getSelection(); sel.removeAllRanges(); sel.addRange(src.range);
        src.el.focus();
        if (!document.execCommand('insertText', false, v)) throw new Error('insertText');
      }
      closeLens();
    } catch (_) { GM_setClipboard(v, 'text'); toast('이 입력칸은 직접 바꿀 수 없어 복사했습니다 (Ctrl+V)'); }
  }

  const aiPrompt = (t) => `다음 글의 맞춤법·띄어쓰기·문법을 교정해줘. 의미와 말투는 그대로 두고, 고친 전문을 먼저 보여준 다음 "원문 → 수정 (이유)" 목록을 붙여줘. 확신이 없는 부분은 [확인 필요]로 표시해줘.\n\n---\n${t}`;

  // 미니 창 안 입력은 사이트 단축키(유튜브 K·J 등)로 새지 않게 — 기본 입력 동작은 그대로
  ['keydown', 'keypress', 'keyup'].forEach((type) => window.addEventListener(type, (e) => {
    if (!host || !e.composedPath().includes(host)) return;
    e.stopImmediatePropagation();
    if (type === 'keydown' && e.key === 'Escape') closeLens();
  }, true));

  window.addEventListener('keydown', (e) => {
    if (e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && e.code === 'KeyW') {
      if (host && e.composedPath().includes(host)) { e.preventDefault(); closeLens(); return; }
      e.preventDefault(); e.stopImmediatePropagation();
      win ? closeLens() : openLens();
    }
  }, true);
})();
