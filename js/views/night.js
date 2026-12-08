/* 코스피200 야간선물 추정 차트 (야간선물 탭 맨 위에 붙는다. live.js 가 구동한다)
 *
 * 실제 야간선물 시세가 아니라 해외 시세로 만든 추정치다.
 *   등락(로그) = W_K × KR200 등락 + (1 − W_K) × (B_E × EWY 등락 + B_N × 나스닥100 등락)
 *   추정가     = 기준가 × exp(등락)
 * 등락은 모두 한국 15:30 시점 대비. 기준가는 15:30 의 KR200 가격이고, 직접 입력하면 그 값을 쓴다.
 *
 * B_E, B_N: 2026-08-30 ~ 12-08 Hyperliquid 시세로, 15:30 → 다음 날 06:00 의 KR200 등락을
 *   EWY·나스닥100 등락에 회귀해 구했다 (71밤, 설명력 0.98). 나스닥100 계수는 기간을 반으로 나누면
 *   부호가 바뀔 만큼 불안정해서, 사실상 EWY 가 모델의 전부다.
 * W_K: 공식 야간선물 종가와 맞춰 볼 자료가 없어 검증하지 못한 값이다. 직접 비교해 가며 조정할 것.
 */
const Night = (() => {
  const K = 'xyz:KR200', E = 'xyz:EWY', N = 'xyz:XYZ100';
  const W_K = 0.7, B_E = 0.99, B_N = 0.04;
  const IV = 5 * 60e3;
  const SPAN = 14.5 * 3600e3;          // 15:30 → 다음 날 06:00 (야간장 종료)
  const OPEN = 2.5 * 3600e3;           // 18:00 야간장 시작
  const H = 250, PAD = { l: 8, r: 58, t: 14, b: 24 };

  let root, timers = [], gen = 0, raf = 0;
  let closeT = 0, ref = null, pts = [], live = {}, manual = null, hover = null, failed = false;

  const n2 = v => v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const pctTxt = r => (r > 0 ? '+' : '') + (r * 100).toFixed(2) + '%';
  const tone = v => v > 0 ? 'up' : v < 0 ? 'down' : '';
  const $ = s => root.querySelector(s);

  function parts(k, e, n) {
    const rk = Math.log(k / ref.k);
    const ok = e && n && ref.e && ref.n;
    const re = ok ? Math.log(e / ref.e) : null, rn = ok ? Math.log(n / ref.n) : null;
    const model = ok ? B_E * re + B_N * rn : null;
    return { rk, re, rn, model, move: ok ? W_K * rk + (1 - W_K) * model : rk };
  }
  const baseLevel = () => (manual && manual.closeT === closeT ? manual.v : ref.k);

  // ── 데이터 ──
  async function load() {
    const my = gen, now = Date.now();
    const cT = Util.lastClose(Util.KR_CLOSE, now), end = Math.min(now, cT + SPAN);
    try {
      const [ck, ce, cn] = await Promise.all([K, E, N].map(c => HL.candles(c, '5m', cT - 4 * IV, end)));
      if (my !== gen) return;
      const refOf = rows => { const r = rows.filter(x => x.t + IV <= cT).pop(); return r ? +r.c : null; };
      const r = { k: refOf(ck), e: refOf(ce), n: refOf(cn) };
      if (!r.k) throw new Error('기준 시점 가격 없음');
      closeT = cT; ref = r; failed = false;
      // 봉 종가를 봉이 끝나는 시각에 찍는다. EWY·나스닥100 이 빈 구간은 직전 값을 이어 쓴다.
      const mapOf = rows => new Map(rows.map(x => [x.t + IV, +x.c]));
      const me = mapOf(ce), mn = mapOf(cn);
      let le = r.e, ln = r.n;
      pts = [];
      ck.forEach(x => {
        const t = x.t + IV; if (t <= cT || t > cT + SPAN) return;
        le = me.get(t) ?? le; ln = mn.get(t) ?? ln;
        pts.push({ t, ...parts(+x.c, le, ln) });
      });
    } catch (e) {
      if (my !== gen) return;
      if (!ref) failed = true;
    }
    try { manual = JSON.parse(localStorage.getItem('mn-night-base')); } catch (e) { manual = null; }
    draw();
  }

  // 지금 시세로 만든 마지막 점. 야간장이 끝났으면 만들지 않는다.
  function livePoint() {
    const now = Date.now();
    if (!ref || !live[K] || now > closeT + SPAN) return null;
    return { t: now, ...parts(live[K], live[E], live[N]) };
  }

  // ── 그리기 ──
  function draw() {
    if (!root) return;
    const head = $('.nc-head'), svg = $('.nc-svg');
    if (failed || !ref) {
      head.innerHTML = `<div class="nc-title"><b>코스피200 야간선물 추정</b></div><p class="nc-msg">${failed ? '시세를 불러오지 못했습니다. 잠시 뒤 자동으로 다시 시도합니다.' : '불러오는 중'}</p>`;
      svg.innerHTML = ''; return;
    }
    const lp = livePoint(), all = lp ? [...pts, lp] : pts, last = all[all.length - 1];
    const base = baseLevel(), px = p => base * Math.exp(p.move);
    const ended = Date.now() > closeT + SPAN, before = Date.now() < closeT + OPEN;
    const cur = last ? px(last) : base, diff = cur - base;
    const chip = (k, r) => r == null ? '' : `<span>${k} <b class="${tone(r)}">${pctTxt(Math.expm1(r))}</b></span>`;

    // 입력 중인 칸은 건드리지 않는다
    if (!head.contains(document.activeElement)) {
      head.innerHTML = `
        <div class="nc-title"><b>코스피200 야간선물 추정</b>
          <span class="nc-tag">${ended ? '야간장 종료 · 06:00 기준' : before ? '야간장 시작 전 · 18:00 개장' : '야간장 진행 중'}</span></div>
        <div class="nc-now ${tone(diff)}"><strong>${n2(cur)}</strong>
          <span>${pctTxt(diff / base)}</span><span>${diff > 0 ? '▲' : diff < 0 ? '▼' : ''} ${n2(Math.abs(diff))}</span></div>
        <div class="nc-chips">${last ? '<em>15:30 대비</em>' + chip('KR200', last.rk) + chip('EWY', last.re) + chip('나스닥100', last.rn) + chip('모델', last.model) : ''}</div>
        <form class="nc-base">
          <label>기준가 <input name="v" type="number" step="0.01" min="0" value="${base.toFixed(2)}" aria-label="기준가"></label>
          <button>적용</button>${manual && manual.closeT === closeT ? '<button type="button" data-reset>되돌리기</button>' : ''}
          <small>${manual && manual.closeT === closeT ? '직접 입력한 값' : '15:30 Hyperliquid KR200 가격'} · 정규장 선물 종가를 알면 넣어 주세요</small>
        </form>`;
    }

    // 차트
    const W = svg.clientWidth || 600, x0 = PAD.l, x1 = W - PAD.r, y0 = PAD.t, y1 = H - PAD.b;
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    const vals = all.map(px);
    let lo = Math.min(base, ...vals), hi = Math.max(base, ...vals);
    const pad = Math.max((hi - lo) * 0.12, base * 0.001); lo -= pad; hi += pad;
    const X = t => x0 + (t - closeT) / SPAN * (x1 - x0), Y = v => y1 - (v - lo) / (hi - lo) * (y1 - y0);
    const yb = Y(base);
    const d = all.map((p, i) => `${i ? 'L' : 'M'}${X(p.t).toFixed(1)} ${Y(px(p)).toFixed(1)}`).join('');
    const dFull = `M${X(closeT).toFixed(1)} ${yb.toFixed(1)}` + d.replace(/^M/, 'L');
    const area = all.length ? `${dFull}L${X(last.t).toFixed(1)} ${yb.toFixed(1)}Z` : '';

    const yt = []; for (let i = 0; i <= 4; i++) yt.push(lo + (hi - lo) * i / 4);
    const xt = [2.5, 5.5, 8.5, 11.5, 14.5].map(h => closeT + h * 3600e3);   // 18, 21, 00, 03, 06시
    const hv = hover != null && all.length ? all.reduce((a, b) => Math.abs(b.t - hover) < Math.abs(a.t - hover) ? b : a) : null;

    svg.innerHTML = `
      <defs>
        <clipPath id="ncUp"><rect x="0" y="0" width="${W}" height="${yb}"/></clipPath>
        <clipPath id="ncDn"><rect x="0" y="${yb}" width="${W}" height="${H}"/></clipPath>
      </defs>
      ${yt.map(v => `<line class="nc-grid" x1="${x0}" x2="${x1}" y1="${Y(v)}" y2="${Y(v)}"/><text class="nc-yl" x="${x1 + 6}" y="${Y(v) + 4}">${n2(v)}</text>`).join('')}
      ${xt.map(t => `<text class="nc-xl" x="${X(t)}" y="${H - 6}" text-anchor="${t === closeT + SPAN ? 'end' : 'middle'}">${Util.kstHM(t)}</text>`).join('')}
      <rect class="nc-pre" x="${x0}" y="${y0}" width="${X(closeT + OPEN) - x0}" height="${y1 - y0}"/>
      <line class="nc-open" x1="${X(closeT + OPEN)}" x2="${X(closeT + OPEN)}" y1="${y0}" y2="${y1}"/>
      <path class="nc-area up" d="${area}" clip-path="url(#ncUp)"/><path class="nc-area down" d="${area}" clip-path="url(#ncDn)"/>
      <path class="nc-line up" d="${dFull}" clip-path="url(#ncUp)"/><path class="nc-line down" d="${dFull}" clip-path="url(#ncDn)"/>
      <line class="nc-base-l" x1="${x0}" x2="${x1}" y1="${yb}" y2="${yb}"/>
      <text class="nc-yl nc-bl" x="${x1 + 6}" y="${yb + 4}">${n2(base)}</text>
      ${last && !ended ? `<circle class="nc-dot ${tone(diff)}" cx="${X(last.t)}" cy="${Y(cur)}" r="3.5"/>` : ''}
      ${hv ? `<line class="nc-hv" x1="${X(hv.t)}" x2="${X(hv.t)}" y1="${y0}" y2="${y1}"/>
        <circle class="nc-dot ${tone(hv.move)}" cx="${X(hv.t)}" cy="${Y(px(hv))}" r="3.5"/>
        <text class="nc-tip" x="${Math.min(Math.max(X(hv.t), x0 + 70), x1 - 70)}" y="${y0 + 2}" text-anchor="middle">${Util.kstHM(hv.t)} · ${n2(px(hv))} (${pctTxt(Math.expm1(hv.move))})</text>` : ''}`;
  }
  const schedule = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; draw(); }); };

  // ── 이벤트 ──
  function onSubmit(e) {
    if (!e.target.closest('.nc-base')) return;
    e.preventDefault();
    const v = +e.target.elements.v.value;
    if (v > 0 && ref) {
      manual = { closeT, v };
      try { localStorage.setItem('mn-night-base', JSON.stringify(manual)); } catch (x) {}
    }
    document.activeElement.blur(); draw();
  }
  function onClick(e) {
    if (!e.target.closest('[data-reset]')) return;
    manual = null; try { localStorage.removeItem('mn-night-base'); } catch (x) {}
    document.activeElement.blur(); draw();
  }
  function onMove(e) {
    const svg = $('.nc-svg'), r = svg.getBoundingClientRect(), cx = (e.touches ? e.touches[0] : e).clientX - r.left;
    hover = closeT + (cx - PAD.l) / (r.width - PAD.l - PAD.r) * SPAN; schedule();
  }
  const onLeave = () => { hover = null; schedule(); };

  return {
    coins: [K, E, N],
    mount(el) {
      root = el;
      el.innerHTML = `<section class="card nc"><div class="nc-head"></div><svg class="nc-svg" height="${H}" role="img" aria-label="코스피200 야간선물 추정 차트"></svg>
        <p class="nc-foot">실제 야간선물 시세가 아닌 추정치입니다. Hyperliquid의 KR200·EWY·나스닥100 가격으로 계산하며 실제와 차이가 날 수 있습니다. 옅게 칠한 구간은 야간장 시작 전(15:30~18:00)입니다.</p></section>`;
      el.addEventListener('submit', onSubmit);
      el.addEventListener('click', onClick);
      const svg = $('.nc-svg');
      svg.addEventListener('mousemove', onMove); svg.addEventListener('mouseleave', onLeave);
      svg.addEventListener('touchmove', onMove, { passive: true }); svg.addEventListener('touchend', onLeave);
      window.addEventListener('resize', schedule);
      App.onTheme(schedule);
      draw();
    },
    start() {
      gen++; load();
      timers.push(setInterval(load, 5 * 60e3));      // 5분 봉 보충, 15:30 이 지나면 새 기준으로 교체
      timers.push(setInterval(schedule, 3000));      // 지금 가격으로 마지막 점 갱신
    },
    stop() { gen++; timers.forEach(clearInterval); timers = []; },
    onCtx(coin, ctx) { const p = +ctx.markPx; if (p) live[coin] = p; },
  };
})();
