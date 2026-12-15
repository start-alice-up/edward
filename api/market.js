/* 시장 현황 (Vercel 서버 함수, 주소: /api/market) — 네이버 증권 첫 화면에 있는 항목들
 *   trend  코스피·코스닥 투자자별 순매수 (개인·외국인·기관, 억원)
 *   world  해외 주요 지수 (다우·나스닥·S&P500·필라델피아 반도체·닛케이·항셍·상해·VIX). 아시아 지수는 네이버 기준 15분 지연
 *   top    코스피 시가총액 상위 10종목
 *   vol    코스피·코스닥 거래대금
 * api/quote.js 와 같은 개인용 User-Agent. 20초 동안 Vercel 이 결과를 재사용한다.
 */
const UA = 'MarketNote-personal-collector/1.0 (personal, non-commercial)';
const WORLD = ['.DJI', '.IXIC', '.INX', '.SOX', '.N225', '.HSI', '.SSEC', '.VIX'];
const num = s => { const v = parseFloat(String(s ?? '').replace(/[,+]/g, '')); return isFinite(v) ? v : null; };
const get = async (url, ms = 6000) => {
  const ac = new AbortController(), t = setTimeout(() => ac.abort(), ms);
  try {
    const r = await fetch(url, { headers: { 'User-Agent': UA }, signal: ac.signal });
    if (!r.ok) throw new Error(r.status);
    return await r.json();
  } finally { clearTimeout(t); }
};
const safe = p => p.catch(() => null);

module.exports = async (req, res) => {
  const [tk, tq, w, top, idx] = await Promise.all([
    safe(get('https://m.stock.naver.com/api/index/KOSPI/trend')),
    safe(get('https://m.stock.naver.com/api/index/KOSDAQ/trend')),
    safe(get(`https://polling.finance.naver.com/api/realtime/worldstock/index/${WORLD.join(',')}`)),
    safe(get('https://m.stock.naver.com/api/stocks/marketValue/KOSPI?page=1&pageSize=10')),
    safe(get('https://polling.finance.naver.com/api/realtime/domestic/index/KOSPI,KOSDAQ')),
  ]);
  const tr = t => t && { day: t.bizdate, p: num(t.personalValue), f: num(t.foreignValue), i: num(t.institutionalValue) };
  const out = {
    t: Date.now(),
    trend: { kospi: tr(tk), kosdaq: tr(tq) },
    world: ((w && w.datas) || []).map(d => ({
      c: d.reutersCode, name: d.indexName, p: num(d.closePriceRaw), r: num(d.fluctuationsRatioRaw), open: d.marketStatus === 'OPEN',
      at: d.localTradedAt, delay: (d.stockExchangeType && d.stockExchangeType.delayTime) || 0,
    })).filter(x => x.p != null),
    top: ((top && top.stocks) || []).map(s => ({ c: s.itemCode, name: s.stockName, p: num(s.closePrice), r: num(s.fluctuationsRatio), cap: s.marketValueHangeul })).filter(x => x.p != null),
    vol: Object.fromEntries(((idx && idx.datas) || []).map(d => [d.itemCode, num(d.accumulatedTradingValueRaw)])),
  };
  res.setHeader('Cache-Control', 's-maxage=20, stale-while-revalidate=60');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(out));
};
