/* 가설노트: 가설 → 매매 → 판정 → 복기를 한 곳에서.
 *
 * 저장: 이 브라우저의 localStorage (KEY). 서버로 나가지 않는다.
 *   hyps   가설   { id, text, basis, rule, due, conf, tags[], status, lesson, created, closed }
 *                 status: open | hit | miss | void
 *   trades 매매   { id, date, sym, side, pnl, hid, why, plan, review }
 *                 hid = 연결한 가설 id (없으면 null). 승·무·패는 pnl 부호로 자동 판정.
 *   snaps  계좌   { id, date, base, value }
 */
(() => {
  const KEY = 'mn-note-v1';
  const CONF = [50, 60, 70, 80, 90];
  const ST = { open: '진행 중', hit: '맞음', miss: '틀림', void: '판단 불가' };

  let root, db = load();
  let sub = 'home', hf = 'open', tf = 'month';

  // ── 저장 ──
  function load() {
    try {
      const j = JSON.parse(localStorage.getItem(KEY)) || {};
      return { hyps: j.hyps || [], trades: j.trades || [], snaps: j.snaps || [] };
    } catch (e) { return { hyps: [], trades: [], snaps: [] }; }
  }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(db)); }
    catch (e) { alert('저장에 실패했습니다. 브라우저 저장 공간을 확인해 주세요.'); }
  }
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

  // ── 표시 도우미 ──
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const today = () => new Date().toLocaleDateString('sv-SE');           // YYYY-MM-DD (내 컴퓨터 시간 기준)
  const addDays = n => { const d = new Date(); d.setDate(d.getDate() + n); return d.toLocaleDateString('sv-SE'); };
  const num = n => Math.round(n).toLocaleString('ko-KR');
  const won = n => (n > 0 ? '+' : '') + num(n) + '원';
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

  // ── 화면: 요약 ──
  function vHome() {
    if (!db.hyps.length && !db.trades.length) {
      return `<div class="card nt-guide">
        <b>아직 기록이 없습니다</b>
        <ol>
          <li><strong>가설을 세운다.</strong> 근거, 맞고 틀림을 가를 기준, 판정 기한, 확신도를 미리 적습니다.</li>
          <li><strong>매매를 기록한다.</strong> 어떤 가설에 근거한 매매인지 연결합니다. 근거가 없었다면 비워 둡니다.</li>
          <li><strong>기한이 되면 판정한다.</strong> 맞음·틀림과 배운 점을 남깁니다.</li>
        </ol>
        <p>기록이 쌓이면 이 화면에 "내 확신은 얼마나 정확한가", "근거 있는 매매가 정말 더 나은가"가 숫자로 나옵니다.</p>
        <div class="nt-row"><button class="nt-btn pri" data-act="new-hyp">첫 가설 세우기</button>
        <button class="nt-btn" data-act="new-trade">매매 기록하기</button></div>
      </div>${vBackup()}`;
    }
    const J = judged(), hits = J.filter(h => h.status === 'hit').length;
    const T = tstat(db.trades);
    const tile = (k, v, s, c = '') => `<div class="nt-tile"><span>${k}</span><b class="${c}">${v}</b><small>${s}</small></div>`;
    const due = dueList();

    const cmp = (name, a, b, la, lb) => {
      const row = (lab, s) => `<tr><th>${lab}</th><td>${s.n}건</td><td>${s.win}</td><td class="${tone(s.avg)}">${s.n ? won(s.avg) : '–'}</td><td class="${tone(s.sum)}">${s.n ? won(s.sum) : '–'}</td></tr>`;
      return `<div class="card"><h3>${name}</h3><div class="nt-scroll"><table class="nt-tbl">
        <thead><tr><th></th><th>매매</th><th>승률</th><th>평균 손익</th><th>합계</th></tr></thead>
        <tbody>${row(la, a)}${row(lb, b)}</tbody></table></div></div>`;
    };
    const linked = tstat(db.trades.filter(t => t.hid)), free = tstat(db.trades.filter(t => !t.hid));
    const plan = tstat(db.trades.filter(t => t.plan)), noplan = tstat(db.trades.filter(t => !t.plan));

    const cal = CONF.map(c => {
      const g = J.filter(h => h.conf === c); if (!g.length) return '';
      const real = Math.round(g.filter(h => h.status === 'hit').length / g.length * 100), gap = real - c;
      const say = Math.abs(gap) <= 10 ? '확신과 비슷' : gap < 0 ? '과신' : '과소평가';
      return `<tr><th>확신 ${c}%</th><td>${g.length}개</td><td>${real}%</td><td>${gap > 0 ? '+' : ''}${gap}%p · ${say}</td></tr>`;
    }).join('');

    return `
      <div class="nt-tiles">
        ${tile('가설 적중률', rate(hits, J.length), `판정 ${J.length}개 중 ${hits}개 맞음`)}
        ${tile('매매 승률', T.win, `${T.w}승 ${T.d}무 ${T.l}패`)}
        ${tile('누적 수익금', T.n ? won(T.sum) : '–', `매매 ${T.n}건`, tone(T.sum))}
        ${tile('손익비', T.ratio, '평균 이익 ÷ 평균 손실')}
      </div>
      ${due.length ? `<div class="card nt-due"><h3>판정할 때가 된 가설 ${due.length}개</h3>
        ${due.map(h => `<div class="nt-dueitem"><div><b>${esc(h.text)}</b><small>${ddayTxt(h.due)} · 확신 ${h.conf}%</small></div>
        <button class="nt-btn pri" data-act="judge" data-id="${h.id}">판정</button></div>`).join('')}</div>` : ''}
      ${cmp('근거 있는 매매 vs 근거 없는 매매', linked, free, '가설 연결', '가설 없음')}
      ${cmp('계획대로 한 매매 vs 벗어난 매매', plan, noplan, '계획대로', '계획 이탈')}
      <div class="card"><h3>내 확신은 얼마나 정확한가</h3>
        ${cal ? `<div class="nt-scroll"><table class="nt-tbl"><thead><tr><th></th><th>판정</th><th>실제 적중률</th><th>차이</th></tr></thead><tbody>${cal}</tbody></table></div>`
              : '<p class="nt-empty">판정한 가설이 생기면 확신도별 실제 적중률이 나옵니다.</p>'}
      </div>
      ${J.length < 10 || T.n < 20 ? '<p class="nt-note">표본이 적을 때의 숫자는 우연일 수 있습니다. 가설 10개, 매매 20건이 넘기 전에는 참고만 하세요.</p>' : ''}
      ${vBackup()}`;
  }
  const vBackup = () => `<div class="card nt-backup"><div><b>백업</b>
    <small>기록은 이 브라우저에만 저장됩니다. 브라우저 데이터를 지우면 사라지니 가끔 내보내 두세요.</small></div>
    <div class="nt-row"><button class="nt-btn" data-act="export">내보내기</button>
    <button class="nt-btn" data-act="import">가져오기</button>
    <input type="file" id="ntFile" accept="application/json,.json" hidden></div></div>`;

  // ── 화면: 가설 ──
  function vHyp() {
    const chips = [['open', '진행 중'], ['hit', '맞음'], ['miss', '틀림'], ['void', '판단 불가'], ['all', '전체']];
    const list = db.hyps.filter(h => hf === 'all' || h.status === hf)
      .sort((a, b) => hf === 'open' ? a.due.localeCompare(b.due) : (b.closed || b.created).localeCompare(a.closed || a.created));
    return `<div class="nt-bar">
        <div class="nt-chips">${chips.map(([k, n]) => `<button class="nt-chip${hf === k ? ' on' : ''}" data-act="hf" data-k="${k}">${n} <i>${k === 'all' ? db.hyps.length : db.hyps.filter(h => h.status === k).length}</i></button>`).join('')}</div>
        <button class="nt-btn pri" data-act="new-hyp">가설 세우기</button></div>
      ${list.length ? list.map(hCard).join('') : '<div class="card nt-empty">해당하는 가설이 없습니다.</div>'}`;
  }
  function hCard(h) {
    const tr = db.trades.filter(t => t.hid === h.id), s = tstat(tr);
    const line = (k, v) => v ? `<dt>${k}</dt><dd>${esc(v)}</dd>` : '';
    return `<article class="card nt-hyp st-${h.status}">
      <header><span class="nt-pill st-${h.status}">${ST[h.status]}</span>
        <small>${h.status === 'open' ? `${ddayTxt(h.due)} (${h.due})` : `${h.closed || ''} 판정`} · 확신 ${h.conf}%</small></header>
      <h3>${esc(h.text)}</h3>
      <dl>${line('근거', h.basis)}${line('판정 기준', h.rule)}${line('배운 점', h.lesson)}</dl>
      <footer>
        <div class="nt-meta">${h.tags.map(t => `<span class="nt-tag">#${esc(t)}</span>`).join('')}
          <span>연결 매매 ${s.n}건${s.n ? ` · <b class="${tone(s.sum)}">${won(s.sum)}</b>` : ''}</span></div>
        <div class="nt-row">
          <button class="nt-btn pri" data-act="judge" data-id="${h.id}">${h.status === 'open' ? '판정' : '판정 수정'}</button>
          <button class="nt-btn" data-act="edit-hyp" data-id="${h.id}">수정</button>
          <button class="nt-btn" data-act="new-trade" data-hid="${h.id}">매매 추가</button>
        </div>
      </footer></article>`;
  }

  // ── 화면: 매매일지 ──
  function vTrade() {
    const T = today(), chips = [['today', '오늘'], ['month', '이번 달'], ['all', '전체']];
    const list = db.trades.filter(t => tf === 'all' || (tf === 'today' ? t.date === T : t.date.slice(0, 7) === T.slice(0, 7)))
      .sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
    const s = tstat(list);
    const res = p => p > 0 ? '<span class="nt-pill up">승</span>' : p < 0 ? '<span class="nt-pill down">패</span>' : '<span class="nt-pill">무</span>';
    return `<div class="nt-bar">
        <div class="nt-chips">${chips.map(([k, n]) => `<button class="nt-chip${tf === k ? ' on' : ''}" data-act="tf" data-k="${k}">${n}</button>`).join('')}</div>
        <button class="nt-btn pri" data-act="new-trade">매매 기록</button></div>
      <div class="card nt-flush">${list.length ? `<div class="nt-scroll"><table class="nt-tbl nt-trades">
        <thead><tr><th>날짜</th><th>종목</th><th>포지션</th><th>결과</th><th>수익금</th><th>근거 가설</th><th>계획</th><th>매매 복기</th><th></th></tr></thead>
        <tbody>${list.map(t => `<tr>
          <td>${t.date.slice(5)}</td><td><b>${esc(t.sym)}</b></td><td>${esc(t.side)}</td><td>${res(t.pnl)}</td>
          <td class="${tone(t.pnl)}">${won(t.pnl)}</td>
          <td class="nt-clip" title="${esc(hypName(t.hid))}">${t.hid ? esc(hypName(t.hid)) : '<span class="nt-warn">근거 없음</span>'}</td>
          <td>${t.plan ? '준수' : '<span class="nt-warn">이탈</span>'}</td>
          <td class="nt-clip" title="${esc(t.review)}">${esc(t.review) || '<span class="nt-warn">복기 전</span>'}</td>
          <td><button class="nt-btn sm" data-act="edit-trade" data-id="${t.id}">수정</button></td></tr>`).join('')}</tbody>
        <tfoot><tr><th colspan="3">합계 ${s.n}건</th><td>${s.w}승 ${s.d}무 ${s.l}패</td><td class="${tone(s.sum)}">${won(s.sum)}</td><td colspan="4">승률 ${s.win} · 손익비 ${s.ratio}</td></tr></tfoot>
        </table></div>` : '<p class="nt-empty">이 기간에 기록한 매매가 없습니다.</p>'}</div>`;
  }

  // ── 화면: 계좌 ──
  function vAcct() {
    const list = [...db.snaps].sort((a, b) => b.date.localeCompare(a.date));
    return `<div class="nt-bar"><p class="nt-note">원금과 평가액을 주기적으로 적어 두면 수익률 흐름이 남습니다.</p>
        <button class="nt-btn pri" data-act="new-snap">계좌 기록</button></div>
      <div class="card nt-flush">${list.length ? `<div class="nt-scroll"><table class="nt-tbl">
        <thead><tr><th>날짜</th><th>원금</th><th>현재 평가액</th><th>평가손익</th><th>수익률</th><th></th></tr></thead>
        <tbody>${list.map(x => { const g = x.value - x.base; return `<tr><td>${x.date}</td><td>${num(x.base)}원</td><td>${num(x.value)}원</td>
          <td class="${tone(g)}">${won(g)}</td><td class="${tone(g)}">${x.base ? (g > 0 ? '+' : '') + (g / x.base * 100).toFixed(2) + '%' : '–'}</td>
          <td><button class="nt-btn sm" data-act="del" data-kind="snaps" data-id="${x.id}">삭제</button></td></tr>`; }).join('')}</tbody>
        </table></div>` : '<p class="nt-empty">아직 계좌 기록이 없습니다.</p>'}</div>`;
  }

  // ── 입력 창 ──
  const fld = (label, inner, hint = '') => `<label class="nt-f"><span>${label}</span>${inner}${hint ? `<small>${hint}</small>` : ''}</label>`;
  const dlgEnd = (kind, id) => `<div class="nt-dlgend">
      ${id ? `<button type="button" class="nt-btn danger" data-act="del" data-kind="${kind}" data-id="${id}">삭제</button>` : '<span></span>'}
      <div class="nt-row"><button type="button" class="nt-btn" data-act="close">취소</button><button class="nt-btn pri">저장</button></div></div>`;
  function open(html) { const d = root.querySelector('#ntDlg'); d.innerHTML = html; d.showModal(); }

  function fHyp(id) {
    const h = db.hyps.find(x => x.id === id) || { text: '', basis: '', rule: '', due: addDays(7), conf: 70, tags: [] };
    open(`<form data-form="hyp" data-id="${id || ''}"><h3>${id ? '가설 수정' : '가설 세우기'}</h3>
      ${fld('가설', `<textarea name="text" rows="2" required placeholder="예: 다음 주 금요일까지 코스피200은 전고점을 넘지 못한다">${esc(h.text)}</textarea>`)}
      ${fld('근거', `<textarea name="basis" rows="3" placeholder="왜 그렇게 생각하는지">${esc(h.basis)}</textarea>`)}
      ${fld('판정 기준', `<textarea name="rule" rows="2" required placeholder="무엇이 일어나면 맞고, 무엇이 일어나면 틀린 것인지">${esc(h.rule)}</textarea>`, '결과를 보기 전에 정해 두어야 나중에 끼워 맞추지 않게 됩니다.')}
      <div class="nt-2">${fld('판정 기한', `<input type="date" name="due" required value="${h.due}">`)}
      ${fld('확신도', `<select name="conf">${CONF.map(c => `<option value="${c}"${c === h.conf ? ' selected' : ''}>${c}%</option>`).join('')}</select>`)}</div>
      ${fld('태그', `<input name="tags" value="${esc(h.tags.join(', '))}" placeholder="쉼표로 구분: 반도체, 수급">`)}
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
  function fTrade(id, hid) {
    const t = db.trades.find(x => x.id === id) || { date: today(), sym: '', side: '매수', pnl: '', hid: hid || null, why: '', plan: true, review: '' };
    const hs = [...db.hyps].sort((a, b) => (a.status === 'open' ? 0 : 1) - (b.status === 'open' ? 0 : 1) || b.created.localeCompare(a.created));
    open(`<form data-form="trade" data-id="${id || ''}"><h3>${id ? '매매 수정' : '매매 기록'}</h3>
      <div class="nt-2">${fld('날짜', `<input type="date" name="date" required value="${t.date}">`)}
      ${fld('종목명', `<input name="sym" required value="${esc(t.sym)}">`)}</div>
      <div class="nt-2">${fld('포지션', `<select name="side">${['매수', '매도'].map(s => `<option${s === t.side ? ' selected' : ''}>${s}</option>`).join('')}</select>`)}
      ${fld('수익금 (원)', `<input type="number" name="pnl" required step="1" value="${t.pnl}" placeholder="손실은 -로">`, '승·무·패는 부호로 자동 판정됩니다.')}</div>
      ${fld('근거 가설', `<select name="hid"><option value="">없음 (근거 없이 한 매매)</option>${hs.map(h =>
        `<option value="${h.id}"${h.id === t.hid ? ' selected' : ''}>[${ST[h.status]}] ${esc(h.text.slice(0, 40))}</option>`).join('')}</select>`)}
      ${fld('진입 이유', `<input name="why" value="${esc(t.why)}" placeholder="들어간 순간의 이유 한 줄">`)}
      <label class="nt-check"><input type="checkbox" name="plan"${t.plan ? ' checked' : ''}><span>계획대로 매매했다 (진입·손절·익절 원칙 준수)</span></label>
      ${fld('매매 복기', `<textarea name="review" rows="4" placeholder="잘한 점, 아쉬운 점, 다음에 바꿀 점">${esc(t.review)}</textarea>`)}
      ${dlgEnd('trades', id)}</form>`);
  }
  function fSnap() {
    open(`<form data-form="snap"><h3>계좌 기록</h3>
      ${fld('날짜', `<input type="date" name="date" required value="${today()}">`)}
      <div class="nt-2">${fld('원금 (원)', `<input type="number" name="base" required min="0" step="1">`)}
      ${fld('현재 평가액 (원)', `<input type="number" name="value" required min="0" step="1">`)}</div>
      ${dlgEnd('snaps', '')}</form>`);
  }

  // ── 이벤트 ──
  function onSubmit(e) {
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
      put(db.trades, { date: v.date, sym: v.sym.trim(), side: v.side, pnl: Math.round(+v.pnl) || 0, hid: v.hid || null,
        why: v.why.trim(), plan: 'plan' in v, review: v.review.trim() });
    } else if (f.dataset.form === 'snap') {
      put(db.snaps, { date: v.date, base: +v.base, value: +v.value });
    }
    save(); render();
  }

  function onClick(e) {
    const b = e.target.closest('[data-act]'); if (!b) return;
    const a = b.dataset.act, id = b.dataset.id;
    if (a === 'sub') { sub = b.dataset.k; render(); }
    else if (a === 'hf') { hf = b.dataset.k; render(); }
    else if (a === 'tf') { tf = b.dataset.k; render(); }
    else if (a === 'new-hyp') fHyp();
    else if (a === 'edit-hyp') fHyp(id);
    else if (a === 'judge') fJudge(id);
    else if (a === 'new-trade') fTrade(null, b.dataset.hid);
    else if (a === 'edit-trade') fTrade(id);
    else if (a === 'new-snap') fSnap();
    else if (a === 'close') root.querySelector('#ntDlg').close();
    else if (a === 'reopen') { const h = db.hyps.find(x => x.id === id); h.status = 'open'; h.closed = null; save(); render(); }
    else if (a === 'del') {
      // 확인 창 대신 두 번 눌러야 지워진다
      if (!b.dataset.armed) { b.dataset.armed = '1'; b.textContent = '한 번 더 누르면 삭제'; return; }
      db[b.dataset.kind] = db[b.dataset.kind].filter(x => x.id !== id);
      if (b.dataset.kind === 'hyps') db.trades.forEach(t => { if (t.hid === id) t.hid = null; });
      save(); render();
    }
    else if (a === 'export') {
      const url = URL.createObjectURL(new Blob([JSON.stringify(db, null, 2)], { type: 'application/json' }));
      const l = document.createElement('a'); l.href = url; l.download = `gaseol-note-${today()}.json`; l.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
    else if (a === 'import') root.querySelector('#ntFile').click();
  }

  // 가져오기: 덮어쓰지 않고, 지금 없는 기록만 더한다
  function onChange(e) {
    if (e.target.id !== 'ntFile' || !e.target.files[0]) return;
    const r = new FileReader();
    r.onload = () => {
      try {
        const j = JSON.parse(r.result); let n = 0;
        ['hyps', 'trades', 'snaps'].forEach(k => (Array.isArray(j[k]) ? j[k] : []).forEach(x => {
          if (x && x.id && !db[k].some(y => y.id === x.id)) { db[k].push(x); n++; }
        }));
        save(); render(); alert(`${n}건을 가져왔습니다.`);
      } catch (err) { alert('읽을 수 없는 파일입니다.'); }
    };
    r.readAsText(e.target.files[0]);
  }

  function render() {
    const due = dueList().length;
    const tabs = [['home', '요약'], ['hyp', '가설'], ['trade', '매매일지'], ['acct', '계좌']];
    root.innerHTML = `<div class="nt-sub">${tabs.map(([k, n]) =>
        `<button class="${sub === k ? 'on' : ''}" data-act="sub" data-k="${k}">${n}${k === 'hyp' && due ? `<i>${due}</i>` : ''}</button>`).join('')}</div>
      <div class="nt-body">${{ home: vHome, hyp: vHyp, trade: vTrade, acct: vAcct }[sub]()}</div>
      <dialog class="nt-dlg" id="ntDlg"></dialog>`;
  }

  App.register('note', {
    mount(el) {
      root = el;
      el.addEventListener('click', onClick);
      el.addEventListener('submit', onSubmit);
      el.addEventListener('change', onChange);
      render();
    },
    // 날짜가 바뀌었을 수 있으니 다시 그린다. 단, 입력 중인 창이 열려 있으면 건드리지 않는다.
    show() { const d = root && root.querySelector('#ntDlg'); if (d && !d.open) render(); },
  });
})();
