/* 야간선물(평일·주말)·주간선물 탭: 종목 카드 + (night.js 의) 차트. 화면마다 구간 규칙(Util.SESS)만 다르다.
 * 아래 설명은 평일 야간 기준. 주간은 거래일 08:00~18:00·장마감 15:30, 주말은 토 06:00~월 08:00·금 15:30 기준.
 *
 * 화면이 바뀌는 규칙
 *   구간      평일 18:00 ~ 다음 날 08:00. 차트는 구간만 그린다. 가격·등락률은 구간이 끝난 뒤에도 실시간(해외 거래소는 계속 거래).
 *   현재가    호가 중간가(없으면 마크가격). 2초마다 화면에 반영.
 *   기준가    국내 종목 = 구간 시작 전 마지막 정규장 마감(15:30) 시점 가격
 *             그 밖    = 직전 야간 구간 마감(05:59 봉 종가). 월요일 밤이면 토요일 05:59.
 *   장마감 대비  06:00(한국 야간선물 종료)이 지나면, 그 시점 가격 대비 등락을 따로 보여 준다.
 *   미니 차트  구간 전체를 가로축으로 고정한 5분 봉. 기준가 위는 빨강, 아래는 파랑.
 *   환율      구간 안: Hyperliquid 의 원/달러 오라클. 구간 밖: 구간 중 마지막으로 본 값 → 없으면 그날 기준환율.
 * 기준가·장마감 기준·멈춤 값·미니 차트는 종목마다 봉 요청 한 번으로 같이 얻는다 (호출 한도 절약).
 */
function makeLive(sess) {
  const charts = makeCharts(sess);
  (window.MN = window.MN || {})[sess.id] = charts;
  const ITEMS = [
    { id: 'skhx', grid: 'asia', name: 'SK하이닉스', sub: '000660', coin: 'xyz:SKHX', unit: 'krw', base: 'kr', logo: 'SK', color: '#e3001b' },
    { id: 'smsn', grid: 'asia', name: '삼성전자', sub: '005930', coin: 'xyz:SMSN', unit: 'krw', base: 'kr', logo: 'S', color: '#1428a0' },
    { id: 'kiox', grid: 'asia', name: '키옥시아', sub: 'KIOXIA', coin: 'xyz:KIOXIA', unit: 'jpy', base: 'kr', logo: 'K', color: '#1b1a2e' },
    { id: 'nvda', grid: 'over', name: '엔비디아', sub: 'NVDA', coin: 'xyz:NVDA', logo: 'NV', color: '#76b900' },
    { id: 'mu', grid: 'over', name: '마이크론', sub: 'MU', coin: 'xyz:MU', logo: 'MU', color: '#0067b1' },
    { id: 'sndk', grid: 'over', name: '샌디스크', sub: 'SNDK', coin: 'xyz:SNDK', logo: 'SD', color: '#c8102e' },
    { id: 'btc', grid: 'over', name: '비트코인', sub: 'BTC', coin: 'BTC', logo: '₿', color: '#f7931a' },
    { id: 'ant', grid: 'over', name: '앤트로픽', sub: 'ANT', coin: 'xyz:ANT', logo: 'AN', color: '#d97757' },
    { id: 'oai', grid: 'over', name: '오픈AI', sub: 'OAI', coin: 'io:OAI', logo: 'AI', color: '#10a37f' },
    { id: 'aapl', grid: 'big', name: '애플', sub: 'AAPL', coin: 'xyz:AAPL', logo: 'AP', color: '#555b66' },
    { id: 'tsla', grid: 'big', name: '테슬라', sub: 'TSLA', coin: 'xyz:TSLA', logo: 'TS', color: '#cc0000' },
    { id: 'meta', grid: 'big', name: '메타', sub: 'META', coin: 'xyz:META', logo: 'MT', color: '#0866ff' },
    { id: 'googl', grid: 'big', name: '구글', sub: 'GOOGL', coin: 'xyz:GOOGL', logo: 'G', color: '#4285f4' },
    { id: 'msft', grid: 'big', name: '마이크로소프트', sub: 'MSFT', coin: 'xyz:MSFT', logo: 'MS', color: '#00a4ef' },
    { id: 'amzn', grid: 'big', name: '아마존', sub: 'AMZN', coin: 'xyz:AMZN', logo: 'AM', color: '#ff9900' },
    { id: 'spcx', grid: 'big', name: '스페이스X', sub: 'SPCX', coin: 'xyz:SPCX', logo: 'SX', color: '#3a3f48' },
    { id: 'pltr', grid: 'big', name: '팔란티어', sub: 'PLTR', coin: 'xyz:PLTR', logo: 'PL', color: '#3a3f48' },
    { id: 'orcl', grid: 'big', name: '오라클', sub: 'ORCL', coin: 'xyz:ORCL', logo: 'OR', color: '#c74634' },
    { id: 'amd', grid: 'big', name: 'AMD', sub: 'AMD', coin: 'xyz:AMD', logo: 'AMD', color: '#3a3f48' },
    { id: 'intc', grid: 'big', name: '인텔', sub: 'INTC', coin: 'xyz:INTC', logo: 'IN', color: '#0068b5' },
    { id: 'tsm', grid: 'big', name: 'TSMC', sub: 'TSM', coin: 'xyz:TSM', logo: 'TS', color: '#cc0000' },
  ];
  const FX_COIN = 'xyz:KRW', JPY_COIN = 'xyz:JPY', M5 = 5 * Util.MIN;
  const S = {};       // id -> { usd, shown, base, baseT, wk, frozen, pts }
  ITEMS.forEach(x => S[x.id] = { usd: null, shown: null, base: null, baseT: 0, wk: null, frozen: null, pts: [] });
  /* 기준가·장마감 기준·미니 차트를 구간별로 저장해 둔다. 같은 구간에 다시 열면 봉을 받기 전에도 등락률이 바로 보인다. */
  const BASE_KEY = 'mn-base-' + sess.id;
  function restoreBase(win) {
    try {
      const c = JSON.parse(localStorage.getItem(BASE_KEY) || 'null');
      if (!c || c.k !== win.start) return;
      ITEMS.forEach(x => { const v = c.m[x.id]; if (v && !S[x.id].base) Object.assign(S[x.id], { base: v.b, baseT: v.bt, wk: v.wk, frozen: v.fz, pts: v.pts || [] }); });
    } catch (e) {}
  }
  function saveBase(win) {
    const m = {};
    ITEMS.forEach(x => { const s = S[x.id]; if (s.base) m[x.id] = { b: s.base, bt: s.baseT, wk: s.wk, fz: s.frozen, pts: s.pts.slice(-150) }; });
    try { localStorage.setItem(BASE_KEY, JSON.stringify({ k: win.start, m })); } catch (e) {}
  }

  let root, stream = null, timers = [], ctx = {}, gen = 0, fx = null, fxNote = '', jpy = 0, fxBusy = false, loadKey = '', wkKey = '';

  const won = v => Math.round(v).toLocaleString('ko-KR');
  const n2 = v => v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const withDec = t => { const i = t.lastIndexOf('.'); return i < 0 ? t : t.slice(0, i + 1) + '<span class="dec">' + t.slice(i + 1) + '</span>'; };
  const card = x => root.querySelector(`#lv-${x.id}`);

  function build() {
    const cards = g => ITEMS.filter(x => x.grid === g).map(x => `
      <article class="lv-card" id="lv-${x.id}">
        <header>
          <span class="lv-logo" style="--c:${x.color}">${x.logo}<img src="logos/${x.sub}.png" alt="${x.name} 로고" width="42" height="42" onerror="this.remove()"></span>
          <div class="lv-name"${x.unit === 'krw' ? ` data-stock="${x.sub}" data-stock-name="${x.name}" title="주가 그래프 보기" style="cursor:pointer"` : ''}><b>${x.name}</b><small>${x.sub}</small></div>
          <div class="lv-chg"><b data-f="pct"></b><small data-f="amt"></small></div>
        </header>
        <div class="lv-px"><span data-f="px">—</span>${x.unit === 'krw' ? '<small>원</small>' : ''}</div>
        <div class="lv-wk" data-f="wk"></div>
        <canvas class="lv-spark"></canvas>
      </article>`).join('');
    root.innerHTML = `<div class="lv-panel">
      <div class="lv-top">
        <div class="lv-box">원/달러 환율 <b id="lvFx">—</b><small id="lvFxNote"></small></div>
        <div class="lv-box" id="lvEkBox" title="선물 추정치 × 코스피 환산비율"><span id="lvEkL">${sess.ekLabel}</span> <b id="lvEk">—</b><span id="lvEkc"></span></div>
        <div class="lv-info"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M12 11v6M12 7.5v.01"/></svg><span>${sess.info}</span></div>
      </div>
      <h2 class="lv-h">아시아 주요종목<small>${sess.asiaSub}</small>
        <span class="lv-state" id="lvState"><i></i><b>연결 중</b></span></h2>
      <div class="lv-grid">${cards('asia')}</div>
      <h2 class="lv-h">해외 주요종목<small>${sess.overSub}</small></h2>
      <div class="lv-grid">${cards('over')}</div>
      <div id="lvNight"></div>
      <h2 class="lv-h">미국 빅테크<small>${sess.overSub}</small></h2>
      <div class="lv-grid">${cards('big')}</div>
      ${sess.id === 'day' ? '<div id="lvQsWrap" hidden><h2 class="lv-h">미국 테마<small id="lvQsSub">거래대금 큰 순</small></h2><div class="lv-qs" id="lvQs"></div></div>' : ''}
      <div class="lv-disc">
        <p>추정가는 해외 시세로 계산한 값이며 실제 시세와 차이가 날 수 있습니다. 공식 시세가 아닙니다.</p>
        <p>한국거래소 정규장(09:00~15:30) 동안 삼성전자·SK하이닉스·코스피는 실제 거래소 시세(전일 종가 대비)를, 그 밖의 시간과 해외 종목은 해외 거래소 Hyperliquid 가격을 보여 줍니다.</p>
        <p>차트는 ${sess.range}만 그립니다. 그 밖의 시간에도 가격·등락률은 해외 거래소 시세로 계속 바뀝니다.</p>
      </div></div>`;
  }


  /* ── 미국 테마 (주간선물만) ──
   * 원본처럼 보안·양자는 한 카드에 반씩, 나머지 6개 테마는 카드 하나씩. 종목은 거래대금 큰 순, 제목 옆은 평균 등락률.
   * 시세는 수집기(tools/collect.py usq)가 받아 둔 시간외 포함 마지막 가격 ÷ 전일 종가 (원본과 같은 기준).
   * 06:30·10:10(시간외 거래 끝난 뒤) 두 번 받는다. 낮 동안은 미국장이 쉬므로 그대로 쓴다. */
  const QN = { FTNT: '포티넷', OKTA: '옥타', CRWD: '크라우드스트라이크', PANW: '팔로알토 네트웍스', LAES: '실SQ', IONQ: '아이온큐', QUBT: '퀀텀컴퓨팅', RGTI: '리게티컴퓨팅',
    CRWV: '코어위브', NBIS: '네비우스', IREN: '아이렌', APLD: '어플라이드디지털', VRT: '버티브', GEV: 'GE버노바', ETN: '이튼', CEG: '컨스텔레이션',
    SPCX: '스페이스X', RKLB: '로켓랩', ASTS: 'AST스페이스모바일', PL: '플래닛랩스', COHR: '코히런트', LITE: '루멘텀', ANET: '아리스타', CIEN: '시에나',
    LLY: '일라이릴리', NVO: '노보노디스크', VKTX: '바이킹', AMGN: '암젠', OKLO: '오클로', SMR: '뉴스케일', BWXT: 'BWX테크놀로지스', NNE: '나노뉴클리어에너지' };
  const QPAIR = [['보안', '🛡️', ['FTNT', 'OKTA', 'CRWD', 'PANW']], ['양자', '⚛️', ['LAES', 'IONQ', 'QUBT', 'RGTI']]];
  const QG = [['AI 데이터센터', '🖥️', ['CRWV', 'NBIS', 'IREN', 'APLD']], ['전력기기', '⚡', ['VRT', 'GEV', 'ETN', 'CEG']],
    ['우주항공', '🚀', ['SPCX', 'RKLB', 'ASTS', 'PL']], ['광통신', '💡', ['COHR', 'LITE', 'ANET', 'CIEN']],
    ['비만·바이오', '💊', ['LLY', 'NVO', 'VKTX', 'AMGN']], ['원전·SMR', '☢️', ['OKLO', 'SMR', 'BWXT', 'NNE']]];
  function drawThemes(d) {
    const box = root.querySelector('#lvQs'); if (!box || !d || !d.q) return;
    const q = d.q, pf = p => (p > 0 ? '+' : '') + p.toFixed(2) + '%';
    const cl = p => p > 0.0049 ? 'up' : p < -0.0049 ? 'down' : '';
    const tint = p => { const c = cl(p); return c ? `--a:${Math.round((Math.min(Math.abs(p) / 6, 1) * 0.22 + 0.07) * 100)}%` : ''; };
    const one = ([g, ic, tk], cls) => {
      const r = tk.filter(t => q[t]).map(t => ({ t, p: (q[t].p / q[t].c - 1) * 100, tv: (q[t].rp || q[t].p) * (q[t].v || 0) })).sort((a, b) => b.tv - a.tv);
      if (!r.length) return '';
      const a = r.reduce((s, x) => s + x.p, 0) / r.length;
      return `<div class="${cls} ${cl(a)}"><div class="qsh"><span class="qic">${ic}</span><span class="qsn">${g}</span><span class="qsa ${cl(a)}"><i>${a > 0.0049 ? '▲' : a < -0.0049 ? '▼' : ''}</i>${pf(Math.abs(a)).replace('+', '')}</span></div>` +
        r.map(x => `<div class="qsr"><span class="qk">${QN[x.t]}</span><span class="qt">${x.t}</span><span class="qp ${cl(x.p)}" style="${tint(x.p)}">${pf(x.p)}</span></div>`).join('') + '</div>';
    };
    const pair = QPAIR.map(g => one(g, 'qhalf')).filter(Boolean);
    box.innerHTML = (pair.length ? `<div class="lv-card qsc qcombo">${pair.join('<div class="qvl"></div>')}</div>` : '') + QG.map(g => one(g, 'lv-card qsc')).join('');
    const at = Object.values(q).map(x => x.at).sort().pop();
    if (at) root.querySelector('#lvQsSub').textContent = `거래대금 큰 순 · 시간외 거래 포함 · ${+at.slice(5, 7)}/${+at.slice(8, 10)} ${at.slice(11)} 기준`;
    root.querySelector('#lvQsWrap').hidden = false;
  }

  // ── 그리기 ──
  function paint(x, win, now) {
    const s = S[x.id], el = card(x); if (!el || el.hidden) return;
    const f = k => el.querySelector(`[data-f="${k}"]`);
    const c = ctx[x.coin];
    const p = c && +(c.midPx || c.markPx);
    if (p > 0) s.usd = p;                                        // 구간이 끝나도 해외 거래소는 계속 거래되므로 현재가를 그대로 반영
    else if (!win.live && s.frozen) s.usd = s.frozen;            // 현재가를 못 받을 때만 구간 마지막 값
    if (s.usd == null) return;
    const k = x.unit === 'krw' ? fx : x.unit === 'jpy' ? jpy : 1;  // 표시 통화로 바꾸는 배수
    if (!k) return;

    /* 한국거래소 정규장 중이면 실제 거래소 가격과 전일 종가 (investing.com 과 같은 값). 그 밖엔 해외 거래소 가격 */
    const K = x.unit === 'krw' && typeof Quote !== 'undefined' ? Quote.kr(x.sub) : null, real = !!(K && K.open);
    const v = real ? K.p : s.usd * k, px = f('px');
    const text = x.unit === 'krw' ? '₩' + won(v) : x.unit === 'jpy' ? '¥' + won(v) : withDec('$' + n2(v));
    if (px.innerHTML !== text) {
      if (s.shown != null && v !== s.shown) {                    // 값이 바뀌면 잠깐 번쩍
        px.classList.remove('fl-up', 'fl-down'); void px.offsetWidth;
        px.classList.add(v > s.shown ? 'fl-up' : 'fl-down');
        setTimeout(() => px.classList.remove('fl-up', 'fl-down'), 60);     // 배경이 0.9초에 걸쳐 빠진다
      }
      px.innerHTML = text; s.shown = v;
    }
    let dir = '';
    /* 15:30 대비 종목은 거래소 공식 종가가 있으면 그것을 기준으로 (해외 거래소 15:30 가격은 실제 종가와 조금씩 다르다) */
    const close = x.base === 'kr' && s.baseT && typeof Najuda !== 'undefined' ? Najuda.krClose(x.id, Util.kDate(s.baseT)) : null;
    if (real || close || s.base) {
      const b = real ? K.pc : close || s.base * k, diff = v - b, pct = (v / b - 1) * 100;
      dir = Math.abs(diff) < (x.unit ? 0.5 : 0.005) ? '' : diff > 0 ? 'up' : 'down';
      const a = Math.abs(diff), arrow = dir === 'up' ? '▲ ' : dir === 'down' ? '▼ ' : '';
      f('pct').textContent = (pct > 0 ? '+' : '') + pct.toFixed(2) + '%';
      f('amt').textContent = arrow + (x.unit === 'krw' ? won(a) + '원' : x.unit === 'jpy' ? '¥' + won(a) : '$' + n2(a));
      el.title = real ? `한국거래소 실시간 · 전일 종가 ₩${won(K.pc)} 대비` : x.base === 'kr' ? `${Util.md(s.baseT)} ${close ? '종가 ' + (x.unit === 'jpy' ? '¥' : '₩') + won(close) : '15:30'} 대비` : `${Util.mdw(s.baseT)} ${Util.hm(s.baseT)} 대비`;
    }
    el.classList.toggle('is-up', dir === 'up'); el.classList.toggle('is-down', dir === 'down');

    const wk = f('wk');
    if (real) wk.innerHTML = '<span class="lv-real">한국거래소 실시간</span> 전일 종가 대비';
    else if (s.wk && now >= sess.wkAt(win)) {
      const r = (s.usd / s.wk - 1) * 100, t = r > 0.005 ? 'up' : r < -0.005 ? 'down' : '';
      wk.innerHTML = `장마감 대비 <b class="${t}">${r > 0 ? '+' : ''}${r.toFixed(2)}%</b>`;
    } else if (wk.firstChild) wk.textContent = '';
  }

  function spark(x, win, now) {
    const s = S[x.id], el = card(x), cv = el && el.querySelector('canvas');
    if (!cv || !s.pts.length) return;
    const dpr = window.devicePixelRatio || 1, W = cv.clientWidth, H = cv.clientHeight; if (!W || !H) return;
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    const c = cv.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, W, H);
    const pts = s.pts.slice(); if (s.usd && now < win.end) pts.push([now, s.usd]);
    let lo = Math.min(...pts.map(p => p[1])), hi = Math.max(...pts.map(p => p[1]));
    if (s.base) { lo = Math.min(lo, s.base); hi = Math.max(hi, s.base); }
    if (hi - lo < hi * 0.0005) { const m = (hi + lo) / 2; lo = m - hi * 0.00025; hi = m + hi * 0.00025; }
    const pad = 4, X = t => (t - win.start) / (win.end - win.start) * (W - 6) + 1, Y = v => pad + (hi - v) / (hi - lo) * (H - pad * 2);
    const st = getComputedStyle(document.documentElement), up = st.getPropertyValue('--up').trim(), dn = st.getPropertyValue('--down').trim();
    const yb = s.base ? Y(s.base) : H;
    if (s.base) { c.setLineDash([3, 3]); c.strokeStyle = 'rgba(140,150,160,.55)'; c.lineWidth = 1; c.beginPath(); c.moveTo(0, Math.round(yb) + .5); c.lineTo(W, Math.round(yb) + .5); c.stroke(); c.setLineDash([]); }
    const path = () => { c.beginPath(); pts.forEach((p, i) => i ? c.lineTo(X(p[0]), Y(p[1])) : c.moveTo(X(p[0]), Y(p[1]))); };
    for (const [col, top, bot] of [[up, 0, yb], [dn, yb, H]]) {
      c.save(); c.beginPath(); c.rect(0, top, W, bot - top); c.clip();
      path(); c.lineTo(X(pts[pts.length - 1][0]), yb); c.lineTo(X(pts[0][0]), yb); c.closePath();
      c.globalAlpha = .12; c.fillStyle = col; c.fill(); c.globalAlpha = 1;
      path(); c.strokeStyle = col; c.lineWidth = 1.6; c.lineJoin = 'round'; c.stroke(); c.restore();
    }
    const L = pts[pts.length - 1];
    c.fillStyle = !s.base || L[1] >= s.base ? up : dn; c.beginPath(); c.arc(X(L[0]), Y(L[1]), 2.8, 0, 7); c.fill();
  }
  const sparks = () => { if (!root || !stream) return; const now = Date.now(), w = sess.win(now); ITEMS.forEach(x => spark(x, w, now)); };

  // ── 환율 ──
  async function updateFx(win) {
    const k = ctx[FX_COIN], hl = k && +(k.oraclePx || k.markPx);
    const j = ctx[JPY_COIN], jp = j && +(j.midPx || j.markPx); if (jp > 50) jpy = jp;
    let saved = null; try { saved = JSON.parse(localStorage.getItem('mn-fx-' + sess.id)); } catch (e) {}
    const Q = typeof Quote !== 'undefined' && Quote.fx('usd');      // investing 과 같은 외환시장 시세가 있으면 그것을 먼저
    if (Q || hl > 500) {      // 구간 밖이어도 실시간 환율이 있으면 그것으로 (가격도 실시간이므로)
      fx = Q ? Q.p : hl; fxNote = '';
      if (win.live) try { localStorage.setItem('mn-fx-' + sess.id, JSON.stringify({ end: win.end, v: fx })); } catch (e) {}
    } else if (!win.live && saved && saved.end === win.end) { fx = saved.v; fxNote = '마감'; }
    else if (!fxBusy && (!fx || (!win.live && fxNote !== '마감'))) {
      fxBusy = true;
      try {
        if (!win.live) {      // 구간 밖이고 저장해 둔 값도 없으면 그날 기준환율
          const r = await (await fetch(`https://api.frankfurter.dev/v1/${sess.fxDay(win)}?from=USD&to=KRW`)).json();
          if (r && r.rates && r.rates.KRW) { fx = r.rates.KRW; fxNote = '마감'; }
        }
        if (!fx) {
          const r = await (await fetch('https://open.er-api.com/v6/latest/USD')).json();
          if (r && r.rates && r.rates.KRW) { fx = r.rates.KRW; fxNote = '참고'; }
        }
      } catch (e) {} finally { fxBusy = false; }
    }
    root.querySelector('#lvFx').textContent = fx ? n2(fx) + '원' : '—';
    const F = typeof Quote !== 'undefined' && Quote.fx('usd'), ne = root.querySelector('#lvFxNote');   // 전일 종가 대비 (investing 과 같은 기준)
    if (F && fx && !fxNote) { const r = fx / F.pc - 1; ne.textContent = (r >= 0 ? '+' : '') + (r * 100).toFixed(2) + '%'; ne.className = r > 0.00005 ? 'up' : r < -0.00005 ? 'down' : ''; ne.title = `전일 종가 ${n2(F.pc)}원 대비`; }
    else { ne.textContent = fxNote; ne.className = ''; ne.title = ''; }
  }

  function paintEk() {
    const el = root.querySelector('#lvEk'), ce = root.querySelector('#lvEkc'), lb = root.querySelector('#lvEkL'), box = root.querySelector('#lvEkBox');
    const KO = typeof Quote !== 'undefined' && Quote.kr('KOSPI');
    if (KO && KO.open) {                // 정규장 중엔 추정이 아니라 실제 코스피
      const c = KO.p - KO.pc, r = KO.p / KO.pc - 1;
      lb.textContent = '코스피 (실시간)'; box.title = '한국거래소 실시간 · 전일 종가 대비';
      el.textContent = n2(KO.p);
      ce.className = c > 0 ? 'up' : c < 0 ? 'down' : '';
      ce.textContent = `${c > 0 ? '▲' : c < 0 ? '▼' : ''} ${n2(Math.abs(c))}  ${r > 0 ? '+' : ''}${(r * 100).toFixed(2)}%`;
      return;
    }
    lb.textContent = sess.ekLabel; box.title = '선물 추정치 × 코스피 환산비율';
    const k = charts.kospi(); if (!k) return;
    /* 실제 코스피 종가가 있으면 종가 × (1 + 선물 추정 등락률). 없으면 원본처럼 추정 지수 × 환산비율 */
    const kc = typeof Najuda !== 'undefined' && Najuda.krClose('kospi', k.day), v = kc ? kc * (1 + k.r) : k.v;
    const c = v - v / (1 + k.r);
    el.textContent = n2(v);
    ce.className = c > 0 ? 'up' : c < 0 ? 'down' : '';
    ce.textContent = `${c > 0 ? '▲' : c < 0 ? '▼' : ''} ${n2(Math.abs(c))}  ${k.r > 0 ? '+' : ''}${(k.r * 100).toFixed(2)}%`;
  }

  // ── 봉: 종목마다 한 번 요청으로 기준가·06:00 값·멈춤 값·미니 차트를 얻는다 ──
  async function loadCoin(x, win) {
    const s = S[x.id], now = Date.now();
    const baseT = x.base === 'kr' ? Util.lastKrClose(win.start) : sess.prevClose(win.start);
    const to = Math.min(now, win.end), iv = ['5m', M5];
    const rows = await HL.candles(x.coin, iv[0], baseT - 3 * iv[1], to);
    const closeAt = T => { const r = rows.filter(k => k.t + iv[1] <= T).pop(); return r ? +r.c : null; };
    s.baseT = baseT;
    s.base = closeAt(baseT);
    s.wk = now >= sess.wkAt(win) ? closeAt(sess.wkAt(win)) : null;
    s.frozen = now >= win.end ? closeAt(win.end) : null;
    s.pts = rows.filter(k => k.t >= win.start && k.t + iv[1] <= to).map(k => [k.t + iv[1], +k.c]);   // 끝난 봉만. 진행 중인 구간은 현재가 점이 맡는다
  }
  async function loadAll() {
    const my = gen, win = sess.win();
    Najuda.loadOwn().catch(() => {});                              // 새 구간: 그사이 수집된 실제 종가를 받아 둔다
    loadKey = win.start + ':' + win.live;
    let queue = [...ITEMS], failed = [];
    const worker = async () => {
      while (queue.length && my === gen) {
        const x = queue.shift();
        try { await loadCoin(x, win); spark(x, win, Date.now()); } catch (e) { failed.push(x); }
      }
    };
    await Promise.all([worker(), worker(), worker(), worker(), worker()]);     // 5개씩 동시에
    if (my === gen) saveBase(win);
    if (failed.length && my === gen) setTimeout(() => { if (my === gen) { queue = failed; failed = []; worker(); } }, 20000);
  }

  function tick() {
    const now = Date.now(), win = sess.win(now);
    if (win.start + ':' + win.live !== loadKey) loadAll();        // 18:00·08:00 을 넘어가면 기준을 다시 잡는다
    else if (!wkKey.startsWith(loadKey) && now >= sess.wkAt(win) + 20e3 && ITEMS.some(x => S[x.id].base && !S[x.id].wk)) {
      wkKey = loadKey + ':wk'; loadAll();                          // 장마감 시각(15:30·06:00)을 지나면 5분 주기를 기다리지 않고 바로 기준을 받는다
    }
    if (typeof Quote !== 'undefined') Quote.load();                // 실제 거래소 시세 (6초에 한 번만 실제로 받는다)
    updateFx(win);
    ITEMS.forEach(x => paint(x, win, now));
    paintEk();
  }
  function setState(st) {
    const el = root.querySelector('#lvState'); if (!el || el.dataset.st === st) return;
    el.dataset.st = st;
    el.querySelector('b').textContent = { connecting: '연결 중', live: '실시간', polling: '5초 간격 갱신' }[st];
  }
  const onCtx = (coin, c) => { ctx[coin] = c; charts.onCtx(coin, c); };

  /* 화면이 좁아도 PC 배치 그대로 두고, 패널 전체를 같은 비율로 줄인다 (1072px 기준). */
  function fitPanel() {
    const panel = root.querySelector('.lv-panel'), D = 1072;
    const fit = () => {
      const w = root.clientWidth; if (!w) return;
      const on = w < D;
      panel.style.width = on ? D + 'px' : '';
      panel.style.zoom = on ? w / D : '';
    };
    fit();
    try { new ResizeObserver(fit).observe(root); } catch (e) { window.addEventListener('resize', fit); }
  }

  async function start() {
    const my = ++gen;
    restoreBase(sess.win());
    const coins = [...new Set([...ITEMS.map(x => x.coin), ...charts.coins, FX_COIN, JPY_COIN])];
    try {         // 첫 화면용으로 한 번 직접 받는다 (거래소별)
      const all = Object.assign({}, ...await Promise.all([...new Set(coins.map(HL.dexOf))].map(d => HL.ctxs(d).catch(() => ({})))));
      if (my !== gen) return;
      if (Object.keys(all).length) ITEMS.forEach(x => { const el = card(x); if (el) el.hidden = !all[x.coin]; });   // 사라진 종목은 숨긴다
      coins.forEach(c => all[c] && onCtx(c, all[c]));
    } catch (e) {}
    if (my !== gen) return;
    stream = HL.stream(coins, onCtx, setState);
    charts.start();
    tick(); sparks();
    timers.push(setInterval(tick, 2000));          // 화면 갱신 2초
    timers.push(setInterval(loadAll, 5 * Util.MIN));
    timers.push(setInterval(sparks, 10000));
  }
  function stop() {
    gen++; loadKey = '';
    if (stream) { stream.stop(); stream = null; }
    charts.stop();
    timers.forEach(clearInterval); timers = [];
  }

  return {
    mount(el) {
      root = el; build(); charts.mount(el.querySelector('#lvNight')); fitPanel();
      Najuda.loadOwn().then(o => { if (sess.id === 'day') drawThemes(o && o.extra && o.extra.usq); }).catch(() => {});   // 미국 테마 + 실제 종가(보정값)
      window.addEventListener('resize', sparks);
      App.onTheme(sparks);
    },
    show() { if (!stream) start(); },
    hide() { stop(); },
  };
}

App.register('day', (() => { const v = makeLive(Util.SESS.day); return { mount: el => v.mount(el), show: v.show, hide: v.hide }; })());

/* 야간선물 탭: 평일(월~금 18:00~07:59)과 주말(토 06:00~월 07:59)을 버튼으로 바꿔 본다.
 * 처음엔 시각에 맞춰 고르고(토 07:00 ~ 월 08:59 는 주말), 직접 누르면 그 선택을 유지한다. */
App.register('live', (() => {
  const modes = { wd: makeLive(Util.SESS.night), wk: makeLive(Util.SESS.weekend) };
  let el, mode = Util.weekendMode() ? 'wk' : 'wd', manual = false, visible = false, timer = 0;
  const box = m => el.querySelector(`[data-mode="${m}"]`);
  function set(m) {
    if (visible) modes[mode].hide();
    mode = m;
    el.querySelectorAll('.lv-tog button').forEach(b => { const on = b.dataset.m === m; b.classList.toggle('on', on); b.setAttribute('aria-selected', on); });
    Object.keys(modes).forEach(k => box(k).hidden = k !== m);
    if (!box(m).dataset.mounted) { box(m).dataset.mounted = 1; modes[m].mount(box(m)); }
    if (visible) modes[m].show();
  }
  return {
    mount(root) {
      el = root;
      el.innerHTML = `<div class="lv-tog" role="tablist">
          <button type="button" role="tab" data-m="wd">평일 <small>18:00~07:59</small></button>
          <button type="button" role="tab" data-m="wk">주말 <small>토 06:00~월 07:59</small></button>
        </div><div data-mode="wd"></div><div data-mode="wk" hidden></div>`;
      el.querySelector('.lv-tog').addEventListener('click', e => { const b = e.target.closest('button'); if (b && b.dataset.m !== mode) { manual = true; set(b.dataset.m); } });
      set(mode);
    },
    show() {
      visible = true; modes[mode].show();
      timer = setInterval(() => { const m = Util.weekendMode() ? 'wk' : 'wd'; if (!manual && m !== mode) set(m); }, 60000);
    },
    hide() { visible = false; clearInterval(timer); modes[mode].hide(); },
  };
})());
