/* 야간·주간 구간 차트 (캔버스, 외부 라이브러리 없음)
 *
 *   const c = SessionChart(host, { name, sub });
 *   c.set({ start, end, points: [[t, 값], ...], base, baseLabel, live, marks: [{ t, label, color, right }] });
 *   c.head({ val, base, wkRef, tag, live });     // 위쪽 숫자 줄
 *   c.overlay('문구' | null);
 *
 * 가로축은 구간 전체(start~end)로 고정. 기준값 위는 빨강, 아래는 파랑.
 */
function SessionChart(host, { name, sub = '' }) {
  host.innerHTML = `<div class="sc card">
    <div class="sc-head"><div>
      <div class="sc-name">${name} <span>${sub}</span></div>
      <div class="sc-px"><b>--</b><span class="sc-chg"></span><span class="sc-wk"></span></div>
    </div><span class="sc-tag">연결 중</span></div>
    <div class="sc-box"><canvas></canvas><div class="sc-ov" hidden></div></div></div>`;
  const $ = s => host.querySelector(s);
  const box = $('.sc-box'), cv = $('canvas'), ctx = cv.getContext('2d');
  const FONT = 'Pretendard, "Malgun Gothic", sans-serif';
  let S = null, hoverX = null, raf = 0;

  const css = k => getComputedStyle(document.documentElement).getPropertyValue(k).trim();
  const rgba = (hex, a) => { const n = parseInt(hex.slice(1), 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`; };
  const f2 = v => v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const tone = v => v > 0 ? 'up' : v < 0 ? 'down' : '';
  function niceStep(range, target) {
    const raw = range / target, mag = Math.pow(10, Math.floor(Math.log10(raw))), n = raw / mag;
    return (n < 1.5 ? 1 : n < 3 ? 2 : n < 7 ? 5 : 10) * mag;
  }
  const dow = t => '일월화수목금토'[Util.kd(t).getUTCDay()] + ' ';
  function pill(x, y, w, h) { ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x, y, w, h, 6) : ctx.rect(x, y, w, h); ctx.fill(); }

  function draw() {
    const dpr = window.devicePixelRatio || 1, W = box.clientWidth, H = box.clientHeight;
    if (!W || !H) return;
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    if (!S) return;
    const C = { sub: css('--muted'), grid: css('--line'), up: css('--up'), down: css('--down'), bg: css('--card') };
    const narrow = W < 600;
    const x0 = 16, x1 = W - (narrow ? 66 : 74), y0 = 44, y1 = H - 30, span = S.end - S.start;
    const X = t => x0 + (t - S.start) / span * (x1 - x0);

    // 같은 0.5px 칸에 떨어지는 점은 마지막 것만 남긴다
    const pts = [];
    for (const [t, p] of S.points) {
      const x = X(t), cell = Math.floor(x * 2);
      if (pts.length && pts[pts.length - 1][2] === cell) pts[pts.length - 1] = [x, p, cell]; else pts.push([x, p, cell]);
    }
    const base = S.base ?? (pts.length ? pts[0][1] : null);
    let lo = Infinity, hi = -Infinity;
    for (const [, p] of pts) { if (p < lo) lo = p; if (p > hi) hi = p; }
    if (base != null) { lo = Math.min(lo, base); hi = Math.max(hi, base); }
    if (!isFinite(lo)) return;
    if (hi - lo < 4) { const m = (hi + lo) / 2; lo = m - 2; hi = m + 2; }
    const pv = (hi - lo) * 0.08; lo -= pv; hi += pv;
    const Y = p => y1 - (p - lo) / (hi - lo) * (y1 - y0);

    // 가로 격자 + 오른쪽 가격축
    ctx.font = `11px ${FONT}`; ctx.textBaseline = 'middle'; ctx.textAlign = 'left'; ctx.lineWidth = 1;
    const step = niceStep(hi - lo, narrow ? 4 : 5), dec = step < 1 ? 2 : 1;
    for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) {
      const y = Math.round(Y(v)) + .5;
      ctx.strokeStyle = C.grid; ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(x1, y); ctx.stroke();
      ctx.fillStyle = C.sub; ctx.fillText(v.toFixed(dec), x1 + 8, y);
    }
    // 시간축: 기본 2시간(좁으면 4시간) 간격. 주말처럼 긴 구간은 한국 시각 기준 6시간 간격에 요일을 붙인다
    ctx.textAlign = 'center'; ctx.textBaseline = 'top';
    const ax = S.axis;
    if (ax && ax.stepH) {
      const st = (narrow ? ax.narrowH || ax.stepH * 2 : ax.stepH) * Util.H, K9 = 9 * Util.H;
      for (let t = Math.ceil((S.start + K9) / st) * st - K9; t <= S.end; t += st)
        { ctx.fillStyle = C.sub; ctx.fillText(dow(t) + Util.hm(t), Math.min(Math.max(X(t), x0 + 26), x1 - 26), y1 + 10); }
    } else {
      for (let t = S.start, i = 0; t <= S.end; t += Util.H, i++) {
        if (i % (narrow ? 4 : 2)) continue;
        ctx.fillStyle = C.sub; ctx.fillText(Util.hm(t), Math.min(Math.max(X(t), x0 + 16), x1 - 16), y1 + 10);
      }
    }
    // 세로 표식선
    for (const m of S.marks || []) {
      if (!(m.t > S.start && m.t < S.end)) continue;
      const x = Math.round(X(m.t)) + .5;
      ctx.save(); ctx.strokeStyle = rgba(m.color, .8); ctx.lineWidth = 1.5; ctx.setLineDash([5, 3]);
      ctx.beginPath(); ctx.moveTo(x, y0 - 4); ctx.lineTo(x, y1); ctx.stroke(); ctx.setLineDash([]);
      ctx.font = `700 11.5px ${FONT}`;
      const tw = ctx.measureText(m.label).width + 14, th = 20;
      const bx = m.right ? Math.min(x + 6, W - tw - 4) : Math.max(x0, x - tw - 6), by = y0 - th - 6 + (m.row || 0) * (th + 4);
      if (m.row) { ctx.fillStyle = C.bg; pill(bx, by, tw, th); }     // 그래프 위에 겹치는 줄은 바탕을 먼저 칠한다
      ctx.fillStyle = rgba(m.color, .2); pill(bx, by, tw, th);
      ctx.fillStyle = m.color; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(m.label, bx + tw / 2, by + th / 2 + .5);
      ctx.restore();
    }
    // 기준값 점선
    const yb = base != null ? Math.round(Y(base)) + .5 : null;
    if (yb != null) {
      ctx.setLineDash([4, 4]); ctx.strokeStyle = C.sub; ctx.globalAlpha = .6;
      ctx.beginPath(); ctx.moveTo(x0, yb); ctx.lineTo(x1, yb); ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1;
    }
    if (!pts.length) return;

    // 보기 좋게 살짝 다듬되(±2px), 마지막 점은 정확히 그대로
    const xs = pts.map(p => p[0]), raw = pts.map(p => Y(p[1]));
    const ys = raw.map((_, i) => {
      if (i === raw.length - 1) return raw[i];
      let sw = 0, sv = 0;
      for (let j = Math.max(0, i - 4); j <= Math.min(raw.length - 1, i + 4); j++) {
        const d = xs[j] - xs[i], w = Math.exp(-d * d / 9.7); sw += w; sv += w * raw[j];
      }
      return sv / sw;
    });
    const path = () => {
      ctx.moveTo(xs[0], ys[0]);
      for (let i = 1; i < xs.length - 1; i++) ctx.quadraticCurveTo(xs[i], ys[i], (xs[i] + xs[i + 1]) / 2, (ys[i] + ys[i + 1]) / 2);
      ctx.lineTo(xs[xs.length - 1], ys[ys.length - 1]);
    };
    const yEdge = yb ?? y1;
    for (const [color, top, bot] of [[C.up, 0, yEdge], [C.down, yEdge, H]]) {
      ctx.save(); ctx.beginPath(); ctx.rect(0, top, W, bot - top); ctx.clip();
      const gr = ctx.createLinearGradient(0, color === C.up ? y0 : y1, 0, yEdge);
      gr.addColorStop(0, rgba(color, .18)); gr.addColorStop(1, rgba(color, .02));
      ctx.beginPath(); path(); ctx.lineTo(xs[xs.length - 1], yEdge); ctx.lineTo(xs[0], yEdge); ctx.closePath();
      ctx.fillStyle = gr; ctx.fill();
      ctx.beginPath(); path(); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
      ctx.strokeStyle = color; ctx.lineWidth = 2.2; ctx.stroke();
      ctx.restore();
    }
    // 기준값 라벨: 선과 겹치지 않는 쪽에
    if (yb != null) {
      ctx.font = `11px ${FONT}`; ctx.textAlign = 'right'; ctx.fillStyle = C.sub;
      const near = ys.filter((_, i) => xs[i] > x1 - 150);
      const above = !near.length || Math.min(...near) > yb - 16;
      ctx.textBaseline = above ? 'bottom' : 'top';
      ctx.fillText((S.baseLabel || '기준') + ' ' + f2(base), x1 - 4, above ? yb - 4 : yb + 4);
    }
    // 현재가 점 + 오른쪽 라벨
    const lx = xs[xs.length - 1], ly = raw[raw.length - 1], lp = pts[pts.length - 1][1];
    const lc = base == null || lp >= base ? C.up : C.down;
    ctx.fillStyle = rgba(lc, .25); ctx.beginPath(); ctx.arc(lx, ly, S.live ? 8 : 6, 0, 7); ctx.fill();
    ctx.fillStyle = lc; ctx.beginPath(); ctx.arc(lx, ly, 4, 0, 7); ctx.fill();
    ctx.font = `bold 11px ${FONT}`;
    const lab = lp.toFixed(2), tw = ctx.measureText(lab).width + 12;
    pill(x1 + 3, ly - 10, tw, 20);
    ctx.fillStyle = '#fff'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillText(lab, x1 + 9, ly);

    // 마우스·손가락을 올리면 시각과 값
    if (hoverX != null && hoverX >= Math.max(x0, xs[0]) && hoverX <= x1) {
      let k = 0; for (let i = 0; i < xs.length; i++) { if (xs[i] <= hoverX) k = i; else break; }
      const hx = xs[k], hy = ys[k], hp = pts[k][1];
      ctx.strokeStyle = C.sub; ctx.setLineDash([3, 3]);
      ctx.beginPath(); ctx.moveTo(Math.round(hx) + .5, y0); ctx.lineTo(Math.round(hx) + .5, y1); ctx.stroke(); ctx.setLineDash([]);
      const hc = base == null || hp >= base ? C.up : C.down;
      ctx.fillStyle = C.bg; ctx.beginPath(); ctx.arc(hx, hy, 5, 0, 7); ctx.fill();
      ctx.strokeStyle = hc; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(hx, hy, 5, 0, 7); ctx.stroke(); ctx.lineWidth = 1;
      const ht = S.start + (hx - x0) / (x1 - x0) * span, tip = `${S.axis && S.axis.dow ? dow(ht) : ''}${Util.hm(ht)}  ${f2(hp)}`;
      ctx.font = `bold 12px ${FONT}`;
      const w = ctx.measureText(tip).width + 16, tx = Math.min(Math.max(hx - w / 2, x0), x1 - w), ty = y0 - 26;
      ctx.fillStyle = 'rgba(25,31,40,.92)'; pill(tx, ty, w, 22);
      ctx.fillStyle = '#fff'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillText(tip, tx + 8, ty + 11);
    }
  }
  const redraw = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(draw); };

  try { new ResizeObserver(redraw).observe(box); } catch (e) { window.addEventListener('resize', redraw); }
  const move = e => { const r = box.getBoundingClientRect(); hoverX = ((e.touches ? e.touches[0] : e).clientX - r.left) * (box.clientWidth / r.width || 1); redraw(); };   // 패널이 축소돼 있어도 맞게
  const leave = () => { hoverX = null; redraw(); };
  box.addEventListener('mousemove', move); box.addEventListener('mouseleave', leave);
  box.addEventListener('touchmove', move, { passive: true }); box.addEventListener('touchend', leave);

  return {
    redraw,
    set(s) { S = s; redraw(); },
    overlay(text) { const o = $('.sc-ov'); o.hidden = !text; o.textContent = text || ''; },
    head({ val, base, wkRef, tag, live }) {
      if (tag) { const t = $('.sc-tag'); t.textContent = tag; t.classList.toggle('live', !!live); }
      if (val == null) return;
      $('.sc-px b').textContent = f2(val);
      if (base) {
        const c = val - base, sg = c > 0 ? '+' : '', el = $('.sc-chg');
        el.className = 'sc-chg ' + tone(c);
        el.textContent = `${sg}${f2(c)} (${sg}${(c / base * 100).toFixed(2)}%)`;
      }
      const wk = $('.sc-wk');
      if (wkRef) { const r = (val / wkRef - 1) * 100; wk.innerHTML = `장마감 대비 <b class="${tone(r)}">${r > 0 ? '+' : ''}${r.toFixed(2)}%</b>`; }
      else wk.textContent = '';
    },
  };
}
