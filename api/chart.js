/* 종목 차트 (Vercel 서버 함수, 주소: /api/chart?code=005930 또는 /api/chart?q=삼성전자)
 * 네이버 증권의 일봉(수정주가)과 종목 요약(시가총액·PER·52주 최고/최저 등)을 받아 넘긴다. 이름만 알면 네이버 종목 검색으로 코드를 찾는다.
 * api/quote.js 와 같은 개인용 User-Agent. 60초 동안 Vercel 이 결과를 재사용한다.
 */
const UA = 'MarketNote-personal-collector/1.0 (personal, non-commercial)';
const num = s => { const v = parseFloat(String(s ?? '').replace(/,/g, '')); return isFinite(v) ? v : null; };
const get = async (url, ms = 7000) => {
  const ac = new AbortController(), t = setTimeout(() => ac.abort(), ms);
  try {
    const r = await fetch(url, { headers: { 'User-Agent': UA }, signal: ac.signal });
    if (!r.ok) throw new Error(r.status);
    return await r.json();
  } finally { clearTimeout(t); }
};
const ymd = d => d.toISOString().slice(0, 10).replace(/-/g, '');
const send = (res, code, obj, cache) => {
  res.statusCode = code;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  if (cache) res.setHeader('Cache-Control', cache);
  res.end(JSON.stringify(obj));
};

module.exports = async (req, res) => {
  const q = req.query || {};
  let code = String(q.code || '').toUpperCase(), market = '';
  try {
    if (!/^[0-9]{5}[0-9A-Z]$/.test(code)) {
      const name = String(q.q || '').trim().slice(0, 40);
      if (!name) return send(res, 400, { error: 'code 또는 q 가 필요합니다' });
      const r = await get(`https://ac.stock.naver.com/ac?q=${encodeURIComponent(name)}&target=stock`);
      const items = ((r && r.items) || []).filter(x => x.nationCode === 'KOR' && /^[0-9]{5}[0-9A-Z]$/.test(x.code));
      const hit = items.find(x => x.name === name) || items.find(x => x.name.replace(/\s/g, '') === name.replace(/\s/g, '')) || items[0];
      if (!hit) return send(res, 404, { error: '종목을 찾지 못했습니다' }, 's-maxage=600');
      code = hit.code; market = hit.typeName || '';
    }
    const now = new Date(Date.now() + 9 * 3600e3), from = new Date(now.getTime() - 3 * 366 * 864e5);
    const [bars, basic, integ] = await Promise.all([
      get(`https://api.stock.naver.com/chart/domestic/item/${code}/day?startDateTime=${ymd(from)}0000&endDateTime=${ymd(now)}2359`),
      get(`https://m.stock.naver.com/api/stock/${code}/basic`).catch(() => null),
      get(`https://m.stock.naver.com/api/stock/${code}/integration`).catch(() => null),
    ]);
    const rows = (Array.isArray(bars) ? bars : []).filter(b => b.closePrice > 0)
      .map(b => [b.localDate, b.openPrice, b.highPrice, b.lowPrice, b.closePrice, b.accumulatedTradingVolume || 0]);
    if (!rows.length) return send(res, 404, { error: '차트 자료가 없습니다' }, 's-maxage=300');
    const c = basic && num(basic.compareToPreviousClosePrice), p = basic && num(basic.closePrice);
    const down = basic && basic.compareToPreviousPrice && ['4', '5'].includes(basic.compareToPreviousPrice.code);
    send(res, 200, {
      t: Date.now(), code, name: (basic && basic.stockName) || '', market: market || (basic && basic.stockExchangeName) || '',
      p, chg: c == null ? null : (down && c > 0 ? -c : c), r: basic ? num(basic.fluctuationsRatio) : null, open: !!(basic && basic.marketStatus === 'OPEN'),
      info: ((integ && integ.totalInfos) || []).map(x => [x.key, x.value]),
      rows,
    }, 's-maxage=60, stale-while-revalidate=300');
  } catch (e) { send(res, 502, { error: '시세 출처에서 받지 못했습니다' }); }
};
