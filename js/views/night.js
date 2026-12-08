/* 야간선물 탭의 차트 세 개: 코스피200 야간선물 추정, 나스닥100, S&P500. live.js 가 구동한다.
 *
 * ── 코스피200 야간선물 추정 (실제 야간선물 시세가 아니다) ──
 *   기준 시각   직전 정규장 마감일의 15:45 (주간 선물 장 마감) Hyperliquid 가격
 *   모델 등락   m = B_E·ln(EWY/EWY₀) + B_N·ln(NDX/NDX₀)
 *   등락        W_K·ln(KR200/KR200₀) + (1−W_K)·m
 *   추정(등락)  KR200₀ × 선물환산 × exp(등락)
 *   추정(레벨)  지금 KR200 × NIGHT_A
 *   최종        두 추정의 기하평균(W_LV) → 0.05 단위 반올림 → 기준가 ±8% 안으로
 *   선물환산    주간 선물 종가 ÷ KR200₀. 종가를 직접 입력해야 적용되고, 안 넣으면 1.
 *   당일 보정   공식 야간선물 값과 어긋날 때 그날만 곱하는 보정(%, ±0.5 이내). 직접 입력, 다음 거래일엔 0.
 * 차트는 18:00~다음 날 08:00 구간 고정. 18:00 전에는 직전 구간을 그대로 보여 준다.
 *
 * ── 미국 지수 ── 1분봉 종가 + 지금 마크가격. 기준은 직전 야간 구간의 05:59 봉 종가.
 */
const Night = (() => {
  const K = 'xyz:KR200', E = 'xyz:EWY', N = 'xyz:XYZ100', SP = 'xyz:SP500', MIN = Util.MIN;
  const B_E = 0.96, B_N = 0.11, W_K = 0.70, W_LV = 0.5, NIGHT_A = 0.9991, LIMIT = 0.08, TICK = 0.05;
  const DEF_RATIO = 6.458;     // 코스피 ÷ 코스피200 환산비율 (2026-12-08 무렵). 화면에서 고칠 수 있다.
  const US = [{ coin: N, title: '나스닥100', name: 'NASDAQ100' }, { coin: SP, title: 'S&P500', name: 'S&P500' }];
  const CFG_KEY = 'mn-night-cfg';

  let root, charts = {}, timers = [], px = {}, KS = null, us = {}, busy = false, failAt = 0, kospi = null;
  let cfg = { ratio: DEF_RATIO, fut: null, adj: null };
  try { cfg = Object.assign(cfg, JSON.parse(localStorage.getItem(CFG_KEY)) || {}); } catch (e) {}

  const marks = w => {
    const uo = Util.usOpenAt(w.start), m = [{ t: w.kEnd, label: '한국 야간선물 종료', color: '#f08c00' }];
    if (uo) m.unshift({ t: uo, label: '미국 정규장 시작', color: '#0ca678' }), m.push({ t: uo + 7.5 * Util.H, label: '미국선물 종료', color: '#7048e8', right: true });
    return m;
  };
  const at = (arr, t) => { let p = null; for (const [x, v] of arr) { if (x <= t) p = v; else break; } return p; };
  const tick = v => Math.round(v / TICK) * TICK;

  // ── 코스피200 추정 ──
  function est(e, n, k) {
    const r = KS.ref, m = B_E * Math.log(e / r.e) + B_N * Math.log(n / r.n);
    const mv = k ? W_K * Math.log(k / r.k) + (1 - W_K) * m : m;
    const cur = KS.base * Math.exp(mv);
    const v = tick((k ? Math.exp((1 - W_LV) * Math.log(cur) + W_LV * Math.log(k * NIGHT_A)) : cur) * Math.exp(KS.b));
    const up = Math.round(KS.base * (1 + LIMIT) * 100) / 100, dn = Math.round(KS.base * (1 - LIMIT) * 100) / 100;
    return Math.min(Math.max(v, dn), up);
  }
  async function initK() {
    const now = Date.now(), w = Util.nightWin(now), R = Util.lastKrClose(w.start), RB = R + 15 * MIN, to = Math.min(now, w.end);
    const [ce, cn, ck] = await Promise.all([E, N, K].map(c => HL.candles(c, '1m', R - 30 * MIN, to)));
    const arr = rows => rows.map(x => [x.t + MIN, +x.c]);          // 봉 종가를 봉이 끝나는 시각에
    const A = { e: arr(ce), n: arr(cn), k: arr(ck) };
    const ref = { e: at(A.e, RB), n: at(A.n, RB), k: at(A.k, RB) };
    if (!ref.e || !ref.n || !ref.k) throw new Error('기준 시각 시세 없음');
    const day = Util.kDate(R), adj = cfg.fut && cfg.fut.day === day && cfg.fut.v > 0 ? cfg.fut.v / ref.k : 1;
    const b = cfg.adj && cfg.adj.day === day ? Math.max(-0.005, Math.min(0.005, cfg.adj.v / 100)) : 0;
    KS = { win: w, R, day, ref, adj, b, base: ref.k * adj, points: [] };
    for (const [t, v] of A.e) {
      if (t < w.start || t > to) continue;
      const n = at(A.n, t); if (n) KS.points.push([t, est(v, n, at(A.k, t))]);
    }
    paintCfg();
  }
  async function tickK() {
    const c = charts[K];
    if (busy) return; busy = true;
    try {
      const now = Date.now();
      if (!KS || Util.nightWin(now).start !== KS.win.start) {
        if (now - failAt < 15000) return;
        try { await initK(); } catch (e) { failAt = Date.now(); throw e; }
      }
      const w = KS.win, open = now >= w.start && now < w.end, p = px;
      let val = KS.points.length ? KS.points[KS.points.length - 1][1] : null;
      if (open && p[E] && p[N]) { val = est(p[E].mid, p[N].mid, p[K] && p[K].mid); KS.points.push([now, val]); }
      c.set({ start: w.start, end: w.end, points: KS.points, base: KS.base, baseLabel: '주간 종가 기준', live: open, marks: marks(w) });
      c.head({ val, base: KS.base, wkRef: now >= w.kEnd ? at(KS.points, w.kEnd) : null, tag: open ? '실시간 · 7초' : '장 종료', live: open });
      c.overlay(KS.points.length ? null : now < w.start ? '18:00부터 추정 차트가 그려집니다' : '평일 18:00에 새 차트가 시작됩니다');
      kospi = val == null ? null : { v: val / KS.adj * cfg.ratio, r: val / KS.base - 1 };
    } catch (e) {
      c.head({ tag: '연결 오류 · 재시도 중' });
      if (!KS) c.overlay('다시 연결하는 중입니다');
    } finally { busy = false; }
  }

  // ── 미국 지수 ──
  async function tickUs({ coin }) {
    const c = charts[coin], now = Date.now(), w = Util.nightWin(now);
    let u = us[coin];
    if (!u || u.start !== w.start) u = us[coin] = { start: w.start, points: [], kAt: 0, base: null };
    try {
      if (!u.points.length || now - u.kAt > 30000) {       // 분봉은 30초에 한 번, 새로 생긴 봉만
        const from = u.points.length ? u.points[u.points.length - 1][0] - MIN : w.start;
        const rows = await HL.candles(coin, '1m', from, Math.min(now, w.end));
        u.kAt = Date.now();
        const m = new Map(u.points.map(p => [p[0], p]));
        rows.forEach(k => { if (k.t >= w.start && k.t < w.end) m.set(k.t, [k.t, +k.c]); });
        u.points = [...m.values()].sort((a, b) => a[0] - b[0]);
      }
      const bt = Util.prevNightClose(w.start) - MIN;       // 직전 야간 구간의 05:59 봉
      if (!u.base || u.base.t !== bt) {
        const kb = await HL.candles(coin, '1m', bt, bt + MIN), k = kb.find(x => x.t === bt) || kb[0];
        if (k) u.base = { t: bt, v: +k.c };
      }
      let last = u.points.length ? u.points[u.points.length - 1][1] : null;
      if (w.live && px[coin] && px[coin].mark > 0) last = px[coin].mark;
      const pts = u.points.slice();
      if (w.live && last != null && pts.length) pts.push([Math.min(now, w.end), last]);
      const base = u.base && u.base.v, wk = now >= w.kEnd ? u.points.find(x => x[0] === w.kEnd - MIN) : null;
      c.set({ start: w.start, end: w.end, points: pts, base, baseLabel: `${Util.mdw(bt)} 05:59 기준`, live: w.live, marks: marks(w) });
      c.head({ val: last, base, wkRef: wk ? wk[1] : null, tag: w.live ? '실시간' : '장 종료', live: w.live });
      c.overlay(pts.length ? null : '18:00 이후 첫 체결이 들어오면 차트가 그려집니다');
    } catch (e) { c.head({ tag: '불러오기 실패 · 재시도 중' }); }
  }

  // ── 설정: 주간 선물 종가, 코스피 환산비율 ──
  function paintCfg() {
    const f = root && root.querySelector('.nc-cfg'); if (!f || f.contains(document.activeElement)) return;
    const mine = KS && cfg.fut && cfg.fut.day === KS.day;
    f.elements.fut.value = mine ? cfg.fut.v : '';
    f.elements.fut.placeholder = KS ? KS.ref.k.toFixed(2) : '';
    f.elements.ratio.value = cfg.ratio;
    f.elements.adj.value = KS && cfg.adj && cfg.adj.day === KS.day ? cfg.adj.v : '';
    f.querySelector('small').textContent = KS
      ? `기준일 ${Util.md(KS.R)} · 15:45 KR200 ${KS.ref.k.toFixed(2)} · 선물환산 ${KS.adj.toFixed(5)}${mine ? '' : ' (종가 미입력)'}`
      : '';
  }
  function onSubmit(e) {
    const f = e.target.closest('.nc-cfg'); if (!f) return;
    e.preventDefault();
    const fut = +f.elements.fut.value, ratio = +f.elements.ratio.value, b = +f.elements.adj.value;
    cfg.fut = fut > 0 && KS ? { day: KS.day, v: fut } : null;
    cfg.adj = b && KS ? { day: KS.day, v: b } : null;
    if (ratio > 0) cfg.ratio = ratio;
    try { localStorage.setItem(CFG_KEY, JSON.stringify(cfg)); } catch (x) {}
    document.activeElement.blur();
    KS = null; failAt = 0; tickK();          // 기준이 바뀌었으니 처음부터 다시 계산
  }

  const all = () => { tickK(); US.forEach(tickUs); };
  return {
    coins: [K, E, N, SP],
    kospi: () => kospi,
    mount(el) {
      root = el;
      el.innerHTML = `<h2 class="lv-h">코스피200 야간선물</h2><div data-c="${K}"></div>
        <form class="nc-cfg">
          <label>주간 선물 종가 <input name="fut" type="number" step="0.01" min="0"></label>
          <label>당일 보정(%) <input name="adj" type="number" step="0.01" min="-0.5" max="0.5" placeholder="0"></label>
          <label>코스피 환산비율 <input name="ratio" type="number" step="0.001" min="0"></label>
          <button>적용</button><small></small>
        </form>
        ${US.map(u => `<h2 class="lv-h">${u.title}</h2><div data-c="${u.coin}"></div>`).join('')}`;
      charts[K] = SessionChart(el.querySelector(`[data-c="${K}"]`), { name: '코스피200 야간선물', sub: '자체 추정' });
      US.forEach(u => charts[u.coin] = SessionChart(el.querySelector(`[data-c="${u.coin}"]`), { name: u.name }));
      el.addEventListener('submit', onSubmit);
      App.onTheme(() => Object.values(charts).forEach(c => c.redraw()));
      paintCfg();
    },
    start() { all(); timers.push(setInterval(all, 7000)); },
    stop() { timers.forEach(clearInterval); timers = []; },
    onCtx(coin, ctx) { const mark = +ctx.markPx, mid = +(ctx.midPx || ctx.markPx); if (mid > 0) px[coin] = { mid, mark }; },
  };
})();
