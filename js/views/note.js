/* 가설노트: 가설 → 모의투자(또는 실제 매매) → 판정 → 복기를 한 곳에서.
 * 화면은 네 칸: 가설 · 모의투자 · 매매일지 · 분석. 맨 위 한 줄에 핵심 숫자만 두고, 자세한 것은 눌러서 펼친다.
 *
 * 저장: 이 브라우저의 localStorage (KEY). 서버로 나가지 않는다.
 *   hyps   가설   { id, text, basis, rule, due, conf, tags[], status, lesson, created, closed }
 *                 status: open | hit | miss | void
 *   trades 매매   { id, date, sym, side, pnl, hid, why, plan, review }
 *                 hid = 연결한 가설 id (없으면 null). 승·무·패는 pnl 부호로 자동 판정.
 *   snaps  계좌   { id, date, base, value }          (실제 계좌를 손으로 적는 기록)
 *   paper  모의계좌 { cash0, start, k0 시작 때 코스피, orders[] }   주문·체결 규칙은 js/paper.js
 *                 모의 매도가 체결되면 trades 에 { paper: true, oid } 로 자동 기록된다.
 */
(() => {
  const KEY = 'mn-note-v1';
  const CONF = [50, 60, 70, 80, 90];
  const ST = { open: '진행 중', hit: '맞음', miss: '틀림', void: '판단 불가' };

  let root, db = load();
  let sub = 'hyp', hf = 'open', tf = 'month';

  // ── 저장 ──
  function load() {
    try {
      const j = JSON.parse(localStorage.getItem(KEY)) || {};
      return { hyps: j.hyps || [], trades: j.trades || [], snaps: j.snaps || [], paper: j.paper || null };
    } catch (e) { return { hyps: [], trades: [], snaps: [], paper: null }; }
  }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(db)); }
    catch (e) { alert('저장하지 못했어요. 브라우저 저장 공간을 확인해 주세요.'); }
  }
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

  // ── 표시 도우미 ──
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const today = () => new Date().toLocaleDateString('sv-SE');           // YYYY-MM-DD (내 컴퓨터 시간 기준)
  const addDays = n => { const d = new Date(); d.setDate(d.getDate() + n); return d.toLocaleDateString('sv-SE'); };
  const num = n => Math.round(n).toLocaleString('ko-KR');
  const won = n => (n > 0 ? '+' : '') + num(n) + '원';
  // 미국 주식은 달러로, 국내 주식은 원으로 가격을 적는다
  const US = c => Paper.isUS(c);
  const cur = (c, v) => US(c) ? '$' + (+v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : num(v) + '원';
  const rnd = (c, v) => US(c) ? Math.round(v * 100) / 100 : Math.round(v);
  const kx = c => PX[c] ? PX[c].p * (PX[c].fx || 1) : null;              // 원화로 본 현재가
  const tone = n => n > 0 ? 'up' : n < 0 ? 'down' : '';
  const rate = (a, b) => b ? Math.round(a / b * 100) + '%' : '–';
  const dday = due => Math.round((new Date(due) - new Date(today())) / 864e5);
  const ddayTxt = due => { const d = dday(due); return d > 0 ? `D-${d}` : d === 0 ? '오늘 판정' : `기한 ${-d}일 지남`; };

  // ── 통계 ──
  function tstat(list) {
    const w = list.filter(t => t.pnl > 0), l = list.filter(t => t.pnl < 0);
    const sum = list.reduce((s, t) => s + t.pnl, 0);
    const avgW = w.length ? w.reduce((s, t) => s + t.pnl, 0) / w.length : 0;
    const avgL = l.length ? l.reduce((s, t) => s + t.pnl, 0) / l.length : 0;
    return {
      n: list.length, w: w.length, l: l.length, d: list.length - w.length - l.length, sum,
      avg: list.length ? sum / list.length : 0,
      win: rate(w.length, w.length + l.length),          // 무승부는 승률 계산에서 뺀다
      ratio: avgW && avgL ? (avgW / -avgL).toFixed(2) : '–',   // 손익비 = 평균 이익 ÷ 평균 손실
    };
  }
  const judged = () => db.hyps.filter(h => h.status === 'hit' || h.status === 'miss');
  const dueList = () => db.hyps.filter(h => h.status === 'open' && dday(h.due) <= 0).sort((a, b) => a.due.localeCompare(b.due));
  const hypName = id => { const h = db.hyps.find(x => x.id === id); return h ? h.text : ''; };

  // ── 맨 위 한 줄 요약 ──
  function vStrip() {
    const J = judged(), hits = J.filter(h => h.status === 'hit').length, T = tstat(db.trades);
    const it = (k, v, c = '', t = '') => `<div title="${t}"><span>${k}</span><b class="${c}">${v}</b></div>`;
    let acct = '';
    if (db.paper) { const a = acctNow(); acct = it('모의계좌', num(a.total) + '원', '', '현금 + 보유 종목 평가액') + it('모의 수익률', pct(a.ret), tone(a.ret), '시작 자금 대비'); }
    return `<div class="nt-strip">
      ${it('가설 적중률', rate(hits, J.length), '', `판정 ${J.length}개 중 ${hits}개 맞음`)}
      ${it('매매 승률', T.win, '', `${T.w}승 ${T.d}무 ${T.l}패 · 손익비 ${T.ratio}`)}
      ${it('누적 손익', T.n ? won(T.sum) : '–', tone(T.sum), `매매일지 ${T.n}건 합계 (모의 매도 포함)`)}
      ${acct}</div>`;
  }
  const pct = r => { const v = Math.round(r * 1e4) / 100; return (v > 0 ? '+' : '') + (v === 0 ? '0.00' : v.toFixed(2)) + '%'; };   // -0.00% 로 보이지 않게

  // ── 화면: 가설 ──
  const openIds = new Set();
  let hq = '';
  function hypList() {
    const q = hq.toLowerCase();
    const list = db.hyps.filter(h => (hf === 'all' || h.status === hf) && (!q || (h.text + ' ' + h.basis + ' ' + h.tags.map(t => '#' + t).join(' ')).toLowerCase().includes(q)))
      .sort((a, b) => hf === 'open' ? a.due.localeCompare(b.due) : (b.closed || b.created).localeCompare(a.closed || a.created));
    return list.length ? list.map(hCard).join('') : `<div class="card nt-empty">${db.hyps.length ? '조건에 맞는 가설이 없어요.' : '아직 가설이 없어요.'}</div>`;
  }
  function vHyp() {
    if (!db.hyps.length && !db.trades.length) {
      return `<div class="card nt-guide">
        <b>가설을 세우고, 모의투자로 확인하고, 기한이 되면 판정해요</b>
        <ol>
          <li><strong>가설 세우기</strong> 어떻게 되면 맞고 어떻게 되면 틀린 건지, 언제 판정할지 미리 적어요.</li>
          <li><strong>모의 주문</strong> 가상의 돈으로 실제 시세에 사고팔아요. 실제 장이 열려 있을 때만 체결돼요.</li>
          <li><strong>판정</strong> 기한이 되면 맞았는지 틀렸는지, 뭘 배웠는지 적어요.</li>
        </ol>
        <div class="nt-row"><button class="nt-btn pri" data-act="new-hyp">첫 가설 세우기</button></div>
      </div>`;
    }
    const chips = [['open', '진행 중'], ['hit', '맞음'], ['miss', '틀림'], ['void', '판단 불가'], ['all', '전체']];
    return `<div class="nt-bar">
        <div class="nt-chips">${chips.map(([k, n]) => `<button class="nt-chip${hf === k ? ' on' : ''}" data-act="hf" data-k="${k}">${n} <i>${k === 'all' ? db.hyps.length : db.hyps.filter(h => h.status === k).length}</i></button>`).join('')}</div>
        <div class="nt-row"><input type="search" class="nt-q" id="ntHq" value="${esc(hq)}" placeholder="가설·#태그 검색" aria-label="가설 검색">
        <button class="nt-btn pri" data-act="new-hyp">가설 세우기</button></div></div>
      <div id="ntHypList" class="nt-list">${hypList()}</div>`;
  }
  function hCard(h) {
    const tr = db.trades.filter(t => t.hid === h.id), s = tstat(tr);
    const line = (k, v) => v ? `<dt>${k}</dt><dd>${esc(v)}</dd>` : '';
    const isDue = h.status === 'open' && dday(h.due) <= 0;
    const hold = db.paper ? Object.entries(Paper.state(db.paper).pos).filter(([, x]) => x.hid === h.id) : [];
    const holdTxt = hold.map(([c, x]) => { const q = PX[c]; const g = q ? (q.p / x.avg - 1) * Math.sign(x.qty) : 0; return `${esc(x.name)} ${x.qty < 0 ? '공매도 ' : ''}${Math.abs(x.qty)}주${q ? ` <b class="${tone(g)}">${pct(g)}</b>` : ''}`; }).join(' · ');
    return `<details class="card nt-hyp st-${h.status}${isDue ? ' due' : ''}" data-id="${h.id}"${openIds.has(h.id) ? ' open' : ''}>
      <summary><span class="nt-pill st-${h.status}">${ST[h.status]}</span><b>${esc(h.text)}</b>
        <small>${h.status === 'open' ? ddayTxt(h.due) : `${(h.closed || '').slice(5)} 판정`} · 확신 ${h.conf}%</small>
        ${isDue ? `<button class="nt-btn pri sm" data-act="judge" data-id="${h.id}">판정</button>` : ''}</summary>
      <div class="nt-hbody">
        <dl>${line('근거', h.basis)}${line('판정 기준', h.rule)}${line('기한', h.status === 'open' ? h.due : '')}${line('배운 점', h.lesson)}</dl>
        <div class="nt-meta">${h.tags.map(t => `<button class="nt-tag" data-act="tag" data-k="${esc(t)}">#${esc(t)}</button>`).join('')}
          <span>매매 ${s.n}건${s.n ? ` · <b class="${tone(s.sum)}">${won(s.sum)}</b>` : ''}</span>${holdTxt ? `<span>모의 보유: ${holdTxt}</span>` : ''}</div>
        <div class="nt-row">
          <button class="nt-btn pri" data-act="order" data-hid="${h.id}">모의 주문</button>
          <button class="nt-btn" data-act="judge" data-id="${h.id}">${h.status === 'open' ? '판정' : '판정 수정'}</button>
          <button class="nt-btn" data-act="edit-hyp" data-id="${h.id}">수정</button>
          <button class="nt-btn" data-act="new-trade" data-hid="${h.id}">실제 매매 기록</button>
        </div>
      </div></details>`;
  }

  // ── 화면: 모의투자 ──
  let PX = {}, flash = '', mktOpen = null, usOpen = null;
  const US_REF = 'AAPL.O';                // 미국 장이 열렸는지 알아보는 데 쓰는 종목
  const OT = { mkt: '시장가', lmt: '예약가', stop: '손절가' };
  const OS = { wait: '대기', done: '체결', cancel: '취소', expire: '기한 만료', reject: '거부' };
  const tm = ms => { const s = Paper.stamp(ms); return `${+s.slice(4, 6)}/${+s.slice(6, 8)} ${s.slice(8, 10)}:${s.slice(10)}`; };     // 화면의 시각은 모두 한국 시각
  const setOpen = (code, q) => { if (!q) return; if (US(code)) usOpen = q.open; else mktOpen = q.open; };
  function acctNow() {
    const av = Paper.avail(db.paper, kx), st = av.st;
    let stock = 0;
    for (const [c, x] of Object.entries(st.pos)) stock += (kx(c) || x.avgK) * x.qty;      // 공매도는 음수(갚아야 할 금액)
    const total = st.cash + stock;
    return { st, av, stock, total, ret: total / db.paper.cash0 - 1, free: av.cash, real: st.closed.reduce((a, x) => a + x.pnl, 0) };
  }
  function vPaper() {
    if (Paper.off) return '<div class="card nt-empty">모의투자는 배포된 사이트에서만 돼요. 실시간 시세를 받아야 해서요.</div>';
    if (!db.paper) {
      return `<form class="card nt-guide" data-form="paper-start">
        <b>모의투자 시작하기</b>
        <p>가상의 돈으로 국내·미국 주식을 사고팔아요. 가격은 실제 시세 그대로고, <strong>실제 장이 열려 있을 때만 체결</strong>돼요.</p>
        <div class="nt-row">${fld('시작 금액 (원)', `<input type="number" name="cash0" required min="100000" step="10000" value="10000000">`, '나중에 바꿀 수 있어요.')}
        <button class="nt-btn pri">시작하기</button></div>
      </form>${rules()}`;
    }
    const a = acctNow(), P = db.paper;
    const tile = (k, v, s, c = '') => `<div class="nt-tile"><span>${k}</span><b class="${c}">${v}</b><small>${s}</small></div>`;
    const k0 = P.k0, kNow = typeof Quote !== 'undefined' && Quote.kr('KOSPI'), kr = k0 && kNow ? kNow.p / k0 - 1 : null;
    const pos = Object.entries(a.st.pos), wait = P.orders.filter(o => o.st === 'wait').sort((x, y) => y.t - x.t);
    const past = P.orders.filter(o => o.st !== 'wait').sort((x, y) => (y.ft || y.t) - (x.ft || x.t));
    const nameCell = (c, x) => US(c) ? `<b>${esc(x.name)}</b> <small>${esc(c.split('.')[0])}</small>` : `<button type="button" class="stk-btn" title="주가 그래프 보기" data-stock="${c}" data-stock-name="${esc(x.name)}"><b>${esc(x.name)}</b></button>`;
    const mkt = (n, o) => `<i class="nt-dot${o ? ' on' : ''}"></i>${n} ${o == null ? '확인 중' : o ? '열림' : '닫힘'}`;
    return `${flash ? `<div class="nt-flash">${flash}</div>` : ''}
      <div class="nt-bar"><p class="nt-note">${mkt('국내 장', mktOpen)} &nbsp; ${mkt('미국 장', usOpen)}</p>
        <button class="nt-btn pri" data-act="order">주문하기</button></div>
      <div class="nt-tiles">
        ${tile('총 평가액', num(a.total) + '원', `시작 ${num(P.cash0)}원 · <button type="button" class="nt-link" data-act="cash">바꾸기</button>`)}
        ${tile('수익률', pct(a.ret), kr == null ? `${won(a.total - P.cash0)}` : `같은 기간 코스피 ${pct(kr)}`, tone(a.ret))}
        ${tile('주문 가능 현금', num(a.free) + '원', a.av.lock ? `공매도에 ${num(a.av.lock)}원 묶임` : a.av.wait ? `대기 주문에 ${num(a.av.wait)}원 묶임` : `현금 ${num(a.st.cash)}원`)}
        ${tile('실현 손익', a.st.closed.length ? won(a.real) : '–', `정리한 매매 ${a.st.closed.length}건`, tone(a.real))}
      </div>
      <div class="card nt-flush"><h3 class="nt-th">보유 종목</h3>${pos.length ? `<div class="nt-scroll"><table class="nt-tbl">
        <thead><tr><th>종목</th><th>수량</th><th>평균 단가</th><th>현재가</th><th>평가손익</th><th>손절가</th><th>연결 가설</th><th></th></tr></thead>
        <tbody>${pos.map(([c, x]) => { const q = PX[c], p = q ? q.p : null, g = p == null ? null : (kx(c) - x.avgK) * x.qty, sh = x.qty < 0;
          const stops = P.orders.filter(o => o.st === 'wait' && o.code === c && o.type === 'stop').map(o => cur(c, o.px)); return `<tr>
          <td>${nameCell(c, x)}${sh ? ' <span class="nt-flag short">공매도</span>' : ''}</td><td>${num(Math.abs(x.qty))}주</td><td>${cur(c, x.avg)}</td>
          <td>${p == null ? '–' : cur(c, p)}</td><td class="${tone(g || 0)}">${g == null ? '–' : `${won(g)} (${pct((p / x.avg - 1) * (sh ? -1 : 1))})`}</td>
          <td>${stops.length ? stops.join(', ') : '<span class="nt-flag">손절 없음</span>'}</td>
          <td class="nt-clip" title="${esc(hypName(x.hid))}">${x.hid ? esc(hypName(x.hid)) : '<span class="nt-warn">없음</span>'}</td>
          <td><button class="nt-btn sm" data-act="order" data-code="${c}" data-name="${esc(x.name)}" data-side="${sh ? 'buy' : 'sell'}" data-hid="${x.hid || ''}">${sh ? '갚기' : '매도'}</button></td></tr>`; }).join('')}</tbody>
        </table></div>` : '<p class="nt-empty">아직 가진 종목이 없어요.</p>'}</div>
      ${wait.length ? `<div class="card nt-flush"><h3 class="nt-th">대기 중인 주문 ${wait.length}건</h3><div class="nt-scroll"><table class="nt-tbl">
        <thead><tr><th>주문 시각</th><th>종목</th><th>구분</th><th>방식</th><th>수량</th><th>유효 기간</th><th></th></tr></thead>
        <tbody>${wait.map(o => `<tr><td>${tm(o.t)}</td><td><b>${esc(o.name)}</b></td><td class="${o.side === 'buy' ? 'up' : 'down'}">${o.side === 'buy' ? '매수' : '매도'}</td>
          <td>${OT[o.type]}${o.type === 'mkt' ? ' (다음 장 첫 가격)' : ' ' + cur(o.code, o.px)}${o.auto ? ' <small>자동</small>' : ''}</td><td>${num(o.qty)}주</td>
          <td>${o.type === 'mkt' ? '다음 장 시작' : o.auto ? '정리할 때까지' : o.tif === 'day' ? '오늘 장 마감까지' : o.until.slice(5) + ' 장 마감까지'}</td>
          <td><button class="nt-btn sm" data-act="cancel-order" data-id="${o.id}">취소</button></td></tr>`).join('')}</tbody></table></div></div>` : ''}
      <details class="card nt-fold"${past.length && past.length <= 5 ? ' open' : ''}><summary>주문 내역 ${past.length}건</summary>${past.length ? `<div class="nt-scroll"><table class="nt-tbl">
        <thead><tr><th>시각</th><th>종목</th><th>구분</th><th>방식</th><th>수량</th><th>체결가</th><th>결과</th></tr></thead>
        <tbody>${past.slice(0, 60).map(o => `<tr><td>${tm(o.ft || o.t)}</td><td><b>${esc(o.name)}</b></td><td class="${o.side === 'buy' ? 'up' : 'down'}">${o.side === 'buy' ? '매수' : '매도'}</td>
          <td>${OT[o.type]}${o.type === 'mkt' ? '' : ' ' + cur(o.code, o.px)}</td><td>${num(o.qty)}주</td><td>${o.st === 'done' ? cur(o.code, o.fp) : '–'}</td>
          <td>${o.st === 'done' ? (o.pnl != null ? `<b class="${tone(o.pnl)}">${won(o.pnl)}</b>` : o.open === 'short' ? '공매도 시작' : '체결') : `<span class="nt-warn" title="${esc(o.why || '')}">${OS[o.st]}${o.why ? ' · ' + esc(o.why) : ''}</span>`}</td></tr>`).join('')}</tbody></table></div>` : '<p class="nt-empty">아직 끝난 주문이 없어요.</p>'}</details>
      ${rules()}
      <div class="nt-row nt-end"><button class="nt-btn danger" data-act="reset-paper">모의계좌 초기화</button></div>`;
  }
  const rules = () => `<details class="card nt-fold"><summary>체결 규칙</summary><ul class="nt-rules">
    <li><b>체결 시간</b> 실제 장이 열려 있을 때만 체결돼요. 국내는 평일 09:00~15:30, 미국은 한국 시각 밤 11:30~새벽 6:00(서머타임에는 한 시간씩 빨라요).</li>
    <li><b>시장가</b> 장중에는 그 순간 가격에 바로 체결돼요. 장이 닫혀 있으면 다음 장 첫 가격에 체결돼요.</li>
    <li><b>예약가</b> 살 때는 가격이 예약가 아래로 내려오면, 팔 때는 예약가 위로 올라가면 체결돼요.</li>
    <li><b>손절가</b> 새로 사거나 공매도할 때 꼭 같이 정해요. 체결되면 손절 주문이 자동으로 걸리고, 가격이 닿으면 바로 정리돼요. 손절 주문을 직접 취소하면 그 매매는 "계획 이탈"로 남아요.</li>
    <li><b>공매도</b> 갖고 있지 않은 종목을 "매도"하면 공매도예요. 먼저 팔고 나중에 사서 갚아요. 내리면 벌고 오르면 잃어요. 판 돈은 묶이고, 같은 금액이 증거금으로 더 묶여요.</li>
    <li><b>미국 주식</b> 가격은 달러로 보이고, 체결될 때 환율로 원화 계좌에서 빠져요. 그래서 손익에 환율 변동도 들어가요. 1주 단위로만 거래돼요.</li>
    <li><b>사이트를 꺼 둔 동안</b> 다시 열면 그사이 분 단위 시세로 체결됐는지 따져요. 일주일 넘게 지난 날은 그날의 시가·고가·저가로 따져요.</li>
    <li><b>빠진 것</b> 수수료, 세금, 공매도 이자, 환전 수수료, 호가 단위, 상·하한가, 거래 정지는 계산하지 않아요.</li>
    <li><b>매매일지</b> 팔거나 공매도를 갚으면 손익이 매매일지에 자동으로 적히고, 연결한 가설 성적에 더해져요.</li></ul></details>`;

  // ── 화면: 매매일지 ──
  function vTrade() {
    const T = today(), chips = [['today', '오늘'], ['month', '이번 달'], ['all', '전체']];
    const list = db.trades.filter(t => tf === 'all' || (tf === 'today' ? t.date === T : t.date.slice(0, 7) === T.slice(0, 7)))
      .sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
    const s = tstat(list);
    return `<div class="nt-bar">
        <div class="nt-chips">${chips.map(([k, n]) => `<button class="nt-chip${tf === k ? ' on' : ''}" data-act="tf" data-k="${k}">${n}</button>`).join('')}</div>
        <button class="nt-btn pri" data-act="new-trade">실제 매매 기록</button></div>
      <div class="card nt-flush">${list.length ? `<div class="nt-scroll"><table class="nt-tbl nt-trades">
        <thead><tr><th>날짜</th><th>종목</th><th>손익</th><th>근거 가설</th><th>복기</th></tr></thead>
        <tbody>${list.map(t => `<tr data-act="edit-trade" data-id="${t.id}" title="눌러서 수정·복기">
          <td>${t.date.slice(5)}</td><td><b>${esc(t.sym)}</b> <small>${esc(t.side)}</small>${t.plan ? '' : ' <span class="nt-flag">계획 이탈</span>'}</td>
          <td class="${tone(t.pnl)}"><b>${won(t.pnl)}</b></td>
          <td class="nt-clip" title="${esc(hypName(t.hid))}">${t.hid ? esc(hypName(t.hid)) : '<span class="nt-warn">근거 없음</span>'}</td>
          <td class="nt-clip" title="${esc(t.review)}">${esc(t.review) || '<span class="nt-warn">복기 전</span>'}</td></tr>`).join('')}</tbody>
        <tfoot><tr><th colspan="2">${s.n}건 · ${s.w}승 ${s.d}무 ${s.l}패</th><td class="${tone(s.sum)}">${won(s.sum)}</td><td colspan="2">승률 ${s.win} · 손익비 ${s.ratio}</td></tr></tfoot>
        </table></div>` : '<p class="nt-empty">이 기간에는 매매 기록이 없어요. 모의투자에서 팔면 여기에 자동으로 쌓여요.</p>'}</div>`;
  }

  // ── 화면: 분석 ──
  function vStat() {
    const J = judged(), T = tstat(db.trades);
    const cmp = (name, a, b, la, lb) => {
      const row = (lab, s) => `<tr><th>${lab}</th><td>${s.n}건</td><td>${s.win}</td><td class="${tone(s.avg)}">${s.n ? won(s.avg) : '–'}</td><td class="${tone(s.sum)}">${s.n ? won(s.sum) : '–'}</td></tr>`;
      return `<div class="card"><h3>${name}</h3><div class="nt-scroll"><table class="nt-tbl">
        <thead><tr><th></th><th>매매</th><th>승률</th><th>평균 손익</th><th>합계</th></tr></thead>
        <tbody>${row(la, a)}${row(lb, b)}</tbody></table></div></div>`;
    };
    const cal = CONF.map(c => {
      const g = J.filter(h => h.conf === c); if (!g.length) return '';
      const real = Math.round(g.filter(h => h.status === 'hit').length / g.length * 100), gap = real - c;
      const say = Math.abs(gap) <= 10 ? '확신과 비슷' : gap < 0 ? '과신' : '과소평가';
      return `<tr><th>확신 ${c}%</th><td>${g.length}개</td><td>${real}%</td><td>${gap > 0 ? '+' : ''}${gap}%p · ${say}</td></tr>`;
    }).join('');
    const snaps = [...db.snaps].sort((a, b) => b.date.localeCompare(a.date));
    return `${J.length < 10 || T.n < 20 ? '<p class="nt-note">기록이 적을 때는 숫자가 우연일 수 있어요. 가설 10개, 매매 20건이 쌓이기 전에는 참고만 해 주세요.</p>' : ''}
      <div class="nt-two">
        ${cmp('근거 있는 매매 vs 없는 매매', tstat(db.trades.filter(t => t.hid)), tstat(db.trades.filter(t => !t.hid)), '가설 연결', '가설 없음')}
        ${cmp('계획대로 한 매매 vs 벗어난 매매', tstat(db.trades.filter(t => t.plan)), tstat(db.trades.filter(t => !t.plan)), '계획대로', '계획 이탈')}
      </div>
      <div class="card"><h3>내 확신은 얼마나 정확한가</h3>
        ${cal ? `<div class="nt-scroll"><table class="nt-tbl"><thead><tr><th></th><th>판정</th><th>실제 적중률</th><th>차이</th></tr></thead><tbody>${cal}</tbody></table></div>`
              : '<p class="nt-empty">가설을 판정하면 확신도별로 실제 적중률이 나와요.</p>'}
      </div>
      <details class="card nt-fold"><summary>실제 계좌 기록 ${snaps.length}건</summary>
        <div class="nt-bar"><p class="nt-note">실제 계좌의 원금과 평가액을 가끔 적어 두면 수익률 흐름이 남아요.</p><button class="nt-btn" data-act="new-snap">계좌 기록</button></div>
        ${snaps.length ? `<div class="nt-scroll"><table class="nt-tbl">
        <thead><tr><th>날짜</th><th>원금</th><th>평가액</th><th>평가손익</th><th>수익률</th><th></th></tr></thead>
        <tbody>${snaps.map(x => { const g = x.value - x.base; return `<tr><td>${x.date}</td><td>${num(x.base)}원</td><td>${num(x.value)}원</td>
          <td class="${tone(g)}">${won(g)}</td><td class="${tone(g)}">${x.base ? pct(g / x.base) : '–'}</td>
          <td><button class="nt-btn sm" data-act="del" data-kind="snaps" data-id="${x.id}">삭제</button></td></tr>`; }).join('')}</tbody></table></div>` : ''}</details>
      <details class="card nt-fold"><summary>백업 (내보내기 · 가져오기)</summary>
        <div class="nt-bar"><p class="nt-note">기록은 이 브라우저에만 저장돼요. 브라우저 데이터를 지우면 같이 사라지니까 가끔 내보내 두세요.</p>
        <div class="nt-row"><button class="nt-btn" data-act="export">내보내기</button><button class="nt-btn" data-act="import">가져오기</button>
        <input type="file" id="ntFile" accept="application/json,.json" hidden></div></div></details>`;
  }

  // ── 입력 창 ──
  const fld = (label, inner, hint = '') => `<label class="nt-f"><span>${label}</span>${inner}${hint ? `<small>${hint}</small>` : ''}</label>`;
  const dlgEnd = (kind, id) => `<div class="nt-dlgend">
      ${id ? `<button type="button" class="nt-btn danger" data-act="del" data-kind="${kind}" data-id="${id}">삭제</button>` : '<span></span>'}
      <div class="nt-row"><button type="button" class="nt-btn" data-act="close">취소</button><button class="nt-btn pri">저장</button></div></div>`;
  const more = (label, inner, isOpen) => `<details class="nt-more"${isOpen ? ' open' : ''}><summary>${label}</summary>${inner}</details>`;
  function open(html) { const d = root.querySelector('#ntDlg'); d.innerHTML = html; d.showModal(); }

  function fHyp(id) {
    const h = db.hyps.find(x => x.id === id) || { text: '', basis: '', rule: '', due: addDays(7), conf: 70, tags: [] };
    open(`<form data-form="hyp" data-id="${id || ''}"><h3>${id ? '가설 수정' : '가설 세우기'}</h3>
      ${fld('가설', `<textarea name="text" rows="2" required placeholder="예: 다음 주 금요일까지 삼성전자는 18만 원을 넘는다">${esc(h.text)}</textarea>`)}
      ${fld('판정 기준', `<textarea name="rule" rows="2" required placeholder="어떻게 되면 맞고, 어떻게 되면 틀린 건지">${esc(h.rule)}</textarea>`, '결과를 보기 전에 정해 둬야 나중에 끼워 맞추지 않아요.')}
      <div class="nt-2">${fld('판정 기한', `<input type="date" name="due" required value="${h.due}">`)}
      ${fld('확신도', `<select name="conf">${CONF.map(c => `<option value="${c}"${c === h.conf ? ' selected' : ''}>${c}%</option>`).join('')}</select>`)}</div>
      ${more('근거·태그 더 적기 (선택)', `${fld('근거', `<textarea name="basis" rows="3" placeholder="왜 그렇게 생각하는지">${esc(h.basis)}</textarea>`)}
        ${fld('태그', `<input name="tags" value="${esc(h.tags.join(', '))}" placeholder="쉼표로 구분: 반도체, 수급">`)}`, h.basis || h.tags.length)}
      ${dlgEnd('hyps', id)}</form>`);
  }
  function fJudge(id) {
    const h = db.hyps.find(x => x.id === id); if (!h) return;
    const cur = h.status === 'open' ? '' : h.status;
    open(`<form data-form="judge" data-id="${id}"><h3>가설 판정</h3>
      <div class="nt-quote"><b>${esc(h.text)}</b><small>판정 기준: ${esc(h.rule)}</small></div>
      <div class="nt-radio">${[['hit', '맞음'], ['miss', '틀림'], ['void', '판단 불가']].map(([k, n]) =>
        `<label><input type="radio" name="status" value="${k}" required${cur === k ? ' checked' : ''}><span>${n}</span></label>`).join('')}</div>
      ${fld('배운 점', `<textarea name="lesson" rows="4" placeholder="근거 중 무엇이 맞았고 무엇이 틀렸는지, 다음에 무엇을 다르게 할지">${esc(h.lesson)}</textarea>`)}
      <div class="nt-dlgend">${cur ? `<button type="button" class="nt-btn" data-act="reopen" data-id="${id}">진행 중으로 되돌리기</button>` : '<span></span>'}
      <div class="nt-row"><button type="button" class="nt-btn" data-act="close">취소</button><button class="nt-btn pri">저장</button></div></div></form>`);
  }
  const hypOptions = sel => [...db.hyps].sort((a, b) => (a.status === 'open' ? 0 : 1) - (b.status === 'open' ? 0 : 1) || b.created.localeCompare(a.created))
    .map(h => `<option value="${h.id}"${h.id === sel ? ' selected' : ''}>[${ST[h.status]}] ${esc(h.text.slice(0, 40))}</option>`).join('');
  function fTrade(id, hid) {
    const t = db.trades.find(x => x.id === id) || { date: today(), sym: '', side: '매수', pnl: '', hid: hid || null, why: '', plan: true, review: '' };
    open(`<form data-form="trade" data-id="${id || ''}"><h3>${id ? '매매 수정 · 복기' : '실제 매매 기록'}</h3>
      <div class="nt-2">${fld('날짜', `<input type="date" name="date" required value="${t.date}">`)}
      ${fld('종목명', `<input name="sym" required value="${esc(t.sym)}">`)}</div>
      <div class="nt-2">${fld('손익 (원)', `<input type="number" name="pnl" required step="1" value="${t.pnl}" placeholder="손실은 -로">`)}
      ${fld('근거 가설', `<select name="hid"><option value="">없음</option>${hypOptions(t.hid)}</select>`)}</div>
      <label class="nt-check"><input type="checkbox" name="plan"${t.plan ? ' checked' : ''}><span>계획대로 매매했어요 (들어간 가격, 손절, 익절 모두)</span></label>
      ${fld('복기', `<textarea name="review" rows="3" placeholder="잘한 점, 아쉬운 점, 다음에 바꿀 점">${esc(t.review)}</textarea>`)}
      ${more('포지션·진입 이유 (선택)', `<div class="nt-2">${fld('포지션', `<input name="side" value="${esc(t.side)}" list="ntSides"><datalist id="ntSides"><option>매수</option><option>매도</option></datalist>`)}
        ${fld('진입 이유', `<input name="why" value="${esc(t.why)}" placeholder="들어간 순간의 이유 한 줄">`)}</div>`, t.why)}
      ${dlgEnd('trades', id)}</form>`);
  }
  function fSnap() {
    open(`<form data-form="snap"><h3>실제 계좌 기록</h3>
      ${fld('날짜', `<input type="date" name="date" required value="${today()}">`)}
      <div class="nt-2">${fld('원금 (원)', `<input type="number" name="base" required min="0" step="1">`)}
      ${fld('현재 평가액 (원)', `<input type="number" name="value" required min="0" step="1">`)}</div>
      ${dlgEnd('snaps', '')}</form>`);
  }

  // ── 모의 주문 창 ──
  let OD = null;      // 지금 주문 창에서 고른 종목 { code, name, q }
  function fCash() {
    const P = db.paper, a = acctNow(), min = Math.max(100000, Math.ceil(P.cash0 - a.free));
    open(`<form data-form="cash"><h3>시작 금액 바꾸기</h3>
      ${fld('시작 금액 (원)', `<input type="number" name="cash0" required min="${min}" step="10000" value="${P.cash0}">`, `금액을 바꾸면 그만큼 현금이 늘거나 줄고, 수익률도 새 금액 기준으로 다시 계산돼요.${min > 100000 ? ` 이미 쓴 돈이 있어서 ${num(min)}원 아래로는 못 내려요.` : ''}`)}
      ${dlgEnd('', '')}</form>`);
  }
  function loadTop(us) {
    const box = root.querySelector('#ntTop'); if (!box) return;
    box.dataset.us = us ? '1' : '';
    const head = `<div class="nt-chips"><button type="button" class="nt-chip${us ? '' : ' on'}" data-act="topmk" data-k="">국내</button><button type="button" class="nt-chip${us ? ' on' : ''}" data-act="topmk" data-k="1">미국</button>
      <small>${us ? '미국 시가총액 상위' : '오늘 거래대금 상위'}</small></div>`;
    box.innerHTML = head;
    Paper.top(us).then(items => {
      if (!root.contains(box) || (box.dataset.us === '1') !== !!us) return;
      box.innerHTML = head + items.map(x => `<button type="button" data-act="pick" data-code="${x.code}" data-name="${esc(x.name)}"><b>${esc(x.name)}</b><small><em class="${tone(x.r)}">${x.r > 0 ? '+' : ''}${x.r}%</em> · ${esc(x.val)}</small></button>`).join('');
    });
  }
  function fOrder({ code, name, side, hid } = {}) {
    if (!db.paper) { sub = 'paper'; render(); return; }
    OD = code ? { code, name, q: PX[code] || null } : null;
    const h = hid && db.hyps.find(x => x.id === hid);
    open(`<form data-form="order"><h3>모의 주문</h3>
      <div class="nt-f"><span>종목</span>
        <div class="nt-pick" id="ntPick"></div>
        <input type="search" id="ntSq" placeholder="종목 이름이나 티커로 검색 (삼성전자, 엔비디아, TSLA)" autocomplete="off"${code ? ' hidden' : ''}>
        <div class="nt-sres" id="ntSres"></div><div class="nt-sres" id="ntTop"></div></div>
      <div class="nt-radio two">${[['buy', '매수'], ['sell', '매도']].map(([k, n]) => `<label><input type="radio" name="side" value="${k}"${(side || 'buy') === k ? ' checked' : ''}><span>${n}</span></label>`).join('')}</div>
      <div class="nt-radio" id="ntType">${[['mkt', '시장가'], ['lmt', '예약가'], ['stop', '손절가']].map(([k, n]) => `<label data-t="${k}"><input type="radio" name="type" value="${k}"${k === 'mkt' ? ' checked' : ''}><span>${n}</span></label>`).join('')}</div>
      <div class="nt-2" id="ntPxRow" hidden>${fld('<i id="ntPxL">예약가</i>', `<input type="number" name="px" min="0.01" step="any">`)}
        ${fld('유효 기간', `<select name="tif"><option value="day">오늘 장 마감까지</option><option value="gtc" selected>정한 날까지</option></select>`)}</div>
      <div id="ntUntilRow" hidden>${fld('언제까지', `<input type="date" name="until" value="${h && h.due > today() ? h.due : addDays(14)}" min="${today()}">`, '이날 장이 끝날 때까지 체결되지 않으면 주문이 사라져요.')}</div>
      <div class="nt-2">${fld('수량 (주)', `<input type="number" name="qty" required min="1" step="1">`)}
        ${fld('금액으로 넣기 (원)', `<input type="number" id="ntAmt" min="0" step="10000" placeholder="1000000">`, '금액을 넣으면 수량을 대신 계산해 줘요.')}</div>
      <div id="ntSlRow" class="nt-sl" hidden>${fld('손절가 · 예상과 다르게 가면 여기서 정리', `<input type="number" name="sl" min="0.01" step="any">`)}
        <div class="nt-row"><button type="button" class="nt-btn sm" data-act="sl" data-k="3">3%</button><button type="button" class="nt-btn sm" data-act="sl" data-k="5">5%</button><button type="button" class="nt-btn sm" data-act="sl" data-k="10">10%</button>
        <button type="button" class="nt-btn sm" data-act="size1" title="손절가에 닿았을 때 잃는 돈이 계좌의 1%가 되는 수량">계좌의 1%만 잃게 수량 맞추기</button></div></div>
      ${fld('연결할 가설', `<select name="hid"><option value="">없음</option>${hypOptions(hid || null)}</select>`)}
      <p class="nt-hint" id="ntHint"></p>
      <div class="nt-dlgend"><span></span><div class="nt-row"><button type="button" class="nt-btn" data-act="close">취소</button><button class="nt-btn pri" id="ntSend">주문하기</button></div></div></form>`);
    orderSync();
    if (code) Paper.quotes([code]).then(q => { if (OD && OD.code === code && q[code]) { OD.q = PX[code] = q[code]; setOpen(code, q[code]); orderSync(); } });
    else { loadTop(false); root.querySelector('#ntSq').focus(); }
  }
  // 지금 고른 종목·방향이 무엇을 하는 주문인지: 새로 사기 / 보유 팔기 / 공매도 시작 / 공매도 갚기
  function orderMode(side) {
    const a = acctNow(), h = OD && a.st.pos[OD.code], q = h ? h.qty : 0;
    if (side === 'buy') return q < 0 ? { k: 'cover', max: a.av.cover[OD.code] || 0, a } : { k: 'long', a };
    return q > 0 ? { k: 'sell', max: a.av.sell[OD.code] || 0, a } : { k: 'short', a };
  }
  // 주문 창의 안내 문구와 보이는 칸을 지금 입력에 맞춘다 (입력값은 건드리지 않는다)
  function orderSync() {
    const f = root.querySelector('form[data-form="order"]'); if (!f) return;
    const v = Object.fromEntries(new FormData(f)), q = OD && OD.q, m = OD ? orderMode(v.side) : { k: 'long', a: acctNow() }, a = m.a;
    const entry = m.k === 'long' || m.k === 'short', C = OD && OD.code, us = !!C && US(C), fx = q && q.fx || 1, $ = x => cur(C, x);
    f.querySelector('#ntPick').innerHTML = OD ? `<b>${esc(OD.name)}</b> <small>${esc(us ? C.split('.')[0] + ' · 미국' : C)}</small>${q ? ` <span>${$(q.p)} <em class="${tone(q.p - q.pc)}">${pct(q.p / q.pc - 1)}</em></span>` : ' <span>시세 받는 중…</span>'}
      <button type="button" class="nt-btn sm" data-act="repick">다른 종목</button>` : '';
    f.querySelector('#ntSq').hidden = !!OD; f.querySelector('#ntTop').hidden = !!OD;
    f.querySelector('#ntType [data-t="stop"]').hidden = entry;                 // 손절가 주문은 가진 것을 정리할 때만
    if (entry && v.type === 'stop') { f.type.value = 'lmt'; v.type = 'lmt'; }
    f.querySelector('#ntPxRow').hidden = v.type === 'mkt';
    f.querySelector('#ntUntilRow').hidden = v.type === 'mkt' || v.tif !== 'gtc';
    f.querySelector('#ntPxL').textContent = (v.type === 'stop' ? '손절가' : '예약가') + (us ? ' (달러)' : ' (원)');
    f.querySelector('#ntSlRow').hidden = !entry || !OD;
    f.sl.required = entry && !!OD;
    const price = v.type === 'mkt' ? (q ? q.p : 0) : +v.px || 0, qty = Math.floor(+v.qty || 0), cost = price * qty * fx, sl = +v.sl || 0;
    let msg = '', bad = false;
    if (!OD) msg = '';
    else if (!q) msg = '시세를 받고 있어요.';
    else {
      const L = [], up = m.k === 'long' || m.k === 'cover';       // 사는 주문인가
      if (m.k === 'short') L.push('<b>공매도</b>예요. 먼저 팔고 나중에 사서 갚아요. <b>내리면 벌고 오르면 잃어요.</b>');
      if (m.k === 'cover') L.push(`공매도한 ${num(m.max)}주를 <b>사서 갚는</b> 주문이에요.`);
      if (v.type === 'mkt') L.push(q.open ? `장이 열려 있어서 <b>지금 가격 ${$(q.p)} 근처에 바로 체결</b>돼요.` : `지금은 ${us ? '미국 ' : ''}장이 닫혀 있어요. <b>다음 장이 열리면 첫 가격</b>에 체결돼요.`);
      else if (!price) L.push(v.type === 'stop' ? '손절가를 넣어 주세요.' : '예약가를 넣어 주세요.');
      else {
        const below = v.type === 'stop' ? !up : up;                 // 가격이 내려와야 체결되는 주문인가
        L.push(`가격이 <b>${$(price)} ${below ? '아래로 내려오면' : '위로 올라가면'}</b> ${up ? '사요' : '팔아요'}${v.type === 'stop' ? ' (손절)' : ''}.${q.open ? '' : ' 장이 열린 뒤부터 따져요.'}`);
        if (q.open && (below ? q.p <= price : q.p >= price)) L.push('지금 가격이 이미 조건에 맞아서 <b>바로 체결</b>돼요.');
      }
      if (entry) {
        L.push(`주문 금액 ${us ? '약 ' : ''}${num(cost)}원${us ? ` (환율 ${num(fx)}원)` : ''} · 쓸 수 있는 현금 ${num(a.free)}원${a.total ? ` · 계좌의 ${(cost / a.total * 100).toFixed(1)}%` : ''}${m.k === 'short' ? '<br>공매도는 같은 금액이 증거금으로 더 묶여요.' : ''}`);
        if (qty && cost > a.free) { L.push('<b class="up">현금이 모자라요.</b>'); bad = true; }
        if (!sl) L.push('손절가를 넣어야 주문할 수 있어요.');
        else if (price && (m.k === 'long' ? sl >= price : sl <= price)) { L.push(`<b class="up">손절가는 ${m.k === 'long' ? '사는 가격보다 낮아야' : '파는 가격보다 높아야'} 해요.</b>`); bad = true; }
        else if (price && qty) { const loss = Math.abs(price - sl) * qty * fx; L.push(`틀리면 잃는 돈 <b class="down">${num(loss)}원</b> (계좌의 ${(loss / a.total * 100).toFixed(2)}%, 손절폭 ${(Math.abs(price - sl) / price * 100).toFixed(1)}%)`); }
      } else {
        L.push(`${m.k === 'sell' ? '보유' : '공매도'} ${num(m.max)}주 중 ${num(qty)}주 ${m.k === 'sell' ? '매도' : '갚기'}`);
        if (m.max <= 0) { L.push('<b class="up">다른 대기 주문에 수량이 모두 묶여 있어요.</b>'); bad = true; }
        else if (qty > m.max) { L.push(`<b class="up">${m.k === 'sell' ? '가진' : '갚을'} 수량보다 많아요.</b>`); bad = true; }
      }
      msg = L.join('<br>');
    }
    f.querySelector('#ntHint').innerHTML = msg;
    f.querySelector('#ntSend').disabled = bad || !OD || !q;
  }
  // 손절가 빠른 입력(3·5·10%)과 '계좌의 1%만 잃게' 수량 맞추기
  function orderHelp(act, k) {
    const f = root.querySelector('form[data-form="order"]'); if (!f || !OD || !OD.q) return;
    const m = orderMode(f.side.value), price = f.type.value === 'mkt' ? OD.q.p : +f.px.value || OD.q.p, fx = OD.q.fx || 1;
    if (act === 'sl') f.sl.value = rnd(OD.code, price * (1 + (m.k === 'short' ? 1 : -1) * k / 100));
    else { const sl = +f.sl.value; if (sl > 0 && sl !== price) f.qty.value = Math.max(1, Math.min(Math.floor(m.a.total * 0.01 / (Math.abs(price - sl) * fx)), Math.floor(m.a.free / (price * fx)))) || ''; }
    orderSync();
  }
  let sqT = 0;
  function onInput(e) {
    if (e.target.id === 'ntHq') { hq = e.target.value.trim(); root.querySelector('#ntHypList').innerHTML = hypList(); return; }
    const f = e.target.closest('form[data-form="order"]'); if (!f) return;
    if (e.target.id === 'ntSq') {
      clearTimeout(sqT);
      const q = e.target.value.trim(), box = f.querySelector('#ntSres');
      if (!q) { box.innerHTML = ''; return; }
      sqT = setTimeout(async () => {
        const items = await Paper.search(q);
        if (f.querySelector('#ntSq').value.trim() !== q) return;
        box.innerHTML = items.length ? items.map(x => `<button type="button" data-act="pick" data-code="${x.code}" data-name="${esc(x.name)}"><b>${esc(x.name)}</b><small>${x.us ? '' : x.code + ' · '}${esc(x.market)}</small></button>`).join('') : '<p class="nt-note">찾는 종목이 없어요. 국내와 미국 주식만 돼요.</p>';
      }, 250);
      return;
    }
    if (e.target.id === 'ntAmt') {       // 금액 → 수량
      const price = (f.type.value === 'mkt' ? (OD && OD.q ? OD.q.p : 0) : +f.px.value || 0) * (OD && OD.q && OD.q.fx || 1);
      if (price > 0 && +e.target.value > 0) f.qty.value = Math.floor(+e.target.value / price) || '';
    }
    orderSync();
  }
  async function pick(code, name) {
    OD = { code, name, q: PX[code] || null };
    const f = root.querySelector('form[data-form="order"]'); if (f) { f.querySelector('#ntSres').innerHTML = ''; f.querySelector('#ntSq').value = ''; }
    orderSync();
    const q = await Paper.quotes([code]);
    if (OD && OD.code === code && q[code]) { OD.q = PX[code] = q[code]; setOpen(code, q[code]); orderSync(); }
  }

  /* 체결·만료된 주문을 알리고 뒤처리한다.
   *   새로 산(공매도한) 주문이 체결되면 함께 적은 손절가로 손절 주문을 자동으로 건다.
   *   정리(매도·갚기)가 체결되면 손익을 매매일지에 적는다. 손절 주문을 직접 취소했던 종목이면 '계획 이탈'.
   *   포지션이 줄어 남는 손절 주문은 지운다. */
  function afterSettle(changed) {
    if (!changed.length) return;
    const P = db.paper; P.broke = P.broke || {};
    const KIND = { long: '매수', short: '공매도' };
    const msgs = changed.map(o => {
      const act = o.open ? KIND[o.open] : o.close === 'short' ? '공매도 갚기' : o.side === 'buy' ? '매수' : '매도', what = `${esc(o.name)} ${num(o.qty)}주 ${act}`;
      if (o.st !== 'done') return `${what} 주문 ${OS[o.st]}${o.why ? ' · ' + esc(o.why) : ''}`;
      let extra = '';
      if (o.open && o.sl) {
        P.orders.push({ id: uid(), t: o.ft, sd: null, code: o.code, name: o.name, side: o.open === 'long' ? 'sell' : 'buy', type: 'stop', px: o.sl, ref: o.sl, rfx: o.fx || null, qty: o.qty,
          tif: 'gtc', until: addDays(180), hid: o.hid || null, st: 'wait', auto: true, parent: o.id, intent: 'close' });
        extra = ` · 손절 주문 ${cur(o.code, o.sl)} 자동으로 걸림`;
      }
      if (o.close && !db.trades.some(t => t.oid === o.id)) {
        const broke = !!P.broke[o.code], byStop = o.type === 'stop';
        db.trades.push({ id: uid(), oid: o.id, paper: true, date: Paper.dash(Paper.stamp(o.ft).slice(0, 8)), sym: o.name, side: o.close === 'short' ? '모의 공매도' : '모의 매도', pnl: o.pnl, hid: o.hid || null,
          why: `${OT[o.type]} ${cur(o.code, o.fp)} × ${num(o.qty)}주 (평균 ${o.close === 'short' ? '공매도가' : '매수가'} ${cur(o.code, o.avg)})${byStop ? ' · 손절 규칙대로 정리' : ''}${broke ? ' · 손절 주문을 직접 취소했던 매매' : ''}`,
          plan: !broke, review: '' });
        extra = ` · 손익 <b class="${tone(o.pnl)}">${won(o.pnl)}</b>${byStop ? ' (손절)' : ''}`;
      }
      return `<b>${what} 체결</b> · ${cur(o.code, o.fp)} (${tm(o.ft)})${extra}`;
    });
    // 포지션보다 많이 남은 손절 주문 정리
    const st = Paper.state(P);
    for (const code of new Set(changed.map(o => o.code))) {
      const h = st.pos[code], left = h ? Math.abs(h.qty) : 0, side = h && h.qty < 0 ? 'buy' : 'sell';
      if (!h) delete P.broke[code];
      let sum = 0;
      P.orders.filter(o => o.st === 'wait' && o.code === code && o.type === 'stop').sort((a, b) => a.t - b.t).forEach(o => {
        if (!h || o.side !== side || sum + o.qty > left) Object.assign(o, { st: 'cancel', ft: Date.now(), why: '포지션을 정리해서 자동 취소' }); else sum += o.qty;
      });
    }
    flash = msgs.join('<br>');
    save();
  }
  let busy = false, tickN = 0;
  async function tick(force) {
    if (!db.paper || Paper.off || busy) return;
    busy = true;
    try {
      const st = Paper.state(db.paper), wait = db.paper.orders.filter(o => o.st === 'wait');
      const codes = [...new Set([...Object.keys(st.pos), ...wait.map(o => o.code), US_REF])];
      if (typeof Quote !== 'undefined') { await Quote.load(); const k = Quote.kr('KOSPI'); if (k) { mktOpen = k.open; if (!db.paper.k0) { db.paper.k0 = k.p; save(); } } }
      Object.assign(PX, await Paper.quotes(codes));
      if (PX[US_REF]) usOpen = PX[US_REF].open;
      if (wait.length && (force || tickN++ % 2 === 0)) afterSettle(await Paper.settle(db.paper));     // 대기 주문 판정은 두 번에 한 번
    } finally { busy = false; }
    const d = root.querySelector('#ntDlg');
    if (d && !d.open && (sub === 'paper' || force)) render();
  }

  // ── 이벤트 ──
  async function onSubmit(e) {
    const f = e.target.closest('form[data-form]'); if (!f) return;
    e.preventDefault();
    const v = Object.fromEntries(new FormData(f)), id = f.dataset.id;
    const put = (arr, rec) => { const i = arr.findIndex(x => x.id === id); if (i >= 0) arr[i] = { ...arr[i], ...rec }; else arr.push({ id: uid(), ...rec }); };
    if (f.dataset.form === 'hyp') {
      put(db.hyps, { text: v.text.trim(), basis: v.basis.trim(), rule: v.rule.trim(), due: v.due, conf: +v.conf,
        tags: v.tags.split(',').map(s => s.trim().replace(/^#/, '')).filter(Boolean),
        ...(id ? {} : { status: 'open', lesson: '', created: today(), closed: null }) });
      sub = 'hyp'; if (!id) hf = 'open';
    } else if (f.dataset.form === 'judge') {
      put(db.hyps, { status: v.status, lesson: v.lesson.trim(), closed: today() });
    } else if (f.dataset.form === 'trade') {
      put(db.trades, { date: v.date, sym: v.sym.trim(), side: v.side.trim() || '매수', pnl: Math.round(+v.pnl) || 0, hid: v.hid || null,
        why: v.why.trim(), plan: 'plan' in v, review: v.review.trim() });
    } else if (f.dataset.form === 'snap') {
      put(db.snaps, { date: v.date, base: +v.base, value: +v.value });
    } else if (f.dataset.form === 'cash') {
      db.paper.cash0 = Math.round(+v.cash0);
    } else if (f.dataset.form === 'paper-start') {
      const k = typeof Quote !== 'undefined' && Quote.kr('KOSPI');
      db.paper = { cash0: Math.round(+v.cash0), start: today(), k0: k ? k.p : null, orders: [] };
      flash = '';
    } else if (f.dataset.form === 'order') {
      if (!OD || !OD.q || f.querySelector('#ntSend').disabled) return;
      const mode = orderMode(v.side).k;
      const C = OD.code, qty = Math.floor(+v.qty), px = v.type === 'mkt' ? null : rnd(C, +v.px);
      if (!(qty > 0) || (v.type !== 'mkt' && !(px > 0))) return;
      db.paper.orders.push({ id: uid(), t: Date.now(), sd: OD.q.open ? Paper.dash(Paper.stamp(Date.now(), C).slice(0, 8)) : null, code: C, name: OD.name, side: v.side, type: v.type, px, ref: OD.q.p, rfx: OD.q.fx || null, qty,
        tif: v.type === 'mkt' ? 'gtc' : v.tif, until: v.type === 'mkt' ? addDays(10) : v.tif === 'gtc' ? v.until : null, hid: v.hid || null, st: 'wait',
        sl: mode === 'long' || mode === 'short' ? rnd(C, +v.sl) || null : null, intent: mode === 'long' || mode === 'short' ? 'open' : 'close' });
      save(); sub = 'paper'; flash = `${esc(OD.name)} ${num(qty)}주 ${{ long: '매수', sell: '매도', short: '공매도', cover: '공매도 갚기' }[mode]} 주문을 냈어요. 체결되면 여기에 알려 드릴게요.`;
      root.querySelector('#ntDlg').close();
      render(); await tick(true);
      return;
    }
    save(); render();
  }

  function onClick(e) {
    const b = e.target.closest('[data-act]'); if (!b) return;
    const a = b.dataset.act, id = b.dataset.id;
    if (b.closest('summary')) e.preventDefault();                 // 접힌 카드 제목 안의 버튼은 카드를 펼치지 않는다
    if (a === 'sub') { sub = b.dataset.k; flash = sub === 'paper' ? flash : ''; render(); if (sub === 'paper') tick(true); }
    else if (a === 'hf') { hf = b.dataset.k; render(); }
    else if (a === 'tf') { tf = b.dataset.k; render(); }
    else if (a === 'tag') { hq = '#' + b.dataset.k; hf = 'all'; render(); }
    else if (a === 'new-hyp') fHyp();
    else if (a === 'edit-hyp') fHyp(id);
    else if (a === 'judge') fJudge(id);
    else if (a === 'new-trade') fTrade(null, b.dataset.hid);
    else if (a === 'edit-trade') fTrade(id);
    else if (a === 'new-snap') fSnap();
    else if (a === 'order') fOrder({ code: b.dataset.code, name: b.dataset.name, side: b.dataset.side, hid: b.dataset.hid });
    else if (a === 'pick') pick(b.dataset.code, b.dataset.name);
    else if (a === 'topmk') loadTop(!!b.dataset.k);
    else if (a === 'cash') fCash();
    else if (a === 'sl' || a === 'size1') orderHelp(a, +b.dataset.k);
    else if (a === 'repick') { OD = null; orderSync(); root.querySelector('#ntSq').focus(); }
    else if (a === 'cancel-order') { const o = db.paper.orders.find(x => x.id === id); if (!o || o.st !== 'wait') return;
      if (o.type === 'stop' && Paper.state(db.paper).pos[o.code]) {          // 손절 주문 취소는 규칙 위반으로 남는다: 두 번 눌러야 취소
        if (!b.dataset.armed) { b.dataset.armed = '1'; b.textContent = '취소하면 "계획 이탈"로 남아요'; return; }
        (db.paper.broke = db.paper.broke || {})[o.code] = true; o.why = '직접 취소 (계획 이탈)';
      }
      o.st = 'cancel'; o.ft = Date.now(); save(); render(); }
    else if (a === 'close') root.querySelector('#ntDlg').close();
    else if (a === 'reopen') { const h = db.hyps.find(x => x.id === id); h.status = 'open'; h.closed = null; save(); render(); }
    else if (a === 'reset-paper') {
      if (!b.dataset.armed) { b.dataset.armed = '1'; b.textContent = '한 번 더 누르면 주문과 잔고가 모두 지워져요'; return; }
      db.paper = null; PX = {}; flash = ''; save(); render();
    }
    else if (a === 'del') {
      // 확인 창 대신 두 번 눌러야 지워진다
      if (!b.dataset.armed) { b.dataset.armed = '1'; b.textContent = '한 번 더 누르면 삭제'; return; }
      db[b.dataset.kind] = db[b.dataset.kind].filter(x => x.id !== id);
      if (b.dataset.kind === 'hyps') { db.trades.forEach(t => { if (t.hid === id) t.hid = null; }); if (db.paper) db.paper.orders.forEach(o => { if (o.hid === id) o.hid = null; }); }
      save(); render();
    }
    else if (a === 'export') {
      const url = URL.createObjectURL(new Blob([JSON.stringify(db, null, 2)], { type: 'application/json' }));
      const l = document.createElement('a'); l.href = url; l.download = `gaseol-note-${today()}.json`; l.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
    else if (a === 'import') root.querySelector('#ntFile').click();
  }

  // 가져오기: 덮어쓰지 않고, 지금 없는 기록만 더한다 (모의계좌는 여기에 없을 때만)
  function onChange(e) {
    if (e.target.closest('form[data-form="order"]')) return orderSync();
    if (e.target.id !== 'ntFile' || !e.target.files[0]) return;
    const r = new FileReader();
    r.onload = () => {
      try {
        const j = JSON.parse(r.result); let n = 0;
        ['hyps', 'trades', 'snaps'].forEach(k => (Array.isArray(j[k]) ? j[k] : []).forEach(x => {
          if (x && x.id && !db[k].some(y => y.id === x.id)) { db[k].push(x); n++; }
        }));
        if (!db.paper && j.paper && Array.isArray(j.paper.orders)) { db.paper = j.paper; n++; }
        save(); render(); alert(`${n}건을 가져왔어요.`);
      } catch (err) { alert('읽을 수 없는 파일이에요.'); }
    };
    r.readAsText(e.target.files[0]);
  }

  function render() {
    const due = dueList().length, wait = db.paper ? db.paper.orders.filter(o => o.st === 'wait').length : 0;
    const tabs = [['hyp', '가설', due], ['paper', '모의투자', wait], ['trade', '매매일지', 0], ['stat', '분석', 0]];
    root.innerHTML = `${vStrip()}
      <div class="nt-sub">${tabs.map(([k, n, c]) =>
        `<button class="${sub === k ? 'on' : ''}" data-act="sub" data-k="${k}">${n}${c ? `<i>${c}</i>` : ''}</button>`).join('')}</div>
      <div class="nt-body">${{ hyp: vHyp, paper: vPaper, trade: vTrade, stat: vStat }[sub]()}</div>
      <dialog class="nt-dlg" id="ntDlg"></dialog>`;
  }

  let timer = 0;
  App.register('note', {
    mount(el) {
      root = el;
      el.addEventListener('click', onClick);
      el.addEventListener('submit', onSubmit);
      el.addEventListener('change', onChange);
      el.addEventListener('input', onInput);
      el.addEventListener('toggle', e => { const d = e.target.closest && e.target.closest('.nt-hyp'); if (d && d === e.target) d.open ? openIds.add(d.dataset.id) : openIds.delete(d.dataset.id); }, true);
      render();
    },
    // 날짜가 바뀌었을 수 있으니 다시 그린다. 단, 입력 중인 창이 열려 있으면 건드리지 않는다.
    show() {
      const d = root && root.querySelector('#ntDlg'); if (d && !d.open) render();
      tick(true); clearInterval(timer); timer = setInterval(() => tick(false), 8000);     // 닫아 둔 동안의 체결을 판정하고, 보는 동안 계속 확인
    },
    hide() { clearInterval(timer); timer = 0; },
  });
})();
