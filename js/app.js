/* 셸: 탭 목록, 뷰 전환, 테마.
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
  // 탭 순서·이름·설명은 여기만 고치면 된다. short 는 모바일용 짧은 이름.
  const VIEWS = [
    { id: 'day',  name: '주간선물',          short: '주간선물', desc: '장중 해외 시세로 추정한 코스피200 주간선물·반도체·미국 지수 흐름을 실시간으로 확인하세요.', badge: 'NEW' },
    { id: 'live', name: '야간선물',          short: '야간선물', desc: '밤사이 해외 시세로 추정한 코스피200 야간선물·반도체·미국 지수 흐름을 실시간으로 확인하세요.' },
    { id: 'main', name: '증시 주요일정',     short: '주요일정', desc: '국내·해외 경제지표, 실적 발표, 신규상장과 보호예수 해제 일정을 한 달 달력으로 정리했습니다.' },
    { id: 'flow', name: '증시 자금추이',     short: '자금추이', desc: '거래대금·예탁자산·신용잔고로 시장에 들어오고 나가는 돈의 흐름을 봅니다.' },
    { id: 'adr',  name: '공포·탐욕 지수 / ADR',   short: '공포·탐욕', desc: '한국·미국 시장 심리와 등락 종목 비율로 과열과 침체를 가늠합니다.' },
    { id: 'lock', name: '보호예수 해제',     short: '보호예수', desc: '대주주·기관 보호예수와 기관 의무확약이 풀리는 날과 물량을 한 달 달력으로 정리했습니다.' },
    { id: 'subs', name: '공모주 청약일정',   short: '공모청약', desc: '공모주 청약 기간을 달력에 막대로 표시하고, 공모가·경쟁률·주관사와 금감원 증권신고서 원문을 함께 보여 줍니다.' },
    { id: 'val',  name: '밸류에이션',        short: '밸류',     desc: '코스피·코스닥 시가총액, PER·PBR 추이로 시장의 가격 수준을 봅니다.' },
    { id: 'note', name: '가설노트',         short: '가설노트', desc: '가설을 세우고, 매매로 검증하고, 복기로 근거를 쌓는 공간' },
    { id: 'exp',  name: '수출입 데이터',     short: '수출입',   desc: '반도체·전자부품부터 라면·화장품까지, 관세청 품목별 월간 수출액으로 업종 경기를 확인하세요.' },
  ];
  const DEFAULT_VIEW = 'live';
  const SITE = '마켓노트';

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

  function build() {
    $('tabs').innerHTML = VIEWS.map(v =>
      `<button class="tab" type="button" role="tab" id="tab-${v.id}" data-v="${v.id}" aria-controls="view-${v.id}">` +
      `<span class="full">${v.name}</span><span class="short">${v.short}</span>` +
      (v.badge ? `<span class="badge">${v.badge}</span>` : '') + `</button>`).join('');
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

    document.querySelectorAll('.tab').forEach(b => {
      const on = b.dataset.v === id;
      b.classList.toggle('on', on);
      b.setAttribute('aria-selected', on);
      b.tabIndex = on ? 0 : -1;
      if (on) b.scrollIntoView({ block: 'nearest', inline: 'center' });
    });
    document.querySelectorAll('.view').forEach(s => s.classList.toggle('on', s.id === 'view-' + id));
    document.body.dataset.view = id;

    const v = byId[id];
    $('heroTitle').textContent = v.name;
    $('heroDesc').textContent = v.desc;
    document.title = `${v.name} | ${SITE}`;

    if (!mounted.has(id)) { mounted.add(id); call(id, 'mount'); }
    call(id, 'show');

    store.set('mn-view', id);
    if (!opt.fromHash && location.hash.slice(1) !== id) history.replaceState(null, '', '#' + id);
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
    // 좌우 화살표로 탭 이동
    $('tabs').addEventListener('keydown', e => {
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
      const i = VIEWS.findIndex(v => v.id === current);
      const n = VIEWS[(i + (e.key === 'ArrowRight' ? 1 : -1) + VIEWS.length) % VIEWS.length];
      setView(n.id);
      $('tab-' + n.id).focus();
      e.preventDefault();
    });
    $('themeBtn').addEventListener('click', () =>
      setTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'));
    window.addEventListener('hashchange', () => setView(location.hash.slice(1), { fromHash: true }));
    // 탭이 백그라운드로 가면 현재 뷰를 쉬게 한다 (실시간 시세 연결 절약)
    document.addEventListener('visibilitychange', () => {
      if (current) call(current, document.hidden ? 'hide' : 'show');
    });

    // 주소의 #탭 > 시각에 맞는 탭 (거래일 08:00~15:30 주간선물, 그 밖 야간선물)
    setView(byId[location.hash.slice(1)] ? location.hash.slice(1) : Util.startView());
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
    get theme() { return document.documentElement.dataset.theme; },
    onTheme(fn) { themeSubs.push(fn); },   // 캔버스 차트처럼 CSS 변수로 안 바뀌는 것들이 테마 변경을 받을 때
  };
})();
