/* 모의투자용 시세 (Vercel 서버 함수, 주소: /api/paper) — 네이버 증권, 국내 주식만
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

async function quotes(codes) {
  const r = await get(`https://polling.finance.naver.com/api/realtime/domestic/stock/${codes.join(',')}`);
  const out = {};
  for (const d of r.datas || []) {
    const p = num(d.closePrice), c = num(d.compareToPreviousClosePrice); if (p == null || c == null) continue;
    const down = d.compareToPreviousPrice && ['4', '5'].includes(d.compareToPreviousPrice.code);
    out[d.itemCode] = { name: d.stockName, p, pc: p - (down && c > 0 ? -c : c), open: d.marketStatus === 'OPEN', at: d.localTradedAt };
  }
  return out;
}

module.exports = async (req, res) => {
  const Q = req.query || {};
  try {
    if (Q.q) {
      const name = String(Q.q).trim().slice(0, 40);
      const r = await get(`https://ac.stock.naver.com/ac?q=${encodeURIComponent(name)}&target=stock`);
      const items = ((r && r.items) || []).filter(x => x.nationCode === 'KOR' && CODE.test(x.code)).slice(0, 8).map(x => ({ code: x.code, name: x.name, market: x.typeName || '' }));
      return send(res, 200, { items }, 's-maxage=600');
    }
    if (Q.top) {                                                             // 오늘 거래대금 상위 (돈이 몰린 종목). ETF·ETN 은 뺀다
      const r = await get('https://m.stock.naver.com/api/stocks/priceTop/all?page=1&pageSize=40');
      const items = ((r && r.stocks) || []).filter(x => x.stockEndType === 'stock' && CODE.test(x.itemCode)).slice(0, 10)
        .map(x => ({ code: x.itemCode, name: x.stockName, p: num(x.closePrice), r: num(x.fluctuationsRatio), val: x.accumulatedTradingValueKrwHangeul || '' }));
      return send(res, 200, { t: Date.now(), items }, 's-maxage=30, stale-while-revalidate=120');
    }
    if (Q.codes) {
      const codes = [...new Set(String(Q.codes).toUpperCase().split(',').filter(c => CODE.test(c)))].slice(0, 40);
      if (!codes.length) return send(res, 400, { error: 'codes 가 필요합니다' });
      return send(res, 200, { t: Date.now(), q: await quotes(codes) }, 's-maxage=5, stale-while-revalidate=15');
    }
    const code = String(Q.code || '').toUpperCase(), from = String(Q.from || '');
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
