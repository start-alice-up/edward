/* 모의투자: 주문·체결 계산 (화면은 js/views/note.js). 실제 주문처럼 정규장에만 체결된다 (국내 09:00~15:30, 미국은 뉴욕 09:30~16:00).
 *
 * 저장은 가설노트와 같은 곳(브라우저 localStorage)의 db.paper:
 *   { cash0 시작 자금(화면에서 언제든 바꿀 수 있다), start 'YYYY-MM-DD', orders: [주문] }
 *   미국 주식: 가격(px·fp·avg)은 달러, 체결 때 환율 fx 를 주문에 적어 원화로 계산한다. rfx 는 주문 낼 때 환율(묶인 돈 어림용).
 *   주문 { id, t 주문 시각(ms), sd 주문 때 장이 열려 있었으면 그 날짜, code, name, side 'buy'|'sell',
 *          type 'mkt' 시장가 | 'lmt' 예약가(지정가) | 'stop' 손절가(보유는 그 가격 이하로 내려오면 매도, 공매도는 이상으로 오르면 갚기),
 *          sl 진입 주문에 함께 적은 손절가(체결되면 손절 주문이 자동으로 걸린다), auto·parent 자동으로 걸린 손절 주문 표시,
 *          px 예약가·손절가, qty, tif 'day' 오늘만 | 'gtc' 기한까지, until 'YYYY-MM-DD', hid 연결 가설,
 *          st 'wait' 대기 | 'done' 체결 | 'cancel' 취소 | 'expire' 기한 만료 | 'reject' 거부, ft 체결 시각(ms), fp 체결가, why }
 * 잔고·보유 종목은 따로 저장하지 않고 체결된 주문을 순서대로 다시 계산한다(state).
 *
 * 체결 규칙
 *   시장가  장이 열려 있으면 그 순간 가격. 닫혀 있으면 다음 장 첫 가격(시가).
 *   예약가  매수는 가격이 예약가 이하로, 매도는 이상으로 오면 체결. 시작부터 더 유리하면 그 가격(시가)에 체결.
 *   손절가  가격이 손절가 이하로 내려오면 매도. 시작부터 더 낮으면 그 가격(시가)에 체결. (공매도는 반대로, 오르면 사서 갚는다)
 *   공매도  보유하지 않은 종목을 팔면 공매도. 판 돈은 묶이고 같은 금액의 증거금이 더 필요하다. 사서 갚을 때 (판 가격 − 산 가격)이 손익.
 *   사이트를 닫아 둔 동안은 1분봉(최근 일주일쯤), 그보다 오래된 날은 일봉의 시가·고가·저가로 나중에 판정한다.
 *   일봉만 있는 주문 당일(장중에 낸 주문)은 주문 전 가격과 구분할 수 없어 판정하지 않는다(다음 거래일부터).
 *   수수료·세금, 호가 단위, 상·하한가, 거래 정지는 반영하지 않는다.
 */
const Paper = (() => {
  /* 시장: 국내(KR)는 한국 시각 09:00~15:30, 미국(US)은 뉴욕 시각 09:30~16:00. 시각 글자('YYYYMMDDHHMM')는 늘 그 시장의 현지 시각.
   * 미국 종목 코드는 네이버 증권의 'NVDA.O' 꼴이고, 가격은 달러. 계좌는 원화라 체결 때 환율(o.fx)로 바꿔 넣고 뺀다. */
  const isUS = code => !!code && !/^[0-9]{5}[0-9A-Z]$/.test(code);        // 코드를 안 주면 국내(한국 시각)
  const MK = { KR: { open: '0900', close: '1530' }, US: { open: '0930', close: '1600' } };
  const mk = code => MK[isUS(code) ? 'US' : 'KR'];
  const nyFmt = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
  const utc = s => Date.UTC(+s.slice(0, 4), +s.slice(4, 6) - 1, +s.slice(6, 8), +(s.slice(8, 10) || 0), +(s.slice(10, 12) || 0));
  const KST = 9 * 3600e3;
  // 'YYYYMMDDHHMM' (code 가 미국 종목이면 뉴욕 시각, 아니면 한국 시각)
  function stamp(ms, code) {
    if (!isUS(code)) return new Date(ms + KST).toISOString().replace(/[-:T]/g, '').slice(0, 12);
    const p = {}; nyFmt.formatToParts(new Date(ms)).forEach(x => { p[x.type] = x.value; });
    return p.year + p.month + p.day + p.hour + p.minute;
  }
  function toMs(s, code) {
    if (!isUS(code)) return utc(s) - KST;
    let ms = utc(s) + 5 * 3600e3;                                         // 겨울 시각으로 어림한 뒤 서머타임이면 한 시간 당긴다
    return ms + (utc(s) - utc(stamp(ms, code)));
  }
  const dash = d => `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}`;

  // 한 봉(시·고·저)에서 이 주문이 체결되는 가격. 안 되면 null
  function hit(o, open, high, low) {
    if (o.type === 'mkt') return open;
    if (o.type === 'stop') return o.side === 'sell' ? (open <= o.px ? open : low <= o.px ? o.px : null)      // 보유 종목 손절: 내려오면 판다
                                                    : (open >= o.px ? open : high >= o.px ? o.px : null);     // 공매도 손절: 올라오면 사서 갚는다
    if (o.side === 'buy') return open <= o.px ? open : low <= o.px ? o.px : null;
    return open >= o.px ? open : high >= o.px ? o.px : null;
  }

  /* 대기 주문 하나를 시세 흐름(data = api/paper 의 { q, min, day })에 대어 본다.
   * → { st: 'done', ft, fp } | { st: 'expire', ft } | null(아직 대기) */
  function evaluate(o, data, now = Date.now()) {
    const C = o.code, M = mk(C), at = stamp(o.t, C), oDay = at.slice(0, 8), nowS = stamp(now, C), today = nowS.slice(0, 8);
    const min = (data.min || []).filter(b => b[0] > at), minDays = new Set((data.min || []).map(b => b[0].slice(0, 8)));
    const ev = min.map(b => ({ k: b[0], o: b[1], h: b[2], l: b[3] }));
    for (const d of data.day || []) {
      if (minDays.has(d[0]) || d[0] === today) continue;                 // 1분봉이 있는 날과 오늘(아직 진행 중)은 일봉을 쓰지 않는다
      if (d[0] < oDay || (d[0] === oDay && at.slice(8) >= M.open)) continue;   // 주문 당일 장중 주문은 일봉으로 판정하지 않는다
      ev.push({ k: d[0] + M.open, o: d[1], h: d[2], l: d[3], daily: true });
    }
    ev.sort((a, b) => a.k.localeCompare(b.k));
    const until = o.tif === 'gtc' && o.until ? o.until.replace(/-/g, '') : null;
    let sess = o.sd ? o.sd.replace(/-/g, '') : null;                     // '오늘만' 주문이 살아 있는 거래일
    const dead = day => (o.tif === 'day' ? sess && day > sess : until && day > until);
    for (const e of ev) {
      const day = e.k.slice(0, 8);
      if (!sess) sess = day;
      if (dead(day)) return { st: 'expire', ft: toMs((o.tif === 'day' ? sess : until) + M.close, C) };
      const fp = hit(o, e.o, e.h, e.l);
      if (fp != null) return { st: 'done', fp, ft: toMs(e.daily && fp !== e.o ? day + '1200' : e.k, C) };   // 일봉에서 장중 체결이면 시각을 알 수 없어 정오로 적는다
    }
    const q = data.q;
    if (q && q.open) {                                                   // 지금 가격 (1분봉보다 조금 앞선다)
      if (!sess) sess = today;
      if (dead(today)) return { st: 'expire', ft: toMs((o.tif === 'day' ? sess : until) + M.close, C) };
      const fp = hit(o, q.p, q.p, q.p);
      if (fp != null) return { st: 'done', fp, ft: now };
      return null;
    }
    // 장이 닫혀 있다: 살아 있던 거래일이 끝났으면 만료
    const closedToday = nowS.slice(8) >= M.close;
    if (o.tif === 'day' && sess && (sess < today || (sess === today && closedToday))) return { st: 'expire', ft: toMs(sess + M.close, C) };
    if (until && (until < today || (until === today && closedToday))) return { st: 'expire', ft: toMs(until + M.close, C) };
    return null;
  }

  /* 체결된 주문을 시간순으로 다시 계산 → { cash, pos: { 코드: { name, qty, avg, hid } }, closed: [{ o, pnl, avg }] }
   * qty 가 음수면 공매도(먼저 판 수량). 한 종목에서 보유와 공매도를 동시에 갖지 않는다. */
  function state(p) {
    const s = { cash: p.cash0, pos: {}, closed: [] };
    const done = p.orders.filter(o => o.st === 'done').sort((a, b) => a.ft - b.ft || a.t - b.t);
    for (const o of done) {
      const h = s.pos[o.code] || (s.pos[o.code] = { name: o.name, qty: 0, avg: 0, hid: null }), d = o.side === 'buy' ? o.qty : -o.qty;
      const kp = o.fp * (o.fx || 1);                                      // 원화로 바꾼 체결가 (국내는 그대로)
      s.cash -= d * kp;
      if (h.qty === 0 || Math.sign(h.qty) === Math.sign(d)) {             // 새로 열거나 같은 방향으로 더하기 (분할 진입)
        const n = Math.abs(h.qty) + o.qty;
        h.avg = (h.avg * Math.abs(h.qty) + o.fp * o.qty) / n; h.avgK = ((h.avgK || 0) * Math.abs(h.qty) + kp * o.qty) / n; h.qty += d;   // avg 현지 통화, avgK 원화
        if (o.hid) h.hid = o.hid;
      } else {                                                            // 정리: 보유 매도 또는 공매도 갚기 (손익은 원화, 환율 변동 포함)
        s.closed.push({ o, avg: h.avg, pnl: (h.qty > 0 ? kp - h.avgK : h.avgK - kp) * o.qty });
        h.qty += d;
        if (h.qty === 0) delete s.pos[o.code];
      }
    }
    return s;
  }
  /* 지금 새 주문에 쓸 수 있는 것. px(코드) = 원화로 본 현재가(없으면 평균 단가).
   *   cash  주문 가능 현금 = 현금 − 공매도 묶인 돈(판 돈 + 같은 금액의 증거금) − 대기 중인 새 진입 주문
   *   sell[코드] / cover[코드]  대기 주문을 뺀, 팔 수 있는 보유 수량 / 갚을 수 있는 공매도 수량 */
  function avail(p, px = () => null) {
    const st = state(p), r = { st, cash: st.cash, sell: {}, cover: {}, lock: 0, wait: 0 };
    for (const [c, h] of Object.entries(st.pos)) {
      if (h.qty > 0) r.sell[c] = h.qty; else { r.cover[c] = -h.qty; r.lock += 2 * -h.qty * (px(c) || h.avgK); }
    }
    for (const o of p.orders) if (o.st === 'wait' && !(o.type === 'stop' && o.auto)) {     // 자동 손절 주문은 수량을 묶지 않는다 (직접 정리하면 함께 취소)
      const h = st.pos[o.code], q = h ? h.qty : 0, price = (o.type === 'mkt' ? o.ref : o.px) * (o.rfx || 1);
      if (o.side === 'buy') { if (q < 0) r.cover[o.code] -= o.qty; else r.wait += price * o.qty; }
      else { if (q > 0) r.sell[o.code] -= o.qty; else r.wait += price * o.qty; }
    }
    r.cash = st.cash - r.lock - r.wait;
    return r;
  }

  /* 체결 후보를 장부에 반영. 돈·수량이 모자라면 거부. → 이번에 바뀐 주문들 */
  function apply(p, results) {
    const changed = [];
    results.filter(r => r.res).sort((a, b) => a.res.ft - b.res.ft).forEach(({ o, res, fx }) => {
      if (res.st === 'done') {
        if (isUS(o.code)) { if (!(fx > 0)) return; res.fx = fx; }          // 환율을 모르면 이번에는 넘긴다
        const kp = res.fp * (res.fx || 1);
        const s = state(p), h = s.pos[o.code], q = h ? h.qty : 0, d = o.side === 'buy' ? o.qty : -o.qty;
        const closing = q !== 0 && Math.sign(q) !== Math.sign(d);
        const no = why => { Object.assign(o, { st: 'reject', ft: res.ft, why }); changed.push(o); };
        if (!closing && o.intent === 'close') return no('정리할 수량이 이미 없어요');
        if (closing) {
          if (o.qty > Math.abs(q)) return no(o.side === 'sell' ? '체결될 때 보유 수량이 모자랐어요' : '체결될 때 갚을 공매도 수량이 모자랐어요');
          o.avg = h.avg; o.pnl = Math.round((q > 0 ? kp - h.avgK : h.avgK - kp) * o.qty); o.close = q > 0 ? 'long' : 'short';
          if (!o.hid && h.hid) o.hid = h.hid;
        } else {
          let lock = 0; for (const x of Object.values(s.pos)) if (x.qty < 0) lock += 2 * -x.qty * x.avgK;
          if (kp * o.qty > s.cash - lock + 0.5) return no(o.side === 'buy' ? '체결될 때 현금이 모자랐어요' : '체결될 때 공매도 증거금이 모자랐어요');
          o.open = o.side === 'buy' ? 'long' : 'short';
        }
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
  const quotes = async codes => { const d = codes.length ? await api('codes=' + codes.map(encodeURIComponent).join(',')) : null; return (d && d.q) || {}; };
  const top = async us => { const d = await api('top=' + (us ? 'us' : '1')); return (d && d.items) || []; };
  const search = async q => { const d = await api('q=' + encodeURIComponent(q)); return (d && d.items) || []; };
  const flow = (code, t) => api(`code=${encodeURIComponent(code)}&from=${stamp(t, code)}&t=${t}`);

  /* 대기 주문을 모두 시세에 대어 보고 장부에 반영 → 바뀐 주문들 */
  async function settle(p, now = Date.now()) {
    const wait = p.orders.filter(o => o.st === 'wait'); if (!wait.length) return [];
    const byCode = {};
    wait.forEach(o => { byCode[o.code] = Math.min(byCode[o.code] || Infinity, o.t); });
    const data = {};
    await Promise.all(Object.entries(byCode).map(async ([code, t]) => { data[code] = await flow(code, t); }));
    return apply(p, wait.map(o => ({ o, res: data[o.code] ? evaluate(o, data[o.code], now) : null, fx: data[o.code] && data[o.code].q ? data[o.code].q.fx : null })));
  }

  return { evaluate, state, avail, apply, settle, quotes, search, top, flow, stamp, toMs, dash, isUS, mk, get off() { return off; } };
})();
if (typeof module !== 'undefined') module.exports = Paper;
