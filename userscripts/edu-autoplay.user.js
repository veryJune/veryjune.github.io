// ==UserScript==
// @name         공무원 온라인 강의 연속 재생
// @namespace    kohi-autoplay
// @version      1.5.1
// @description  KOHI와 지방자치인재개발원 강의 영상을 음소거와 사용자 지정 배속으로 연속 재생합니다.
// @match        https://edu.kohi.or.kr/pt/edu/player/ND_player0199p.do*
// @match        https://logodi.nhi.go.kr/study/navi/elrnNaviNextMain.do*
// @run-at       document-idle
// @noframes
// @grant        none
// @updateURL    https://raw.githubusercontent.com/veryJune/veryjune.github.io/main/userscripts/edu-autoplay.user.js
// @downloadURL  https://raw.githubusercontent.com/veryJune/veryjune.github.io/main/userscripts/edu-autoplay.user.js
// ==/UserScript==

(() => {
  'use strict';

  const DEFAULT_RATE = 3;
  const MIN_RATE = 0.0625;
  const MAX_RATE = 16;
  const RATE_KEY = 'kohi-autoplay:playback-rate';
  const POSITION_KEY = 'kohi-autoplay:panel-position';
  const CHECK_INTERVAL_MS = 500;
  const NEXT_PAGE_DELAY_MS = 1500;
  const PLAY_RETRY_MS = 2000;
  const MAX_PLAY_TRIES = 10;
  const NEXT_RETRY_MS = 8000;
  const MAX_NEXT_TRIES = 3;
  const LEAVE_WINDOW_MS = 10000;
  const LOG_PREFIX = '[KOHI 연속 재생]';

  const isNhi = location.hostname === 'logodi.nhi.go.kr';
  const watchedDocuments = new WeakSet();
  const guardedDocuments = new WeakSet();
  const wrappedHandlers = new WeakSet();
  let autoLeaveUntil = 0;
  let lesson;
  let playbackRate = loadRate();
  let statusElement;

  function validRate(rate) {
    return Number.isFinite(rate) && rate >= MIN_RATE && rate <= MAX_RATE;
  }

  function loadRate() {
    try {
      const savedRate = Number(localStorage.getItem(RATE_KEY));
      if (validRate(savedRate)) return savedRate;
    } catch {
      // 저장 공간을 사용할 수 없어도 기본값으로 실행합니다.
    }
    return DEFAULT_RATE;
  }

  function setStatus(text) {
    if (!statusElement || statusElement.textContent === text) return;
    statusElement.textContent = text;
    console.info(LOG_PREFIX, text);
  }

  function addSpeedControl() {
    const form = document.createElement('form');
    form.style.cssText = 'position:fixed;top:64px;right:12px;z-index:2147483647;' +
      'display:flex;align-items:center;gap:5px;margin:0;padding:3px 5px;' +
      'background:rgba(21,27,36,.8);backdrop-filter:blur(8px);color:#fff;' +
      'border:1px solid rgba(255,255,255,.2);border-radius:9px;' +
      'font:12px/1.4 system-ui,sans-serif';
    const buttonStyle = 'padding:4px 6px;font:inherit;color:inherit;' +
      'background:rgba(255,255,255,.16);border:0;border-radius:4px;cursor:pointer';
    form.innerHTML = `
      <span data-drag title="끌어서 이동" aria-hidden="true"
            style="padding:4px;cursor:grab;touch-action:none;user-select:none">⠿</span>
      <input aria-label="재생 배속" type="number" min="${MIN_RATE}" max="${MAX_RATE}"
             step="any" required style="width:52px;padding:3px 4px;font:inherit;
             color:inherit;background:rgba(255,255,255,.1);border:0;border-radius:4px">
      <span aria-hidden="true">×</span>
      <button type="submit" style="${buttonStyle}">적용</button>
      <button type="button" data-diagnose title="플레이어 구조를 클립보드에 복사"
              style="${buttonStyle}">진단</button>
      <span data-status role="status" style="max-width:240px;padding:0 4px">시작 중</span>
    `;

    const input = form.querySelector('input');
    const handle = form.querySelector('[data-drag]');
    statusElement = form.querySelector('[data-status]');
    let drag;

    function place(left, top) {
      const { width, height } = form.getBoundingClientRect();
      form.style.right = 'auto';
      form.style.left = Math.max(0, Math.min(left, innerWidth - width)) + 'px';
      form.style.top = Math.max(0, Math.min(top, innerHeight - height)) + 'px';
    }

    handle.addEventListener('pointerdown', event => {
      if (event.button !== 0 || drag) return;
      const { left, top } = form.getBoundingClientRect();
      handle.setPointerCapture(event.pointerId);
      drag = { id: event.pointerId, x: event.clientX - left, y: event.clientY - top };
      handle.style.cursor = 'grabbing';
    });

    handle.addEventListener('pointermove', event => {
      if (event.pointerId !== drag?.id) return;
      place(event.clientX - drag.x, event.clientY - drag.y);
    });

    handle.addEventListener('lostpointercapture', event => {
      if (event.pointerId !== drag?.id) return;
      drag = undefined;
      handle.style.cursor = 'grab';
      const { left, top } = form.getBoundingClientRect();
      try { localStorage.setItem(POSITION_KEY, JSON.stringify([left, top])); } catch {}
    });

    input.value = playbackRate;
    form.addEventListener('submit', event => {
      event.preventDefault();
      const rate = input.valueAsNumber;
      if (!validRate(rate)) return;
      playbackRate = rate;
      try { localStorage.setItem(RATE_KEY, String(rate)); } catch {}
      syncPlayback();
    });

    form.querySelector('[data-diagnose]').addEventListener('click', async event => {
      const button = event.currentTarget;
      const report = diagnose();
      console.info(LOG_PREFIX, report);
      try {
        await navigator.clipboard.writeText(report);
        button.textContent = '복사됨';
        setTimeout(() => { button.textContent = '진단'; }, 1500);
      } catch {
        prompt('아래 내용을 복사해 주세요.', report);
      }
    });

    document.body.append(form);
    try {
      const saved = JSON.parse(localStorage.getItem(POSITION_KEY));
      if (Array.isArray(saved) && saved.length === 2 && saved.every(Number.isFinite)) {
        place(saved[0], saved[1]);
      }
    } catch {}

    window.addEventListener('resize', () => {
      const { left, top } = form.getBoundingClientRect();
      place(left, top);
    });
  }

  // 접근할 수 있는 모든 프레임을 모읍니다. 다른 도메인의 프레임은 blocked로 표시합니다.
  function collectFrames(doc = document, parent = null, path = 'top') {
    const node = { doc, parent, path, blocked: false };
    const nodes = [node];
    for (const frame of doc.querySelectorAll('iframe, frame')) {
      const name = path + ' > ' + (frame.id ? '#' + frame.id : frame.name || 'iframe');
      let child = null;
      try { child = frame.contentDocument; } catch {}
      if (child) nodes.push(...collectFrames(child, node, name));
      else nodes.push({ doc: null, parent: node, path: name, blocked: true, src: frame.src });
    }
    return nodes;
  }

  function isVisible(element) {
    if (!element?.getClientRects().length) return false;
    const style = element.ownerDocument.defaultView?.getComputedStyle(element);
    return style?.visibility === 'visible';
  }

  function isDisabled(element) {
    return element.matches(':disabled, [aria-disabled="true"], .disabled');
  }

  function isAvailable(control) {
    if (!isVisible(control) || isDisabled(control)) return false;
    return control.ownerDocument.defaultView.getComputedStyle(control).pointerEvents !== 'none';
  }

  function findVideo(nodes) {
    const found = [];
    for (const node of nodes) {
      if (!node.doc) continue;
      for (const video of node.doc.querySelectorAll('video')) {
        if (!video.currentSrc) continue;
        const { width, height } = video.getBoundingClientRect();
        found.push({ node, video, area: width * height });
      }
    }
    return found.sort((a, b) => b.area - a.area)[0] || null;
  }

  // 영상이 있는 프레임부터 바깥으로 올라가며 찾습니다. 최상위는 차시 목록이 섞여 있어 제외합니다.
  function playerDocuments(node) {
    const docs = [];
    for (let current = node; current; current = current.parent) {
      if (current.parent || current === node) docs.push(current.doc);
    }
    return docs;
  }

  function parsePage(element) {
    const match = element?.textContent.trim().match(/^(\d{1,3})\s*\/\s*(\d{1,3})$/);
    if (!match) return null;
    const number = Number(match[1]);
    const total = Number(match[2]);
    return number >= 1 && number <= total ? { number, total } : null;
  }

  function findPage(docs) {
    for (const doc of docs) {
      const known = parsePage(doc.querySelector('.page-nav .text.wrap'));
      if (known) return known;
    }
    for (const doc of docs) {
      for (const element of doc.querySelectorAll('span, div, p, em, strong, li')) {
        if (element.childElementCount > 4) continue;
        const page = parsePage(element);
        if (page && isVisible(element)) return page;
      }
    }
    return null;
  }

  function findNextButton(docs) {
    for (const doc of docs) {
      const known = doc.querySelector('.page-nav [data-role="next"]');
      if (known) return known;
    }
    for (const doc of docs) {
      for (const element of doc.querySelectorAll('a, button, [role="button"], input[type="button"]')) {
        if (element.closest('#turnList')) continue;
        const label = [element.textContent, element.title, element.value,
          element.getAttribute('aria-label'), element.querySelector('img')?.alt]
          .filter(Boolean).join(' ');
        const isNext = /(^|[-_\s])next([-_\s]|$)|btn_?next|next_?(btn|page)/i
          .test(element.id + ' ' + element.className) || /다음/.test(label);
        if (isNext && !/차시|강의|과정/.test(label) && isAvailable(element)) return element;
      }
    }
    return null;
  }

  function readTurn() {
    const header = document.querySelector('#turnHeader')?.textContent.match(/(\d+)\s*차시/)?.[1];
    return Number(header || location.href.match(/turnId=(\d+)/)?.[1] || 0);
  }

  function readLesson() {
    if (!isNhi) {
      const video = document.querySelector('video#video');
      const page = parsePage(document.querySelector('.paging_area .num'));
      if (!video?.currentSrc || !page) {
        setStatus('영상을 기다리는 중');
        return null;
      }
      return { docs: [document], video, source: video.currentSrc, turn: 0, ...page };
    }

    const nodes = collectFrames();
    const found = findVideo(nodes);
    if (!found) {
      const blocked = nodes.find(node => node.blocked && /^https?:/.test(node.src));
      setStatus(blocked
        ? '접근 불가 프레임: ' + new URL(blocked.src).host
        : '영상 없음 (퀴즈·안내 페이지면 직접 진행)');
      return null;
    }

    const docs = playerDocuments(found.node);
    const page = findPage(docs) || { number: 0, total: 0 };
    return {
      docs,
      video: found.video,
      source: found.video.currentSrc,
      turn: readTurn(),
      ...page,
    };
  }

  function findNextTurn(current) {
    if (!isNhi || !current.turn) return null;
    const next = document.querySelector('#turnList [id="list-group-item-' + (current.turn + 1) + '"]');
    if (!next || isDisabled(next) || next.closest('li.disabled, li[aria-disabled="true"]')) return null;
    return next;
  }

  function findNextTarget(current) {
    if (!isNhi) {
      if (current.number >= current.total) return null;
      const next = document.querySelector('#paging_next');
      return isAvailable(next) ? next : null;
    }
    if (current.total) {
      if (current.number >= current.total) return findNextTurn(current);
      const next = findNextButton(current.docs);
      return isAvailable(next) ? next : null;
    }
    // 페이지 번호가 없으면 다음 버튼을 먼저 누르고, 변화가 없을 때 다음 차시로 갑니다.
    const next = current.nextTries === 0 ? findNextButton(current.docs) : null;
    return isAvailable(next) ? next : findNextTurn(current);
  }

  // 스크립트가 이동시킬 때만 '사이트에서 나가시겠습니까?' 창을 막습니다.
  // 사이트가 이때 진도를 저장할 수 있으므로 기존 처리 함수는 그대로 실행합니다.
  function guardLeavePrompt(doc) {
    const view = doc?.defaultView;
    if (!view) return;
    const isAutoLeave = () => Date.now() < autoLeaveUntil;

    if (!guardedDocuments.has(doc)) {
      guardedDocuments.add(doc);
      // 이 이벤트는 등록 순서대로 실행되므로, 리스너 대신 창을 띄우는 두 경로를 바꿉니다.
      const prototype = view.BeforeUnloadEvent.prototype;
      const original = Object.getOwnPropertyDescriptor(prototype, 'returnValue');
      Object.defineProperty(prototype, 'returnValue', {
        ...original,
        set(value) { if (!isAutoLeave()) original.set.call(this, value); },
      });
      const preventDefault = prototype.preventDefault;
      prototype.preventDefault = function () {
        if (!isAutoLeave()) preventDefault.call(this);
      };
    }

    const handler = view.onbeforeunload;
    if (!handler || wrappedHandlers.has(handler)) return;
    const wrapped = function (event) {
      const result = handler.call(this, event);
      return isAutoLeave() ? undefined : result;
    };
    wrappedHandlers.add(wrapped);
    view.onbeforeunload = wrapped;
  }

  function advanceAfterEnd(current) {
    const now = Date.now();
    if (now - current.endedAt < NEXT_PAGE_DELAY_MS) return;
    if (current.nextTries > 0 && now - current.nextAt < NEXT_RETRY_MS) return;
    if (current.nextTries >= MAX_NEXT_TRIES) {
      setStatus('다음으로 넘어가지 않음 (직접 눌러 주세요)');
      return;
    }

    const next = findNextTarget(current);
    if (!next) {
      setStatus('재생 완료 (다음 버튼·차시 없음)');
      return;
    }
    current.nextTries += 1;
    current.nextAt = now;
    setStatus('다음으로 이동 중');
    for (const node of collectFrames()) guardLeavePrompt(node.doc);
    autoLeaveUntil = now + LEAVE_WINDOW_MS;
    next.click();
  }

  function requestPlay(current) {
    const now = Date.now();
    if (current.playTries >= MAX_PLAY_TRIES || now - current.playAt < PLAY_RETRY_MS) return;
    current.playTries += 1;
    current.playAt = now;
    current.video.play().catch(error => {
      if (lesson !== current || current.started) return;
      setStatus(error.name === 'NotAllowedError'
        ? '자동재생 차단됨 (▶를 한 번 눌러 주세요)'
        : '재생 재시도 중 (' + error.name + ')');
    });
  }

  function syncPlayback(event) {
    const current = readLesson();
    if (!current) return;

    const { video } = current;
    const videoDocument = video.ownerDocument;
    if (!watchedDocuments.has(videoDocument)) {
      watchedDocuments.add(videoDocument);
      videoDocument.addEventListener('playing', syncPlayback, true);
      videoDocument.addEventListener('ended', syncPlayback, true);
    }

    const sameMedia = lesson?.video === video && lesson.source === current.source;
    const samePage = sameMedia && lesson.turn === current.turn &&
      lesson.number === current.number && lesson.total === current.total;

    if (!samePage) {
      // 페이지 번호가 먼저 바뀌는 동안에는 이전 영상의 종료 상태를 무시합니다.
      if (sameMedia && video.ended) return;
      lesson = {
        ...current,
        started: false,
        playTries: 0,
        playAt: 0,
        endedAt: isNhi && video.ended ? Date.now() : null,
        nextTries: 0,
        nextAt: 0,
      };
    }

    const endEvent = event?.type === 'ended' && event.target === video && event.isTrusted;
    if (lesson.started && (video.ended || endEvent) && lesson.endedAt === null) {
      lesson.endedAt = Date.now();
    }

    if (lesson.endedAt !== null) {
      advanceAfterEnd(lesson);
      return;
    }

    if (video.error) {
      setStatus('영상 오류 (코드 ' + video.error.code + ')');
      return;
    }

    // preload="none"인 영상은 play()를 호출해야 로딩이 시작되므로 readyState를 기다리지 않습니다.
    video.muted = true;
    if (video.playbackRate !== playbackRate) {
      try { video.playbackRate = playbackRate; } catch {}
    }

    if (!video.paused) {
      if (video.readyState >= 3) lesson.started = true;
      const page = lesson.total ? ' ' + lesson.number + '/' + lesson.total : '';
      setStatus('재생 중' + (lesson.turn ? ' ' + lesson.turn + '차시' : '') + page);
      return;
    }
    if (lesson.started) {
      // 한 번 재생된 뒤의 정지는 사용자가 멈춘 것으로 봅니다.
      setStatus('일시정지됨');
      return;
    }
    requestPlay(lesson);
  }

  // 로그인 정보가 섞이지 않도록 주소의 쿼리와 본문 텍스트는 담지 않습니다.
  function diagnose() {
    const clean = url => String(url || '').split(/[?#]/)[0];
    const describe = element => element.tagName.toLowerCase() +
      (element.id ? '#' + element.id : '') +
      (element.getAttribute('class') ? '.' + element.getAttribute('class').trim().split(/\s+/).join('.') : '');
    const lines = ['v1.5.1 / 차시 ' + readTurn() + ' / ' + statusElement.textContent];
    for (const node of collectFrames()) {
      if (!node.doc) {
        lines.push('[접근 불가] ' + node.path + ' ' + clean(node.src));
        continue;
      }
      lines.push('[' + node.path + '] ' + clean(node.doc.URL));
      for (const video of node.doc.querySelectorAll('video')) {
        lines.push('  video ' + describe(video) + ' < ' + describe(video.parentElement) +
          ' src=' + clean(video.currentSrc) + ' ready=' + video.readyState +
          ' paused=' + video.paused + ' ended=' + video.ended + ' rate=' + video.playbackRate);
      }
      for (const element of node.doc.querySelectorAll('span, div, p, em, strong, li')) {
        if (element.childElementCount <= 4 && parsePage(element)) {
          lines.push('  page ' + describe(element) + ' ' + element.textContent.trim().replace(/\s+/g, ' '));
        }
      }
      for (const element of node.doc.querySelectorAll('[id*="next" i], [class*="next" i], [data-role="next"], [title*="다음"]')) {
        lines.push('  next ' + describe(element) + ' 사용 가능=' + isAvailable(element));
      }
      const turns = node.doc.querySelectorAll('#turnList [id^="list-group-item-"]').length;
      if (turns) lines.push('  turnList ' + turns + '개');
    }
    return lines.join('\n');
  }

  addSpeedControl();
  syncPlayback();
  setInterval(syncPlayback, CHECK_INTERVAL_MS);
})();
