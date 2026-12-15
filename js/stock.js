/* 종목 차트 창: 어느 탭에서든 종목을 누르면 그 종목의 주가 그래프를 띄운다.
 *   Stock.open({ code: '005930' })  또는  Stock.open({ q: '삼성전자' })  (이름만 알면 서버 함수가 코드를 찾는다)
 *   HTML 에 data-stock="005930" 또는 data-stock-q="삼성전자" 를 붙이면 눌렀을 때 자동으로 열린다.
 * 자료: api/chart (네이버 증권 일봉 3년치 + 종목 요약). 서버 함수가 없는 곳에서는 네이버 증권 화면을 새 창으로 연다.
 */
const Stock = (() => {
  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const RANGES = [['1개월', 22], ['3개월', 66], ['6개월', 130], ['1년', 250], ['3년', 9999]];
  const INFO = ['시총', 'PER', 'PBR', '배당수익률', '52주 최고', '52주 최저', '거래량', '외인소진율'];
  const won = v => Math.round(v).toLocaleString('ko-KR');
  let dlg = null, D = null, range = 66, hover = null, off = false, last = null;

  function ensure() {
    if (dlg) return;
    dlg = document.createElement('div');
    dlg.className = 'stk'; dlg.hidden = true;
    dlg.innerHTML = `<div class="stk-box card" role="dialog" aria-modal="true" aria-label="종목 차트">
      <header class="stk-h"><div><h2 id="stkName">—</h2><small id="stkSub"></small></div>
        <div class="stk-px"><b id="stkPx"></b><span id="stkChg"></span></div>
        <button type="button" class="stk-x" aria-label="닫기">✕</button></header>
      <div class="stk-ctl"><div class="stk-seg" id="stkSeg">${RANGES.map(([n, d]) => `<button type="button" data-d="${d}">${n}</button>`).join('')}</div><span id="stkPer"></span></div>
      <div class="stk-cv"><canvas></canvas><div class="stk-msg" id="stkMsg"></div></div>
      <dl class="stk-info" id="stkInfo"></dl>
      <footer class="stk-f"><span>일봉 종가 · 회색 막대는 거래량 · 네이버 증권 자료</span><a id="stkLink" target="_blank" rel="noopener">네이버 증권에서 자세히 ›</a></footer></div>`;
    document.body.appendChild(dlg);
    dlg.addEventListener('click', e => {
      if (e.target === dlg || e.target.closest('.stk-x')) return close();
      const b = e.target.closest('#stkSeg button'); if (b) { range = +b.dataset.d; hover = null; draw(); }
    });
    const cv = dlg.querySelector('canvas');
    const move = x => { hover = x; draw(); };
    cv.addEventListener('mousemove', e => move(e.offsetX));
    cv.addEventListener('mouseleave', () => move(null));
    cv.addEventListener('touchstart', e => move(e.touches[0].clientX - cv.getBoundingClientRect().left), { passive: true });
    cv.addEventListener('touchmove', e => move(e.touches[0].clientX - cv.getBoundingClientRect().left), { passive: true });
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && !dlg.hidden) close(); });
    window.addEventListener('resize', () => { if (!dlg.hidden) draw(); });
  }
  function close() { dlg.hidden = true; document.body.classList.remove('stk-open'); if (last && last.focus) last.focus(); }
  const $ = s => dlg.querySelector(s);

  function head() {
    $('#stkName').textContent = D.name || D.code;
    $('#stkSub').textContent = `${D.code}${D.market ? ' · ' + D.market : ''}${D.open ? ' · 거래 중' : ''}`;
    const p = D.p ?? D.rows[D.rows.length - 1][4];
    $('#stkPx').textContent = won(p) + '원';
    const ce = $('#stkChg');
    if (D.chg != null && D.r != null) {
      ce.className = D.chg > 0 ? 'up' : D.chg < 0 ? 'down' : '';
      ce.textContent = `${D.chg > 0 ? '▲' : D.chg < 0 ? '▼' : ''} ${won(Math.abs(D.chg))}원 (${D.r > 0 ? '+' : ''}${D.r.toFixed(2)}%) 전일 대비`;
    } else ce.textContent = '';
    const m = Object.fromEntries(D.info || []);
    $('#stkInfo').innerHTML = INFO.filter(k => m[k] && m[k] !== 'N/A').map(k => `<div><dt>${k}</dt><dd>${esc(m[k])}</dd></div>`).join('');
    $('#stkLink').href = `https://m.stock.naver.com/domestic/stock/${D.code}/total`;
  }

  function draw() {
    if (!D) return;
    dlg.querySelectorAll('#stkSeg button').forEach(b => b.classList.toggle('on', +b.dataset.d === range));
    const cv = dlg.querySelector('canvas'), W = cv.clientWidth, H = cv.clientHeight; if (!W || !H) return;
    const dpr = window.devicePixelRatio || 1; cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    const c = cv.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, W, H);
    const rows = D.rows.slice(-Math.min(range, D.rows.length)), n = rows.length;
    const st = getComputedStyle(document.documentElement), css = k => st.getPropertyValue(k).trim();
    const up = css('--up'), dn = css('--down'), muted = css('--muted'), line = css('--line'), ink = css('--ink');
    const first = rows[0][4], lastC = rows[n - 1][4], col = lastC >= first ? up : dn;
    const per = lastC / first - 1;
    const pe = $('#stkPer'); pe.className = per > 0 ? 'up' : per < 0 ? 'down' : '';
    pe.textContent = `이 기간 ${per > 0 ? '+' : ''}${(per * 100).toFixed(1)}%  (${rows[0][0].slice(2, 4)}.${+rows[0][0].slice(4, 6)}.${+rows[0][0].slice(6)} ${won(first)}원 → ${won(lastC)}원)`;

    const padL = 6, padR = 58, padT = 10, volH = Math.round(H * 0.16), padB = 22, ph = H - padT - padB - volH - 8;
    let lo = Math.min(...rows.map(r => r[4])), hi = Math.max(...rows.map(r => r[4]));
    const gap = (hi - lo) * 0.06 || hi * 0.01; lo -= gap; hi += gap;
    const X = i => padL + (n === 1 ? 0 : i / (n - 1) * (W - padL - padR)), Y = v => padT + (hi - v) / (hi - lo) * ph;
    c.font = '11px Pretendard, "Malgun Gothic", sans-serif'; c.textBaseline = 'middle';
    // 가로 눈금
    const stepRaw = (hi - lo) / 4, mag = Math.pow(10, Math.floor(Math.log10(stepRaw))), nn = stepRaw / mag, step = (nn < 1.5 ? 1 : nn < 3 ? 2 : nn < 7 ? 5 : 10) * mag;
    for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) {
      const y = Math.round(Y(v)) + .5;
      c.strokeStyle = line; c.lineWidth = 1; c.beginPath(); c.moveTo(padL, y); c.lineTo(W - padR, y); c.stroke();
      c.fillStyle = muted; c.textAlign = 'left'; c.fillText(won(v), W - padR + 6, y);
    }
    // 세로 눈금 (달이 바뀌는 곳)
    c.textAlign = 'center'; c.textBaseline = 'alphabetic';
    let lastX = -99;
    const byYear = n > 300;
    rows.forEach((r, i) => {
      if (!i) return;
      const a = rows[i - 1][0], b = r[0], changed = byYear ? a.slice(0, 4) !== b.slice(0, 4) || (a.slice(4, 6) !== b.slice(4, 6) && (+b.slice(4, 6)) % 6 === 1) : a.slice(0, 6) !== b.slice(0, 6) || (n <= 30 && i % 5 === 0);
      if (!changed || X(i) - lastX < 46 || X(i) > W - padR - 14) return;
      lastX = X(i);
      c.fillStyle = muted; c.fillText(a.slice(0, 4) !== b.slice(0, 4) ? `${b.slice(0, 4)}년` : n <= 30 && a.slice(0, 6) === b.slice(0, 6) ? `${+b.slice(4, 6)}/${+b.slice(6)}` : `${+b.slice(4, 6)}월`, X(i), H - 6);
    });
    // 거래량
    const vmax = Math.max(...rows.map(r => r[5])) || 1, bw = Math.max(1, (W - padL - padR) / n * 0.7);
    c.fillStyle = muted; c.globalAlpha = .28;
    rows.forEach((r, i) => { const h = r[5] / vmax * volH; c.fillRect(X(i) - bw / 2, H - padB - h, bw, h); });
    c.globalAlpha = 1;
    // 종가 선
    const path = () => { c.beginPath(); rows.forEach((r, i) => i ? c.lineTo(X(i), Y(r[4])) : c.moveTo(X(i), Y(r[4]))); };
    path(); c.lineTo(X(n - 1), padT + ph); c.lineTo(X(0), padT + ph); c.closePath();
    const g = c.createLinearGradient(0, padT, 0, padT + ph); g.addColorStop(0, col + '40'); g.addColorStop(1, col + '00');
    c.fillStyle = /^#[0-9a-f]{6}$/i.test(col) ? g : 'transparent'; c.fill();
    path(); c.strokeStyle = col; c.lineWidth = 1.8; c.lineJoin = 'round'; c.stroke();
    // 시작가 점선
    c.setLineDash([3, 3]); c.strokeStyle = muted; c.lineWidth = 1; c.beginPath(); c.moveTo(padL, Math.round(Y(first)) + .5); c.lineTo(W - padR, Math.round(Y(first)) + .5); c.stroke(); c.setLineDash([]);
    // 마우스 위치
    const i = hover == null ? n - 1 : Math.max(0, Math.min(n - 1, Math.round((hover - padL) / (W - padL - padR) * (n - 1)))), r = rows[i];
    c.fillStyle = col; c.beginPath(); c.arc(X(i), Y(r[4]), 3.5, 0, 7); c.fill();
    if (hover != null) {
      c.strokeStyle = muted; c.lineWidth = 1; c.beginPath(); c.moveTo(Math.round(X(i)) + .5, padT); c.lineTo(Math.round(X(i)) + .5, H - padB); c.stroke();
      const prev = i ? rows[i - 1][4] : null, pr = prev ? (r[4] / prev - 1) * 100 : null;
      const t1 = `${r[0].slice(0, 4)}.${+r[0].slice(4, 6)}.${+r[0].slice(6)}  종가 ${won(r[4])}원${pr == null ? '' : `  (${pr > 0 ? '+' : ''}${pr.toFixed(2)}%)`}`;
      const t2 = `시가 ${won(r[1])} · 고가 ${won(r[2])} · 저가 ${won(r[3])} · 거래량 ${r[5].toLocaleString('ko-KR')}`;
      c.font = '12px Pretendard, "Malgun Gothic", sans-serif'; c.textAlign = 'left'; c.textBaseline = 'top';
      const bwid = Math.min(W - 8, Math.max(c.measureText(t1).width, c.measureText(t2).width) + 16), bx = Math.max(4, Math.min(W - bwid - 4, X(i) - bwid / 2));
      c.fillStyle = css('--card'); c.globalAlpha = .94; c.fillRect(bx, padT, bwid, 40); c.globalAlpha = 1;
      c.strokeStyle = line; c.strokeRect(bx + .5, padT + .5, bwid - 1, 39);
      c.fillStyle = ink; c.font = '600 12px Pretendard, "Malgun Gothic", sans-serif'; c.fillText(t1, bx + 8, padT + 6);
      c.fillStyle = muted; c.font = '11px Pretendard, "Malgun Gothic", sans-serif'; c.fillText(t2, bx + 8, padT + 23);
    }
  }

  async function open({ code, q, name }) {
    const fallback = () => window.open(code ? `https://m.stock.naver.com/domestic/stock/${code}/total` : `https://m.stock.naver.com/search/result?keyword=${encodeURIComponent(q)}`, '_blank', 'noopener');
    if (off) return fallback();
    ensure();
    last = document.activeElement;
    D = null; hover = null;
    $('#stkName').textContent = name || q || code; $('#stkSub').textContent = code || ''; $('#stkPx').textContent = ''; $('#stkChg').textContent = ''; $('#stkPer').textContent = ''; $('#stkInfo').innerHTML = '';
    const cv = dlg.querySelector('canvas'); cv.getContext('2d').clearRect(0, 0, cv.width, cv.height);
    $('#stkMsg').textContent = '차트를 불러오는 중…';
    dlg.hidden = false; document.body.classList.add('stk-open');
    dlg.querySelector('.stk-x').focus();
    try {
      const r = await fetch('api/chart?' + (code ? 'code=' + encodeURIComponent(code) : 'q=' + encodeURIComponent(q)));
      if (r.status === 404 && !(r.headers.get('content-type') || '').includes('json')) { off = true; close(); return fallback(); }   // 서버 함수가 없는 곳
      const d = await r.json();
      if (!r.ok || !d.rows) { $('#stkMsg').textContent = d.error || '차트를 불러오지 못했습니다.'; return; }
      D = d; $('#stkMsg').textContent = '';
      head(); draw();
    } catch (e) { $('#stkMsg').textContent = '차트를 불러오지 못했습니다. 잠시 뒤 다시 눌러 보세요.'; }
  }

  // data-stock / data-stock-q 가 붙은 곳을 누르면 연다 (행 펼침 같은 다른 동작보다 먼저)
  document.addEventListener('click', e => {
    const t = e.target.closest('[data-stock],[data-stock-q]'); if (!t) return;
    e.preventDefault(); e.stopPropagation();
    open({ code: t.dataset.stock, q: t.dataset.stockQ, name: t.dataset.stockName || t.dataset.stockQ });
  }, true);

  return { open };
})();
