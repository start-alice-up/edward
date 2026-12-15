/* 실제 거래소 시세 중계 (Vercel 서버 함수, 주소: /api/quote)
 *
 * 브라우저는 네이버·Yahoo 시세를 직접 읽을 수 없다(다른 사이트 읽기 차단). 그래서 이 함수가 대신 받아 넘겨 준다.
 * investing.com 과 같은 기준(실제 거래소 가격 ÷ 전일 종가)을 맞추는 데 쓴다.
 *   kr  국내 종목·지수·코스피200 선물: 네이버 증권 실시간 (한국거래소 정규장 가격, 선물은 네이버 기준 지연)
 *   fx  원/달러·원/유로·원/엔: Yahoo (전일 종가 = investing 과 같은 뉴욕 17:00 마감 값)
 *   cm  원자재: investing 과 같은 월물의 Yahoo 마지막 1분 가격 ÷ 같은 1분의 Hyperliquid 가격 = 배율(r), 전일 정산가(pc).
 *       화면은 Hyperliquid 실시간 가격 × r 로 보여 준다 (Yahoo 선물은 10분 늦어서 값 자체는 쓰지 않는다)
 * 수집기와 같이 개인용임을 밝히는 User-Agent 를 쓴다(브라우저인 척하지 않음). 5초 동안 Vercel 이 결과를 재사용해 호출을 줄인다.
 */
const UA = 'MarketNote-personal-collector/1.0 (personal, non-commercial)';
const STOCKS = ['005930', '000660'];
const INDEX = ['KOSPI', 'KOSDAQ', 'KPI200', 'FUT'];
const FX = { usd: 'KRW=X', eur: 'EURKRW=X', jpy: 'JPYKRW=X' };

const MC = 'FGHJKMNQUVXZ';
const lastBiz = (y, m) => { const d = new Date(Date.UTC(y, m + 1, 0)); while ([0, 6].includes(d.getUTCDay())) d.setUTCDate(d.getUTCDate() - 1); return d.getUTCDate(); };
const month = (sym, ex, y, m, k) => { const t = m + k, yy = y + Math.floor(t / 12), mm = t % 12; return `${sym}${MC[mm]}${String(yy % 100).padStart(2, '0')}.${ex}`; };
/* investing.com 과 같은 월물 (tools/collect.py 의 _front 와 같은 규칙) */
function cmSym(coin, now = new Date()) {
  const k = new Date(now.getTime() + 9 * 3600e3), y = k.getUTCFullYear(), m = k.getUTCMonth(), d = k.getUTCDate();
  if (coin === 'xyz:CL') return month('CL', 'NYM', y, m, d < 12 ? 1 : 2);             // WTI: 만기 열흘쯤 전에 다음 월물
  if (coin === 'xyz:BRENTOIL') return month('BZ', 'NYM', y, m, d <= lastBiz(y, m) ? 2 : 3);
  return { 'xyz:GOLD': 'GC=F', 'xyz:SILVER': 'SI=F', 'xyz:COPPER': 'HG=F', 'xyz:NATGAS': 'NG=F' }[coin];
}
const CM = ['xyz:CL', 'xyz:BRENTOIL', 'xyz:GOLD', 'xyz:SILVER', 'xyz:COPPER', 'xyz:NATGAS'];

const num = s => { const v = parseFloat(String(s ?? '').replace(/,/g, '')); return isFinite(v) ? v : null; };
const get = async (url, ms = 6000) => {
  const ac = new AbortController(), t = setTimeout(() => ac.abort(), ms);
  try {
    const r = await fetch(url, { headers: { 'User-Agent': UA }, signal: ac.signal });
    if (!r.ok) throw new Error(r.status);
    return await r.json();
  } finally { clearTimeout(t); }
};

function naver(d) {
  const p = num(d.closePriceRaw ?? d.closePrice), c = num(d.compareToPreviousClosePriceRaw ?? d.compareToPreviousClosePrice);
  if (p == null || c == null) return null;
  const sign = d.compareToPreviousPrice && ['4', '5'].includes(d.compareToPreviousPrice.code) && c > 0 ? -1 : 1;   // 하락인데 양수로 오는 경우
  const o = d.overMarketPriceInfo;
  return {
    name: d.stockName, p, pc: +(p - sign * c).toFixed(2), open: d.marketStatus === 'OPEN', at: d.localTradedAt,
    // 넥스트레이드 시간외(08:00~09:00 · 15:30~20:00) 가격. investing 은 정규장만 보여 주므로 참고용
    nxt: o && o.overPrice && o.tradingSessionType !== 'REGULAR_MARKET' ? { p: num(o.overPrice), open: o.overMarketStatus === 'OPEN', at: o.localTradedAt } : null,
  };
}

async function kr() {
  const out = {};
  const [s, i] = await Promise.allSettled([
    get(`https://polling.finance.naver.com/api/realtime/domestic/stock/${STOCKS.join(',')}`),
    get(`https://polling.finance.naver.com/api/realtime/domestic/index/${INDEX.join(',')}`),
  ]);
  for (const r of [s, i]) if (r.status === 'fulfilled') for (const d of r.value.datas || []) { const v = naver(d); if (v) out[d.itemCode] = v; }
  return out;
}

async function fx() {
  const out = {};
  await Promise.all(Object.entries(FX).map(async ([k, sym]) => {
    try {
      const m = (await get(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(sym)}?range=1d&interval=5m`)).chart.result[0].meta;
      const mul = k === 'jpy' ? 100 : 1;                                  // 원/100엔
      if (m.regularMarketPrice && m.previousClose) out[k] = { p: +(m.regularMarketPrice * mul).toFixed(4), pc: +(m.previousClose * mul).toFixed(4), at: new Date(m.regularMarketTime * 1000).toISOString() };
    } catch (e) {}
  }));
  return out;
}

async function cm() {
  const out = {};
  await Promise.all(CM.map(async coin => {
    try {
      const sym = cmSym(coin);
      const r = (await get(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(sym)}?range=2d&interval=1m`)).chart.result[0];
      const ts = r.timestamp || [], cl = r.indicators.quote[0].close || [];
      let i = cl.length - 1; while (i >= 0 && cl[i] == null) i--;
      if (i < 0 || Date.now() / 1000 - ts[i] > 6 * 3600) return;            // 거래가 멈춘 때(주말 등)는 수집기 값으로
      const t = Math.floor(ts[i] / 60) * 60000;                         // 진행 중인 1분봉은 초 단위로 오므로 분으로 내림
      const ac = new AbortController(), to = setTimeout(() => ac.abort(), 6000);
      const hc = await (await fetch('https://api.hyperliquid.xyz/info', { method: 'POST', signal: ac.signal, headers: { 'Content-Type': 'application/json', 'User-Agent': UA },
        body: JSON.stringify({ type: 'candleSnapshot', req: { coin, interval: '1m', startTime: t - 120000, endTime: t + 60000 } }) })).json();
      clearTimeout(to);
      const h = (hc || []).find(c => c.t === t); if (!h) return;
      const ratio = cl[i] / +h.c, pc = r.meta.previousClose;                // chartPreviousClose 는 조회 구간(2일) 앞의 값이라 쓰지 않는다
      if (ratio > 0.8 && ratio < 1.25) out[coin] = { r: +ratio.toFixed(5), pc, y: sym, at: new Date(t).toISOString() };
    } catch (e) {}
  }));
  return out;
}

module.exports = async (req, res) => {
  const [k, f, c] = await Promise.all([kr().catch(() => ({})), fx().catch(() => ({})), cm().catch(() => ({}))]);
  res.setHeader('Cache-Control', 's-maxage=5, stale-while-revalidate=20');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify({ t: Date.now(), kr: k, fx: f, cm: c }));
};
