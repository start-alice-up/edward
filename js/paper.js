/* 모의투자: 주문·체결 계산 (화면은 js/views/note.js). 실제 주문처럼 정규장(09:00~15:30)에만 체결된다.
 *
 * 저장은 가설노트와 같은 곳(브라우저 localStorage)의 db.paper:
 *   { cash0 시작 자금, start 'YYYY-MM-DD', orders: [주문] }
 *   주문 { id, t 주문 시각(ms), sd 주문 때 장이 열려 있었으면 그 날짜, code, name, side 'buy'|'sell',
 *          type 'mkt' 시장가 | 'lmt' 예약가(지정가) | 'stop' 손절가(그 가격 이하로 내려오면 매도),
 *          px 예약가·손절가, qty, tif 'day' 오늘만 | 'gtc' 기한까지, until 'YYYY-MM-DD', hid 연결 가설,
 *          st 'wait' 대기 | 'done' 체결 | 'cancel' 취소 | 'expire' 기한 만료 | 'reject' 거부, ft 체결 시각(ms), fp 체결가, why }
 * 잔고·보유 종목은 따로 저장하지 않고 체결된 주문을 순서대로 다시 계산한다(state).
 *
 * 체결 규칙
 *   시장가  장이 열려 있으면 그 순간 가격. 닫혀 있으면 다음 장 첫 가격(시가).
 *   예약가  매수는 가격이 예약가 이하로, 매도는 이상으로 오면 체결. 시작부터 더 유리하면 그 가격(시가)에 체결.
 *   손절가  가격이 손절가 이하로 내려오면 매도. 시작부터 더 낮으면 그 가격(시가)에 체결.
 *   사이트를 닫아 둔 동안은 1분봉(최근 일주일쯤), 그보다 오래된 날은 일봉의 시가·고가·저가로 나중에 판정한다.
 *   일봉만 있는 주문 당일(장중에 낸 주문)은 주문 전 가격과 구분할 수 없어 판정하지 않는다(다음 거래일부터).
 *   수수료·세금, 호가 단위, 상·하한가, 거래 정지는 반영하지 않는다.
 */
const Paper = (() => {
  const KST = 9 * 3600e3;
  const stamp = ms => new Date(ms + KST).toISOString().replace(/[-:T]/g, '').slice(0, 12);          // 'YYYYMMDDHHMM' (한국 시각)
  const toMs = s => Date.UTC(+s.slice(0, 4), +s.slice(4, 6) - 1, +s.slice(6, 8), +(s.slice(8, 10) || 0), +(s.slice(10, 12) || 0)) - KST;
  const dash = d => `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}`;

  // 한 봉(시·고·저)에서 이 주문이 체결되는 가격. 안 되면 null
  function hit(o, open, high, low) {
    if (o.type === 'mkt') return open;
    if (o.type === 'stop') return open <= o.px ? open : low <= o.px ? o.px : null;
    if (o.side === 'buy') return open <= o.px ? open : low <= o.px ? o.px : null;
    return open >= o.px ? open : high >= o.px ? o.px : null;
  }

  /* 대기 주문 하나를 시세 흐름(data = api/paper 의 { q, min, day })에 대어 본다.
   * → { st: 'done', ft, fp } | { st: 'expire', ft } | null(아직 대기) */
  function evaluate(o, data, now = Date.now()) {
    const at = stamp(o.t), oDay = at.slice(0, 8), nowS = stamp(now), today = nowS.slice(0, 8);
    const min = (data.min || []).filter(b => b[0] > at), minDays = new Set((data.min || []).map(b => b[0].slice(0, 8)));
    const ev = min.map(b => ({ k: b[0], o: b[1], h: b[2], l: b[3] }));
    for (const d of data.day || []) {
      if (minDays.has(d[0]) || d[0] === today) continue;                 // 1분봉이 있는 날과 오늘(아직 진행 중)은 일봉을 쓰지 않는다
      if (d[0] < oDay || (d[0] === oDay && at.slice(8) >= '0900')) continue;   // 주문 당일 장중 주문은 일봉으로 판정하지 않는다
      ev.push({ k: d[0] + '0900', o: d[1], h: d[2], l: d[3], daily: true });
    }
    ev.sort((a, b) => a.k.localeCompare(b.k));
    const until = o.tif === 'gtc' && o.until ? o.until.replace(/-/g, '') : null;
    let sess = o.sd ? o.sd.replace(/-/g, '') : null;                     // '오늘만' 주문이 살아 있는 거래일
    const dead = day => (o.tif === 'day' ? sess && day > sess : until && day > until);
    for (const e of ev) {
      const day = e.k.slice(0, 8);
      if (!sess) sess = day;
      if (dead(day)) return { st: 'expire', ft: toMs((o.tif === 'day' ? sess : until) + '1530') };
      const fp = hit(o, e.o, e.h, e.l);
      if (fp != null) return { st: 'done', fp, ft: toMs(e.daily && fp !== e.o ? day + '1200' : e.k) };   // 일봉에서 장중 체결이면 시각을 알 수 없어 정오로 적는다
    }
    const q = data.q;
    if (q && q.open) {                                                   // 지금 가격 (1분봉보다 조금 앞선다)
      if (!sess) sess = today;
      if (dead(today)) return { st: 'expire', ft: toMs((o.tif === 'day' ? sess : until) + '1530') };
      const fp = hit(o, q.p, q.p, q.p);
      if (fp != null) return { st: 'done', fp, ft: now };
      return null;
    }
    // 장이 닫혀 있다: 살아 있던 거래일이 끝났으면 만료
    const closedToday = nowS.slice(8) >= '1530';
    if (o.tif === 'day' && sess && (sess < today || (sess === today && closedToday))) return { st: 'expire', ft: toMs(sess + '1530') };
    if (until && (until < today || (until === today && closedToday))) return { st: 'expire', ft: toMs(until + '1530') };
    return null;
  }

  /* 체결된 주문을 시간순으로 다시 계산 → { cash, pos: { 코드: { name, qty, avg, hid } }, sells: [{ o, pnl, avg }] } */
  function state(p) {
    const s = { cash: p.cash0, pos: {}, sells: [] };
    const done = p.orders.filter(o => o.st === 'done').sort((a, b) => a.ft - b.ft || a.t - b.t);
    for (const o of done) {
      const h = s.pos[o.code] || (s.pos[o.code] = { name: o.name, qty: 0, avg: 0, hid: null });
      if (o.side === 'buy') {
        h.avg = (h.avg * h.qty + o.fp * o.qty) / (h.qty + o.qty); h.qty += o.qty; s.cash -= o.fp * o.qty;
        if (o.hid) h.hid = o.hid;
      } else {
        s.sells.push({ o, avg: h.avg, pnl: (o.fp - h.avg) * o.qty });
        h.qty -= o.qty; s.cash += o.fp * o.qty;
        if (h.qty <= 0) delete s.pos[o.code];
      }
    }
    return s;
  }
  // 대기 주문이 묶어 둔 것: 매수 주문 금액(예약가, 시장가는 주문 때 본 가격)과 매도 주문 수량
  function held(p) {
    const r = { cash: 0, qty: {} };
    for (const o of p.orders) if (o.st === 'wait') {
      if (o.side === 'buy') r.cash += (o.type === 'mkt' ? o.ref : o.px) * o.qty;
      else r.qty[o.code] = (r.qty[o.code] || 0) + o.qty;
    }
    return r;
  }

  /* 체결 후보를 장부에 반영. 돈·수량이 모자라면 거부. → 이번에 바뀐 주문들 */
  function apply(p, results) {
    const changed = [];
    results.filter(r => r.res).sort((a, b) => a.res.ft - b.res.ft).forEach(({ o, res }) => {
      if (res.st === 'done') {
        const s = state(p), h = s.pos[o.code];
        if (o.side === 'buy' && res.fp * o.qty > s.cash + 0.5) { Object.assign(o, { st: 'reject', ft: res.ft, why: '체결 시점에 현금이 모자랐습니다' }); changed.push(o); return; }
        if (o.side === 'sell' && (!h || h.qty < o.qty)) { Object.assign(o, { st: 'reject', ft: res.ft, why: '체결 시점에 보유 수량이 모자랐습니다' }); changed.push(o); return; }
        if (o.side === 'sell') { o.avg = h.avg; o.pnl = Math.round((res.fp - h.avg) * o.qty); if (!o.hid && h.hid) o.hid = h.hid; }
      }
      Object.assign(o, res); changed.push(o);
    });
    return changed;
  }

  // ── 시세 받기 (서버 함수가 없으면 off) ──
  let off = false;
  async function api(qs) {
    if (off) return null;
    try {
      const r = await fetch('api/paper?' + qs, { cache: 'no-store' });
      if (r.status === 404 && !(r.headers.get('content-type') || '').includes('json')) { off = true; return null; }
      return r.ok ? await r.json() : null;
    } catch (e) { return null; }
  }
  const quotes = async codes => { const d = codes.length ? await api('codes=' + codes.join(',')) : null; return (d && d.q) || {}; };
  const search = async q => { const d = await api('q=' + encodeURIComponent(q)); return (d && d.items) || []; };
  const flow = (code, t) => api(`code=${code}&from=${stamp(t)}`);

  /* 대기 주문을 모두 시세에 대어 보고 장부에 반영 → 바뀐 주문들 */
  async function settle(p, now = Date.now()) {
    const wait = p.orders.filter(o => o.st === 'wait'); if (!wait.length) return [];
    const byCode = {};
    wait.forEach(o => { byCode[o.code] = Math.min(byCode[o.code] || Infinity, o.t); });
    const data = {};
    await Promise.all(Object.entries(byCode).map(async ([code, t]) => { data[code] = await flow(code, t); }));
    return apply(p, wait.map(o => ({ o, res: data[o.code] ? evaluate(o, data[o.code], now) : null })));
  }

  return { evaluate, state, held, apply, settle, quotes, search, flow, stamp, toMs, dash, get off() { return off; } };
})();
if (typeof module !== 'undefined') module.exports = Paper;
