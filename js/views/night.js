/* 야간선물·주간선물 탭의 차트 세 개: 코스피200 선물 추정, 나스닥100, S&P500. live.js 가 구동한다.
 * 구간·기준 시각·세로선은 Util.SESS 가 정한다. 아래 설명은 야간 기준.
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
function makeCharts(sess) {
  const K = 'xyz:KR200', E = 'xyz:EWY', N = 'xyz:XYZ100', SP = 'xyz:SP500', MIN = Util.MIN;
  const B_E = 0.96, B_N = 0.11, W_K = 0.70, W_LV = 0.5, NIGHT_A = 0.9991, LIMIT = 0.08, TICK = 0.05;
  const DEF_RATIO = 6.506;     // 코스피 ÷ 코스피200 환산비율 (2026-12-09 원본 값). 원본이 고치면 자동으로 따라가고, 화면에서도 고칠 수 있다.
  const US = [{ coin: N, title: '나스닥100', name: 'NASDAQ100' }, { coin: SP, title: 'S&P500', name: 'S&P500' }];
  const CFG_KEY = 'mn-' + sess.id + '-cfg';
  const win = now => { const w = sess.win(now); w.kEnd = sess.kEndAt(w); w.wk = sess.wkAt(w); w.ax = w.start - (sess.axPad || 0); return w; };
  const IVS = { '1m': MIN, '5m': 5 * MIN };

  let root, charts = {}, timers = [], px = {}, KS = null, us = {}, busy = false, failAt = 0, kospi = null;
  /* 주간 선물 종가는 날짜마다 하나라서 두 탭이 같이 쓴다 (12/8 종가 = 12/8 야간·12/9 주간의 기준).
   * 당일 보정은 탭마다 따로. */
  const FUT_KEY = 'mn-fut-close', RATIO_KEY = 'mn-kospi-ratio';
  const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) || d; } catch (e) { return d; } };
  const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
  let cfg = { adj: null };
  try { cfg = Object.assign(cfg, JSON.parse(localStorage.getItem(CFG_KEY)) || {}); } catch (e) {}
  if (cfg.fut) { const fc = load(FUT_KEY, {}); if (!fc[cfg.fut.day]) fc[cfg.fut.day] = cfg.fut.v; save(FUT_KEY, fc); delete cfg.fut; }   // 예전 저장 방식 옮기기
  if (cfg.ratio) { if (!load(RATIO_KEY, 0)) save(RATIO_KEY, cfg.ratio); delete cfg.ratio; }
  save(CFG_KEY, cfg);
  const futOf = day => +load(FUT_KEY, {})[day] || 0;
  /* 환산비율: 직접 넣은 값과 원본(najudastocknote.com) 값 중 더 나중에 정한 것.
   * 예전 저장값(숫자만)은 시각이 없으니 원본 값이 오면 원본을 따른다. */
  const SYNC_KEY = 'mn-kospi-ratio-src';
  const ratio = () => {
    const u = load(RATIO_KEY, 0), s = load(SYNC_KEY, null);
    const uv = typeof u === 'object' ? +u.v : +u, ut = typeof u === 'object' ? +u.t : 0;
    if (s && s.v > 0 && (!uv || s.set > ut)) return s.v;
    return uv || DEF_RATIO;
  };
  (async () => {      // 원본 페이지의 KOSPI_RATIO 를 6시간에 한 번 확인
    const s = load(SYNC_KEY, null);
    if (s && Date.now() - s.t < 6 * Util.H) return;
    try {
      const t = await (await fetch('https://najudastocknote.com/live_day.html', { cache: 'no-store' })).text();
      const v = +((t.match(/KOSPI_RATIO\s*=\s*([\d.]+)/) || [])[1]);
      if (v > 3 && v < 12) save(SYNC_KEY, { v, t: Date.now(), set: s && s.v === v ? s.set : Date.now() });
    } catch (e) {}
  })();

  /* 원본 보정값 자동 동기화: 원본은 날마다 '주간 선물 종가 ÷ 15:45 KR200'(FUT_ADJ_LOG)과 당일 보정(day_adj/night_adj.json)을
   * 페이지에 적어 둔다. 종가를 직접 넣지 않은 기기(처음 여는 휴대폰 등)에서도 원본과 같은 기준가가 나오도록 30분마다 받아 둔다.
   * 직접 넣은 종가·보정이 있으면 그것이 먼저. */
  const ORIG_KEY = 'mn-orig-adj', ADJ_FILE = { day: 'day_adj.json', night: 'night_adj.json' }[sess.id];
  const origSync = (async () => {
    const o = load(ORIG_KEY, {});
    if (o.t && Date.now() - o.t < 30 * MIN && (!ADJ_FILE || o[sess.id])) return;
    const B = 'https://najudastocknote.com/', q = '?t=' + Math.floor(Date.now() / 60000);
    try {
      const [h, j] = await Promise.all([
        fetch(B + 'day.html' + q, { cache: 'no-store' }).then(r => r.ok ? r.text() : ''),
        ADJ_FILE ? fetch(B + ADJ_FILE + q, { cache: 'no-store' }).then(r => r.ok ? r.json() : null).catch(() => null) : null,
      ]);
      const log = {}; for (const m of h.matchAll(/\['(\d{4}-\d\d-\d\d)',\s*([\d.]+)\]/g)) if (+m[2] > 0.95 && +m[2] < 1.05) log[m[1]] = +m[2];
      const n = load(ORIG_KEY, {});
      if (Object.keys(log).length) n.log = log;
      if (j) n[sess.id] = { day: j.day, b: +j.b || 0, a: +j.a || 0 };
      n.t = Date.now(); save(ORIG_KEY, n);
    } catch (e) {}
  })();
  const origAdj = day => { const L = load(ORIG_KEY, {}).log || {}, ks = Object.keys(L).sort(); return L[day] || (ks.length ? L[ks[ks.length - 1]] : 1); };
  const origB = day => { const x = load(ORIG_KEY, {})[sess.id]; return x && x.day === day ? Math.max(-0.005, Math.min(0.005, x.b)) : 0; };
  const nightA = () => { const x = load(ORIG_KEY, {})[sess.id], a = x && x.a; return a > 0.99 && a < 1.01 ? a : NIGHT_A; };

  const marks = w => sess.marks(w);
  const at = (arr, t) => { let p = null; for (const [x, v] of arr) { if (x <= t) p = v; else break; } return p; };
  const tick = v => Math.round(v / TICK) * TICK;

  // ── 코스피200 추정 ──
  function est(e, n, k) {
    const r = KS.ref, m = B_E * Math.log(e / r.e) + B_N * Math.log(n / r.n);
    const mv = k ? W_K * Math.log(k / r.k) + (1 - W_K) * m : m;
    const cur = KS.base * Math.exp(mv);
    if (sess.simple) return lim(tick(cur));                       // 주말: 모델 등락만
    const v = tick((k ? Math.exp((1 - W_LV) * Math.log(cur) + W_LV * Math.log(k * KS.a)) : cur) * Math.exp(KS.b));
    return lim(v);
  }
  function lim(v) {     // 기준가 ±8% 안으로
    const up = Math.round(KS.base * (1 + LIMIT) * 100) / 100, dn = Math.round(KS.base * (1 - LIMIT) * 100) / 100;
    return Math.min(Math.max(v, dn), up);
  }
  async function initK() {
    await Promise.race([origSync, new Promise(r => setTimeout(r, 4000))]);
    const now = Date.now(), w = win(now), R = Util.lastKrClose(w.start), RB = R + 15 * MIN, to = Math.min(now, w.end);
    const iv = sess.kIv || '1m';                                    // 주말은 구간이 길어 5분봉
    const [ce, cn, ck] = await Promise.all([E, N, K].map(c => HL.candles(c, iv, R - 30 * MIN, to)));
    const arr = rows => rows.map(x => [x.t + IVS[iv], +x.c]);       // 봉 종가를 봉이 끝나는 시각에
    const A = { e: arr(ce), n: arr(cn), k: arr(ck) };
    const ref = { e: at(A.e, RB), n: at(A.n, RB), k: at(A.k, RB) };
    if (!ref.e || !ref.n || !ref.k) throw new Error('기준 시각 시세 없음');
    const day = Util.kDate(R), fut = futOf(day), adj = fut > 0 ? fut / ref.k : origAdj(day);
    const b = sess.simple ? 0 : cfg.adj && cfg.adj.day === day ? Math.max(-0.005, Math.min(0.005, cfg.adj.v / 100)) : origB(day);
    KS = { win: w, R, day, ref, adj, b, fut, a: nightA(), base: ref.k * adj, points: [] };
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
      if (KS && futOf(KS.day) !== KS.fut) KS = null;        // 다른 탭에서 종가를 고쳤으면 다시 계산
      if (!KS || win(now).start !== KS.win.start) {
        if (now - failAt < 15000) return;
        try { await initK(); } catch (e) { failAt = Date.now(); throw e; }
      }
      const w = KS.win, open = now >= w.start && now < w.end, p = px;
      let val = KS.points.length ? KS.points[KS.points.length - 1][1] : null;
      const fresh = p[E] && p[N];        // 구간이 끝나도 해외 거래소는 계속 거래되므로 추정치는 계속 계산. 차트에는 구간 안의 점만
      if (fresh) { val = est(p[E].mid, p[N].mid, p[K] && p[K].mid); if (open) KS.points.push([now, val]); }
      c.set({ start: w.ax, end: w.end, points: KS.points, base: KS.base, baseLabel: sess.kBase, live: open, marks: marks(w).k, axis: sess.axis });
      c.head({ val, base: KS.base, wkRef: now >= w.kEnd ? at(KS.points, w.kEnd) : null, tag: open ? '실시간 · 7초' : fresh ? `${sess.closedTag} · 지금 값 실시간` : sess.closedTag, live: open || !!fresh });
      c.overlay(KS.points.length ? null : `${sess.opens}부터 추정 차트가 그려집니다`);
      kospi = val == null ? null : { v: val / KS.adj * ratio(), r: val / KS.base - 1, day: KS.day };
    } catch (e) {
      c.head({ tag: '연결 오류 · 재시도 중' });
      if (!KS) c.overlay('다시 연결하는 중입니다');
    } finally { busy = false; }
  }

  // ── 미국 지수 ──
  async function tickUs({ coin }) {
    const c = charts[coin], now = Date.now(), w = win(now);
    let u = us[coin];
    /* 1분봉은 약 3.5일치만 남아 있어, 오래된 구간(지난 주말 등)은 5분봉으로 그린다 */
    const iv = now - w.start > 3 * Util.DAY ? '5m' : '1m', ivMs = IVS[iv];
    if (!u || u.start !== w.start || u.iv !== iv) u = us[coin] = { start: w.start, iv, points: [], kAt: 0, base: null };
    try {
      if (!u.points.length || now - u.kAt > 30000) {       // 분봉은 30초에 한 번, 새로 생긴 봉만
        const from = u.points.length ? u.points[u.points.length - 1][0] - ivMs : w.start;
        const rows = await HL.candles(coin, iv, from, Math.min(now, w.end));
        u.kAt = Date.now();
        const m = new Map(u.points.map(p => [p[0], p]));
        rows.forEach(k => { if (k.t >= w.start && k.t < w.end) m.set(k.t, [k.t, +k.c]); });
        u.points = [...m.values()].sort((a, b) => a[0] - b[0]);
      }
      const bt = sess.usBaseT(w);                           // 기준 1분봉 (평일 05:59, 주말 금 06:59)
      if (!u.base || u.base.t !== bt) {
        const kb = await HL.candles(coin, iv, bt - 2 * ivMs, bt + MIN), k = kb.filter(x => x.t + ivMs <= bt + MIN).pop();   // 그 봉이 끝나는 시각의 종가
        if (k) u.base = { t: bt, v: +k.c };
      }
      let last = u.points.length ? u.points[u.points.length - 1][1] : null;
      const fresh = px[coin] && px[coin].mark > 0;          // 구간이 끝나도 지금 가격은 계속 반영 (차트는 구간까지만)
      if (fresh) last = px[coin].mark;
      const pts = u.points.slice();
      if (w.live && last != null && pts.length) pts.push([Math.min(now, w.end), last]);
      const base = u.base && u.base.v, wk = now >= w.wk ? u.points.find(x => x[0] === w.wk - ivMs) : null;
      c.set({ start: w.ax, end: w.end, points: pts, base, baseLabel: `${Util.mdw(bt)} ${Util.hm(bt)} 기준`, live: w.live, marks: marks(w).us, axis: sess.axis });
      c.head({ val: last, base, wkRef: wk ? wk[1] : null, tag: w.live ? '실시간' : fresh ? `${sess.closedTag} · 지금 값 실시간` : sess.closedTag, live: w.live || !!fresh });
      c.overlay(pts.length ? null : `${sess.opens} 이후 첫 체결이 들어오면 차트가 그려집니다`);
    } catch (e) { c.head({ tag: '불러오기 실패 · 재시도 중' }); }
  }

  // ── 설정: 주간 선물 종가, 당일 보정, 코스피 환산비율(두 탭 공용) ──
  function paintCfg() {
    const f = root && root.querySelector('.nc-cfg'); if (!f || f.contains(document.activeElement)) return;
    const mine = KS && futOf(KS.day) > 0;
    f.elements.fut.value = mine ? futOf(KS.day) : '';
    f.elements.fut.placeholder = KS ? KS.ref.k.toFixed(2) : '';
    f.elements.ratio.value = ratio();
    if (f.elements.adj) f.elements.adj.value = KS && cfg.adj && cfg.adj.day === KS.day ? cfg.adj.v : '';
    f.querySelector('small').textContent = KS
      ? `기준일 ${Util.md(KS.R)} · 15:45 KR200 ${KS.ref.k.toFixed(2)} · 선물환산 ${KS.adj.toFixed(5)}${mine ? '' : ' (원본 값 자동)'}${KS.b ? ` · 당일 보정 ${(KS.b * 100).toFixed(2)}%` : ''}`
      : '';
  }
  function onSubmit(e) {
    const f = e.target.closest('.nc-cfg'); if (!f) return;
    e.preventDefault();
    const fut = +f.elements.fut.value, b = f.elements.adj ? +f.elements.adj.value : 0;
    let r = +f.elements.ratio.value;
    /* 원본처럼 환산비율을 매일 09:00 에 다시 맞춘다: 09:00 실제 코스피 ÷ (09:00 추정치 ÷ 선물환산) */
    const k9 = f.elements.k9 ? +f.elements.k9.value : 0;
    if (k9 > 0 && KS) {
      const p9 = at(KS.points, KS.win.start + Util.H);
      if (p9) r = Math.round(k9 / (p9 / KS.adj) * 1000) / 1000;
      f.elements.k9.value = '';
    }
    if (KS) { const fc = load(FUT_KEY, {}); if (fut > 0) fc[KS.day] = fut; else delete fc[KS.day]; save(FUT_KEY, fc); }
    cfg.adj = b && KS ? { day: KS.day, v: b } : null;
    if (r > 0 && r !== ratio()) save(RATIO_KEY, { v: r, t: Date.now() });
    save(CFG_KEY, cfg);
    document.activeElement.blur();
    KS = null; failAt = 0; tickK();          // 기준이 바뀌었으니 처음부터 다시 계산
  }

  const all = () => { tickK(); US.forEach(tickUs); };
  return {
    coins: [K, E, N, SP],
    dump: () => ({ k: KS, us }),          // 대조·점검용
    kospi: () => kospi,
    /* 홈 화면용: 탭을 열지 않아도 같은 규칙으로 지금 코스피200 선물 추정치를 계산한다. all = HL.ctxs 결과(코인 → 시세) */
    async quick(all) {
      const now = Date.now();
      if (!KS || win(now).start !== KS.win.start || futOf(KS.day) !== KS.fut) await initK();
      const w = KS.win, open = now >= w.start && now < w.end, mid = c => all[c] && +(all[c].midPx || all[c].markPx);
      let val = KS.points.length ? KS.points[KS.points.length - 1][1] : null;
      if (mid(E) && mid(N)) val = est(mid(E), mid(N), mid(K));
      return val == null ? null : { v: val, base: KS.base, title: sess.kTitle };
    },
    mount(el) {
      root = el;
      const sub = sess.chartSub ? `<small>${sess.chartSub}</small>` : '';
      el.innerHTML = `<h2 class="lv-h">${sess.kTitle}${sub}</h2><div data-c="${K}"></div>
        <form class="nc-cfg">
          <label>주간 선물 종가 <input name="fut" type="number" step="0.01" min="0"></label>
          ${sess.simple ? '' : '<label>당일 보정(%) <input name="adj" type="number" step="0.01" min="-0.5" max="0.5" placeholder="0"></label>'}
          <label>코스피 환산비율 <input name="ratio" type="number" step="0.001" min="0"></label>
          ${sess.id === 'day' ? '<label title="입력하면 09:00 추정치로 환산비율을 다시 계산합니다">09:00 실제 코스피 <input name="k9" type="number" step="0.01" min="0"></label>' : ''}
          <button>적용</button><small></small>
        </form>
        ${US.map(u => `<h2 class="lv-h">${u.title}${sess.titleSuffix || ''}${sub}</h2><div data-c="${u.coin}"></div>`).join('')}`;
      charts[K] = SessionChart(el.querySelector(`[data-c="${K}"]`), { name: sess.kTitle, sub: '자체 추정' });
      US.forEach(u => charts[u.coin] = SessionChart(el.querySelector(`[data-c="${u.coin}"]`), { name: u.name }));
      el.addEventListener('submit', onSubmit);
      App.onTheme(() => Object.values(charts).forEach(c => c.redraw()));
      paintCfg();
    },
    start() { all(); timers.push(setInterval(all, 7000)); },
    stop() { timers.forEach(clearInterval); timers = []; },
    onCtx(coin, ctx) { const mark = +ctx.markPx, mid = +(ctx.midPx || ctx.markPx); if (mid > 0) px[coin] = { mid, mark }; },
  };
}
