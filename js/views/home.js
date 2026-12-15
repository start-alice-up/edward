/* 홈: 처음 열면 보이는 화면. 오늘 날짜·시장 시간, 주요 시세, 오늘 일정, 청약·상장, 보호예수, 시장 심리, 메뉴 바로가기.
 * 자세한 내용은 각 탭에 있고, 여기는 "오늘 뭘 봐야 하나"만 추린다.
 *   시세      국내는 한국거래소 실시간(js/quote.js), 해외는 Hyperliquid. 홈이 보이는 동안 7초마다 다시 (QUOTES 위 설명).
 *   일정      원본 DATA.months 의 오늘 칸. 증시 주요일정 탭과 같은 규칙(cal.js 의 calTools)으로 짧게 줄인다.
 *   청약·상장  원본 SUBS + 수집기의 38 일정 (공모청약 탭과 같은 출처)
 *   보호예수  오늘 칸의 보호예수 해제 + 원본 LOCK(기관 의무확약)
 */
App.register('home', (() => {
  /* 주요 시세. 윗줄은 국내, 아랫줄은 해외.
   *   krx  실제 한국거래소 시세 (api/quote 서버 함수 → 네이버). investing.com 처럼 현재가·전일 종가 대비.
   *        장이 닫혀 있으면 마지막 종가와 그날 등락을 보여 주고, 밤사이 해외 거래소 가격은 아랫줄 설명에 붙인다.
   *   coin Hyperliquid 실시간 (해외 거래소). 서버 함수가 없으면 국내 종목도 이것만으로 보여 준다. */
  const QUOTES = [
    { id: 'kospi', name: '코스피', krx: 'KOSPI', unit: 'pt' },
    { id: 'kosdaq', name: '코스닥', krx: 'KOSDAQ', unit: 'pt' },
    { id: 'k200f', name: '코스피200 선물', krx: 'FUT', coin: 'xyz:KR200', unit: 'pt' },
    { id: 'smsn', name: '삼성전자', krx: '005930', coin: 'xyz:SMSN', unit: 'krw', kr: 'smsn' },
    { id: 'skhx', name: 'SK하이닉스', krx: '000660', coin: 'xyz:SKHX', unit: 'krw', kr: 'skhx' },
    { id: 'ndx', name: '나스닥100', coin: 'xyz:XYZ100', unit: 'pt' },
    { id: 'spx', name: 'S&P500', coin: 'xyz:SP500', unit: 'pt' },
    { id: 'nvda', name: '엔비디아', coin: 'xyz:NVDA', unit: 'usd' },
    { id: 'btc', name: '비트코인', coin: 'BTC', unit: 'usd' },
    { id: 'usd', name: '원/달러', coin: 'xyz:KRW', unit: 'fx' },
  ];
  /* 주요 지표 (네이버증권 '지표' 탭의 주요 항목 중 실시간으로 받을 수 있는 것)
   *   fx    환율: Hyperliquid 원/달러 오라클 × 유로·엔 선물. 원/달러는 봉 기록이 없어 24시간 전 값과 비교
   *   rate  미 국채 수익률 선물(para 거래소). 변화는 %p
   *   px    원자재 근월물 선물. 미국장 마감(06:00) 대비
   * 달러인덱스·VIX 는 거래가 없어 값이 멈춰 있고, 한국 국채·위안화는 실시간 출처가 없어 넣지 않았다. */
  const IND = [
    ['환율', [
      { id: 'usd', name: '원/달러', u: '원', k: 'fx', v: g => g('xyz:KRW') },
      { id: 'eur', name: '원/유로', u: '원', k: 'fx', v: g => g('xyz:KRW') * g('xyz:EUR') },
      { id: 'jpy', name: '원/100엔', u: '원', k: 'fx', v: g => g('xyz:KRW') / g('xyz:JPY') * 100 },
    ]],
    ['금리', [
      { id: 'us10', name: '미 국채 10년', u: '%', k: 'rate', coin: 'para:10Y', d: 3 },
      { id: 'us2', name: '미 국채 2년', u: '%', k: 'rate', coin: 'para:2Y', d: 3 },
      { id: 'sprd', name: '장단기 금리차', u: '10년−2년 %p', k: 'rate', d: 3, v: g => g('para:10Y') - g('para:2Y'), deps: ['para:10Y', 'para:2Y'] },
    ]],
    ['원자재', [
      { id: 'wti', name: 'WTI', u: '$/배럴', k: 'px', coin: 'xyz:CL' },
      { id: 'brent', name: '브렌트유', u: '$/배럴', k: 'px', coin: 'xyz:BRENTOIL' },
      { id: 'gold', name: '국제 금', u: '$/온스', k: 'px', coin: 'xyz:GOLD' },
      { id: 'silver', name: '국제 은', u: '$/온스', k: 'px', coin: 'xyz:SILVER' },
      { id: 'copper', name: '구리', u: '$/파운드', k: 'px', coin: 'xyz:COPPER', d: 3 },
      { id: 'gas', name: '천연가스', u: '$/MMBtu', k: 'px', coin: 'xyz:NATGAS', d: 3 },
    ]],
  ];
  const ICON = { news: '📰', day: '☀️', live: '🌙', main: '🗓️', flow: '💰', adr: '🌡️', lock: '🔓', subs: '📝', val: '⚖️', note: '📓', exp: '🚢' };
  const DOW = '일월화수목금토';
  let el, timer = 0, itimer = 0, D = null, OWN = null;
  const $ = s => el.querySelector(s);
  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const n2 = (v, d = 2) => v.toLocaleString('ko-KR', { minimumFractionDigits: d, maximumFractionDigits: d });
  const today = () => Util.kDate(Date.now());

  function build() {
    el.innerHTML = `
      <section class="hero hm-hero">
        <p class="hero-eyebrow">EDWARD</p>
        <h1 id="hmDate"></h1>
        <p id="hmState"></p>
      </section>
      <div class="hm-grid">
        <section class="card hm-card hm-quotes">
          <header class="hm-h"><h2>주요 시세</h2><small id="hmQSub"></small><a class="hm-more" data-go="live" id="hmLiveGo">자세히 ›</a></header>
          <div class="hm-q" id="hmQ">${QUOTES.map(q => `<button type="button" class="hm-qi" data-q="${q.id}" data-go="live"><span class="hm-qn">${q.name}<i class="hm-qb"></i></span><b class="hm-qv">—</b><span class="hm-qp"></span><small class="hm-qs"></small></button>`).join('')}</div>
        </section>
        <section class="card hm-card hm-quotes" id="hmMktCard" hidden>
          <header class="hm-h"><h2>시장 현황</h2><small id="hmMktSub"></small></header>
          <div class="hm-mk">
            <div class="hm-mkc"><h3>누가 사고 팔았나 <small>오늘 순매수 · 억원</small></h3><div id="hmTrend"></div></div>
            <div class="hm-mkc"><h3>해외 지수 <small>미국은 지난밤 마감 · 아시아는 15분 지연</small></h3><div class="hm-wd" id="hmWorld"></div></div>
            <div class="hm-mkc hm-mkw"><h3>코스피 시가총액 상위 <small>누르면 주가 그래프</small></h3><div class="hm-top" id="hmTop"></div></div>
          </div>
        </section>
        <section class="card hm-card hm-quotes" id="hmNewsCard" hidden>
          <header class="hm-h"><h2>방금 나온 증시 뉴스</h2><small id="hmNewsSub"></small><a class="hm-more" data-go="news">뉴스 전체 ›</a></header>
          <ul class="hm-news" id="hmNews"></ul>
        </section>
        <section class="card hm-card hm-quotes">
          <header class="hm-h"><h2>주요 지표</h2><small id="hmISub">해외 거래소 실시간 · 5초마다</small></header>
          <div class="hm-ind" id="hmInd">${IND.map(([g, rows]) => `<div class="hm-ig"><h3>${g}</h3>${rows.map(r => `<div class="hm-ir" data-i="${r.id}"><span class="hm-in">${r.name}${r.u ? `<small>${r.u}</small>` : ''}</span><b class="hm-iv">—</b><span class="hm-ip"></span></div>`).join('')}</div>`).join('')}</div>
          <p class="hm-note">환율은 전일 종가, 금리는 미국장 마감(06:00) 대비 %p, 원자재는 전일 정산가 대비 · 원자재 값은 해외 거래소 실시간 가격을 네이버와 같은 근월물에 맞춘 것입니다 (하루 세 번 보정)</p>
        </section>
        <section class="card hm-card">
          <header class="hm-h"><h2>오늘 일정</h2><small id="hmEvN"></small><a class="hm-more" data-go="main">달력 ›</a></header>
          <ul class="hm-list" id="hmEv"><li class="hm-empty">불러오는 중…</li></ul>
        </section>
        <section class="card hm-card">
          <header class="hm-h"><h2>공모 청약 · 상장</h2><a class="hm-more" data-go="subs">청약 달력 ›</a></header>
          <div id="hmSubs"><p class="hm-empty">불러오는 중…</p></div>
        </section>
        <section class="card hm-card">
          <header class="hm-h"><h2>오늘 보호예수 해제</h2><a class="hm-more" data-go="lock">해제 달력 ›</a></header>
          <div id="hmLock"><p class="hm-empty">불러오는 중…</p></div>
        </section>
        <section class="card hm-card">
          <header class="hm-h"><h2>시장 심리</h2><a class="hm-more" data-go="adr">공포·탐욕 ›</a></header>
          <div class="hm-fg" id="hmFg"><p class="hm-empty">불러오는 중…</p></div>
        </section>
      </div>
      <section class="hm-menu">
        <header class="hm-h"><h2>메뉴</h2><small>위쪽 메뉴를 끌어서 순서를 바꿀 수 있어요 (휴대폰은 길게 누른 뒤 끌기)</small><button type="button" class="hm-reset" id="hmReset">순서 처음대로</button></header>
        <div class="hm-tiles" id="hmTiles"></div>
      </section>`;
    el.addEventListener('click', e => {
      const g = e.target.closest('[data-go]'); if (g) { App.setView(g.dataset.go); return; }
      if (e.target.closest('#hmReset')) App.resetOrder();
    });
    tiles();
    App.onOrder(tiles);
  }

  function tiles() {
    $('#hmTiles').innerHTML = App.order().filter(id => id !== 'home').map(id => {
      const v = App.VIEWS.find(x => x.id === id);
      return `<button type="button" class="hm-tile" data-go="${id}"><span class="hm-ti">${ICON[id] || '•'}</span><b>${esc(v.name)}</b><small>${esc(v.desc)}</small></button>`;
    }).join('');
  }

  // ── 날짜와 지금 시장 시간 ──
  function paintHead() {
    const now = Date.now(), k = Util.kd(now), m = k.getUTCHours() * 60 + k.getUTCMinutes();
    $('#hmDate').textContent = `${k.getUTCMonth() + 1}월 ${k.getUTCDate()}일 (${DOW[k.getUTCDay()]})`;
    const day = Util.dayWin(now).live, night = Util.nightWin(now).live, wk = Util.weekendMode(now);
    let s;
    if (day && m >= 540 && m < 930) s = '국내 정규장이 열려 있습니다 (09:00~15:30) · 주간선물 탭에서 실시간으로 보세요';
    else if (day) s = m < 540 ? '국내 장 시작 전입니다 · 09:00 개장' : '국내 정규장이 끝났습니다 · 18:00부터 야간선물';
    else if (night) s = '야간선물 시간입니다 (18:00~다음 날 06:00) · 미국장 흐름을 확인하세요';
    else if (wk) s = '주말입니다 · 월요일 아침까지 해외 시세로 추정한 값을 볼 수 있습니다';
    else s = '오늘은 국내 증시 휴장일입니다';
    $('#hmState').textContent = s;
    const go = Util.startView(now);
    $('#hmLiveGo').dataset.go = go;
    el.querySelectorAll('.hm-qi').forEach(b => { b.dataset.go = go; });   // 시세 칸을 누르면 지금 시간대의 선물 탭으로
    $('#hmLiveGo').textContent = (go === 'day' ? '주간선물' : '야간선물') + ' ›';
  }

  // ── 주요 시세 ──
  /* 기준은 '자세히'로 가는 탭(주간·야간·주말선물)과 같다.
   *   국내 종목  그 탭 구간 전 마지막 정규장 마감(15:30)
   *   그 밖      그 탭의 미국장 마감 시각(05:59 봉 종가)
   *   코스피200  해외 KR200 가격 그대로가 아니라 그 탭의 선물 추정치와 기준가 */
  const tabSess = (now = Date.now()) => Util.startView(now) === 'day' ? Util.SESS.day : Util.weekendMode(now) ? Util.SESS.weekend : Util.SESS.night;
  const BASES = {};      // '구간시작:코인' → { t, v }
  async function baseOf(q, sess, start) {
    const key = start + ':' + q.coin; if (BASES[key]) return BASES[key];
    const t = q.unit === 'krw' ? Util.lastKrClose(start) : sess.prevClose(start), M5 = 5 * Util.MIN;
    let r = (await HL.candles(q.coin, '5m', t - 6 * M5, t)).filter(k => k.t + M5 <= t).pop();
    if (!r) r = (await HL.candles(q.coin, '1h', t - 4 * Util.DAY, t)).filter(k => k.t + Util.H <= t).pop();   // 원/달러처럼 그 시각에 거래가 없으면 그 전 마지막 값
    return r ? (BASES[key] = { t, v: +r.c }) : null;
  }
  /* 한 칸 그리기. r = 등락률, note = 칸 아래 설명(휴대폰은 마우스를 올릴 수 없어 보이는 글로), badge = 실시간·추정 표시 */
  function paintQ(box, { v, r, note, badge, title }) {
    if (v != null) box.querySelector('.hm-qv').textContent = v;
    const pe = box.querySelector('.hm-qp');
    if (r == null || !isFinite(r)) pe.textContent = '';
    else {
      const cls = r > 0.00005 ? 'up' : r < -0.00005 ? 'down' : '';
      pe.className = 'hm-qp ' + cls;
      pe.textContent = `${cls === 'up' ? '▲ ' : cls === 'down' ? '▼ ' : ''}${Math.abs(r * 100).toFixed(2)}%`;
    }
    box.querySelector('.hm-qs').textContent = note || '';
    const b = box.querySelector('.hm-qb'); b.textContent = badge || ''; b.className = 'hm-qb' + (badge === '실시간' ? ' live' : badge ? ' est' : '');
    box.title = title || note || '';
  }
  const won = v => '₩' + Math.round(v).toLocaleString('ko-KR');
  const pctS = r => (r >= 0 ? '+' : '') + (r * 100).toFixed(2) + '%';
  async function quotes() {
    let all = {};
    const [x, m] = await Promise.all([HL.ctxs('xyz').catch(() => ({})), HL.ctxs('').catch(() => ({})), Quote.load()]);
    all = Object.assign({}, m, x);
    const now = Date.now(), sess = tabSess(now), start = sess.win(now).start;
    const fxc = all['xyz:KRW'], fx = fxc && +(fxc.oraclePx || fxc.markPx);
    const R = Util.lastKrClose(start);
    $('#hmQSub').textContent = `${Util.hm(now)} 기준 · ${Quote.on ? '국내는 한국거래소 실시간, ' : ''}등락은 전일 종가 대비`;
    await Promise.all(QUOTES.map(async q => {
      const box = $(`.hm-qi[data-q="${q.id}"]`); if (!box) return;
      const K = q.krx && Quote.kr(q.krx), c = q.coin && all[q.coin], p = c && +(c.midPx || c.markPx || c.oraclePx);
      const fmt = v => q.unit === 'krw' ? won(v) : q.unit === 'usd' ? '$' + n2(v) : q.unit === 'fx' ? n2(v) + '원' : n2(v);

      if (q.id === 'k200f') {             // 정규장엔 실제 선물 가격, 그 밖엔 탭과 같은 해외 시세 추정치
        if (K && K.open) return paintQ(box, { v: n2(K.p), r: K.p / K.pc - 1, badge: '실시간', note: `한국거래소 · 전일 ${n2(K.pc)}`, title: '네이버 기준 실제 코스피200 선물 (선물은 몇 분 늦게 올 수 있음)' });
        const ch = window.MN && window.MN[sess.id];
        try {
          const k = ch && ch.quick && await ch.quick(all); if (!k) return;
          paintQ(box, { v: n2(k.v), r: k.v / k.base - 1, badge: '추정', note: `${sess.id === 'day' ? '주간' : '야간'} 추정 · 기준 ${n2(k.base)}`, title: `${k.title} 추정치 (해외 거래소 시세로 계산)` });
        } catch (e) {}
        return;
      }
      if (K) {                            // 실제 거래소 값
        let note = K.open ? `한국거래소 · 전일 ${fmt(K.pc)}` : `${Util.md(Date.parse(K.at) || now)} 종가`;
        if (!K.open && p > 0 && fx && q.unit === 'krw') note += ` · 해외 ${won(p * fx)} (${pctS(p * fx / K.p - 1)})`;   // 밤사이 해외 거래소 가격
        return paintQ(box, { v: fmt(K.p), r: K.p / K.pc - 1, badge: K.open ? '실시간' : '', note, title: K.open ? '한국거래소 실시간 (전일 종가 대비)' : '마지막 정규장 종가와 그날 등락 · 괄호는 종가 대비 해외 거래소 가격' });
      }
      if (q.krx && !q.coin) return;       // 지수는 실제 값만
      if (!(p > 0)) return;
      if (q.unit === 'krw') {             // 서버 함수가 없을 때: 해외 거래소 가격 ÷ 거래소 종가
        const kc = fx && Najuda.krClose(q.kr, Util.kDate(R));
        return paintQ(box, { v: fx ? won(p * fx) : '$' + n2(p), r: kc ? p * fx / kc - 1 : null, badge: '추정', note: kc ? `해외 거래소 · ${Util.md(R)} 종가 대비` : '해외 거래소' });
      }
      if (q.unit === 'fx') {              // investing 과 같은 전일 종가(뉴욕 17:00) 대비. 없으면 24시간 전
        const F = Quote.fx('usd'), prev = F ? F.pc : +c.prevDayPx, pv = F ? F.p : p;
        return paintQ(box, { v: fmt(pv), r: prev > 0 ? pv / prev - 1 : null, badge: '실시간', note: F ? `전일 종가 ${n2(F.pc)}` : '24시간 전 대비' });
      }
      try {
        const b = await baseOf(q, sess, start);
        paintQ(box, { v: fmt(p), r: b && b.v > 0 ? p / b.v - 1 : null, badge: '실시간', note: b ? `미국 마감(${Util.hm(b.t)}) 대비` : '', title: b ? `${Util.mdw(b.t)} ${Util.hm(b.t)} 미국 마감 가격 대비 (해외 거래소 실시간)` : '' });
      } catch (e) { paintQ(box, { v: fmt(p) }); }
    }));
  }

  // ── 시장 현황 (api/market: 네이버 증권 첫 화면 항목) ──
  const WNAME = { '.DJI': '다우', '.IXIC': '나스닥', '.INX': 'S&P500', '.SOX': '필라 반도체', '.N225': '닛케이', '.HSI': '항셍', '.SSEC': '상해종합', '.VIX': 'VIX 공포' };
  const sgn = (v, d = 0) => (v > 0 ? '+' : v < 0 ? '−' : '') + n2(Math.abs(v), d);
  const ud = v => v > 0 ? 'up' : v < 0 ? 'down' : '';
  let mktOff = false, mktAt = 0, newsOff = false, newsAt = 0;
  async function market() {
    if (mktOff || Date.now() - mktAt < 25000) return;
    mktAt = Date.now();
    let d;
    try { const r = await fetch('api/market', { cache: 'no-store' }); if (r.status === 404) { mktOff = true; return; } d = await r.json(); } catch (e) { return; }
    if (!d || !d.trend) return;
    $('#hmMktCard').hidden = false;
    $('#hmMktSub').textContent = `${Util.hm(d.t)} 기준 · 네이버 증권`;
    const row = (name, t, vol) => t ? `<div class="hm-tr"><b>${name}</b>${[['개인', t.p], ['외국인', t.f], ['기관', t.i]].map(([n, v]) =>
      `<span><small>${n}</small><em class="${ud(v)}">${sgn(v)}</em></span>`).join('')}<span><small>거래대금</small><em>${vol ? n2(vol / 1e12, 1) + '조' : '—'}</em></span></div>` : '';
    const tk = d.trend.kospi, day = tk && tk.day ? `${+tk.day.slice(4, 6)}/${+tk.day.slice(6)}` : '';
    $('#hmTrend').innerHTML = row('코스피', tk, d.vol && d.vol.KOSPI) + row('코스닥', d.trend.kosdaq, d.vol && d.vol.KOSDAQ) +
      `<p class="hm-note">${day} 기준. 빨강은 순매수(샀다), 파랑은 순매도(팔았다)입니다. 외국인·기관이 함께 사는 날은 지수가 오르기 쉽습니다.</p>`;
    $('#hmWorld').innerHTML = d.world.map(w => `<div class="hm-w" title="${esc(w.name)} · ${w.open ? '거래 중' : '마감'}${w.delay ? ` · ${w.delay}분 지연` : ''}">
      <span>${esc(WNAME[w.c] || w.name)}${w.open ? '<i class="hm-dot"></i>' : ''}</span><b>${n2(w.p)}</b><em class="${ud(w.r)}">${sgn(w.r, 2)}%</em></div>`).join('');
    $('#hmTop').innerHTML = d.top.map((s, i) => `<a class="hm-tp" href="https://m.stock.naver.com/domestic/stock/${esc(s.c)}/total" data-stock="${esc(s.c)}" data-stock-name="${esc(s.name)}" title="시가총액 ${esc(s.cap || '')} · 누르면 주가 그래프">
      <i>${i + 1}</i><span>${esc(s.name)}</span><b>${s.p.toLocaleString('ko-KR')}</b><em class="${ud(s.r)}">${sgn(s.r, 2)}%</em></a>`).join('');
  }

  // ── 방금 나온 뉴스 (api/news). 전체는 뉴스 탭 ──
  async function news() {
    if (newsOff || Date.now() - newsAt < 5 * 60000) return;
    newsAt = Date.now();
    let d;
    try { const r = await fetch('api/news'); if (r.status === 404) { newsOff = true; return; } d = await r.json(); } catch (e) { return; }
    if (!d || !d.items || !d.items.length) return;
    const T = Object.fromEntries(d.topics);
    $('#hmNewsCard').hidden = false;
    $('#hmNewsSub').textContent = `${Util.hm(d.t)} 기준`;
    $('#hmNews').innerHTML = d.items.slice(0, 6).map(n => `<li><a href="${esc(n.u)}" target="_blank" rel="noopener"><i class="hm-nk k-${n.k}">${esc(T[n.k] || '')}</i><span>${esc(n.h)}</span><small>${esc(n.s)} · ${Util.hm(n.d)}</small></a></li>`).join('');
  }

  // ── 주요 지표 ──
  async function indicators() {
    let all;
    try { all = Object.assign({}, ...await Promise.all(['xyz', 'para'].map(d => HL.ctxs(d).catch(() => ({}))))); } catch (e) { return; }
    const now = Date.now(), sess = tabSess(now), start = sess.win(now).start;
    const cur = c => { const x = all[c]; return x ? +(x.midPx || x.markPx || x.oraclePx) : NaN; };
    const cur0 = c => { const x = all[c]; return x ? +(x.oraclePx || x.markPx) : NaN; };     // 원/달러는 오라클(호가가 없음)
    const prev = c => { const x = all[c]; return x ? +x.prevDayPx : NaN; };
    const base = async c => { const b = await baseOf({ coin: c }, sess, start).catch(() => null); return b ? b.v : NaN; };
    for (const [, rows] of IND) for (const r of rows) {
      const box = $(`.hm-ir[data-i="${r.id}"]`); if (!box) continue;
      let v, b;
      if (r.k === 'fx') {                // 값은 해외 거래소 실시간, 기준은 investing 과 같은 전일 종가 (없으면 24시간 전)
        const F = Quote.fx(r.id);           // 외환시장 시세(Yahoo)가 있으면 값도 그것으로 → investing 과 같은 숫자
        v = F ? F.p : r.v(c => c === 'xyz:KRW' ? cur0(c) : cur(c)); b = F ? F.pc : r.v(prev); r.pc = !!F;
      }
      else if (r.v) { v = r.v(cur); const bs = await Promise.all(r.deps.map(base)); b = bs[0] - bs[1]; }
      else if (r.k === 'px') {           // 원자재: 근월물 배율을 곱하고, 네이버처럼 전일 정산가 대비 (없으면 06:00 값 대비)
        const m = Najuda.cmRatio(r.coin), pc = Najuda.cmPrev(r.coin);
        v = cur(r.coin) * m; b = pc || await base(r.coin) * m; r.pc = !!pc;
      } else { v = cur(r.coin); b = await base(r.coin); }
      if (!(isFinite(v) && v !== 0)) continue;
      box.querySelector('.hm-iv').textContent = n2(v, r.d ?? 2);
      const pe = box.querySelector('.hm-ip');
      if (!isFinite(b) || !b) { pe.textContent = ''; continue; }
      const diff = v - b, rel = r.k === 'rate' ? diff : v / b - 1;
      const cls = Math.abs(r.k === 'rate' ? diff * 1000 : rel * 1e4) < 0.5 ? '' : diff > 0 ? 'up' : 'down';
      pe.className = 'hm-ip ' + cls;
      pe.textContent = (cls === 'up' ? '▲ ' : cls === 'down' ? '▼ ' : '') + (r.k === 'rate' ? Math.abs(diff).toFixed(3) + '%p' : Math.abs(rel * 100).toFixed(2) + '%');
      box.title = r.k === 'fx' ? (r.pc ? `전일 종가 ${n2(b)} 대비` : '24시간 전 대비') : r.pc ? `전일 정산가 ${n2(b, r.d ?? 2)} 대비` : `${Util.mdw(sess.prevClose(start))} ${Util.hm(sess.prevClose(start))} 대비 (기준 ${n2(b, r.d ?? 2)})`;
    }
  }

  // ── 오늘 일정 ──
  function events() {
    const T = today(), mk = T.slice(0, 7), d = +T.slice(8), CT = window.MN && window.MN.calTools;
    const M = D.months && D.months[mk], row = M && M.D.find(([label]) => parseInt(label) === d);
    let items = row ? row[1].map(([t, h, ci]) => ({ t, h: !!h, c: M.C[ci] || '' })) : [];
    if (CT) items = items.filter(x => CT.keepEv(x.t) && !CT.isLock(x.t));
    const rank = x => (CT && CT.isKey(x.t) ? 0 : x.h ? 1 : 2);
    items.sort((a, b) => rank(a) - rank(b));
    const MAX = 8, ul = $('#hmEv');
    $('#hmEvN').textContent = items.length ? `${items.length}건` : '';
    if (!items.length) { ul.innerHTML = '<li class="hm-empty">오늘은 등록된 일정이 없습니다.</li>'; return; }
    ul.innerHTML = items.slice(0, MAX).map(x => {
      const key = CT && CT.isKey(x.t);
      const txt = CT ? CT.flagOf(x.t) + esc(CT.kw(x.t)) : esc(x.t);
      return `<li class="${key ? 'key' : x.h ? 'hi' : ''}" title="${esc(x.t)}">${key ? '<span class="hm-fire">🔥</span>' : ''}${txt}</li>`;
    }).join('') + (items.length > MAX ? `<li class="hm-rest"><a data-go="main">그 밖에 ${items.length - MAX}건 더 보기 ›</a></li>` : '');
  }

  // ── 공모 청약 · 상장 ──
  function subs() {
    const T = today(), add = (s, n) => { const t = new Date(s + 'T00:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
    const md = s => `${+s.slice(5, 7)}/${+s.slice(8)}`;
    const rows = (D.SUBS || []).map(r => ({ n: r[0], s: r[1], e: r[2], p: r[3], band: r[4], lead: r[6], list: r[7] }));
    // 38 수집 일정으로 날짜가 바뀐 종목은 새 날짜로
    ((OWN && OWN.extra && OWN.extra.subs) || []).forEach(x => { const r = rows.find(y => y.n === x.name); if (r && x.s && x.e) { r.s = x.s; r.e = x.e; } });
    const now = rows.filter(r => r.s <= T && T <= r.e);
    const soon = rows.filter(r => r.s > T && r.s <= add(T, 7)).sort((a, b) => a.s < b.s ? -1 : 1);
    const lst = rows.filter(r => r.list === T);
    const line = (r, tag) => `<li><span class="hm-tag ${tag[0]}">${tag[1]}</span><b>${esc(r.n)}</b><small>${md(r.s)}~${md(r.e)} · ${esc(r.p ? r.p + '원' : r.band || '공모가 미정')}${r.lead ? ' · ' + esc(r.lead) : ''}</small></li>`;
    const html = [
      ...lst.map(r => `<li><span class="hm-tag list">오늘 상장</span><b>${esc(r.n)}</b><small>${esc(r.p ? '공모가 ' + r.p + '원' : '')}</small></li>`),
      ...now.map(r => line(r, r.e === T ? ['end', '오늘 마감'] : ['now', '청약 중'])),
      ...soon.slice(0, 4).map(r => line(r, ['soon', '예정'])),
    ];
    $('#hmSubs').innerHTML = html.length ? `<ul class="hm-list hm-sl">${html.join('')}</ul>` : '<p class="hm-empty">오늘 청약·상장이 없고, 일주일 안에 예정된 청약도 없습니다.</p>';
  }

  // ── 오늘 보호예수 해제 ──
  function locks() {
    const T = today(), mk = T.slice(0, 7), d = +T.slice(8), CT = window.MN && window.MN.calTools;
    const M = D.months && D.months[mk], row = M && M.D.find(([label]) => parseInt(label) === d);
    const L = (row ? row[1] : []).map(([t, , ci]) => ({ t, c: M.C[ci] || '' })).filter(x => /보호예수 해제/.test(x.t)).map(x => {
      const m = x.c.match(/([\d,]+)주\((?:([\d.]+)%|[^)]*)\)/);
      return { n: x.t.replace(/\s*보호예수 해제.*$/, ''), sh: m ? +m[1].replace(/,/g, '') : 0, pct: m && m[2] ? +m[2] : null };
    });
    const H = ((D.LOCK || {})[T] || []).map(r => ({ n: r[0], per: r[1], sh: +String(r[2]).replace(/,/g, '') || 0 }));
    const man = v => v >= 1e4 ? Math.round(v / 1e4).toLocaleString('ko-KR') + '만주' : v.toLocaleString('ko-KR') + '주';
    if (!L.length && !H.length) { $('#hmLock').innerHTML = '<p class="hm-empty">오늘 풀리는 물량이 없습니다.</p>'; return; }
    const tot = [...L, ...H].reduce((s, x) => s + x.sh, 0);
    L.sort((a, b) => b.sh - a.sh);
    $('#hmLock').innerHTML = `<p class="hm-sum">${L.length + H.length}건 · 합계 <b>${man(tot)}</b></p><ul class="hm-list hm-ll">` +
      L.slice(0, 6).map(x => `<li class="${x.pct >= 20 || x.sh >= 1e7 ? 'big' : ''}"><b>${esc(x.n)}</b><small>${x.pct != null ? '상장주식의 ' + x.pct + '%' : '보호예수'}</small><span>${man(x.sh)}</span></li>`).join('') +
      H.slice(0, 4).map(x => `<li class="hw"><b>${esc(x.n)}</b><small>기관확약 ${esc(x.per)}</small><span>${man(x.sh)}</span></li>`).join('') + '</ul>' +
      (L.length > 6 || H.length > 4 ? '<p class="hm-rest"><a data-go="lock">전체 보기 ›</a></p>' : '');
  }

  // ── 시장 심리 ──
  function fg() {
    const lab = v => v < 25 ? ['극단적 공포', 'xf'] : v < 45 ? ['공포', 'f'] : v <= 55 ? ['중립', 'n'] : v <= 75 ? ['탐욕', 'g'] : ['극단적 탐욕', 'xg'];
    const box = (flag, name, v, note) => {
      if (v == null) return '';
      const [t, c] = lab(v);
      return `<div class="hm-fgi ${c}"><span class="hm-fgn">${flag} ${name}</span><b>${Math.round(v)}</b><span class="hm-fgl">${t}</span><div class="hm-bar"><i style="left:${Math.max(0, Math.min(100, v))}%"></i></div><small>${esc(note)}</small></div>`;
    };
    const F = D.FG || {}, i = (F.score || []).length - 1, ds = i >= 0 ? F.dates[i] : '';
    const kr = i >= 0 ? box('<i class="hm-cc kr">KR</i>', '한국', F.score[i], `${+ds.slice(4, 6)}/${+ds.slice(6)} 장 마감 기준`) : '';
    const us = D.CNN ? box('<i class="hm-cc us">US</i>', '미국', D.CNN.now, 'CNN 기준') : '';
    $('#hmFg').innerHTML = kr + us || '<p class="hm-empty">자료를 불러오지 못했습니다.</p>';
  }

  async function load() {
    try { D = await Najuda.load(); } catch (e) { D = null; }
    try { OWN = await Najuda.loadOwn(); } catch (e) { OWN = null; }
    if (!D) { ['#hmEv', '#hmSubs', '#hmLock', '#hmFg'].forEach(s => { $(s).innerHTML = '<p class="hm-empty">자료를 불러오지 못했습니다.</p>'; }); return; }
    events(); subs(); locks(); fg();
  }

  return {
    mount(root) { el = root; build(); load(); },
    show() {
      paintHead(); quotes(); indicators(); market(); news();
      if (D) { events(); subs(); locks(); }    // 자정을 넘겨 다시 보면 오늘 기준으로
      clearInterval(timer);
      timer = setInterval(() => { paintHead(); quotes(); market(); news(); }, 7000);     // 국내 실시간 시세가 7초 간격으로 바뀐다
      clearInterval(itimer);
      itimer = setInterval(() => { Quote.load(); indicators(); }, 5000);       // 지표는 5초마다
    },
    hide() { clearInterval(timer); clearInterval(itimer); timer = itimer = 0; },
  };
})());
