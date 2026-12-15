/* 셸: 탭 목록, 뷰 전환, 테마, 메뉴 순서(끌어서 바꾸기).
 *
 * 새 뷰를 붙이는 법 (js/views/아무이름.js):
 *   App.register('flow', {
 *     mount(el) { ... },   // 그 탭을 처음 열 때 딱 한 번. el = 그 뷰의 <section>
 *     show(el)  { ... },   // 탭이 보일 때마다 (타이머·웹소켓 시작)
 *     hide(el)  { ... },   // 다른 탭으로 떠날 때 (타이머·웹소켓 정지)
 *   });
 * 셋 다 선택 사항이다.
 */
const App = (() => {
  // 기본 탭 순서·이름·설명은 여기만 고치면 된다. short 는 모바일용 짧은 이름.
  // fixed: 끌어서 옮길 수 없는 탭 (홈은 늘 맨 앞). badge: 처음 한 번 보기 전까지만 붙는 표시.
  const VIEWS = [
    { id: 'home', name: '홈',               short: '홈',       desc: '오늘의 시세·일정·청약을 한눈에', fixed: true },
    { id: 'day',  name: '주간선물',          short: '주간선물', desc: '장중 해외 시세로 추정한 코스피200 주간선물·반도체·미국 지수 흐름을 실시간으로 확인하세요.', badge: 'NEW' },
    { id: 'live', name: '야간선물',          short: '야간선물', desc: '밤사이 해외 시세로 추정한 코스피200 야간선물·반도체·미국 지수 흐름을 실시간으로 확인하세요.' },
    { id: 'news', name: '뉴스',             short: '뉴스',     desc: '주가를 움직이는 최신 기사와 증시 주요일정에 담긴 일정의 관련 기사를 모았습니다.', badge: 'NEW' },
    { id: 'main', name: '증시 주요일정',     short: '주요일정', desc: '국내·해외 경제지표, 실적 발표, 신규상장과 보호예수 해제 일정을 한 달 달력으로 정리했습니다.' },
    { id: 'flow', name: '증시 자금추이',     short: '자금추이', desc: '거래대금·예탁자산·신용잔고로 시장에 들어오고 나가는 돈의 흐름을 봅니다.' },
    { id: 'adr',  name: '공포·탐욕 지수 / ADR',   short: '공포·탐욕', desc: '한국·미국 시장 심리와 등락 종목 비율로 과열과 침체를 가늠합니다.' },
    { id: 'lock', name: '보호예수 해제',     short: '보호예수', desc: '대주주·기관 보호예수와 기관 의무확약이 풀리는 날과 물량을 한 달 달력으로 정리했습니다.' },
    { id: 'subs', name: '공모주 청약일정',   short: '공모청약', desc: '공모주 청약 기간을 달력에 막대로 표시하고, 공모가·경쟁률·주관사와 금감원 증권신고서 원문을 함께 보여 줍니다.' },
    { id: 'val',  name: '밸류에이션',        short: '밸류',     desc: '코스피·코스닥 시가총액, PER·PBR 추이로 시장의 가격 수준을 봅니다.' },
    { id: 'note', name: '가설노트',         short: '가설노트', desc: '가설을 세우고, 매매로 검증하고, 복기로 근거를 쌓는 공간' },
    { id: 'behav', name: '기업 행동 신호',   short: '행동신호', desc: '수주·시설투자·특허·M&A·자사주 등 공시로 드러난 기업 행동과 그레이엄 안전마진을 함께 봅니다.', badge: 'NEW' },
    { id: 'exp',  name: '수출입 데이터',     short: '수출입',   desc: '반도체·전자부품부터 라면·화장품까지, 관세청 품목별 월간 수출액으로 업종 경기를 확인하세요.' },
  ];
  const DEFAULT_VIEW = 'home';
  const ORDER_KEY = 'mn-tab-order', SEEN_KEY = 'mn-seen';
  const SITE = 'Edward';

  const byId = Object.fromEntries(VIEWS.map(v => [v.id, v]));
  const handlers = {};      // id -> { mount, show, hide }
  const mounted = new Set();
  const themeSubs = [];
  let current = null;

  const store = {
    get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} },
  };
  const $ = id => document.getElementById(id);
  const section = id => $('view-' + id);

  // 사용자가 정한 순서 (저장된 순서에 없는 새 탭은 기본 위치 그대로 뒤에 붙는다)
  function order() {
    let saved = [];
    try { saved = JSON.parse(store.get(ORDER_KEY) || '[]'); } catch (e) {}
    const movable = VIEWS.filter(v => !v.fixed).map(v => v.id);
    const ids = saved.filter(id => movable.includes(id));
    movable.forEach(id => { if (!ids.includes(id)) ids.push(id); });
    return [...VIEWS.filter(v => v.fixed).map(v => v.id), ...ids];
  }
  const orderSubs = [];
  function saveOrder(ids) {
    if (ids) store.set(ORDER_KEY, JSON.stringify(ids)); else { try { localStorage.removeItem(ORDER_KEY); } catch (e) {} }
    orderSubs.forEach(fn => { try { fn(order()); } catch (e) { console.error(e); } });
  }
  const seen = () => { try { return JSON.parse(store.get(SEEN_KEY) || '[]'); } catch (e) { return []; } };

  const tabHtml = v =>
    `<button class="tab" type="button" role="tab" id="tab-${v.id}" data-v="${v.id}" aria-controls="view-${v.id}"${v.fixed ? ' data-fixed' : ''}>` +
    `<span class="full">${v.name}</span><span class="short">${v.short}</span>` +
    (v.badge && !seen().includes(v.id) ? `<span class="badge">${v.badge}</span>` : '') + `</button>`;
  function renderTabs() { $('tabs').innerHTML = order().map(id => tabHtml(byId[id])).join(''); markTabs(); }

  function build() {
    renderTabs();
    $('views').innerHTML = VIEWS.map(v =>
      `<section class="view" id="view-${v.id}" role="tabpanel" aria-labelledby="tab-${v.id}"></section>`).join('');
  }

  // 한 뷰의 오류가 셸 전체를 멈추지 않게 감싼다
  function call(id, fn) {
    const h = handlers[id];
    if (!h || typeof h[fn] !== 'function') return;
    try { h[fn](section(id)); } catch (e) { console.error(`[${id}.${fn}]`, e); }
  }

  function setView(id, opt = {}) {
    if (!byId[id]) id = DEFAULT_VIEW;
    if (id === current) return;
    if (current) call(current, 'hide');
    current = id;

    markTabs(true);
    document.querySelectorAll('.view').forEach(s => s.classList.toggle('on', s.id === 'view-' + id));
    document.body.dataset.view = id;

    const v = byId[id];
    document.title = id === 'home' ? SITE : `${v.name} | ${SITE}`;
    if (v.badge) {      // NEW 같은 표시는 한 번 열어 보면 사라진다
      const s = seen(); if (!s.includes(id)) { s.push(id); store.set(SEEN_KEY, JSON.stringify(s)); }
      const b = $('tab-' + id).querySelector('.badge'); if (b) b.remove();
    }
    scrollTo(0, 0);

    if (!mounted.has(id)) { mounted.add(id); call(id, 'mount'); }
    call(id, 'show');

    store.set('mn-view', id);
    if (!opt.fromHash && location.hash.slice(1) !== id) history.replaceState(null, '', '#' + id);
  }

  function markTabs(scroll) {
    document.querySelectorAll('.tab').forEach(b => {
      const on = b.dataset.v === current;
      b.classList.toggle('on', on);
      b.setAttribute('aria-selected', on);
      b.tabIndex = on ? 0 : -1;
      if (on && scroll) b.scrollIntoView({ block: 'nearest', inline: 'center' });
    });
  }

  /* ── 메뉴 끌어서 순서 바꾸기 ──
   * 마우스: 탭을 누른 채 옆으로 6px 넘게 움직이면 끌기 시작.
   * 터치: 0.35초 길게 누르면 끌기 시작 (그 전에 손가락이 움직이면 평소처럼 메뉴 스크롤).
   * 놓으면 순서를 저장하고, 끌기 직후의 클릭은 무시한다. 홈 탭은 고정. */
  function sortable(nav) {
    let drag = null, press = null, lp = 0, eatClick = false, raf = 0, lastX = 0;
    const items = () => [...nav.querySelectorAll('.tab:not([data-fixed])')];
    function begin(b, x) {
      drag = { b, x0: x }; lastX = x;
      b.classList.add('dragging'); nav.classList.add('sorting');
      if (navigator.vibrate) try { navigator.vibrate(12); } catch (e) {}
      raf = requestAnimationFrame(edge);
    }
    function place(x) {
      const b = drag.b;
      let before = null;
      for (const e of items()) { if (e === b) continue; const r = e.getBoundingClientRect(); if (x < r.left + r.width / 2) { before = e; break; } }
      const want = before || null, now = b.nextElementSibling;
      if (want !== now && !(want === null && now === null)) {
        const n0 = b.offsetLeft;
        nav.insertBefore(b, want);
        drag.x0 += b.offsetLeft - n0;
      }
      b.style.transform = `translateX(${x - drag.x0}px)`;
    }
    function edge() {           // 메뉴 끝 가까이 끌면 그쪽으로 스크롤
      if (!drag) return;
      const r = nav.getBoundingClientRect(), z = 40;
      const v = lastX < r.left + z ? -8 : lastX > r.right - z ? 8 : 0;
      if (v) { const s0 = nav.scrollLeft; nav.scrollLeft += v; drag.x0 -= nav.scrollLeft - s0; place(lastX); }
      raf = requestAnimationFrame(edge);
    }
    function end() {
      clearTimeout(lp); press = null;
      if (!drag) return;
      cancelAnimationFrame(raf);
      drag.b.classList.remove('dragging'); drag.b.style.transform = '';
      nav.classList.remove('sorting');
      drag = null;
      eatClick = true; setTimeout(() => { eatClick = false; }, 60);
      saveOrder(items().map(e => e.dataset.v));
    }
    const tabAt = t => { const b = t.closest && t.closest('.tab'); return b && !b.hasAttribute('data-fixed') ? b : null; };

    nav.addEventListener('mousedown', e => {
      if (e.button !== 0) return;
      const b = tabAt(e.target); if (b) press = { b, x: e.clientX };
    });
    document.addEventListener('mousemove', e => {
      if (!press && !drag) return;
      lastX = e.clientX;
      if (!drag && Math.abs(e.clientX - press.x) > 6) begin(press.b, press.x);
      if (drag) { e.preventDefault(); place(e.clientX); }
    });
    document.addEventListener('mouseup', end);

    nav.addEventListener('touchstart', e => {
      const b = tabAt(e.target), t = e.touches[0]; if (!b || e.touches.length > 1) return;
      press = { b, x: t.clientX, y: t.clientY };
      clearTimeout(lp); lp = setTimeout(() => { if (press) begin(press.b, press.x); }, 350);
    }, { passive: true });
    nav.addEventListener('touchmove', e => {
      const t = e.touches[0];
      if (drag) { e.preventDefault(); lastX = t.clientX; place(t.clientX); return; }
      if (press && Math.hypot(t.clientX - press.x, t.clientY - press.y) > 8) { clearTimeout(lp); press = null; }
    }, { passive: false });
    nav.addEventListener('touchend', end);
    nav.addEventListener('touchcancel', end);
    nav.addEventListener('contextmenu', e => { if (drag || press) e.preventDefault(); });   // 길게 누를 때 뜨는 메뉴 막기
    nav.addEventListener('click', e => { if (eatClick) { e.stopImmediatePropagation(); e.preventDefault(); } }, true);
    nav.addEventListener('dragstart', e => e.preventDefault());
  }

  function setTheme(t) {
    document.documentElement.dataset.theme = t;
    store.set('mn-theme', t);
    themeSubs.forEach(fn => { try { fn(t); } catch (e) { console.error(e); } });
  }

  function start() {
    build();

    $('tabs').addEventListener('click', e => {
      const b = e.target.closest('.tab');
      if (b) setView(b.dataset.v);
    });
    // 좌우 화살표로 탭 이동, Alt+화살표로 지금 탭을 옆으로 옮기기
    $('tabs').addEventListener('keydown', e => {
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
      e.preventDefault();
      const ids = order(), i = ids.indexOf(current), d = e.key === 'ArrowRight' ? 1 : -1;
      if (e.altKey) {
        const mv = ids.filter(id => !byId[id].fixed), j = mv.indexOf(current), k = j + d;
        if (j < 0 || k < 0 || k >= mv.length) return;
        [mv[j], mv[k]] = [mv[k], mv[j]];
        saveOrder(mv); renderTabs(); $('tab-' + current).focus();
        return;
      }
      const n = ids[(i + d + ids.length) % ids.length];
      setView(n);
      $('tab-' + n).focus();
    });
    sortable($('tabs'));
    $('themeBtn').addEventListener('click', () =>
      setTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'));
    window.addEventListener('hashchange', () => setView(location.hash.slice(1), { fromHash: true }));
    // 탭이 백그라운드로 가면 현재 뷰를 쉬게 한다 (실시간 시세 연결 절약)
    document.addEventListener('visibilitychange', () => {
      if (current) call(current, document.hidden ? 'hide' : 'show');
    });

    // 주소에 #탭이 있으면 그 탭, 없으면 홈
    setView(byId[location.hash.slice(1)] ? location.hash.slice(1) : DEFAULT_VIEW);
  }

  return {
    VIEWS,
    start,
    setView,
    register(id, h) {
      if (!byId[id]) { console.warn('없는 뷰:', id); return; }
      handlers[id] = h;
    },
    get view() { return current; },
    order,                                  // 지금 메뉴 순서 (id 목록, 홈 포함)
    resetOrder() { saveOrder(null); renderTabs(); },
    onOrder(fn) { orderSubs.push(fn); },
    get theme() { return document.documentElement.dataset.theme; },
    onTheme(fn) { themeSubs.push(fn); },   // 캔버스 차트처럼 CSS 변수로 안 바뀌는 것들이 테마 변경을 받을 때
  };
})();
