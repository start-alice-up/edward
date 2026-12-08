/* Hyperliquid 공개 시세 (읽기 전용, 키·계정 불필요). 공식 시세가 아니다.
 *
 *   HL.ctxs(dex)                      → { 'xyz:NVDA': { markPx, midPx, oraclePx, ... }, ... }
 *                                       dex: 'xyz'(기본) · 'io' · ''(본 거래소: BTC 등)
 *   HL.candles(coin, '5m', 시작ms, 끝ms) → [{ t, o, h, l, c }, ...]   같은 요청은 1분 동안 재사용
 *   HL.stream(coins, onCtx, onState)  → { stop() }   실시간 구독
 */
const HL = (() => {
  const INFO = 'https://api.hyperliquid.xyz/info';
  const WS = 'wss://api.hyperliquid.xyz/ws';

  async function post(body) {
    const r = await fetch(INFO, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return r.json();
  }

  const dexOf = coin => coin.includes(':') ? coin.split(':')[0] : '';
  async function ctxs(dex = 'xyz') {
    const [meta, list] = await post(dex ? { type: 'metaAndAssetCtxs', dex } : { type: 'metaAndAssetCtxs' });
    const out = {};
    meta.universe.forEach((u, i) => { out[u.name] = list[i]; });
    return out;
  }

  // 호출 한도를 아끼려고, 똑같은 봉 요청은 1분 안에 다시 보내지 않는다
  const cache = new Map();
  function candles(coin, interval, startTime, endTime) {
    const body = { type: 'candleSnapshot', req: { coin, interval, startTime, endTime } }, key = JSON.stringify(body);
    const c = cache.get(key);
    if (c && Date.now() - c.t < 60000) return c.p;
    const p = post(body).then(r => Array.isArray(r) ? r : []);
    cache.set(key, { t: Date.now(), p });
    p.catch(() => cache.delete(key));
    if (cache.size > 300) cache.clear();
    return p;
  }

  /* 실시간: 웹소켓이 기본. 20초 넘게 조용하면 그동안은 5초마다 직접 물어본다.
   * onState: 'connecting' | 'live' | 'polling' */
  function stream(coins, onCtx, onState = () => {}) {
    let ws = null, stopped = false, wait = 1000, lastMsg = 0, retryT = 0, polling = false, n = 0;
    const dexes = [...new Set(coins.map(dexOf))];

    function open() {
      if (stopped) return;
      onState('connecting');
      try { ws = new WebSocket(WS); } catch (e) { retry(); return; }
      const me = ws;
      me.onopen = () => {
        wait = 1000;
        coins.forEach(coin => me.send(JSON.stringify({ method: 'subscribe', subscription: { type: 'activeAssetCtx', coin } })));
      };
      me.onmessage = e => {
        let j; try { j = JSON.parse(e.data); } catch (x) { return; }
        if (j.channel === 'activeAssetCtx' && j.data && j.data.ctx) {
          lastMsg = Date.now();
          onState('live');
          onCtx(j.data.coin, j.data.ctx);
        }
      };
      me.onclose = () => { if (ws === me) { ws = null; retry(); } };
      me.onerror = () => { try { me.close(); } catch (x) {} };
    }
    function retry() {
      if (stopped) return;
      clearTimeout(retryT);
      retryT = setTimeout(open, wait);
      wait = Math.min(wait * 2, 30000);
    }

    const tick = setInterval(async () => {
      // 서버는 60초 동안 아무것도 안 보낸 연결을 끊는다
      if (++n % 6 === 0 && ws && ws.readyState === 1) { try { ws.send('{"method":"ping"}'); } catch (x) {} }
      if (Date.now() - lastMsg < 20000 || polling) return;
      polling = true;
      try {
        const all = Object.assign({}, ...await Promise.all(dexes.map(d => ctxs(d).catch(() => ({})))));
        if (stopped) return;
        onState('polling');
        coins.forEach(c => all[c] && onCtx(c, all[c]));
      } catch (x) {} finally { polling = false; }
    }, 5000);

    open();
    return {
      stop() {
        stopped = true;
        clearInterval(tick); clearTimeout(retryT);
        if (ws) { const w = ws; ws = null; try { w.close(); } catch (x) {} }
      },
    };
  }

  return { ctxs, candles, stream, dexOf };
})();
