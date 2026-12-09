/* 시장 지표 탭 네 개: 증시 자금추이(flow) · 공포·탐욕/ADR(adr) · 밸류에이션(val) · 수출입 데이터(exp).
 * 그리는 방식·축·색·구간 규칙은 원본(나주다 증시노트)의 스크립트를 그대로 옮겼다.
 * 데이터는 원본 DATA 의 FLOW·ADR·FG·CNN·VAL 과 exp.json (js/najuda.js).
 */
(() => {
  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const dark = () => document.documentElement.dataset.theme === 'dark';
  // 차트 기본색 (원본은 밝은 화면 기준으로 고정. 어두운 화면에서는 같은 역할의 어두운 색)
  const C = () => dark()
    ? { grid: '#2c3038', ax: '#7d8591', ax2: '#6b7380', tipLine: '#6b7380', dotStroke: '#1d2025' }
    : { grid: '#eceef2', ax: '#8a919c', ax2: '#a3a9b3', tipLine: '#9aa1ab', dotStroke: '#fff' };
  const afd = d => `${d.slice(0, 4)}.${d.slice(4, 6)}.${d.slice(6)}`;
  const fmtN = n => n.toLocaleString('en-US');

  // 좁은 화면에서도 PC 배치 그대로: 기준 폭보다 좁으면 같은 비율로 축소 (원본 flowFit·adrFit·valFit)
  function fitter(outer, D, redraw) {
    const inner = outer.firstElementChild;
    let on = false;
    const fit = () => {
      const w = outer.clientWidth || document.documentElement.clientWidth;
      if (w && w < D) {
        if (!on) { on = true; Object.assign(inner.style, { width: D + 'px', transformOrigin: '0 0' }); redraw && redraw(); }
        const s = w / D;
        inner.style.transform = `scale(${s})`;
        outer.style.height = Math.ceil(inner.offsetHeight * s) + 'px';
      } else if (on) {
        on = false; outer.style.height = '';
        ['width', 'transformOrigin', 'transform'].forEach(k => inner.style[k] = '');
        redraw && redraw();
      }
    };
    try { new ResizeObserver(() => { if (on) outer.style.height = Math.ceil(inner.offsetHeight * (outer.clientWidth / D)) + 'px'; }).observe(inner); } catch (e) {}
    return fit;
  }

  // 탭마다: 데이터 받기 → 처음 한 번 틀 만들기 → 그리기. 창 크기·테마가 바뀌면 다시 그리기
  function view(id, { html, init, draw, fitW, data }) {
    let root, D = null, ready = false, fit = null, on = false;
    const run = () => { if (!D) return; if (!ready) { ready = true; init(root, D); } draw(root, D); fit && fit(); };
    const redrawLater = () => { if (on) requestAnimationFrame(() => draw(root, D)); };
    App.register(id, {
      mount(el) {
        root = el;
        el.innerHTML = `<div class="mk-outer"><div class="mk-in mk-${id}">${html}</div></div>`;
        if (fitW) fit = fitter(el.firstElementChild, fitW, () => requestAnimationFrame(() => D && draw(root, D)));
        addEventListener('resize', () => { if (!on) return; fit && fit(); if (D) draw(root, D); });
        App.onTheme(redrawLater);
      },
      show() {
        on = true;
        (data ? data() : Najuda.load()).then(d => { D = d; requestAnimationFrame(run); })
          .catch(e => { console.error(e); root.querySelector('.mk-in').insertAdjacentHTML('afterbegin', '<div class="card placeholder">데이터를 불러오지 못했어요</div>'); });
      },
      hide() { on = false; },
    });
  }

  // ─────────── 증시 자금추이 ───────────
  function niceStep(r, n) { const raw = r / n, p = Math.pow(10, Math.floor(Math.log10(raw))), m = raw / p; return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10) * p; }
  let measureCtx = null;
  function drawChart(el, FL, series, opt) {
    const W = el.clientWidth, H = el.clientHeight; if (!W || !H) return;
    const K = C();
    const all = series.flatMap(s => s.v.filter(x => x != null)); let lo = Math.min(...all), hi = Math.max(...all);
    const st = niceStep(hi - lo, opt.ticks || 7); let y0 = Math.floor(lo / st) * st; let y1 = Math.ceil(hi / st) * st;
    if (y1 - hi < st * 0.15) y1 += st; if (lo - y0 < st * 0.03 && y0 - st >= 0) y0 -= st;
    const fs = W < 300 ? 8.5 : 10.5;
    measureCtx = measureCtx || document.createElement('canvas').getContext('2d');
    measureCtx.font = fs + 'px Pretendard, "Noto Sans KR", system-ui, sans-serif';
    let mw = 0; for (let v = y0; v <= y1 + 1e-9; v += st) mw = Math.max(mw, measureCtx.measureText(fmtN(Math.round(v * 100) / 100)).width);
    const L = Math.ceil(mw) + 9, R = 8, T = 8, B = opt.xlab ? 22 : 8, pw = W - L - R, ph = H - T - B, n = FL.dates.length;
    const X = i => L + i * pw / (n - 1), Y = v => T + ph * (1 - (v - y0) / (y1 - y0));
    let g = '';
    for (let v = y0; v <= y1 + 1e-9; v += st) { const y = Y(v).toFixed(1); g += `<line x1="${L}" x2="${W - R}" y1="${y}" y2="${y}" stroke="${K.grid}"/><text x="${L - 6}" y="${+y + 3.5}" text-anchor="end" font-size="${fs}" fill="${K.ax}">${fmtN(Math.round(v * 100) / 100)}</text>`; }
    let xl = '', pm = '';
    FL.dates.forEach((d, i) => { const m = d.slice(0, 6); if (m !== pm) { pm = m; if (+d.slice(4, 6) % 3 === 1 || i === 0) xl += `<text x="${X(i)}" y="${H - 6}" text-anchor="middle" font-size="${fs - 0.5}" fill="${K.ax2}">${d.slice(2, 4)}.${d.slice(4, 6)}</text>`; } });
    const paths = series.map(s => { let dd = '', pen = false; s.v.forEach((v, i) => { if (v == null) { pen = false; return; } dd += (pen ? 'L' : 'M') + X(i).toFixed(1) + ' ' + Y(v).toFixed(1); pen = true; }); return `<path d="${dd}" fill="none" stroke="${s.c}" stroke-width="${W < 300 ? 1.6 : 2.2}" stroke-linejoin="round"/>`; }).join('');
    el.innerHTML = `<svg viewBox="0 0 ${W} ${H}">${g}${xl}${paths}<line class="hx" y1="${T}" y2="${T + ph}" stroke="${K.tipLine}" stroke-dasharray="3 3" style="display:none"/>${series.map((s, j) => `<circle class="hd${j}" r="3.5" fill="${s.c}" stroke="${K.dotStroke}" stroke-width="1.5" style="display:none"/>`).join('')}</svg><div class="ftip"></div>`;
    const sv = el.querySelector('svg'), tip = el.querySelector('.ftip'), hx = sv.querySelector('.hx');
    const mv = e => {
      const r = sv.getBoundingClientRect(), cx = ((e.touches ? e.touches[0].clientX : e.clientX) - r.left) * (W / (r.width || W));
      let i = Math.round((cx - L) / pw * (n - 1)); i = Math.max(0, Math.min(n - 1, i)); const x = X(i);
      hx.setAttribute('x1', x); hx.setAttribute('x2', x); hx.style.display = '';
      let h = `<b>${afd(FL.dates[i])}</b>`;
      series.forEach((s, j) => { const c = sv.querySelector('.hd' + j), v = s.v[i]; if (v == null) { c.style.display = 'none'; return; } c.setAttribute('cx', x); c.setAttribute('cy', Y(v)); c.style.display = ''; h += `<br><span style="color:${s.c}">●</span> ${s.n ? s.n + ' ' : ''}${v.toFixed(1)}조`; });
      tip.innerHTML = h; tip.style.display = 'block'; const tw = tip.offsetWidth;
      tip.style.left = Math.min(Math.max(x + 10, 0), W - tw) + (x + 10 + tw > W ? -(tw + 20) : 0) + 'px'; tip.style.top = '6px';
    };
    const out = () => { tip.style.display = 'none'; hx.style.display = 'none'; series.forEach((s, j) => sv.querySelector('.hd' + j).style.display = 'none'); };
    sv.addEventListener('mousemove', mv); sv.addEventListener('touchmove', mv, { passive: true }); sv.addEventListener('mouseleave', out); sv.addEventListener('touchend', out);
  }
  // 제목 아래 최신값 크게 + 전일 대비 (원본 'BC' 표기: 단위 배지 + 최신값)
  function flowDeco(root, FL) {
    const last = (a, div) => { let n = a.length - 1; while (n > 0 && a[n] == null) n--; const x = a[n] / div, p = a[n - 1] / div; return [x, x - p]; };
    const one = (a, div, c, lb) => { const [x, d] = last(a, div); return `<span class="fv">${lb ? `<i style="background:${c}"></i>${lb} ` : ''}<b>${x.toFixed(1)}</b><small>조원</small><em class="${d >= 0 ? 'up' : 'dn'}">${d >= 0 ? '▲' : '▼'} ${Math.abs(d).toFixed(d !== 0 && Math.abs(d) < 0.1 ? 2 : 1)}</em></span>`; };
    const v = [one(FL.k, 1, '#4472c4', '코스피') + one(FL.q, 1, '#ed7d31', '코스닥'), one(FL.dep, 1e6, ''), one(FL.ck, 1e6, ''), one(FL.cq, 1e6, '')];
    root.querySelectorAll('.fp .fval').forEach((el, i) => el.innerHTML = v[i]);
  }
  view('flow', {
    fitW: 1052,
    html: `<div class="fgrid">
      <div class="fp top"><h3>거래대금 KRX</h3><span class="fbadge">단위 · 조원</span><div class="fval"></div><div class="fc"></div><div class="flg"><span><i style="background:#4472c4"></i>코스피</span><span><i style="background:#ed7d31"></i>코스닥</span></div></div>
      <div class="fp top"><h3>예탁자산</h3><span class="fbadge">단위 · 조원</span><div class="fval"></div><div class="fc"></div></div>
      <div class="fp bot"><h3>신용잔고 / 코스피</h3><span class="fbadge">단위 · 조원</span><div class="fval"></div><div class="fc"></div></div>
      <div class="fp bot"><h3>신용잔고 / 코스닥</h3><span class="fbadge">단위 · 조원</span><div class="fval"></div><div class="fc"></div></div>
    </div><div class="mk-note fnote2"></div>`,
    init() {},
    draw(root, DATA) {
      const FL = DATA.FLOW, fc = root.querySelectorAll('.fc'), J = a => a.map(v => v == null ? null : v / 1e6);   // 백만원 → 조원
      flowDeco(root, FL);
      drawChart(fc[0], FL, [{ n: '코스피', v: FL.k, c: '#4472c4' }, { n: '코스닥', v: FL.q, c: '#ed7d31' }], { xlab: 1, ticks: 7 });
      drawChart(fc[1], FL, [{ v: J(FL.dep), c: '#70ad47' }], { xlab: 1, ticks: 8 });
      drawChart(fc[2], FL, [{ v: J(FL.ck), c: '#4472c4' }], { xlab: 1, ticks: 5 });
      drawChart(fc[3], FL, [{ v: J(FL.cq), c: '#ed7d31' }], { xlab: 1, ticks: 8 });
      root.querySelector('.fnote2').innerHTML = `기간 ${afd(FL.dates[0])} ~ ${afd(FL.dates.at(-1))} · 단위 조원 · 출처 <a href="https://freesis.kofia.or.kr/" target="_blank" rel="noopener noreferrer">금융투자협회 FreeSIS ↗</a>`;
    },
  });

  // ─────────── 공포·탐욕 / ADR ───────────
  const ZONES = [[0, 25, '극단적 공포', '#c0283f', '#fde2e6'], [25, 45, '공포', '#d9622b', '#fde9dc'], [45, 55, '중립', '#6b7280', '#eef0f4'], [55, 75, '탐욕', '#2f8f4e', '#e2f3e8'], [75, 100, '극단적 탐욕', '#17703a', '#cdeedb']];
  const zoneOf = v => ZONES.find(z => v < z[1] || z[1] === 100 && v <= 100) || ZONES[4];
  function gauge(v, pfx) {
    const dk = dark(), off = dk ? '#2c3038' : '#f3f4f6', gap = dk ? '#22252b' : '#fff', offTx = dk ? '#7d8591' : '#7b818b';
    const W = 560, H = 320, cx = 280, cy = 290, R = 250, r = 150, ang = t => Math.PI * (1 - t / 100), P = (t, rr) => [cx + rr * Math.cos(ang(t)), cy - rr * Math.sin(ang(t))];
    const cur = zoneOf(v); let g = '';
    ZONES.forEach(z => {
      const [a1, b1] = P(z[0] + .6, R), [a2, b2] = P(z[1] - .6, R), [c1, d1] = P(z[1] - .6, r), [c2, d2] = P(z[0] + .6, r), on = z === cur;
      g += `<path d="M${a1},${b1} A${R},${R} 0 0 1 ${a2},${b2} L${c1},${d1} A${r},${r} 0 0 0 ${c2},${d2} Z" fill="${on ? z[4] : off}" stroke="${on ? z[3] : gap}" stroke-width="${on ? 2.5 : 3}"/>`;
      const words = z[2].split(' '), rr = words.length > 1 ? [(R + r) / 2 + 16, (R + r) / 2 - 16] : [(R + r) / 2];
      words.forEach((w, wi) => {
        const id = pfx + 'zp' + z[0] + '_' + wi, [sx, sy] = P(z[0] + 1, rr[wi]), [ex, ey] = P(z[1] - 1, rr[wi]);
        g += `<path id="${id}" d="M${sx},${sy} A${rr[wi]},${rr[wi]} 0 0 1 ${ex},${ey}" fill="none"/><text font-size="${words.length > 1 ? 20 : 22}" font-weight="800" fill="${on ? z[3] : offTx}" dominant-baseline="middle"><textPath href="#${id}" startOffset="50%" text-anchor="middle">${w}</textPath></text>`;
      });
    });
    for (let t = 0; t <= 100; t += 5) { const [x, y] = P(t, r - 16); g += `<circle cx="${x}" cy="${y}" r="${t % 25 ? 1.6 : 0}" fill="#9aa1ab"/>`; if (t % 25 === 0) { const [x2, y2] = P(t, r - 28); g += `<text x="${x2}" y="${y2}" text-anchor="middle" dominant-baseline="middle" font-size="15" fill="#8a919c">${t}</text>`; } }
    const [nx, ny] = P(v, r - 6), a = ang(v), w = 7, ink = dk ? '#e6e8ec' : '#1f2329';
    g += `<path d="M${cx + w * Math.sin(a)},${cy + w * Math.cos(a)} L${nx},${ny} L${cx - w * Math.sin(a)},${cy - w * Math.cos(a)} Z" fill="${ink}"/>`;
    g += `<circle cx="${cx}" cy="${cy}" r="48" fill="${dk ? '#2a2e35' : '#fff'}" stroke="${dk ? '#3a3f48' : '#eceef2'}"/><text x="${cx}" y="${cy + 2}" text-anchor="middle" dominant-baseline="middle" font-size="40" font-weight="800" fill="${dk ? '#f1f3f5' : '#16181d'}">${Math.round(v)}</text>`;
    return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${Math.round(v)}점 · ${cur[2]}">${g}</svg>`;
  }
  const ARG = [['3m', '3개월', 63], ['6m', '6개월', 126], ['1y', '1년', 250], ['all', '전체', 1e9]];
  const ARANGE = { k: 'all', q: 'all' };
  function adCards(root, A) {
    const n = A.dates.length - 1, ld = A.dates[n];
    const c = (name, v, pv, up, dn) => {
      const st = v >= 120 ? ['과열', 'b-hot'] : v <= 75 ? ['침체', 'b-cold'] : ['중립', 'b-mid'], df = v - pv;
      return `<div class="ad-card"><div class="l"><b>${name} ADR</b><span class="v">${v.toFixed(2)}</span><span class="d ${df >= 0 ? 'ad-up' : 'ad-dn'}">${df >= 0 ? '▲' : '▼'} ${Math.abs(df).toFixed(2)}</span><div class="s">${afd(ld)} 기준 · 당일 상승 ${up.toLocaleString()} / 하락 ${dn.toLocaleString()}</div></div><span class="ad-badge ad-${st[1]}">${st[0]}</span></div>`;
    };
    root.querySelector('.ad-cards').innerHTML = c('코스피', A.k[n], A.k[n - 1], A.ku[n], A.kd[n]) + c('코스닥', A.q[n], A.q[n - 1], A.qu[n], A.qd[n]);
  }
  function adDraw(el, A, v, color, ups, dns, rk) {
    const W = el.clientWidth, H = el.clientHeight; if (!W) return;
    const K = C(), dk = dark();
    const len = Math.min(v.length, ARG.find(r => r[0] === ARANGE[rk])[2]), s0 = v.length - len;
    const D = A.dates.slice(s0), V = v.slice(s0), U = ups.slice(s0), N = dns.slice(s0), n = V.length;
    let lo = Math.min(...V, 70), hi = Math.max(...V, 125); lo = Math.floor(lo / 10) * 10; hi = Math.ceil(hi / 10) * 10;
    const fs = W < 500 ? 9.5 : 11, L = 40, R = W < 500 ? 30 : 36, T = 10, B = 24, pw = W - L - R, ph = H - T - B;
    const X = i => L + i * pw / Math.max(1, n - 1), Y = x => T + ph * (1 - (x - lo) / (hi - lo));
    let g = ''; for (let t = lo; t <= hi; t += 10) g += `<line x1="${L}" x2="${W - R}" y1="${Y(t)}" y2="${Y(t)}" stroke="${K.grid}"/><text x="${L - 6}" y="${Y(t) + 3.5}" text-anchor="end" font-size="${fs}" fill="${K.ax}">${t}</text>`;
    const band = `<rect x="${L}" y="${Y(hi)}" width="${pw}" height="${Y(120) - Y(hi)}" fill="${dk ? '#3a2429' : '#fdecef'}" opacity=".6"/><rect x="${L}" y="${Y(75)}" width="${pw}" height="${Y(lo) - Y(75)}" fill="${dk ? '#1f2a40' : '#e6eefc'}" opacity=".6"/>`;
    const ref = [[120, '#d6455d'], [100, '#9aa1ab'], [75, '#3b6fd8']].map(([t, c]) => `<line x1="${L}" x2="${W - R}" y1="${Y(t)}" y2="${Y(t)}" stroke="${c}" stroke-width="1.3" stroke-dasharray="5 4"/><text x="${W - R + 5}" y="${Y(t) + 3.5}" text-anchor="start" font-size="${fs}" font-weight="700" fill="${c}">${t}</text>`).join('');
    let xl = '', pm = ''; const step = n > 300 ? 3 : n > 130 ? 2 : 1;
    D.forEach((d, i) => { const m = d.slice(0, 6); if (m !== pm) { pm = m; if ((+d.slice(4, 6) - 1) % step === 0) xl += `<text x="${X(i)}" y="${H - 6}" text-anchor="middle" font-size="${fs - .5}" fill="${K.ax2}">${d.slice(2, 4)}.${d.slice(4, 6)}</text>`; } });
    const p = V.map((x, i) => (i ? 'L' : 'M') + X(i).toFixed(1) + ' ' + Y(x).toFixed(1)).join('');
    el.innerHTML = `<svg viewBox="0 0 ${W} ${H}">${band}${g}${ref}${xl}<path d="${p}" fill="none" stroke="${color}" stroke-width="${W < 500 ? 1.7 : 2.2}" stroke-linejoin="round"/><line class="hx" y1="${T}" y2="${T + ph}" stroke="${K.tipLine}" stroke-dasharray="3 3" style="display:none"/><circle class="hd" r="4" fill="${color}" stroke="${K.dotStroke}" stroke-width="1.5" style="display:none"/></svg><div class="ad-ftip"></div>`;
    const sv = el.querySelector('svg'), tip = el.querySelector('.ad-ftip'), hx = sv.querySelector('.hx'), hd = sv.querySelector('.hd');
    const mv = e => {
      const r = sv.getBoundingClientRect(), cx = ((e.touches ? e.touches[0].clientX : e.clientX) - r.left) * (W / (r.width || W));
      let i = Math.round((cx - L) / pw * (n - 1)); i = Math.max(0, Math.min(n - 1, i)); const x = X(i);
      hx.setAttribute('x1', x); hx.setAttribute('x2', x); hx.style.display = ''; hd.setAttribute('cx', x); hd.setAttribute('cy', Y(V[i])); hd.style.display = '';
      tip.innerHTML = `<b>${afd(D[i])}</b><br>ADR ${V[i].toFixed(2)}<br>당일 상승 ${U[i]} · 하락 ${N[i]}`; tip.style.display = 'block';
      const tw = tip.offsetWidth; tip.style.left = (x + 12 + tw > W ? x - tw - 12 : x + 12) + 'px'; tip.style.top = '8px';
    };
    const out = () => { tip.style.display = 'none'; hx.style.display = 'none'; hd.style.display = 'none'; };
    sv.addEventListener('mousemove', mv); sv.addEventListener('touchmove', mv, { passive: true }); sv.addEventListener('mouseleave', out); sv.addEventListener('touchend', out);
  }
  const FLAG_KR = '<svg class="flag" viewBox="-36 -24 72 48" aria-label="태극기"><rect x="-36" y="-24" width="72" height="48" fill="#fff"/><g transform="rotate(33.69)"><circle r="12" fill="#0047a0"/><path d="M-12 0A12 12 0 0 1 12 0A6 6 0 0 0 0 0A6 6 0 0 1-12 0z" fill="#cd2e3a"/></g><g fill="#000"><g transform="rotate(213.69)"><rect x="16" y="-6" width="2" height="12"/><rect x="19" y="-6" width="2" height="12"/><rect x="22" y="-6" width="2" height="12"/></g><g transform="rotate(33.69)"><rect x="16" y="-6" width="2" height="5.4"/><rect x="16" y="0.6" width="2" height="5.4"/><rect x="19" y="-6" width="2" height="5.4"/><rect x="19" y="0.6" width="2" height="5.4"/><rect x="22" y="-6" width="2" height="5.4"/><rect x="22" y="0.6" width="2" height="5.4"/></g><g transform="rotate(-33.69)"><rect x="16" y="-6" width="2" height="5.4"/><rect x="16" y="0.6" width="2" height="5.4"/><rect x="19" y="-6" width="2" height="12"/><rect x="22" y="-6" width="2" height="5.4"/><rect x="22" y="0.6" width="2" height="5.4"/></g><g transform="rotate(146.31)"><rect x="16" y="-6" width="2" height="12"/><rect x="19" y="-6" width="2" height="5.4"/><rect x="19" y="0.6" width="2" height="5.4"/><rect x="22" y="-6" width="2" height="12"/></g></g></svg>';
  const FLAG_US = '<svg class="flag" viewBox="0 0 19 10" aria-label="미국 국기"><rect width="19" height="10" fill="#fff"/>' + [0, 1.538, 3.077, 4.615, 6.154, 7.692, 9.231].map(y => `<rect y="${y}" width="19" height="0.769" fill="#b22234"/>`).join('') + '<rect width="7.6" height="5.385" fill="#3c3b6e"/></svg>';
  const legLine = (c, t) => `<span><i style="background:${c};height:0;border-top:2px dashed ${c}"></i>${t}</span>`;
  const adPanel = (k, nm, col) => `<div class="ad-panel"><div class="ad-ph"><span></span><h3>${nm}</h3><div class="ad-rng" data-r="${k}">${ARG.map(r => `<button type="button" data-k="${r[0]}" class="${r[0] === ARANGE[k] ? 'on' : ''}">${r[1]}</button>`).join('')}</div></div><div class="ad-fc"></div><div class="ad-leg"><span><i style="background:${col}"></i>${nm} ADR (20일)</span>${legLine('#d6455d', '120 과열')}${legLine('#3b6fd8', '75 침체')}</div></div>`;
  view('adr', {
    fitW: 1062,
    html: `<div class="fgrow">
      <div class="fg fg-kr"><div class="fg-top"><div><h2>${FLAG_KR}<span class="usflag krflag">KR</span>한국 공포·탐욕 지수<span class="ksrc">나주다 자체산출</span></h2><p class="q">지금 국내 증시를 움직이는 심리는 공포일까, 탐욕일까?</p></div></div>
        <div class="fg-body"><div><div class="gauge g-kr"></div><div class="fg-upd u-kr"></div></div></div></div>
      <div class="fg fg-us"><div class="fg-top"><div><h2>${FLAG_US}<span class="usflag">US</span>미국 공포·탐욕 지수<span class="ksrc">CNN 기준</span></h2><p class="q">미국 증시를 움직이는 심리는 지금 공포일까, 탐욕일까?</p></div></div>
        <div class="fg-body"><div><div class="gauge g-us"></div><div class="fg-upd u-us"></div></div></div></div>
    </div>
    <div class="ad-cards"></div>
    <div class="ad-info"><div>
      <h3>ADR(등락비율)</h3>
      <p>ADR(Advance Decline Ratio)은 최근 20거래일간 상승 종목 수 합계를 하락 종목 수 합계로 나눈 백분율 지표입니다. 지수 등락만으로 파악하기 어려운 시장 전반의 매수·매도 강도를 가늠하는 데 활용됩니다.</p>
      <p>100%는 상승 종목 수와 하락 종목 수가 균형을 이룬 상태를 의미하며, 일반적으로 120% 이상은 과열권, 75% 이하는 침체(바닥)권으로 해석합니다.</p>
      <div class="ad-zones"><span class="ad-b-hot">120 이상 · 과열 구간</span><span class="ad-b-mid">75~120 · 중립</span><span class="ad-b-cold">75 이하 · 침체(바닥권) 구간</span></div>
    </div><div class="ad-fx">ADR = (최근 20일 상승 종목 수 합계 ÷ 최근 20일 하락 종목 수 합계) × 100</div></div>
    ${adPanel('k', '코스피', '#4472c4')}${adPanel('q', '코스닥', '#ed7d31')}`,
    init(root, DATA) {
      root.querySelectorAll('.ad-rng').forEach(box => box.onclick = e => {
        const b = e.target.closest('button'); if (!b) return; const rk = box.dataset.r;
        ARANGE[rk] = b.dataset.k; box.querySelectorAll('button').forEach(x => x.classList.toggle('on', x.dataset.k === ARANGE[rk]));
        const fc = root.querySelectorAll('.ad-fc'), A = DATA.ADR;
        rk === 'k' ? adDraw(fc[0], A, A.k, '#4472c4', A.ku, A.kd, 'k') : adDraw(fc[1], A, A.q, '#ed7d31', A.qu, A.qd, 'q');
      });
    },
    draw(root, DATA) {
      const A = DATA.ADR, FG = DATA.FG, CNN = DATA.CNN, fc = root.querySelectorAll('.ad-fc');
      if (FG) { const n = FG.dates.length - 1; root.querySelector('.g-kr').innerHTML = gauge(FG.score[n], 'k'); root.querySelector('.u-kr').textContent = `${afd(FG.dates[n])} 장 마감 기준`; }
      if (CNN) { root.querySelector('.g-us').innerHTML = gauge(CNN.now, 'u'); root.querySelector('.u-us').textContent = 'CNN 기준 · ' + CNN.upd; }
      adCards(root, A);
      adDraw(fc[0], A, A.k, '#4472c4', A.ku, A.kd, 'k');
      adDraw(fc[1], A, A.q, '#ed7d31', A.qu, A.qd, 'q');
    },
  });

  // ─────────── 밸류에이션 ───────────
  const VLM = { per: { nm: 'PER', u: '배', d: 1 }, pbr: { nm: 'PBR', u: '배', d: 2 }, cap: { nm: '시가총액', u: '조', d: 0 } }, VLK = { k: '코스피', q: '코스닥' };
  const VLR = [['3y', '3년', 36], ['5y', '5년', 60], ['10y', '10년', 120], ['all', '전체', 1e9]];
  const vlSt = {}, vlIx = {};
  const vlF = (v, d) => v.toLocaleString('ko-KR', { minimumFractionDigits: d, maximumFractionDigits: d });
  const vlStats = a => { const m = a.reduce((s, x) => s + x, 0) / a.length; const sd = Math.sqrt(a.reduce((s, x) => s + (x - m) ** 2, 0) / a.length); return { m, sd, lo: Math.min(...a), hi: Math.max(...a) }; };
  const vlLast = (s, n) => s.slice(Math.max(0, s.length - n));
  function vlCard(V, mk, fld) {
    const s = V[mk][fld], M = VLM[fld], last = s[s.length - 1], v = last[1];
    const s10 = vlStats(vlLast(s, 120).map(x => x[1])), s5 = vlStats(vlLast(s, 60).map(x => x[1])), s20 = vlStats(vlLast(s, 240).map(x => x[1]));
    let badge;
    if (fld !== 'cap') { const z = (v - s10.m) / s10.sd; const [c, tx] = z < -1 ? ['vl-lo', '저평가 구간'] : z > 1 ? ['vl-hi', '고평가 구간'] : ['vl-mid', '평균 구간']; badge = `<span class="vl-badge ${c}">10년 평균 대비 ${v >= s10.m ? '+' : ''}${((v / s10.m - 1) * 100).toFixed(0)}% · ${tx}</span>`; }
    else badge = `<span class="vl-badge vl-mid">5년 최고치 대비 ${((v / s5.hi - 1) * 100).toFixed(0)}%</span>`;
    const [y, m] = last[0].split('-');
    const chips = fld !== 'cap' ? [['5년 평균', s5.m], ['10년 평균', s10.m], ['20년 평균', s20.m], ['10년 최저', s10.lo], ['10년 최고', s10.hi]] : [['5년 최저', s5.lo], ['5년 최고', s5.hi], ['10년 최저', s10.lo], ['10년 최고', s10.hi]];
    return `<div class="vl-card ${mk}"><div class="vl-top"><div><div class="vl-ttl">${VLK[mk]} ${M.nm}</div><div class="vl-val">${vlF(v, M.d)}<small>${M.u}</small></div><div class="vl-asof">${y}년 ${+m}월말 기준</div></div>${badge}</div>
      <div class="vl-chips">${chips.map(c => `<span class="vl-chip">${c[0]}<b>${vlF(c[1], M.d)}${M.u}</b></span>`).join('')}</div>
      <div class="vl-rng" data-id="${mk}${fld}"><span style="flex:1"></span><button type="button" class="ix" data-ix="1">${VLK[mk]} 지수</button>${VLR.map(r => `<button type="button" data-r="${r[0]}" class="${r[0] === '10y' ? 'on' : ''}">${r[1]}</button>`).join('')}</div>
      <svg class="vl-svg" data-id="${mk}${fld}"></svg></div>`;
  }
  function vlDraw(root, V, mk, fld) {
    const IDX = V.idx, id = mk + fld, el = root.querySelector(`.vl-svg[data-id="${id}"]`); if (!el) return;
    const r = VLR.find(x => x[0] === (vlSt[id] || '10y')), s = vlLast(V[mk][fld], r[2]), M = VLM[fld];
    const W = el.clientWidth || 500, H = 210, x0 = 4, x1 = W - 46, y0 = 8, y1 = H - 22, vs = s.map(p => p[1]), S = vlStats(vs);
    let lo = S.lo, hi = S.hi; if (fld !== 'cap') { lo = Math.min(lo, S.m - S.sd); hi = Math.max(hi, S.m + S.sd); } const pad = (hi - lo) * .08; lo -= pad; hi += pad;
    const X = i => x0 + i / (s.length - 1) * (x1 - x0), Y = v => y1 - (v - lo) / (hi - lo) * (y1 - y0), col = mk === 'k' ? '#3b6fd8' : '#ea7a2a';
    let g = '';
    for (let i = 0; i <= 4; i++) { const v = lo + (hi - lo) * i / 4, y = Y(v); g += `<line class="vg-grid" x1="${x0}" x2="${x1}" y1="${y}" y2="${y}"/><text class="vg-ax" x="${x1 + 6}" y="${y + 4}" font-size="10.5">${vlF(v, M.d)}</text>`; }
    if (fld !== 'cap') g += `<rect x="${x0}" width="${x1 - x0}" y="${Y(S.m + S.sd)}" height="${Y(S.m - S.sd) - Y(S.m + S.sd)}" fill="${col}" opacity=".07"/><line class="vg-avg" x1="${x0}" x2="${x1}" y1="${Y(S.m)}" y2="${Y(S.m)}" stroke-dasharray="4 4"/><text class="vg-avgt" x="${x0 + 4}" y="${Y(S.m) - 5}" font-size="10.5">평균 ${vlF(S.m, M.d)}</text>`;
    const step = Math.max(1, Math.round(s.length / 6)); for (let i = 0; i < s.length; i += step) g += `<text class="vg-ax" x="${X(i)}" y="${H - 4}" font-size="10.5" text-anchor="middle">${s[i][0].slice(2).replace('-', '.')}</text>`;
    const d = s.map((p, i) => (i ? 'L' : 'M') + X(i).toFixed(1) + ' ' + Y(p[1]).toFixed(1)).join(' ');
    g += `<path d="${d} L${X(s.length - 1)} ${y1} L${x0} ${y1}Z" fill="${col}" opacity=".08"/><path d="${d}" fill="none" stroke="${col}" stroke-width="1.8" stroke-linejoin="round"/>`;
    let IY = null;
    if (vlIx[id]) {
      const iv = s.map(p => IDX[mk][p[0]]).filter(v => v != null);
      if (iv.length) {
        let a = Math.min(...iv), b = Math.max(...iv); const pp = (b - a) * .08; a -= pp; b += pp; IY = v => y1 - (v - a) / (b - a) * (y1 - y0);
        let dd = '', pen = false; s.forEach((p, i) => { const v = IDX[mk][p[0]]; if (v == null) { pen = false; return; } dd += (pen ? 'L' : 'M') + X(i).toFixed(1) + ' ' + IY(v).toFixed(1) + ' '; pen = true; });
        g += `<path class="vg-ix" d="${dd}" fill="none" stroke-width="1.5" opacity=".75"/>`;
        for (let i = 0; i <= 4; i++) { const v = a + (b - a) * i / 4; g += `<text class="vg-ixt" x="${x0 + 2}" y="${IY(v) - 3}" font-size="10">${vlF(v, 0)}</text>`; }
      }
    }
    g += `<circle cx="${X(s.length - 1)}" cy="${Y(vs[vs.length - 1])}" r="3.5" fill="${col}"/>`;
    el.innerHTML = g + '<g class="hov"></g>'; el.setAttribute('viewBox', `0 0 ${W} ${H}`);
    el._h = { s, X, Y, x0, x1, y0, y1, W, col, M, mk, IY, IDX };
  }
  function vlHover(el, cx) {
    const h = el._h; if (!h) return; const g = el.querySelector('.hov'); if (cx == null) { g.innerHTML = ''; return; }
    const r = el.getBoundingClientRect(), x = (cx - r.left) * h.W / r.width;
    let i = Math.round((x - h.x0) / (h.x1 - h.x0) * (h.s.length - 1)); i = Math.max(0, Math.min(h.s.length - 1, i));
    const p = h.s[i], px = h.X(i), py = h.Y(p[1]), [yy, mm] = p[0].split('-'), iv = h.IY ? h.IDX[h.mk][p[0]] : null;
    const txt = `${yy}년 ${+mm}월  ${vlF(p[1], h.M.d)}${h.M.u}` + (iv != null ? `  ·  ${VLK[h.mk]} ${vlF(iv, 2)}` : ''), tw = txt.length * 6.6 + 16, tx = Math.min(Math.max(px - tw / 2, h.x0), h.x1 - tw);
    g.innerHTML = `<line class="vg-hl" x1="${px}" x2="${px}" y1="${h.y0}" y2="${h.y1}" stroke-dasharray="3 3"/><circle class="vg-dot" cx="${px}" cy="${py}" r="5" stroke="${h.col}" stroke-width="2"/>` + (iv != null ? `<circle class="vg-dot" cx="${px}" cy="${h.IY(iv)}" r="4" stroke="#6b7280" stroke-width="2"/>` : '') + `<rect class="vl-tipbg" x="${tx}" y="${h.y0 - 6}" width="${tw}" height="22" rx="6"/><text class="vl-tiptx" x="${tx + tw / 2}" y="${h.y0 + 9}" font-size="12" font-weight="700" text-anchor="middle">${txt}</text>`;
  }
  const hoverable = (els, fn) => els.forEach(el => {
    el.addEventListener('mousemove', e => fn(el, e.clientX)); el.addEventListener('mouseleave', () => fn(el, null));
    el.addEventListener('touchmove', e => fn(el, e.touches[0].clientX), { passive: true }); el.addEventListener('touchend', () => fn(el, null));
  });
  view('val', {
    fitW: 1062,
    html: `<div class="vl-intro"><b>밸류에이션 (PER · PBR · 시가총액)</b> — 코스피·코스닥 전체가 지금 이익·자산 대비 비싼지 싼지 과거와 비교합니다.
      점선은 선택 기간 평균, 연한 띠는 평균 ±1 표준편차 범위. 띠 아래면 <b class="lo">저평가 구간</b>, 위면 <b class="hi">고평가 구간</b>.</div>
      <div class="vl-rows"></div>
      <div class="vl-note">* 지수 버튼을 누르면 회색 선으로 코스피·코스닥 지수가 함께 표시됩니다(왼쪽 숫자가 지수). 다시 누르면 사라집니다.<br>* 월말 기준 · 시가총액 단위 조원 · PER = 시가총액 ÷ 순이익, PBR = 시가총액 ÷ 순자산</div>`,
    init(root, DATA) {
      const V = DATA.VAL, box = root.querySelector('.vl-rows');
      box.innerHTML = ['per', 'pbr', 'cap'].map(fl => `<div class="vl-row">${vlCard(V, 'k', fl)}${vlCard(V, 'q', fl)}</div>`).join('');
      hoverable(box.querySelectorAll('.vl-svg'), vlHover);
      box.querySelectorAll('.vl-rng').forEach(b => b.onclick = e => {
        const id = b.dataset.id, t = e.target.closest('button'); if (!t) return;
        if (t.dataset.ix) { vlIx[id] = !vlIx[id]; t.classList.toggle('on', vlIx[id]); vlDraw(root, V, id[0], id.slice(1)); return; }
        vlSt[id] = t.dataset.r; b.querySelectorAll('button[data-r]').forEach(x => x.classList.toggle('on', x.dataset.r === t.dataset.r)); vlDraw(root, V, id[0], id.slice(1));
      });
    },
    draw(root, DATA) { ['k', 'q'].forEach(mk => ['per', 'pbr', 'cap'].forEach(fl => vlDraw(root, DATA.VAL, mk, fl))); },
  });

  // ─────────── 수출입 데이터 ───────────
  let exR = 'all';
  const exFmt = v => v >= 100 ? Math.round(v).toLocaleString('en-US') : (Math.round(v * 10) / 10).toLocaleString('en-US');
  function exKrw(v, fx) { const e = Math.round(v * fx / 100), jo = Math.floor(e / 10000), ek = e % 10000; return jo ? (ek ? jo.toLocaleString('en-US') + '조 ' + ek.toLocaleString('en-US') + '억원' : jo.toLocaleString('en-US') + '조원') : ek.toLocaleString('en-US') + '억원'; }
  function exNice(m) { const r = m / 5, p = Math.pow(10, Math.floor(Math.log10(r))); for (const k of [1, 2, 2.5, 5, 10]) if (k * p >= r) return k * p; return 10 * p; }
  function exDraw(E, el, it) {
    const n = exR === 'all' ? E.months.length : +exR, ms = E.months.slice(-n), vs = it.v.slice(-n);
    const W = el.clientWidth || 560, H = 200, L = 44, R = 16, T = 8, B = 22, mx = Math.max(...vs) * 1.08, st = exNice(mx), top = Math.ceil(mx / st) * st, bw = (W - L - R) / vs.length;
    let s = '';
    for (let y = 0; y <= top + 1e-9; y += st) { const yy = T + (H - T - B) * (1 - y / top); s += `<line x1="${L}" x2="${W - R}" y1="${yy}" y2="${yy}" stroke="currentColor" stroke-opacity=".09"/><text x="${L - 6}" y="${yy + 4}" text-anchor="end" font-size="10.5" fill="#8b95a1">${exFmt(y)}</text>`; }
    vs.forEach((v, i) => { const h = (H - T - B) * v / top, x = L + i * bw; s += `<rect x="${(x + bw * .12).toFixed(1)}" y="${(H - B - h).toFixed(1)}" width="${Math.max(bw * .76, .8).toFixed(1)}" height="${h.toFixed(1)}" fill="${i === vs.length - 1 ? '#e5352b' : dark() ? '#5d6470' : '#9aa1ab'}"/>`; });
    const step = (n > 60 ? 12 : n > 24 ? 6 : 3) * (W < 520 ? 2 : 1);
    ms.forEach((m, i) => { if ((ms.length - 1 - i) % step === 0) s += `<text x="${L + i * bw + bw / 2}" y="${H - 6}" text-anchor="${i === ms.length - 1 ? 'end' : 'middle'}" dx="${i === ms.length - 1 ? bw / 2 + 12 : 0}" font-size="10.5" fill="#8b95a1">'${m.slice(2, 4)}/${m.slice(4)}</text>`; });
    el.setAttribute('viewBox', `0 0 ${W} ${H}`); el.innerHTML = s; el._d = { ms, vs, L, bw, top, H, T, B };
  }
  function exHover(el, cx) {
    const tip = el.parentElement.querySelector('.ex-tip'), d = el._d; if (cx == null || !d) { tip.style.display = 'none'; return; }
    const r = el.getBoundingClientRect(), x = (cx - r.left) * (el.viewBox.baseVal.width / r.width), i = Math.floor((x - d.L) / d.bw);
    if (i < 0 || i >= d.vs.length) { tip.style.display = 'none'; return; }
    const m = d.ms[i]; tip.textContent = `${m.slice(0, 4)}.${m.slice(4)}  ${exFmt(d.vs[i])}`;
    tip.style.left = ((d.L + (i + .5) * d.bw) * r.width / el.viewBox.baseVal.width) + 'px';
    tip.style.top = ((d.H - d.B - (d.H - d.T - d.B) * d.vs[i] / d.top) * r.height / d.H) + 'px'; tip.style.display = 'block';
  }
  view('exp', {
    data: () => Najuda.loadExp(),
    html: `<div class="ex-intro"><b>수출입 데이터</b> — 관세청 수출입무역통계의 품목별 월간 수출액입니다. 빨간 막대가 가장 최근 달이고, 막대에 마우스를 올리거나 손가락을 대면 그 달의 수출액이 보입니다.
      <div class="ex-rng"><button type="button" data-r="all" class="on">전체</button><button type="button" data-r="36">3년</button><button type="button" data-r="12">1년</button></div></div>
      <div class="ex-grid"></div>
      <div class="ex-note">* 단위 백만 달러(US$mm), 수출 신고금액 기준 · 출처: <a href="https://tradedata.go.kr/" target="_blank" rel="noopener noreferrer">관세청 수출입무역통계 ↗</a> · 매월 15일경 전월 확정치로 갱신<br>* 전년비는 가장 최근 달과 1년 전 같은 달을 비교한 값입니다.<span class="ex-fx"></span></div>`,
    init(root, E) {
      const lm = E.months.at(-1), g = root.querySelector('.ex-grid');
      g.innerHTML = E.items.map(it => {
        const v = it.v.at(-1), p = it.v.at(-13), y = p ? (v / p - 1) * 100 : null;
        return `<div class="ex-card"><div class="ex-top"><div><div class="ex-ttl">${esc(it.n)}</div><div class="ex-hs">HS ${esc(it.hs)}</div></div><div class="ex-now"><div class="ex-val">${E.fx ? `<span class="ex-krw">${exKrw(v, E.fx)}</span>` : ''}${exFmt(v)}<small>백만$</small></div>${y == null ? '' : `<div class="ex-yoy ${y >= 0 ? 'up' : 'dn'}">${+lm.slice(4)}월 · 전년비 ${y >= 0 ? '+' : ''}${y.toFixed(1)}%</div>`}</div></div><div class="ex-wrap"><svg class="ex-svg" data-k="${esc(it.k)}"></svg><div class="ex-tip"></div></div></div>`;
      }).join('');
      hoverable(g.querySelectorAll('.ex-svg'), exHover);
      if (E.fx) root.querySelector('.ex-fx').innerHTML = `<br>* 원화 금액은 ${+E.fxm.slice(5)}월 평균 원/달러 환율(${Math.round(E.fx).toLocaleString('en-US')}원)로 환산한 값입니다.`;
      if (E._src === 'snapshot') root.querySelector('.ex-fx').insertAdjacentHTML('beforeend', '<br>* 원본에 접속하지 못해 저장해 둔 데이터를 보여 주고 있습니다.');
      root.querySelector('.ex-rng').onclick = e => {
        const r = e.target.dataset.r; if (!r) return; exR = r;
        root.querySelectorAll('.ex-rng button').forEach(b => b.classList.toggle('on', b.dataset.r === r));
        root.querySelectorAll('.ex-svg').forEach(el => exDraw(E, el, E.items.find(x => x.k === el.dataset.k)));
      };
    },
    draw(root, E) { root.querySelectorAll('.ex-svg').forEach(el => exDraw(E, el, E.items.find(x => x.k === el.dataset.k))); },
  });
})();
