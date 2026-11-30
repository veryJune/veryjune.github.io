// ==UserScript==
// @name         쇼핑 실단가 계산기 (Unit Price)
// @namespace    https://github.com/veryJune/veryjune.github.io
// @version      1.0.0
// @description  상품명에서 용량·수량(500g×3개, 2L×12병, 100매×10팩, 2+1 등)을 읽어 100g당·100ml당·개당 실단가 배지를 가격 옆에 표시하고, 목록에서 가장 싼 상품 3개를 강조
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
// @grant        GM_registerMenuCommand
// @updateURL    https://raw.githubusercontent.com/veryJune/veryjune.github.io/main/userscripts/unit-price.user.js
// @downloadURL  https://raw.githubusercontent.com/veryJune/veryjune.github.io/main/userscripts/unit-price.user.js
// ==/UserScript==

(() => {
  'use strict';

  /* ═════════ 1. 상품명 → 수량 파서 ═════════ */
  const MEASURE_RE = /(\d+(?:\.\d+)?)\s*(kg|킬로그램|킬로|g|그램|ml|㎖|cc|l|ℓ|리터)(?![a-z])/g;
  const COUNT_UNITS = '개입|개|입|ea|pcs|스틱|봉지|봉|팩|병|캔|박스|box|세트|set|구|매|롤|장|포|정|캡슐|알|통|컵|마리|t|p';
  const COUNT_RE = new RegExp(`(\\d+)\\s*(${COUNT_UNITS})(?![a-z가-힣])`, 'g');
  const UNIT_NORM = { 개입: '개', 입: '개', ea: '개', pcs: '개', p: '개', t: '스틱', 봉지: '봉', box: '박스', set: '세트' };
  // 실단가 기준으로 쓸 "가장 안쪽 단위" 우선순위
  const INNER = ['매', '롤', '정', '캡슐', '알', '포', '스틱', '장', '구', '마리', '개', '캔', '병', '봉', '컵', '통', '팩', '세트', '박스'];

  function toBase(v, u) {
    if (/^(kg|킬로그램|킬로)$/.test(u)) return { type: 'g', v: v * 1000 };
    if (/^(g|그램)$/.test(u)) return { type: 'g', v };
    if (/^(l|ℓ|리터)$/.test(u)) return { type: 'ml', v: v * 1000 };
    return { type: 'ml', v }; // ml, ㎖, cc
  }

  function parseQty(title) {
    if (!title) return null;
    let t = ` ${title.toLowerCase()} `
      .replace(/[×✕✖＊*]/g, ' x ')
      .replace(/(\d),(\d{3})(?!\d)/g, '$1$2')
      .replace(/\d+(?:\.\d+)?\s*(?:kg|g|ml|l|개|매|입)\s*당/g, ' ')           // 사이트가 붙인 "(100g당 …)" 제거
      .replace(/\d+\s*개\s*(?:이상|구매|부터)/g, ' ')                          // "2개 이상 구매 시" 제거
      .replace(/(\d+)\s*\+\s*(\d+)\s*(개입|개|팩|병|캔|봉|세트|박스|입)?/g, (_, a, b, u) => ` ${+a + +b}${u || '개'} `); // 2+1 → 3개

    // "총 2kg", "총 6개"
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
      const unit = UNIT_NORM[m[2]] || m[2];
      const k = `${m[1]}${unit}`;
      if (cseen.has(k)) continue;
      cseen.add(k);
      counts.push({ n: +m[1], unit });
    }
    // 단위 없는 곱하기: "500g x 3", "85g x 10캔 x 2"
    for (const m of t.matchAll(/x\s*(\d+)(?!\s*\.?\d)(?!\s*(?:[a-z가-힣%㎖ℓ]))/g)) {
      const s = m.index + m[0].indexOf(m[1]);
      if (used.some(([a, b]) => s >= a && s < b)) continue;
      counts.push({ n: +m[1], unit: null });
    }

    const units = counts.map((c) => c.unit).filter(Boolean);
    const unit = INNER.find((u) => units.includes(u)) || '개';
    let count = totC ? +totC[1] : counts.reduce((a, c) => a * c.n, 1);
    if (!count || count > 100000) return null;

    let measure = null;
    if (totM) {
      measure = toBase(parseFloat(totM[1]), totM[2]);
    } else if (measures.length) {
      const types = new Set(measures.map((m) => m.type));
      if (types.size > 1) return counts.length ? { count, unit, measure: null } : null;
      if (measures.length === 1) {
        measure = { type: measures[0].type, v: measures[0].v * count };
      } else {
        // "2kg (500g x 4)" 처럼 큰 값 = 작은 값 × 수량이면 총량, 아니면 섞인 구성이라 판단 보류
        const vals = measures.map((m) => m.v).sort((a, b) => a - b);
        const max = vals.at(-1), min = vals[0];
        if (measures.length === 2 && Math.abs(max - min * count) < 1e-6) measure = { type: measures[0].type, v: max };
        else return null;
      }
    }
    if (!measure && count <= 1) return null;
    return { count, unit, measure };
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

  if (typeof module !== 'undefined' && module.exports) { module.exports = { parseQty, unitPrice }; return; }

  /* ═════════ 2. 페이지 적용 ═════════ */
  let enabled = GM_getValue('enabled', true);
  GM_registerMenuCommand(`${enabled ? '✅' : '⬜'} 실단가 배지 표시`, () => { GM_setValue('enabled', !enabled); location.reload(); });
  GM_registerMenuCommand('🧮 선택한 글자로 계산 (Alt+U)', calcSelection);

  GM_addStyle(`
    .up-badge{display:inline-flex;align-items:center;gap:4px;margin:2px 0 2px 6px;padding:2px 8px;border-radius:999px;
      font:600 11.5px/1.5 -apple-system,"Pretendard","Malgun Gothic",sans-serif;letter-spacing:-.01em;white-space:nowrap;vertical-align:middle;
      background:#eef3ff;color:#1d4ed8;border:1px solid #c7d7fe}
    .up-badge.r1{background:#dcfce7;color:#166534;border-color:#86efac}
    .up-badge.r1::before{content:"최저";font-size:10px;padding:0 5px;border-radius:999px;background:#16a34a;color:#fff}
    .up-badge.r2,.up-badge.r3{background:#f0fdf4;color:#166534;border-color:#bbf7d0}
    .up-toast{position:fixed;left:50%;bottom:28px;transform:translateX(-50%);z-index:2147483647;padding:10px 16px;border-radius:12px;background:#1d1d1f;color:#fff;
      font:500 13px/1.5 -apple-system,"Pretendard","Malgun Gothic",sans-serif;box-shadow:0 8px 24px rgba(0,0,0,.3);max-width:90vw}
  `);

  const PRICE_RE = /(\d{1,3}(?:,\d{3})+|\d{3,})\s*원/;
  const SKIP_BEFORE = /(당|배송비?|적립|쿠폰|할인|최대|포인트|월|정가|판매가\s*대비)\s*[:：]?\s*$/;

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
      if (!el || el.closest('script,style,.up-badge,[data-up-skip]')) continue;
      let m = txt.match(PRICE_RE), val = null, host = el;
      if (m) {
        if (SKIP_BEFORE.test(txt.slice(0, m.index))) continue;
        val = +m[1].replace(/,/g, '');
      } else if (/^\s*(\d{1,3}(?:,\d{3})+|\d{3,})\s*$/.test(txt)) {
        // "12,900" + 형제 "원" 처럼 쪼개진 경우
        const around = (el.parentElement?.textContent || '').replace(/\s/g, '');
        const num = txt.trim();
        if (!around.includes(`${num}원`)) continue;
        const before = around.slice(0, around.indexOf(`${num}원`));
        if (SKIP_BEFORE.test(before)) continue;
        val = +num.replace(/,/g, '');
        if (el.parentElement.textContent.trim().length < 30) host = el.parentElement;
        else if (/^\s*원/.test(el.nextSibling?.textContent || '')) host = el.nextElementSibling || el;
      }
      if (!val || val < 100 || val > 50000000 || struck(el)) continue;
      out.push({ el: host, val });
    }
    return out;
  }

  const TITLE_SEL = '[class*="name" i],[class*="title" i],[class*="tit" i],[class*="prod" i] a,h1,h2,h3,h4,a';
  function titleIn(container) {
    let best = null;
    container.querySelectorAll(TITLE_SEL).forEach((el) => {
      const t = el.textContent.trim();
      if (t.length < 4 || t.length > 300 || PRICE_RE.test(t) && t.length < 20) return;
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
      const pick = prices.reduce((a, b) => (b.val < a.val ? b : a));
      const key = `${title}|${pick.val}`;
      if (c.dataset.upKey === key) continue;
      c.querySelectorAll('.up-badge').forEach((b) => b.remove());
      const up = unitPrice(pick.val, parseQty(title));
      c.dataset.upKey = key;
      if (!up) continue;
      const badge = document.createElement('span');
      badge.className = 'up-badge';
      badge.dataset.basis = up.basis;
      badge.dataset.value = up.value;
      badge.title = `실단가 계산 근거: "${title.slice(0, 80)}" / ${pick.val.toLocaleString()}원`;
      badge.textContent = up.text;
      pick.el.after(badge);
    }
    rank();
  }

  function rank() {
    const by = new Map();
    document.querySelectorAll('.up-badge').forEach((b) => {
      b.classList.remove('r1', 'r2', 'r3');
      if (!by.has(b.dataset.basis)) by.set(b.dataset.basis, []);
      by.get(b.dataset.basis).push(b);
    });
    for (const list of by.values()) {
      if (list.length < 3) continue;
      list.sort((a, b) => a.dataset.value - b.dataset.value).slice(0, 3).forEach((b, i) => b.classList.add(`r${i + 1}`));
    }
  }

  function toast(msg) {
    document.querySelector('.up-toast')?.remove();
    const t = document.createElement('div');
    t.className = 'up-toast'; t.textContent = msg;
    document.body.append(t); setTimeout(() => t.remove(), 4000);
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
  new MutationObserver((muts) => { if (muts.some((m) => ![...m.addedNodes].every((n) => n.classList?.contains('up-badge')))) schedule(); })
    .observe(document.body, { childList: true, subtree: true });
  run();
})();
