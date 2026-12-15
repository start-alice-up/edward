/* 일정·보호예수·공모·자금추이 등 정적 데이터.
 * 원본 사이트(najudastocknote.com)가 페이지 안에 넣어 두는 `const DATA={...};` 한 줄을 그대로 받아 쓴다.
 * 원본이 데이터를 고치면 여기도 따라 바뀐다. 순서:
 *   1) localStorage 캐시가 1시간 안이면 그것
 *   2) 원본 페이지를 받아 DATA 줄만 잘라 JSON 으로 읽음 (원본은 CORS 를 열어 둠)
 *   3) 실패하면 오래된 캐시, 그것도 없으면 data/najuda.json 스냅샷
 */
const Najuda = (() => {
  const SRC = 'https://najudastocknote.com/';
  const KEY = 'mn-najuda';
  const TTL = 60 * 60 * 1000;
  let mem = null, pending = null;

  const readCache = () => { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { return null; } };
  const writeCache = (data, src) => { try { localStorage.setItem(KEY, JSON.stringify({ t: Date.now(), src, data })); } catch (e) {} };

  async function fromSite() {
    const html = await (await fetch(SRC, { cache: 'no-store' })).text();
    const i = html.indexOf('const DATA=');
    if (i < 0) throw new Error('DATA 없음');
    const j = html.indexOf('};\n', i);
    const data = JSON.parse(html.slice(i + 11, j + 1));
    if (!data.months) throw new Error('months 없음');
    return data;
  }

  // force: 캐시 무시하고 다시 받기
  function load(force) {
    if (pending) return pending;
    const c = readCache();
    if (!force && mem && c && Date.now() - c.t < TTL) return Promise.resolve(mem);
    if (!force && c && Date.now() - c.t < TTL) { mem = c.data; meta.t = c.t; meta.src = c.src; return Promise.resolve(mem); }
    pending = fromSite()
      .then(d => { writeCache(d, 'site'); meta.t = Date.now(); meta.src = 'site'; return d; })
      .catch(async e => {
        console.warn('[najuda] 원본 데이터를 못 받음, 대체 사용:', e.message);
        if (c) { meta.t = c.t; meta.src = c.src + '(오래됨)'; return c.data; }
        const d = await (await fetch('data/najuda.json')).json();
        meta.t = 0; meta.src = 'snapshot';
        return d;
      })
      .then(d => { mem = d; pending = null; return d; });
    return pending;
  }

  const meta = { t: 0, src: '' };

  // 직접 수집한 일정 (python tools/collect.py 가 만드는 data/collected.json). 없으면 null
  let own = null, ownAt = 0;
  async function loadOwn() {
    if (own && Date.now() - ownAt < 5 * 60 * 1000) return own;
    try {
      const r = await fetch('data/collected.json', { cache: 'no-store' });
      own = r.ok ? await r.json() : null;
    } catch (e) { own = null; }
    ownAt = Date.now();
    return own;
  }
  // 수출입 데이터: 원본이 따로 두는 exp.json (관세청 품목별 월간 수출액). 실패하면 data/exp.json 스냅샷
  let exp = null, expAt = 0;
  async function loadExp() {
    if (exp && Date.now() - expAt < TTL) return exp;
    try {
      const r = await fetch(SRC + 'exp.json?t=' + Math.floor(Date.now() / 3600000), { cache: 'no-store' });
      if (!r.ok) throw new Error(r.status);
      exp = await r.json(); exp._src = 'site';
    } catch (e) {
      console.warn('[najuda] exp.json 을 못 받음, 스냅샷 사용:', e.message);
      exp = await (await fetch('data/exp.json')).json(); exp._src = 'snapshot';
    }
    expAt = Date.now();
    return exp;
  }
  /* 실시간 시세 보정값 (tools/collect.py mkt): kr = 실제 종가 {종목: {날짜: 종가}}, cm = 원자재 근월물 배율 {코인: {r}}.
   * krClose('smsn', '2026-12-09') → 182400. 아직 못 받았으면 null (그때는 거래소 가격 기준 그대로) */
  const mkt = () => (own && own.extra && own.extra.mkt) || {};
  const krClose = (k, day) => { const m = mkt().kr; return (m && m[k] && +m[k][day]) || null; };
  const live = coin => typeof Quote !== 'undefined' && Quote.cm(coin);      // 서버 함수가 방금 맞춘 배율이 있으면 그것 먼저
  const cmRatio = coin => { const L = live(coin); if (L) return L.r; const c = mkt().cm, r = c && c[coin] && +c[coin].r; return r > 0.8 && r < 1.25 ? r : 1; };
  // 원자재 전일 정산가: 수집한 거래일(미국 동부, 18:00 ET 에 다음 거래일)이 지금 거래일과 같을 때만
  const cmPrev = coin => {
    const L = live(coin); if (L && +L.pc > 0) return +L.pc;
    const c = mkt().cm, x = c && c[coin]; if (!x || !(+x.pc > 0)) return null;
    const sd = new Date(Date.now() + 6 * 3600e3).toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
    return x.sd === sd ? +x.pc : null;
  };
  return { load, loadOwn, loadExp, meta, krClose, cmRatio, cmPrev, get data() { return mem; } };
})();
