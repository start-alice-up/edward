/* 홈: 처음 열면 보이는 화면. 오늘 날짜·시장 시간, 주요 시세, 오늘 일정, 청약·상장, 보호예수, 시장 심리, 메뉴 바로가기.
 * 자세한 내용은 각 탭에 있고, 여기는 "오늘 뭘 봐야 하나"만 추린다.
 *   시세      Hyperliquid 한 번 요청(거래소별)으로 받고, 홈이 보이는 동안 15초마다 다시. 등락 기준은 선물 탭과 같다(quotes 위 설명).
 *   일정      원본 DATA.months 의 오늘 칸. 증시 주요일정 탭과 같은 규칙(cal.js 의 calTools)으로 짧게 줄인다.
 *   청약·상장  원본 SUBS + 수집기의 38 일정 (공모청약 탭과 같은 출처)
 *   보호예수  오늘 칸의 보호예수 해제 + 원본 LOCK(기관 의무확약)
 */
App.register('home', (() => {
  const QUOTES = [
    { coin: 'xyz:KR200', name: '코스피200 선물', sub: '선물 추정치', unit: 'pt' },
    { coin: 'xyz:SKHX', name: 'SK하이닉스', sub: '000660', unit: 'krw', kr: 'skhx' },
    { coin: 'xyz:SMSN', name: '삼성전자', sub: '005930', unit: 'krw', kr: 'smsn' },
    { coin: 'xyz:XYZ100', name: '나스닥100', sub: 'NASDAQ100', unit: 'pt' },
    { coin: 'xyz:SP500', name: 'S&P500', sub: 'S&P500', unit: 'pt' },
    { coin: 'xyz:NVDA', name: '엔비디아', sub: 'NVDA', unit: 'usd' },
    { coin: 'BTC', name: '비트코인', sub: 'BTC', unit: 'usd' },
    { coin: 'xyz:KRW', name: '원/달러', sub: 'USD/KRW', unit: 'fx' },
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
  const ICON = { day: '☀️', live: '🌙', main: '🗓️', flow: '💰', adr: '🌡️', lock: '🔓', subs: '📝', val: '⚖️', note: '📓', exp: '🚢' };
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
          <header class="hm-h"><h2>주요 시세</h2><small id="hmQSub">해외 거래소 가격</small><a class="hm-more" data-go="live" id="hmLiveGo">자세히 ›</a></header>
          <div class="hm-q" id="hmQ">${QUOTES.map(q => `<div class="hm-qi" data-c="${q.coin}"><span class="hm-qn">${q.name}</span><b class="hm-qv">—</b><span class="hm-qp"></span></div>`).join('')}</div>
        </section>
        <section class="card hm-card hm-quotes">
          <header class="hm-h"><h2>주요 지표</h2><small id="hmISub">해외 거래소 실시간 · 5초마다</small></header>
          <div class="hm-ind" id="hmInd">${IND.map(([g, rows]) => `<div class="hm-ig"><h3>${g}</h3>${rows.map(r => `<div class="hm-ir" data-i="${r.id}"><span class="hm-in">${r.name}${r.u ? `<small>${r.u}</small>` : ''}</span><b class="hm-iv">—</b><span class="hm-ip"></span></div>`).join('')}</div>`).join('')}</div>
          <p class="hm-note">환율은 24시간 전, 금리는 미국장 마감(06:00) 대비 %p, 원자재는 전일 정산가 대비 · 원자재 값은 해외 거래소 실시간 가격을 네이버와 같은 근월물에 맞춘 것입니다 (하루 세 번 보정)</p>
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
  function paintPct(box, r, title) {
    const cls = r > 0.00005 ? 'up' : r < -0.00005 ? 'down' : '', pe = box.querySelector('.hm-qp');
    pe.className = 'hm-qp ' + cls;
    pe.textContent = `${cls === 'up' ? '▲ ' : cls === 'down' ? '▼ ' : ''}${Math.abs(r * 100).toFixed(2)}%`;
    box.title = title;
  }
  async function quotes() {
    let all = {};
    try {
      const [x, m] = await Promise.all([HL.ctxs('xyz').catch(() => ({})), HL.ctxs('').catch(() => ({}))]);
      all = Object.assign({}, m, x);
    } catch (e) { return; }
    const now = Date.now(), sess = tabSess(now), start = sess.win(now).start;
    const fxc = all['xyz:KRW'], fx = fxc && +(fxc.oraclePx || fxc.markPx);
    $('#hmQSub').textContent = `국내 ${Util.md(Util.lastKrClose(start))} 15:30 · 해외 ${Util.mdw(sess.prevClose(start))} 미국장 마감 대비`;
    await Promise.all(QUOTES.map(async q => {
      const box = $(`.hm-qi[data-c="${q.coin}"]`); if (!box) return;
      if (q.coin === 'xyz:KR200') {       // 선물 추정치: 탭과 같은 계산
        const ch = window.MN && window.MN[sess.id];
        try {
          const k = ch && ch.quick && await ch.quick(all); if (!k) return;
          box.querySelector('.hm-qn').textContent = sess.id === 'day' ? '코스피200 주간선물' : '코스피200 야간선물';
          box.querySelector('.hm-qv').textContent = n2(k.v);
          paintPct(box, k.v / k.base - 1, `${k.title} 추정치 · 기준가 ${n2(k.base)}`);
        } catch (e) {}
        return;
      }
      const c = all[q.coin]; if (!c) return;
      const p = +(c.midPx || c.markPx); if (!(p > 0)) return;
      let t;
      if (q.unit === 'krw') t = fx ? '₩' + Math.round(p * fx).toLocaleString('ko-KR') : '$' + n2(p);
      else if (q.unit === 'usd') t = '$' + n2(p);
      else if (q.unit === 'fx') t = n2(p) + '원';
      else t = n2(p);
      box.querySelector('.hm-qv').textContent = t;
      if (q.unit === 'fx') {       // 원/달러는 봉 기록이 없어 24시간 전 값과 비교하고, 그렇다고 적어 둔다
        const prev = +c.prevDayPx;
        if (prev > 0) { paintPct(box, p / prev - 1, '24시간 전 대비 (이 종목만)'); box.querySelector('.hm-qp').textContent += ' · 24h'; }
        return;
      }
      const R = Util.lastKrClose(start), kc = q.kr && fx && Najuda.krClose(q.kr, Util.kDate(R));
      if (kc) { paintPct(box, p * fx / kc - 1, `${Util.md(R)} 종가 ₩${kc.toLocaleString('ko-KR')} 대비`); return; }   // 거래소 공식 종가 기준
      try {
        const b = await baseOf(q, sess, start);
        if (b && b.v > 0) paintPct(box, p / b.v - 1, `${q.unit === 'krw' ? Util.md(b.t) + ' 15:30' : Util.mdw(b.t) + ' ' + Util.hm(b.t)} 대비`);
      } catch (e) {}
    }));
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
      if (r.k === 'fx') { v = r.v(c => c === 'xyz:KRW' ? cur0(c) : cur(c)); b = r.v(prev); }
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
      box.title = r.k === 'fx' ? '24시간 전 대비' : r.pc ? `전일 정산가 ${n2(b, r.d ?? 2)} 대비` : `${Util.mdw(sess.prevClose(start))} ${Util.hm(sess.prevClose(start))} 대비 (기준 ${n2(b, r.d ?? 2)})`;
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
      paintHead(); quotes(); indicators();
      if (D) { events(); subs(); locks(); }    // 자정을 넘겨 다시 보면 오늘 기준으로
      clearInterval(timer);
      timer = setInterval(() => { paintHead(); quotes(); }, 15000);
      clearInterval(itimer);
      itimer = setInterval(indicators, 5000);       // 지표는 5초마다
    },
    hide() { clearInterval(timer); clearInterval(itimer); timer = itimer = 0; },
  };
})());
