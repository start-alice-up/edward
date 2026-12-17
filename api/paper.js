/* 모의투자용 시세 (Vercel 서버 함수, 주소: /api/paper) — 국내 주식과 미국 주식. 네이버 증권 (미국 1분봉과 환율은 야후)
 *   미국 종목 코드는 'NVDA.O' 꼴. 가격은 달러이고 시세에 { us, fx 달러당 원, sym } 이 붙는다. ?top=us 는 미국 시가총액 상위.
 *   ?q=삼성                    종목 검색 → { items: [{ code, name, market }] }
 *   ?top=1                     오늘 거래대금 상위 10종목 → { items: [{ code, name, p, r 등락률, val 거래대금 }] }
 *   ?codes=005930,000660       현재가 → { q: { 코드: { name, p 현재가, pc 전일 종가, open 정규장 거래 중?, at } } }
 *   ?code=005930&from=YYYYMMDDHHMM
 *                              주문 뒤의 시세 흐름 → { q, min: [[YYYYMMDDHHMM, 시, 고, 저, 종]], day: [[YYYYMMDD, 시, 고, 저, 종]] }
 *                              min 은 정규장(09:00~15:30) 1분봉(최근 일주일쯤만 있음), day 는 일봉. 대기 주문의 체결 판정에 쓴다.
 * 주문·잔고는 서버에 두지 않는다(브라우저에만 저장). 이 함수는 시세만 읽어 준다. 개인용 User-Agent, 5초 재사용.
 */
const UA = 'MarketNote-personal-collector/1.0 (personal, non-commercial)';
const CODE = /^[0-9]{5}[0-9A-Z]$/;
const num = s => { const v = parseFloat(String(s ?? '').replace(/,/g, '')); return isFinite(v) ? v : null; };
const get = async (url, ms = 7000) => {
  const ac = new AbortController(), t = setTimeout(() => ac.abort(), ms);
  try {
    const r = await fetch(url, { headers: { 'User-Agent': UA }, signal: ac.signal });
    if (!r.ok) throw new Error(r.status);
    return await r.json();
  } finally { clearTimeout(t); }
};
const send = (res, code, obj, cache) => {
  res.statusCode = code;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  if (cache) res.setHeader('Cache-Control', cache);
  res.end(JSON.stringify(obj));
};
const kstNow = () => new Date(Date.now() + 9 * 3600e3).toISOString().replace(/[-:T]/g, '').slice(0, 12);

const USC = /^[A-Za-z][A-Za-z0-9]{0,7}(\.[A-Za-z]{1,2})?$/;                     // 미국 종목 (네이버 증권 코드: NVDA.O, BRKb.N)
const isKR = c => CODE.test(c);
const nyFmt = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
const nyStamp = ms => { const p = {}; nyFmt.formatToParts(new Date(ms)).forEach(x => { p[x.type] = x.value; }); return p.year + p.month + p.day + p.hour + p.minute; };
const yahoo = sym => get(`https://query1.finance.yahoo.com/v8/finance/chart/${sym}`).then(r => r.chart.result[0]);

function parse(d) {
  const p = num(d.closePrice), c = num(d.compareToPreviousClosePrice); if (p == null || c == null) return null;
  const down = d.compareToPreviousPrice && ['4', '5'].includes(d.compareToPreviousPrice.code);
  return { name: d.stockName, p, pc: p - (down && c > 0 ? -c : c), open: d.marketStatus === 'OPEN', at: d.localTradedAt };
}
/* 현재가. 미국 종목은 달러 가격에 { us: true, fx 달러당 원, sym 티커 } 를 붙인다 */
async function quotes(codes) {
  const kr = codes.filter(isKR), us = codes.filter(c => !isKR(c)), out = {};
  const [a, b, fx] = await Promise.all([
    kr.length ? get(`https://polling.finance.naver.com/api/realtime/domestic/stock/${kr.join(',')}`).catch(() => null) : null,
    us.length ? get(`https://polling.finance.naver.com/api/realtime/worldstock/stock/${us.join(',')}`).catch(() => null) : null,
    us.length ? yahoo('KRW=X?interval=1d&range=1d').then(r => r.meta.regularMarketPrice).catch(() => null) : null,
  ]);
  for (const d of (a && a.datas) || []) { const q = parse(d); if (q) out[d.itemCode] = q; }
  for (const d of (b && b.datas) || []) {
    const q = parse(d); if (!q || !(fx > 0) || (d.currencyType && d.currencyType.code !== 'USD')) continue;
    out[d.reutersCode] = { ...q, us: true, fx, sym: d.symbolCode };
  }
  return out;
}
// 미국 시가총액 상위 (나스닥 + 뉴욕)
async function usTop() {
  const lists = await Promise.all(['NASDAQ', 'NYSE'].map(x => get(`https://api.stock.naver.com/stock/exchange/${x}/marketValue?page=1&pageSize=12`).catch(() => null)));
  return lists.flatMap(r => (r && r.stocks) || []).filter(x => x.stockEndType === 'stock' && USC.test(x.reutersCode || ''))
    .sort((x, y) => (num(y.marketValueKrwRaw) || num(y.marketValue) || 0) - (num(x.marketValueKrwRaw) || num(x.marketValue) || 0)).slice(0, 12)
    .map(x => ({ code: x.reutersCode, name: x.stockName, p: num(x.closePrice), r: num(x.fluctuationsRatio), val: x.symbolCode, us: true }));
}

module.exports = async (req, res) => {
  const Q = req.query || {};
  try {
    if (Q.q) {
      const name = String(Q.q).trim().slice(0, 40);
      const r = await get(`https://ac.stock.naver.com/ac?q=${encodeURIComponent(name)}&target=stock`);
      const items = ((r && r.items) || []).filter(x => x.category === 'stock' && ((x.nationCode === 'KOR' && CODE.test(x.code)) || (x.nationCode === 'USA' && USC.test(x.reutersCode || ''))))
        .slice(0, 8).map(x => x.nationCode === 'USA' ? { code: x.reutersCode, name: x.name, market: `미국 · ${x.code}`, us: true } : { code: x.code, name: x.name, market: x.typeName || '' });
      return send(res, 200, { items }, 's-maxage=600');
    }
    if (Q.top === 'us') return send(res, 200, { t: Date.now(), items: await usTop() }, 's-maxage=60, stale-while-revalidate=300');
    if (Q.top) {                                                             // 오늘 거래대금 상위 (돈이 몰린 종목). ETF·ETN 은 뺀다
      const r = await get('https://m.stock.naver.com/api/stocks/priceTop/all?page=1&pageSize=40');
      const items = ((r && r.stocks) || []).filter(x => x.stockEndType === 'stock' && CODE.test(x.itemCode)).slice(0, 10)
        .map(x => ({ code: x.itemCode, name: x.stockName, p: num(x.closePrice), r: num(x.fluctuationsRatio), val: x.accumulatedTradingValueKrwHangeul || '' }));
      return send(res, 200, { t: Date.now(), items }, 's-maxage=30, stale-while-revalidate=120');
    }
    if (Q.codes) {
      const codes = [...new Set(String(Q.codes).split(',').filter(c => CODE.test(c) || USC.test(c)))].slice(0, 40);
      if (!codes.length) return send(res, 400, { error: 'codes 가 필요합니다' });
      return send(res, 200, { t: Date.now(), q: await quotes(codes) }, 's-maxage=5, stale-while-revalidate=15');
    }
    const code = String(Q.code || ''), from = String(Q.from || '');
    if (USC.test(code) && !CODE.test(code) && /^\d{12}$/.test(from)) {          // 미국: 현재가·일봉은 네이버, 1분봉은 야후 (뉴욕 시각, 정규장 09:30~16:00)
      const q = (await quotes([code]).catch(() => ({})))[code] || null;
      const t1 = Math.floor(Date.now() / 1000), t0 = Math.max(Math.floor((+Q.t || 0) / 1000), t1 - 6 * 86400), end = nyStamp(Date.now());
      const [m, day] = await Promise.all([
        q ? yahoo(`${q.sym.replace('.', '-')}?interval=1m&period1=${t0}&period2=${t1}`).catch(() => null) : null,
        get(`https://api.stock.naver.com/chart/foreign/item/${code}/day?startDateTime=${from.slice(0, 8)}0000&endDateTime=${end.slice(0, 8)}2359`).catch(() => []),
      ]);
      const min = [], Z = m && m.indicators && m.indicators.quote[0];
      if (Z) (m.timestamp || []).forEach((ts, i) => {
        const k = nyStamp(ts * 1000), hm = k.slice(8);
        if (Z.open[i] > 0 && Z.low[i] > 0 && k >= from && hm >= '0930' && hm < '1600') min.push([k, Z.open[i], Z.high[i], Z.low[i], Z.close[i]].map((v, n) => n ? +v.toFixed(4) : v));
      });
      return send(res, 200, { t: Date.now(), q, min, day: (Array.isArray(day) ? day : []).filter(b => b.closePrice > 0).map(b => [b.localDate, b.openPrice, b.highPrice, b.lowPrice, b.closePrice]) }, 's-maxage=5, stale-while-revalidate=15');
    }
    if (!CODE.test(code) || !/^\d{12}$/.test(from)) return send(res, 400, { error: 'code 와 from(YYYYMMDDHHMM) 이 필요합니다' });
    const now = kstNow();
    const [q, min, day] = await Promise.all([
      quotes([code]).catch(() => ({})),
      get(`https://api.stock.naver.com/chart/domestic/item/${code}/minute?startDateTime=${from}&endDateTime=${now}`).catch(() => []),
      get(`https://api.stock.naver.com/chart/domestic/item/${code}/day?startDateTime=${from.slice(0, 8)}0000&endDateTime=${now.slice(0, 8)}2359`).catch(() => []),
    ]);
    send(res, 200, {
      t: Date.now(), q: q[code] || null,
      min: (Array.isArray(min) ? min : []).map(b => [b.localDateTime.slice(0, 12), b.openPrice, b.highPrice, b.lowPrice, b.currentPrice])
        .filter(b => b[0] >= from && b[0].slice(8) >= '0900' && b[0].slice(8) <= '1530' && b[4] > 0),
      day: (Array.isArray(day) ? day : []).filter(b => b.closePrice > 0).map(b => [b.localDate, b.openPrice, b.highPrice, b.lowPrice, b.closePrice]),
    }, 's-maxage=5, stale-while-revalidate=15');
  } catch (e) { send(res, 502, { error: '시세 출처에서 받지 못했습니다' }); }
};
