// ==UserScript==
// @name         텍스트 렌즈 (맞춤법·글자 수·낭독 시간)
// @namespace    https://github.com/veryJune/veryjune.github.io
// @version      1.1.0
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
    for (const m of text.matchAll(/(할|될|볼|갈|줄|쓸|을)수(?=\s?[있없])/g)) push(m.index + m[1].length, 0, ' ', '띄어쓰기', `"${m[1]} 수"로 띄어 씁니다 (의존 명사)`);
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
    for (const c of kids.flat(Infinity)) if (c != null && c !== false) el.append(c.nodeType ? c : String(c));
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
  .w{--bg:#fff;--bg2:#f5f5f7;--bg3:#e9e9ee;--fg:#1d1d1f;--sub:#6e6e73;--line:rgba(0,0,0,.09);--acc:#0a84ff;--ok:#1f9d4c;--warn:#c2410c;
    --mark:rgba(255,159,10,.32);--mark2:rgba(255,159,10,.6);--sty:#8e8e93;--scroll:rgba(0,0,0,.22);
    position:fixed;z-index:2147483646;display:flex;flex-direction:column;border-radius:16px;overflow:hidden;resize:both;
    min-width:360px;min-height:340px;max-width:calc(100vw - 16px);max-height:calc(100vh - 16px);
    background:var(--bg);color:var(--fg);border:1px solid var(--line);box-shadow:0 24px 64px rgba(0,0,0,.24),0 2px 6px rgba(0,0,0,.08);
    font:13px/1.5 -apple-system,BlinkMacSystemFont,"Pretendard","Malgun Gothic",sans-serif;-webkit-font-smoothing:antialiased;animation:in .16s ease}
  @media (prefers-color-scheme:dark){.w{--bg:#1c1c1e;--bg2:#262629;--bg3:#323236;--fg:#f2f2f7;--sub:#98989f;--line:rgba(255,255,255,.1);--ok:#4ade80;--warn:#fb923c;
    --mark:rgba(255,159,10,.34);--mark2:rgba(255,159,10,.7);--sty:#8e8e93;--scroll:rgba(255,255,255,.22)}}
  @keyframes in{from{opacity:0;transform:translateY(6px)}}
  *{scrollbar-width:thin;scrollbar-color:var(--scroll) transparent}
  ::-webkit-scrollbar{width:10px;height:10px} ::-webkit-scrollbar-track{background:transparent}
  ::-webkit-scrollbar-thumb{background:var(--scroll);border-radius:10px;border:3px solid transparent;background-clip:content-box}
  ::-webkit-resizer{background:transparent}

  .hd{flex:none;display:flex;align-items:center;gap:8px;padding:10px 10px 10px 14px;cursor:move;user-select:none}
  .hd b{font-size:13.5px} .hd .sp{margin-left:auto}
  button{all:unset;cursor:pointer;box-sizing:border-box;display:inline-flex;align-items:center;justify-content:center;gap:5px;height:32px;padding:0 12px;border-radius:10px;
    font:inherit;font-size:12.5px;font-weight:600;color:var(--fg);background:var(--bg2);white-space:nowrap}
  button:hover{background:var(--bg3)} button.pri{background:var(--acc);color:#fff} button.pri:hover{filter:brightness(1.08)}
  button.ghost{background:transparent;color:var(--sub)} button.ghost:hover{background:var(--bg2);color:var(--fg)} button:disabled{opacity:.4;cursor:default}
  button.x{width:30px;height:30px;padding:0}

  /* 요약 한 줄 */
  .meta{flex:none;display:flex;flex-wrap:wrap;align-items:center;gap:4px 12px;padding:0 14px 10px;color:var(--sub);font-size:12px;font-variant-numeric:tabular-nums}
  .meta b{color:var(--fg);font-size:13px;font-weight:700} .meta .big b{font-size:15px}
  .meta .dot{width:3px;height:3px;border-radius:50%;background:var(--sub);opacity:.5}
  .meta .sp{margin-left:auto}
  .seg{display:inline-flex;padding:2px;border-radius:8px;background:var(--bg2)} .seg button{height:22px;padding:0 8px;font-size:11px;font-weight:600;background:transparent;color:var(--sub)}
  .seg button.on{background:var(--bg);color:var(--fg);box-shadow:0 1px 2px rgba(0,0,0,.12)}

  /* 글 상자: 입력창 뒤에 같은 글을 깔고 걸린 곳만 칠함 */
  .ed{position:relative;flex:1 1 55%;min-height:110px;margin:0 14px;border-radius:12px;background:var(--bg2);border:1px solid var(--line);overflow:hidden}
  .ed:focus-within{border-color:var(--acc)}
  .ed .bd,.ed textarea{position:absolute;inset:0;margin:0;padding:12px 14px;border:0;font:14px/1.75 -apple-system,BlinkMacSystemFont,"Pretendard","Malgun Gothic",sans-serif;
    letter-spacing:0;white-space:pre-wrap;overflow-wrap:break-word;word-break:normal;overflow-y:scroll;scrollbar-gutter:stable;tab-size:4}
  .ed .bd{color:transparent;pointer-events:none}
  .ed textarea{width:100%;height:100%;background:transparent;color:var(--fg);caret-color:var(--fg);resize:none;outline:none}
  .bd mark{color:transparent;background:var(--mark);border-radius:3px}
  .bd mark.on{background:var(--mark2);box-shadow:0 0 0 2px var(--mark2)}
  .bd mark.ins{background:none;box-shadow:0 0 0 1.5px var(--warn);border-radius:1px} /* 폭 0이라 글자 배치는 그대로 */
  .bd mark.sty{background:none;text-decoration:underline wavy var(--sty);text-decoration-thickness:1px;text-underline-offset:4px}
  .bd mark.long{background:none;text-decoration:underline dotted var(--sty);text-underline-offset:5px}

  /* 결과 */
  .res{flex:1 1 45%;min-height:80px;overflow-y:auto;padding:10px 14px 6px}
  .sec{display:flex;align-items:center;gap:8px;margin:2px 0 6px;font-size:12px;color:var(--sub)}
  .sec b{color:var(--fg);font-size:12.5px} .sec .sp{margin-left:auto} .sec .ok{color:var(--ok)} .sec .err{color:var(--warn)}
  .it{display:grid;grid-template-columns:auto 1fr auto;align-items:center;gap:4px 10px;padding:7px 8px 7px 10px;border-radius:10px;cursor:pointer}
  .it:hover{background:var(--bg2)}
  .tag{padding:1px 7px;border-radius:999px;font-size:10.5px;font-weight:700;background:var(--bg3);color:var(--sub);white-space:nowrap}
  .tag.b{background:rgba(10,132,255,.16);color:var(--acc)}
  .ch{min-width:0;font-size:13.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .ch s{color:var(--sub)} .ch .arr{color:var(--sub);margin:0 5px} .ch ins{text-decoration:none;color:var(--ok);font-weight:700}
  .nt{grid-column:2/4;font-size:11.5px;color:var(--sub);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;margin-top:-2px}
  .it button{height:26px;padding:0 10px;font-size:11.5px;background:var(--bg)} .it:hover button{background:var(--bg3)}
  details{margin-top:6px} summary{cursor:pointer;list-style:none;padding:6px 0;font-size:12px;color:var(--sub)} summary::-webkit-details-marker{display:none}
  summary b{color:var(--fg)} summary::before{content:"▸ ";} details[open] summary::before{content:"▾ "}
  .empty{padding:10px 2px;color:var(--sub);font-size:12.5px}
  .keybox{margin:6px 0 4px;padding:10px;border-radius:10px;background:var(--bg2);font-size:12px;color:var(--sub);display:flex;flex-wrap:wrap;gap:6px;align-items:center}
  .keybox input{flex:1;min-width:160px;height:30px;padding:0 9px;border-radius:8px;border:1px solid var(--line);background:var(--bg);color:var(--fg);font:inherit}

  .ft{flex:none;display:flex;flex-wrap:wrap;align-items:center;gap:6px;padding:10px 14px;border-top:1px solid var(--line)}
  .ft .sp{margin-left:auto}
  .toast{position:absolute;left:50%;bottom:64px;transform:translateX(-50%);padding:6px 12px;border-radius:999px;background:#1d1d1f;color:#fff;font-size:12px;pointer-events:none}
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
    state = { src, text: src.text, sps: GM_getValue('sps', 5.5), remote: null, busy: false, err: '', hot: -1 };
    build();
    // 크기: 마지막으로 조절한 크기 기억, 처음엔 글 길이에 맞춰
    const saved = GM_getValue('lensSize', null);
    const W = Math.min(saved?.w || 520, innerWidth - 16);
    const Hh = Math.min(saved?.h || Math.max(420, Math.min(640, 380 + Math.ceil(src.text.length / 40) * 22)), innerHeight - 16);
    const r = src.rect || src.el?.getBoundingClientRect?.();
    const left = r ? Math.min(Math.max(8, r.left), innerWidth - W - 8) : innerWidth - W - 16;
    let top = r ? r.bottom + 10 : 64;
    if (top + Hh > innerHeight - 8) top = r ? Math.max(8, r.top - 10 - Hh) : 8;
    if (top + Hh > innerHeight - 8) top = Math.max(8, innerHeight - Hh - 8);
    Object.assign(win.style, { left: `${left}px`, top: `${top}px`, width: `${W}px`, height: `${Hh}px` });
    // 크기 조절하면 기억
    let rt = 0;
    new ResizeObserver(() => { clearTimeout(rt); rt = setTimeout(() => { if (win) GM_setValue('lensSize', { w: win.offsetWidth, h: win.offsetHeight }); }, 400); }).observe(win);
    state.ta.focus();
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
    const bd = h('div', { class: 'bd' });
    const ed = h('div', { class: 'ed' }, bd, ta);
    const meta = h('div', { class: 'meta' });
    const res = h('div', { class: 'res' });
    const ft = h('div', { class: 'ft' });
    const seg = h('div', { class: 'seg', title: '나레이션 속도' });
    const hd = h('div', { class: 'hd' }, h('b', { text: '텍스트 렌즈' }), h('span', { class: 'sp' }), seg,
      h('button', { class: 'ghost x', title: '닫기 (Esc)', onclick: closeLens }, '✕'));
    win = h('div', { class: 'w' }, hd, meta, ed, res, ft);
    root.append(win);

    // 헤더 드래그
    let d = null;
    hd.addEventListener('pointerdown', (e) => { if (e.target.closest('button')) return; d = { x: e.clientX - win.offsetLeft, y: e.clientY - win.offsetTop }; hd.setPointerCapture(e.pointerId); });
    hd.addEventListener('pointermove', (e) => { if (d) Object.assign(win.style, { left: `${e.clientX - d.x}px`, top: `${e.clientY - d.y}px` }); });
    hd.addEventListener('pointerup', () => { d = null; });

    ta.addEventListener('scroll', () => { bd.scrollTop = ta.scrollTop; });
    let t = 0;
    ta.addEventListener('input', () => { state.text = ta.value; state.remote = null; paintMarks(localCheck(state.text)); clearTimeout(t); t = setTimeout(renderDyn, 180); });
    Object.assign(state, { ta, bd, meta, res, ft, seg });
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

  // 글 상자 뒤에 걸린 곳 칠하기
  function paintMarks(items) {
    if (!state) return;
    const { bd, text } = state;
    const nodes = [];
    let pos = 0;
    items.filter((x) => !x.whole).forEach((x, k) => {
      if (x.i < pos) return;
      nodes.push(text.slice(pos, x.i));
      nodes.push(h('mark', { class: `${x.len === 0 ? 'ins' : !x.auto ? 'sty' : ''} ${state.hot === k ? 'on' : ''}`, 'data-k': k }, x.len ? text.substr(x.i, x.len) : '​'));
      pos = x.i + x.len;
    });
    nodes.push(text.slice(pos), '\n​');
    bd.replaceChildren(...nodes);
    bd.scrollTop = state.ta.scrollTop;
  }

  // 결과 항목 클릭 → 글 상자에서 그 위치 선택
  function focusItem(x) {
    const ta = state.ta;
    ta.focus();
    ta.setSelectionRange(x.i, x.i + x.len); // 크롬이 선택 위치로 스크롤해 줌 (뒤 배경은 scroll 이벤트로 따라감)
  }

  function renderDyn() {
    if (!state) return; // 창을 닫은 뒤 늦게 도착한 갱신 무시
    const { meta, res, ft } = state;
    const s = stats(state.text, state.sps);
    const items = allItems();
    const marks = items.filter((x) => !x.whole);
    const fix = items.filter((x) => x.auto && x.fix != null);
    const tips = items.filter((x) => !(x.auto && x.fix != null));
    paintMarks(items);

    // 요약 한 줄: 가장 많이 보는 숫자만 크게
    const dot = () => h('span', { class: 'dot' });
    meta.replaceChildren(
      h('span', { class: 'big' }, h('b', { text: s.chars.toLocaleString() }), '자'), dot(),
      h('span', {}, '공백 제외 ', h('b', { text: s.noSpace.toLocaleString() })), dot(),
      h('span', { title: '한글 2바이트 기준 (공모전·문자)' }, h('b', { text: s.bytes.toLocaleString() }), ' B'), dot(),
      h('span', { title: `단어 ${s.words} · 문장 ${s.sentences} · 문단 ${s.paragraphs}` }, `문장 ${s.sentences} · 문단 ${s.paragraphs}`),
      h('span', { class: 'sp' }),
      h('span', {}, '읽기 ', h('b', { text: fmtSec(s.readSec) })), dot(),
      h('span', { title: `나레이션 속도: 초당 ${state.sps}음절 (위 오른쪽에서 변경)` }, '나레이션 ', h('b', { text: fmtSec(s.speakSec) })));
    state.seg.replaceChildren(...SPEEDS.map(([l, v]) => h('button', { class: state.sps === v ? 'on' : '', title: `나레이션 속도: 초당 ${v}음절`, onclick: () => { state.sps = v; GM_setValue('sps', v); renderDyn(); } }, l)));

    // 빈칸 넣기·한 글자 수정은 앞뒤 글자를 붙여 보여줌: "할수있다 → 할 수있다"
    const view = (x) => {
      if (x.whole || x.fix == null || (x.len >= 2 && x.fix.trim())) return [x.orig, x.fix];
      const t = state.text;
      let a = x.i, b = x.i + x.len;
      while (a > 0 && x.i - a < 4 && !/\s/.test(t[a - 1])) a--;
      while (b < t.length && b - (x.i + x.len) < 4 && !/\s/.test(t[b])) b++;
      return [t.slice(a, b), t.slice(a, x.i) + x.fix + t.slice(x.i + x.len, b)];
    };
    const row = (x) => {
      const k = marks.indexOf(x);
      const [vo, vf] = view(x);
      const el = h('div', { class: 'it', title: x.note || '', onclick: () => focusItem(x) },
        h('span', { class: `tag ${x.src === 'bareun' ? 'b' : ''}`, text: x.cat }),
        h('div', { class: 'ch' }, x.whole ? `${x.orig.slice(0, 40)}…` : [h('s', { text: vo || '(빈칸)' }), x.fix != null ? [h('span', { class: 'arr', text: '→' }), h('ins', { text: vf.trim() ? vf : '(공백 삭제)' })] : null]),
        x.auto && x.fix != null ? h('button', { onclick: (e) => { e.stopPropagation(); setText(applyFixes(state.text, [x])); } }, '적용') : h('span'),
        x.note ? h('div', { class: 'nt', text: x.note }) : null);
      el.addEventListener('mouseenter', () => { state.hot = k; paintMarks(items); });
      el.addEventListener('mouseleave', () => { state.hot = -1; paintMarks(items); });
      return el;
    };
    const status = state.busy ? h('span', {}, '바른 검사 중…') : state.err ? h('span', { class: 'err', text: state.err }) : state.remote ? h('span', { class: 'ok', text: `바른 검사 완료 · ${state.remote.tokens || 0}어절` }) : h('span', { text: '내장 검사' });
    const kids = [];
    if (!state.text.trim()) kids.push(h('div', { class: 'empty', text: '글을 입력하거나 붙여넣으면 바로 검사합니다.' }));
    else {
      kids.push(h('div', { class: 'sec' }, h('b', { text: fix.length ? `고칠 곳 ${fix.length}` : '고칠 곳 없음' }), h('span', { class: 'sp' }), status));
      fix.forEach((x) => kids.push(row(x)));
      if (tips.length) kids.push(h('details', {}, h('summary', {}, h('b', { text: `다듬을 곳 ${tips.length}` }), ' · 번역투·긴 문장·광고 표현 (제안만)'), ...tips.map(row)));
    }
    if (!GM_getValue('bareunKey', '')) {
      const inp = h('input', { placeholder: 'koba-로 시작하는 바른 API 키' });
      kids.push(h('div', { class: 'keybox' }, h('span', { text: '정밀 검사용 바른(bareun.ai) API 키 — 이 PC에만 저장' }), inp,
        h('button', { onclick: () => { GM_setValue('bareunKey', inp.value.trim()); renderDyn(); } }, '저장')));
    }
    res.replaceChildren(...kids);

    const canReplace = ['field', 'editable'].includes(state.src.kind);
    ft.replaceChildren(...[
      h('button', { class: 'pri', disabled: !state.text.trim() || state.busy || !GM_getValue('bareunKey', ''), onclick: runRemote, title: '이때만 원문이 바른 서버로 전송됩니다' }, state.busy ? '검사 중…' : '정밀 검사'),
      h('button', { disabled: !fix.length, onclick: applyAll }, fix.length ? `모두 적용 ${fix.length}` : '모두 적용'),
      h('span', { class: 'sp' }),
      h('button', { class: 'ghost', title: 'Gemini/Claude 사이드패널에 붙여 넣을 교정 요청문', onclick: () => { GM_setClipboard(aiPrompt(state.text), 'text'); toast('AI 교정 요청문을 복사했습니다'); } }, 'AI 요청문'),
      h('button', { onclick: () => { GM_setClipboard(state.text, 'text'); toast('복사했습니다'); } }, '복사'),
      canReplace ? h('button', { onclick: replaceSource, title: '원래 입력칸의 선택 부분을 지금 글로 바꿉니다' }, '바꿔 넣기') : null].filter(Boolean));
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
