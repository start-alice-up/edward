/* 야간선물 탭: 실시간 종목 카드.
 * 가격은 Hyperliquid(js/hl.js), 환율은 공개 환율 API. 종목은 아래 GROUPS 만 고치면 된다.
 */
(() => {
  /* unit: krw = 달러 가격 × 환율로 원화 표시 / usd = 달러 / pt = 지수(포인트)
   * base: kr = 한국 정규장 마감(15:30) 대비 / us = 미국 정규장 마감(뉴욕 16:00) 대비 */
  const GROUPS = [
    { title: '지수', items: [
      { coin: 'xyz:KR200',  name: '코스피200', unit: 'pt', base: 'kr' },
      { coin: 'xyz:XYZ100', name: '나스닥100', unit: 'pt', base: 'us' },
      { coin: 'xyz:SP500',  name: 'S&P500',    unit: 'pt', base: 'us' },
    ] },
    { title: '국내 주요종목', items: [
      { coin: 'xyz:SKHX',    name: 'SK하이닉스', code: '000660', unit: 'krw', base: 'kr' },
      { coin: 'xyz:SMSN',    name: '삼성전자',   code: '005930', unit: 'krw', base: 'kr' },
      { coin: 'xyz:HYUNDAI', name: '현대차',     code: '005380', unit: 'krw', base: 'kr' },
    ] },
    { title: '해외 주요종목', items: [
      { coin: 'xyz:NVDA',  name: '엔비디아',       unit: 'usd', base: 'us' },
      { coin: 'xyz:MU',    name: '마이크론',       unit: 'usd', base: 'us' },
      { coin: 'xyz:AVGO',  name: '브로드컴',       unit: 'usd', base: 'us' },
      { coin: 'xyz:TSM',   name: 'TSMC',           unit: 'usd', base: 'us' },
      { coin: 'xyz:AMD',   name: 'AMD',            unit: 'usd', base: 'us' },
      { coin: 'xyz:TSLA',  name: '테슬라',         unit: 'usd', base: 'us' },
      { coin: 'xyz:AAPL',  name: '애플',           unit: 'usd', base: 'us' },
      { coin: 'xyz:MSFT',  name: '마이크로소프트', unit: 'usd', base: 'us' },
      { coin: 'xyz:GOOGL', name: '알파벳',         unit: 'usd', base: 'us' },
      { coin: 'xyz:AMZN',  name: '아마존',         unit: 'usd', base: 'us' },
      { coin: 'xyz:META',  name: '메타',           unit: 'usd', base: 'us' },
      { coin: 'xyz:PLTR',  name: '팔란티어',       unit: 'usd', base: 'us' },
    ] },
  ];
  const BASE = {
    kr: { tz: 'Asia/Seoul',       h: 15, m: 30, label: '15:30 대비' },
    us: { tz: 'America/New_York', h: 16, m: 0,  label: '미국 정규장 마감 대비' },
  };
  const ITEMS = GROUPS.flatMap(g => g.items);
  const byCoin = Object.fromEntries(ITEMS.map(x => [x.coin, x]));
  const S = {};   // coin -> { px, prev, base, approx, closeT, series[] }
  ITEMS.forEach(x => S[x.coin] = { px: null, prev: null, base: null, approx: false, closeT: 0, series: [] });

  let root, stream = null, timers = [], fx = null, fxAt = '', dirty = new Set(), raf = 0, gen = 0;

  // ── 시간: 어떤 시간대의 "가장 최근 평일 h:m" 을 UTC ms 로 (공휴일은 모른다) ──
  function tzParts(ms, tz) {
    return Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23',
      year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' })
      .formatToParts(ms).map(p => [p.type, +p.value]));
  }
  function lastClose({ tz, h, m }, now = Date.now()) {
    for (let d = 0; d < 8; d++) {
      const p = tzParts(now - d * 864e5, tz);
      const wall = Date.UTC(p.year, p.month - 1, p.day, h, m);          // 그 시간대의 벽시계 시각
      const q = tzParts(wall, tz);
      const off = Date.UTC(q.year, q.month - 1, q.day, q.hour, q.minute, q.second) - wall;
      const t = wall - off, dow = new Date(wall).getUTCDay();
      if (t <= now && dow >= 1 && dow <= 5) return t;
    }
    return now - 864e5;
  }

  // ── 표시 ──
  const n0 = v => Math.round(v).toLocaleString('ko-KR');
  const n2 = v => v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  function fmt(x, v) {
    if (x.unit === 'krw') return fx ? '₩' + n0(v * fx) : '$' + n2(v);
    return x.unit === 'usd' ? '$' + n2(v) : n2(v);
  }
  function fmtDiff(x, v) {
    const a = Math.abs(v);
    if (x.unit === 'krw') return fx ? n0(a * fx) : n2(a);
    return n2(a);
  }
  const hhmmss = () => new Date().toTimeString().slice(0, 8);

  function build() {
    root.innerHTML = `
      <div class="lv-top">
        <span class="lv-state" id="lvState"><i></i><b>연결 중</b></span>
        <span id="lvFx">환율 불러오는 중</span>
        <span id="lvAt"></span>
      </div>
      ${GROUPS.map(g => `<h2 class="lv-h">${g.title}<small>${[...new Set(g.items.map(x => BASE[x.base].label))].join(' · ')}</small></h2>
        <div class="lv-grid">${g.items.map(x => `
          <article class="lv-card" data-coin="${x.coin}">
            <header>
              <div class="lv-name"><b>${x.name}</b><small>${x.code || x.coin.split(':')[1]}</small></div>
              <div class="lv-chg"><b data-f="pct">–</b><small data-f="diff"></small></div>
            </header>
            <div class="lv-px"><span data-f="px">–</span><small data-f="sub"></small></div>
            <svg class="lv-spark" viewBox="0 0 300 56" preserveAspectRatio="none" aria-hidden="true">
              <line data-f="bl" x1="0" x2="300" y1="28" y2="28"/><path data-f="ln" d=""/>
            </svg>
          </article>`).join('')}</div>`).join('')}
      <div class="lv-disc">
        <p>가격은 해외 거래소 Hyperliquid에서 거래된 가격으로, 공식 시세가 아니며 국내 종가와 다를 수 있습니다.</p>
        <p>등락률은 한국 15:30 또는 뉴욕 16:00 시점의 같은 거래소 가격을 기준으로 합니다. 공휴일은 반영하지 않으며, 기준 시점 가격을 못 받은 종목은 24시간 전 대비(≈ 표시)로 보여 줍니다.</p>
        <p>원화 가격은 달러 가격에 환율을 곱한 값입니다. 환율은 하루 단위로 갱신되는 참고 환율입니다.</p>
      </div>`;
  }

  function paint(coin) {
    const x = byCoin[coin], s = S[coin], el = root.querySelector(`[data-coin="${coin}"]`);
    if (!el || s.px == null) return;
    const f = k => el.querySelector(`[data-f="${k}"]`);
    const base = s.base ?? s.prev;
    f('px').textContent = fmt(x, s.px);
    f('sub').textContent = x.unit === 'krw' && fx ? '$' + n2(s.px) : '';
    let dir = '';
    if (base) {
      const d = s.px - base, pct = d / base * 100;
      dir = d > 0 ? 'up' : d < 0 ? 'down' : '';
      f('pct').textContent = (s.base == null ? '≈ ' : '') + (pct > 0 ? '+' : '') + pct.toFixed(2) + '%';
      f('diff').textContent = (d > 0 ? '▲ ' : d < 0 ? '▼ ' : '') + fmtDiff(x, d);
    }
    el.classList.toggle('is-up', dir === 'up'); el.classList.toggle('is-down', dir === 'down');

    // 미니 차트: 기준 시점 이후의 봉 종가 + 지금 가격
    const pts = [...s.series, s.px];
    if (base && pts.length > 1) {
      const lo = Math.min(base, ...pts), hi = Math.max(base, ...pts), span = hi - lo || 1;
      const Y = v => (52 - (v - lo) / span * 48).toFixed(1);
      f('ln').setAttribute('d', pts.map((v, i) => `${i ? 'L' : 'M'}${(i / (pts.length - 1) * 300).toFixed(1)} ${Y(v)}`).join(''));
      f('bl').setAttribute('y1', Y(base)); f('bl').setAttribute('y2', Y(base));
    }
  }
  function schedule(coin) {
    dirty.add(coin);
    if (raf) return;
    raf = requestAnimationFrame(() => {
      raf = 0; dirty.forEach(paint); dirty.clear();
      const at = root.querySelector('#lvAt'); if (at) at.textContent = '갱신 ' + hhmmss();
    });
  }
  const paintAll = () => ITEMS.forEach(x => schedule(x.coin));

  function setState(st) {
    const el = root.querySelector('#lvState'); if (!el || el.dataset.st === st) return;
    el.dataset.st = st;
    el.querySelector('b').textContent = { connecting: '연결 중', live: '실시간', polling: '5초 간격 갱신' }[st];
  }

  // ── 데이터 ──
  function onCtx(coin, ctx) {
    const s = S[coin]; if (!s) return;
    const px = +ctx.markPx; if (!px) return;
    s.px = px; s.prev = +ctx.prevDayPx || s.prev;
    schedule(coin);
  }

  // 환율: 하루 단위 참고 환율. 한 시간 동안은 저장해 둔 값을 쓴다.
  async function loadFx() {
    let c = null; try { c = JSON.parse(localStorage.getItem('mn-fx')); } catch (e) {}
    if (c && c.v) { fx = c.v; fxAt = c.d || ''; }
    if (!c || Date.now() - c.t > 3600e3) {
      try {
        const j = await (await fetch('https://open.er-api.com/v6/latest/USD')).json();
        if (j && j.rates && j.rates.KRW) {
          fx = j.rates.KRW;
          fxAt = j.time_last_update_utc ? new Date(j.time_last_update_utc).toLocaleDateString('ko-KR', { month: 'numeric', day: 'numeric' }) : '';
          try { localStorage.setItem('mn-fx', JSON.stringify({ v: fx, d: fxAt, t: Date.now() })); } catch (e) {}
        }
      } catch (e) {}
    }
    const el = root.querySelector('#lvFx');
    if (el) el.textContent = fx ? `환율 ${n2(fx)}원${fxAt ? ` (${fxAt} 기준)` : ''}` : '환율을 받지 못해 달러로 표시합니다';
    paintAll();
  }

  /* 봉 한 번 요청으로 기준가와 미니 차트를 같이 얻는다.
   * 기준가 = 마감 시각 직전 봉의 종가. 15:30 과 16:00 은 5분·15분 봉 경계와 맞는다. */
  async function loadCandles(x) {
    const s = S[x.coin], now = Date.now(), closeT = lastClose(BASE[x.base], now);
    const iv = now - closeT > 36 * 3600e3 ? ['15m', 15 * 60e3] : ['5m', 5 * 60e3];
    const rows = await HL.candles(x.coin, iv[0], closeT - 4 * iv[1], now);
    const before = rows.filter(k => k.t + iv[1] <= closeT).pop();
    s.closeT = closeT;
    s.base = before ? +before.c : null;
    s.series = rows.filter(k => k.t >= closeT && k.t + iv[1] <= now).map(k => +k.c);
    schedule(x.coin);
  }
  async function loadAllCandles() {
    const my = gen, queue = [...ITEMS];
    const worker = async () => {
      while (queue.length && my === gen) {
        const x = queue.shift();
        try { await loadCandles(x); } catch (e) { /* 실패하면 24시간 전 대비로 남는다 */ }
      }
    };
    await Promise.all([worker(), worker(), worker()]);   // 한꺼번에 몰아 보내지 않는다
  }

  async function start() {
    const my = ++gen;
    loadFx();
    let coins = ITEMS.map(x => x.coin);
    try {
      const all = await HL.ctxs();
      if (my !== gen) return;
      // 거래소에서 사라진 종목은 카드를 숨긴다
      ITEMS.forEach(x => { const el = root.querySelector(`[data-coin="${x.coin}"]`); if (el) el.hidden = !all[x.coin]; });
      coins = coins.filter(c => all[c]);
      coins.forEach(c => onCtx(c, all[c]));
    } catch (e) { /* 스트림이 이어서 시도한다 */ }
    if (my !== gen) return;
    stream = HL.stream(coins, onCtx, setState);
    loadAllCandles();
    timers.push(setInterval(loadAllCandles, 5 * 60e3));    // 미니 차트 보충, 기준 시각이 넘어가면 기준가도 교체
    timers.push(setInterval(loadFx, 10 * 60e3));
  }
  function stop() {
    gen++;
    if (stream) { stream.stop(); stream = null; }
    timers.forEach(clearInterval); timers = [];
  }

  App.register('live', {
    mount(el) { root = el; build(); },
    show() { if (!stream) start(); },
    hide() { stop(); },
  });
})();
