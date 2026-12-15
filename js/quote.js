/* 실제 거래소 시세 (api/quote.js 서버 함수가 네이버·Yahoo 에서 받아 준 값).
 * investing.com 과 같은 기준(실제 거래소 가격, 전일 종가 대비)을 맞출 때 쓴다.
 * 서버 함수가 없는 곳(python http.server 등)에서는 조용히 꺼지고, 화면은 해외 거래소(Hyperliquid) 시세로만 동작한다.
 *   await Quote.load()          최신 값 받기 (6초 안에 다시 부르면 저장해 둔 값)
 *   Quote.kr('005930')          { p 현재가, pc 전일 종가, open 정규장 거래 중?, at } 또는 null
 *   Quote.fx('usd'|'eur'|'jpy') { p, pc } (원/100엔은 ×100) 또는 null
 *   Quote.cm('xyz:CL')          { r 배율, pc 전일 정산가, y 월물 } 또는 null  (원자재: investing 과 같은 월물)
 */
const Quote = (() => {
  let data = null, at = 0, tried = 0, busy = null, off = false;
  async function load() {
    if (off) return null;
    if (busy) return busy;
    if (Date.now() - tried < 6000) return data;          // 실패했더라도 6초 안에는 다시 부르지 않는다 (연달아 호출 방지)
    tried = Date.now();
    busy = fetch('api/quote', { cache: 'no-store' })
      .then(r => { if (r.status === 404) { off = true; return null; } return r.ok ? r.json() : null; })
      .then(d => { if (d && d.kr) { data = d; at = Date.now(); } return data; })
      .catch(() => data)
      .finally(() => { busy = null; });
    return busy;
  }
  const fresh = () => data && Date.now() - at < 90 * 1000;      // 1분 반 넘게 못 받았으면 쓰지 않는다
  return {
    load,
    kr: c => (fresh() && data.kr[c]) || null,
    fx: k => (fresh() && data.fx && data.fx[k]) || null,
    cm: c => (fresh() && data.cm && data.cm[c]) || null,
    get on() { return !!fresh(); },
  };
})();
