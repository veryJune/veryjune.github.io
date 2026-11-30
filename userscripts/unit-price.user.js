// ==UserScript==
// @name         쇼핑 실단가 계산기 (Unit Price)
// @namespace    https://github.com/veryJune/veryjune.github.io
// @version      1.1.0
// @description  상품명에서 용량·수량(500g×3개, 2L×12병, 1L 24펫, 100매×10팩, 2+1 등)을 읽어 100g당·100ml당·개당 실단가 배지를 붙이고, 목록 최저 1~5위 표시. 쿠폰·적립금은 가격에서 제외, 사이트 표기 단가와 교차 검증
// @author       veryJune
// @match        *://*.coupang.com/*
// @match        *://search.shopping.naver.com/*
// @match        *://shopping.naver.com/*
// @match        *://smartstore.naver.com/*
// @match        *://brand.naver.com/*
// @match        *://*.11st.co.kr/*
// @match        *://*.gmarket.co.kr/*
// @match        *://*.auction.co.kr/*
// @match        *://*.ssg.com/*
// @match        *://*.kurly.com/*
// @match        *://*.lotteon.com/*
// @match        *://*.oliveyoung.co.kr/*
// @match        *://*.homeplus.co.kr/*
// @match        *://*.oasis.co.kr/*
// @run-at       document-idle
// @grant        GM_addStyle
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_setClipboard
// @grant        GM_registerMenuCommand
// @updateURL    https://raw.githubusercontent.com/veryJune/veryjune.github.io/main/userscripts/unit-price.user.js
// @downloadURL  https://raw.githubusercontent.com/veryJune/veryjune.github.io/main/userscripts/unit-price.user.js
// ==/UserScript==

(() => {
  'use strict';

  /* ═════════ 1. 상품명 → 수량 파서 ═════════ */
  const MEASURE_RE = /(\d+(?:\.\d+)?)\s*(kg|킬로그램|킬로|g|그램|ml|㎖|cc|l|ℓ|리터)(?![a-z])/g;
  // 긴 단어를 앞에 (정규식은 먼저 맞는 쪽을 택함)
  const COUNT_UNITS = '개입|개|입|ea|pcs|스틱|봉지|봉투|봉|팩|펫|페트|pet|병|본|캔|박스|box|세트|set|케이스|묶음|번들|구|판|매|롤|장|포|정|캡슐|알|통|컵|잔|티백|마리|송이|포기|망|인분|회분|다스|켤레|족|벌|권|줄|t|p';
  const COUNT_RE = new RegExp(`(\\d+)\\s*(${COUNT_UNITS})(?![a-z가-힣])`, 'g');
  const UNIT_NORM = { 개입: '개', 입: '개', ea: '개', pcs: '개', p: '개', t: '스틱', 봉지: '봉', 봉투: '봉', box: '박스', set: '세트', 펫: '병', 페트: '병', pet: '병', 본: '병', 번들: '묶음' };
  // 실단가 기준으로 쓸 "가장 안쪽 단위" 우선순위
  const INNER = ['매', '롤', '정', '캡슐', '알', '포', '티백', '스틱', '장', '구', '마리', '송이', '켤레', '개', '캔', '병', '잔', '컵', '봉', '통', '인분', '팩', '묶음', '세트', '케이스', '박스', '판'];
  // 숫자 뒤에 와도 수량이 아닌 말
  const NONCOUNT = /^(년|년형|월|일|시간|분|초|인치|등급|단계|종|가지|회|번|차|위|등|원|만|천|억|배|층|도|인|세|살|개월|주|박|호|평|대|명|단|핀|구성|겹|미터|cm|mm)$/;

  function toBase(v, u) {
    if (/^(kg|킬로그램|킬로)$/.test(u)) return { type: 'g', v: v * 1000 };
    if (/^(g|그램)$/.test(u)) return { type: 'g', v };
    if (/^(l|ℓ|리터)$/.test(u)) return { type: 'ml', v: v * 1000 };
    return { type: 'ml', v }; // ml, ㎖, cc
  }

  function parseQty(title) {
    if (!title) return null;
    let guess = false;
    let t = ` ${title.toLowerCase()} `
      .replace(/[×✕✖＊*]/g, ' x ')
      .replace(/(\d),(\d{3})(?!\d)/g, '$1$2')
      .replace(/\d+(?:\.\d+)?\s*(?:kg|g|ml|l|개|매|입)\s*당/g, ' ')           // 사이트가 붙인 "(100g당 …)" 제거
      .replace(/\d+\s*개\s*(?:이상|구매|부터)/g, ' ')                          // "2개 이상 구매 시" 제거
      .replace(/(\d+)\s*\+\s*(\d+)\s*(개입|개|팩|병|캔|봉|세트|박스|입)?/g, (_, a, b, u) => ` ${+a + +b}${u || '개'} `); // 2+1 → 3개

    const totM = t.match(/총\s*(\d+(?:\.\d+)?)\s*(kg|g|ml|l|리터)(?![a-z])/);
    const totC = t.match(new RegExp(`총\\s*(\\d+)\\s*(${COUNT_UNITS})(?![a-z가-힣])`));

    const measures = [], counts = [], used = [];
    const seen = new Set();
    for (const m of t.matchAll(MEASURE_RE)) {
      used.push([m.index, m.index + m[0].length]);
      const b = toBase(parseFloat(m[1]), m[2]);
      const k = `${b.type}${b.v}`;
      if (!seen.has(k)) { seen.add(k); measures.push(b); }
    }
    const cseen = new Set();
    for (const m of t.matchAll(COUNT_RE)) {
      used.push([m.index, m.index + m[0].length]);
      let n = +m[1], unit = UNIT_NORM[m[2]] || m[2];
      if (unit === '다스') { n *= 12; unit = '개'; }
      const k = `${n}${unit}`;
      if (cseen.has(k)) continue;
      cseen.add(k);
      counts.push({ n, unit });
    }
    // 용량 바로 뒤 "숫자+모르는 단위"는 수량으로 추정: "1L 24펫"류 신조어 대비
    for (const m of t.matchAll(/(?:kg|g|ml|l|리터)\s*[,x/]?\s*(\d+)\s*([가-힣]{1,2})(?![가-힣])/g)) {
      const s = m.index + m[0].indexOf(m[1]);
      if (used.some(([a, b]) => s >= a && s < b) || NONCOUNT.test(m[2])) continue;
      used.push([s, s + m[1].length + m[2].length + 1]);
      counts.push({ n: +m[1], unit: null }); guess = true;
    }
    // 단위 없는 곱하기: "500g x 3", "85g x 10캔 x 2"
    for (const m of t.matchAll(/x\s*(\d+)(?!\s*\.?\d)(?!\s*(?:[a-z가-힣%㎖ℓ]))/g)) {
      const s = m.index + m[0].indexOf(m[1]);
      if (used.some(([a, b]) => s >= a && s < b)) continue;
      counts.push({ n: +m[1], unit: null }); guess = true;
    }

    const units = counts.map((c) => c.unit).filter(Boolean);
    const unit = INNER.find((u) => units.includes(u)) || '개';
    const count = totC ? +totC[1] * (totC[2] === '다스' ? 12 : 1) : counts.reduce((a, c) => a * c.n, 1);
    if (!count || count > 100000) return null;

    let measure = null;
    if (totM) {
      measure = toBase(parseFloat(totM[1]), totM[2]);
    } else if (measures.length) {
      const types = new Set(measures.map((m) => m.type));
      if (types.size > 1) return counts.length ? { count, unit, measure: null, guess: true } : null;
      if (measures.length === 1) {
        measure = { type: measures[0].type, v: measures[0].v * count };
      } else {
        // "2kg (500g x 4)" 처럼 큰 값 = 작은 값 × 수량이면 총량, 아니면 섞인 구성이라 판단 보류
        const vals = measures.map((m) => m.v).sort((a, b) => a - b);
        if (measures.length === 2 && Math.abs(vals[1] - vals[0] * count) < 1e-6) measure = { type: measures[0].type, v: vals[1] };
        else return null;
      }
    }
    if (!measure && count <= 1) return null;
    return { count, unit, measure, guess };
  }

  function unitPrice(price, q) {
    if (!price || !q) return null;
    const parts = [];
    let basis = null, value = null;
    if (q.measure && q.measure.v > 0) {
      const per = q.measure.type === 'g' ? '100g' : '100ml';
      value = (price / q.measure.v) * 100;
      basis = per;
      parts.push(`${per}당 ${won(value)}`);
    }
    if (q.count > 1) {
      const v = price / q.count;
      parts.push(`${q.unit}당 ${won(v)}`);
      if (!basis) { basis = q.unit; value = v; }
    }
    return parts.length ? { text: parts.join(' · '), basis, value } : null;
  }
  const won = (n) => `${n >= 100 ? Math.round(n).toLocaleString('ko-KR') : n.toFixed(1)}원`;

  // 사이트가 표기한 단가 "100ml당 54원", "10g당 120원", "1개당 700원" → 우리 기준으로 환산
  function siteUnit(text) {
    const m = text.replace(/\s+/g, ' ').match(/(\d+(?:\.\d+)?)\s*(kg|g|ml|l|개|매|입)\s*당\s*([\d,]+(?:\.\d+)?)\s*원/i);
    if (!m) return null;
    const qty = parseFloat(m[1]), u = m[2].toLowerCase(), price = parseFloat(m[3].replace(/,/g, ''));
    if (u === 'g' || u === 'kg') return { basis: '100g', value: (price / (u === 'kg' ? qty * 1000 : qty)) * 100, raw: m[0] };
    if (u === 'ml' || u === 'l') return { basis: '100ml', value: (price / (u === 'l' ? qty * 1000 : qty)) * 100, raw: m[0] };
    return { basis: 'count', value: price / qty, raw: m[0] };
  }

  if (typeof module !== 'undefined' && module.exports) { module.exports = { parseQty, unitPrice, siteUnit }; return; }

  /* ═════════ 2. 페이지 적용 ═════════ */
  const enabled = GM_getValue('enabled', true);
  GM_registerMenuCommand(`${enabled ? '✅' : '⬜'} 실단가 배지 표시`, () => { GM_setValue('enabled', !enabled); location.reload(); });
  GM_registerMenuCommand('🧮 선택한 글자로 계산 (Alt+U)', calcSelection);

  GM_addStyle(`
    .up-badge{display:inline-flex;align-items:center;gap:5px;margin:2px 0 2px 6px;padding:2px 9px;border-radius:999px;cursor:help;
      font:600 11.5px/1.5 -apple-system,"Pretendard","Malgun Gothic",sans-serif;letter-spacing:-.01em;white-space:nowrap;vertical-align:middle;
      background:#eef3ff;color:#1d4ed8;border:1px solid #c7d7fe}
    .up-badge .rk{font-size:10px;padding:0 6px;border-radius:999px;color:#fff}
    .up-badge.r1{background:#dcfce7;color:#14532d;border-color:#4ade80;box-shadow:0 0 0 2px rgba(74,222,128,.25)} .up-badge.r1 .rk{background:#16a34a}
    .up-badge.r2,.up-badge.r3{background:#ecfdf5;color:#166534;border-color:#86efac} .up-badge.r2 .rk,.up-badge.r3 .rk{background:#22c55e}
    .up-badge.r4,.up-badge.r5{background:#f0fdfa;color:#115e59;border-color:#99f6e4} .up-badge.r4 .rk,.up-badge.r5 .rk{background:#14b8a6}
    .up-badge.guess{border-style:dashed}
    .up-badge .warn{color:#b45309}
    .up-toast{position:fixed;left:50%;bottom:28px;transform:translateX(-50%);z-index:2147483647;padding:11px 16px;border-radius:12px;background:#1d1d1f;color:#fff;
      font:500 12.5px/1.6 -apple-system,"Pretendard","Malgun Gothic",sans-serif;box-shadow:0 8px 24px rgba(0,0,0,.3);max-width:min(560px,92vw);white-space:pre-line}
  `);

  const PRICE_RE = /(\d{1,3}(?:,\d{3})+|\d{3,})\s*원/;
  // 가격 앞뒤에 이런 말이 붙으면 "상품 가격"이 아님 (쿠폰·적립·할인액·배송비 등)
  const SKIP_BEFORE = /(당|배송비?|적립금?|쿠폰|할인|최대|포인트|월|정가|첫\s*구매|캐시|추가|대비|페이백|절약)\s*[:：]?\s*$/;
  const SKIP_AFTER = /^\s*(쿠폰|할인(?!가)|적립|캐시|포인트|이상|부터|추가|off|↓|증정|드림|페이백|상당|까지|절약|혜택|지급)/i;

  function struck(el) {
    for (let e = el, i = 0; e && i < 3; e = e.parentElement, i++) {
      if (/^(DEL|S|STRIKE)$/.test(e.tagName)) return true;
      if (getComputedStyle(e).textDecorationLine.includes('line-through')) return true;
    }
    return false;
  }

  function findPrices(root) {
    const out = [];
    const tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = tw.nextNode())) {
      const txt = node.textContent;
      if (!/\d/.test(txt)) continue;
      const el = node.parentElement;
      if (!el || el.closest('script,style,.up-badge,.up-toast,[data-up-skip]')) continue;
      let m = txt.match(PRICE_RE), val = null, host = el, before = '', after = '';
      if (m) {
        before = txt.slice(0, m.index);
        after = txt.slice(m.index + m[0].length) || (node.nextSibling || el.nextSibling)?.textContent || '';
        val = +m[1].replace(/,/g, '');
      } else if (/^\s*(\d{1,3}(?:,\d{3})+|\d{3,})\s*$/.test(txt)) {
        // "12,900" + 형제 "원" 처럼 쪼개진 경우
        const around = (el.parentElement?.textContent || '').replace(/\s/g, '');
        const num = txt.trim();
        const at = around.indexOf(`${num}원`);
        if (at < 0) continue;
        before = around.slice(0, at);
        after = around.slice(at + num.length + 1);
        val = +num.replace(/,/g, '');
        if (el.parentElement.textContent.trim().length < 30) host = el.parentElement;
        else if (/^\s*원/.test(el.nextSibling?.textContent || '')) host = el.nextElementSibling || el;
      }
      if (!val || val < 100 || val > 50000000) continue;
      const isStruck = struck(el);
      const ctx = SKIP_BEFORE.test(before) || SKIP_AFTER.test(after) || /쿠폰/.test(el.className + (el.parentElement?.className || ''));
      out.push({ el: host, val, struck: isStruck, ctx });
    }
    return out;
  }

  const TITLE_SEL = '[class*="name" i],[class*="title" i],[class*="tit" i],[class*="prod" i] a,h1,h2,h3,h4,a';
  function titleIn(container) {
    let best = null;
    container.querySelectorAll(TITLE_SEL).forEach((el) => {
      const t = el.textContent.trim();
      if (t.length < 4 || t.length > 300 || (PRICE_RE.test(t) && t.length < 20)) return;
      if (parseQty(t) && (!best || t.length > best.length)) best = t;
    });
    return best;
  }

  function containerOf(el) {
    let c = el.parentElement;
    for (let i = 0; i < 8 && c && c !== document.body; i++, c = c.parentElement) {
      const len = c.textContent.length;
      if (len > 1200) return null;
      if (len > 8 && titleIn(c)) return c;
    }
    return null;
  }

  // 결제가 후보 고르기: 취소선·쿠폰/적립 문맥 제외 → 최고가의 35% 미만(쿠폰액·할인액) 제외 → 가장 낮은 값
  function pickPrice(prices) {
    const real = prices.filter((p) => !p.struck && !p.ctx);
    if (!real.length) return null;
    const max = Math.max(...real.map((p) => p.val));
    const ok = real.filter((p) => p.val >= max * 0.35);
    return ok.reduce((a, b) => (b.val < a.val ? b : a));
  }

  function run() {
    if (!enabled) return;
    const groups = new Map();
    for (const p of findPrices(document.body)) {
      const c = containerOf(p.el);
      if (!c) continue;
      if (!groups.has(c)) groups.set(c, []);
      groups.get(c).push(p);
    }
    for (const [c, prices] of groups) {
      const title = titleIn(c);
      const pick = pickPrice(prices);
      if (!pick) continue;
      const key = `${title}|${pick.val}`;
      if (c.dataset.upKey === key) continue;
      c.querySelectorAll('.up-badge').forEach((b) => b.remove());
      c.dataset.upKey = key;
      const q = parseQty(title);
      const up = unitPrice(pick.val, q);
      if (!up) continue;

      // 사이트 표기 단가와 교차 검증: 어떤 후보 가격(정가 포함)으로도 사이트 값이 안 나오면 수량 해석을 의심
      const site = siteUnit(c.textContent);
      let check = null;
      if (site) {
        const ours = (p) => (site.basis === 'count' ? (q.count > 1 ? p / q.count : null) : (q.measure && site.basis === (q.measure.type === 'g' ? '100g' : '100ml') ? (p / q.measure.v) * 100 : null));
        const tries = prices.map((p) => ours(p.val)).filter((v) => v != null);
        if (tries.length) check = tries.some((v) => Math.abs(v - site.value) / site.value < 0.12) ? 'ok' : 'warn';
      }

      const badge = document.createElement('span');
      badge.className = `up-badge${q.guess ? ' guess' : ''}`;
      badge.dataset.basis = up.basis;
      badge.dataset.value = up.value;
      badge.append(document.createElement('span'), (q.guess ? '≈ ' : '') + up.text);
      badge.firstChild.className = 'rk';
      if (check === 'warn') { const w = document.createElement('span'); w.className = 'warn'; w.textContent = ' ⚠'; badge.append(w); }
      const detail = [
        `상품명: ${title.slice(0, 90)}`,
        `해석: ${q.measure ? `총 ${q.measure.v.toLocaleString()}${q.measure.type}` : ''}${q.count > 1 ? `${q.measure ? ' · ' : ''}${q.count}${q.unit}` : ''}${q.guess ? ' (추정 포함)' : ''}`,
        `사용 가격: ${pick.val.toLocaleString()}원 (후보: ${prices.map((p) => `${p.val.toLocaleString()}${p.struck ? '(정가)' : p.ctx ? '(쿠폰·혜택 제외)' : ''}`).join(', ')})`,
        `결과: ${up.text}`,
        site ? `사이트 표기: ${site.raw} → ${check === 'ok' ? '일치 ✓' : '불일치 ⚠ 수량 해석을 확인하세요'}` : '',
      ].filter(Boolean).join('\n');
      badge.title = `${detail}\n\n클릭: 계산 근거 보기 + 오류 신고용 복사`;
      badge.addEventListener('click', (e) => {
        e.preventDefault(); e.stopPropagation();
        GM_setClipboard(`[실단가 오류 신고]\n${location.href}\n${detail}`, 'text');
        toast(`${detail}\n\n(근거를 복사했습니다 — 틀렸다면 그대로 붙여 보내주세요)`);
      }, true);
      pick.el.after(badge);
    }
    rank();
  }

  function rank() {
    const by = new Map();
    document.querySelectorAll('.up-badge').forEach((b) => {
      b.classList.remove('r1', 'r2', 'r3', 'r4', 'r5');
      b.querySelector('.rk').textContent = '';
      b.querySelector('.rk').style.display = 'none';
      if (!by.has(b.dataset.basis)) by.set(b.dataset.basis, []);
      by.get(b.dataset.basis).push(b);
    });
    for (const list of by.values()) {
      if (list.length < 3) continue;
      list.sort((a, b) => a.dataset.value - b.dataset.value).slice(0, 5).forEach((b, i) => {
        b.classList.add(`r${i + 1}`);
        const rk = b.querySelector('.rk');
        rk.textContent = i === 0 ? '최저' : `${i + 1}위`;
        rk.style.display = '';
      });
    }
  }

  function toast(msg) {
    document.querySelector('.up-toast')?.remove();
    const t = document.createElement('div');
    t.className = 'up-toast'; t.textContent = msg;
    document.body.append(t); setTimeout(() => t.remove(), 6000);
  }

  function calcSelection() {
    const s = String(window.getSelection() || '').trim();
    if (!s) { toast('상품명과 가격이 포함된 글자를 드래그한 뒤 다시 실행하세요'); return; }
    const m = s.match(PRICE_RE);
    const q = parseQty(s.replace(PRICE_RE, ' '));
    if (!q) { toast('용량·수량을 찾지 못했습니다'); return; }
    const desc = `${q.measure ? `총 ${q.measure.v.toLocaleString()}${q.measure.type}` : ''}${q.count > 1 ? ` · ${q.count}${q.unit}` : ''}`.trim();
    const up = m ? unitPrice(+m[1].replace(/,/g, ''), q) : null;
    toast(up ? `${desc} → ${up.text}` : `${desc} (가격을 함께 선택하면 실단가까지 계산)`);
  }

  window.addEventListener('keydown', (e) => {
    if (e.altKey && !e.ctrlKey && !e.metaKey && e.code === 'KeyU') { e.preventDefault(); calcSelection(); }
  }, true);

  let timer = 0;
  const schedule = () => { clearTimeout(timer); timer = setTimeout(run, 700); };
  new MutationObserver((muts) => {
    // 배지·토스트 자체 변화는 무시 (안 그러면 순위 표시가 다시 계산을 부르는 무한 반복)
    if (muts.some((m) => !m.target.closest?.('.up-badge,.up-toast') && [...m.addedNodes].some((n) => !(n.classList?.contains('up-badge') || n.classList?.contains('up-toast'))))) schedule();
  }).observe(document.body, { childList: true, subtree: true });
  run();
})();
