/* 뉴스 탭: 주가에 영향을 주는 기사를 한곳에.
 *   시장 뉴스  api/news (서버 함수가 Google 뉴스 RSS 를 주제별로 받아 합친 최근 하루치). 제목·언론사·시각·링크만. 5분마다 새로.
 *   일정 뉴스  증시 주요일정의 각 일정에 수집기가 찾아 둔 기사 (data/collected.json 의 extra.news). 지난 3일 ~ 앞으로 3주.
 * 서버 함수가 없는 곳(python http.server)에서는 일정 뉴스만 나온다.
 */
(() => {
  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const DOW = '일월화수목금토';
  let el, N = null, CAL = [], opt = { k: '', q: '' }, shown = 40, timer = 0, at = 0;
  const $ = s => el.querySelector(s);

  function build() {
    el.innerHTML = `
      <section class="hero">
        <p class="hero-eyebrow">NEWS</p>
        <h1>증시 뉴스</h1>
        <p>주가를 움직이는 기사와, 증시 주요일정에 올라 있는 일정의 관련 기사를 모았습니다. 제목을 누르면 원문이 새 창으로 열립니다.</p>
      </section>
      <div class="nw-grid">
        <section class="card nw-card">
          <header class="nw-h"><h2>시장 뉴스</h2><small id="nwSub">불러오는 중…</small><button type="button" class="nw-re" id="nwRe" title="지금 다시 받기">새로고침</button></header>
          <div class="nw-ctl"><div class="nw-chips" id="nwChips"></div><input type="search" id="nwQ" placeholder="제목·언론사 검색" aria-label="뉴스 검색"></div>
          <ul class="nw-list" id="nwList"></ul>
          <button type="button" class="nw-more" id="nwMore" hidden>더 보기</button>
        </section>
        <section class="card nw-card">
          <header class="nw-h"><h2>일정 뉴스</h2><small>증시 주요일정에 담긴 일정의 관련 기사</small><a class="nw-go" data-go="main">달력 ›</a></header>
          <div id="nwCal"><p class="nw-empty">불러오는 중…</p></div>
        </section>
      </div>`;
    el.addEventListener('click', e => {
      const g = e.target.closest('[data-go]'); if (g) return App.setView(g.dataset.go);
      const c = e.target.closest('#nwChips button'); if (c) { opt.k = c.dataset.k; shown = 40; return render(); }
      if (e.target.closest('#nwMore')) { shown += 40; return render(); }
      if (e.target.closest('#nwRe')) { at = 0; load(); }
    });
    $('#nwQ').addEventListener('input', e => { opt.q = e.target.value.trim().toLowerCase(); shown = 40; render(); });
  }

  const ago = d => { const m = Math.max(0, Math.round((Date.now() - d) / 60000)); return m < 1 ? '방금' : m < 60 ? `${m}분 전` : m < 1440 ? `${Math.floor(m / 60)}시간 전` : Util.md(d); };

  function render() {
    if (!N) return;
    const T = Object.fromEntries(N.topics);
    const cnt = {}; N.items.forEach(n => { cnt[n.k] = (cnt[n.k] || 0) + 1; });
    $('#nwChips').innerHTML = [['', '전체', N.items.length], ...N.topics.map(([k, n]) => [k, n, cnt[k] || 0])]
      .map(([k, n, c]) => `<button type="button" data-k="${k}" class="${opt.k === k ? 'on' : ''}">${esc(n)} <small>${c}</small></button>`).join('');
    const list = N.items.filter(n => (!opt.k || n.k === opt.k) && (!opt.q || (n.h + ' ' + n.s).toLowerCase().includes(opt.q)));
    $('#nwList').innerHTML = list.slice(0, shown).map(n => `<li><a href="${esc(n.u)}" target="_blank" rel="noopener">
      <span class="nw-t">${esc(n.h)}</span>
      <span class="nw-m"><i class="hm-nk k-${n.k}">${esc(T[n.k] || '')}</i>${esc(n.s)} · ${ago(n.d)}</span></a></li>`).join('') || '<li class="nw-empty">조건에 맞는 기사가 없습니다.</li>';
    $('#nwMore').hidden = list.length <= shown;
    $('#nwSub').textContent = `최근 하루 · ${Util.hm(N.t)} 기준 · 5분마다 새로 받습니다`;
  }

  async function load() {
    if (Date.now() - at < 4 * 60000) return;
    at = Date.now();
    try {
      const r = await fetch('api/news', { cache: 'no-store' });
      if (r.status === 404) throw new Error('off');
      const d = await r.json();
      if (d && d.items && d.items.length) { N = d; render(); }
      else if (!N) $('#nwSub').textContent = '지금은 기사를 받지 못했습니다. 잠시 뒤 새로고침을 눌러 보세요.';
    } catch (e) {
      if (!N) { $('#nwSub').textContent = ''; $('#nwList').innerHTML = '<li class="nw-empty">시장 뉴스는 배포된 사이트(또는 node tools/dev.js)에서 나옵니다.</li>'; }
    }
  }

  // ── 일정 뉴스 ──
  async function cal() {
    let D = null, OWN = null;
    try { D = await Najuda.load(); OWN = await Najuda.loadOwn(); } catch (e) {}
    const NEWS = (OWN && OWN.extra && OWN.extra.news) || {};
    if (!D || !D.months) { $('#nwCal').innerHTML = '<p class="nw-empty">일정 자료를 불러오지 못했습니다.</p>'; return; }
    const today = Util.kDate(Date.now()), lo = Util.kDate(Date.now() - 3 * Util.DAY), hi = Util.kDate(Date.now() + 21 * Util.DAY);
    const CT = window.MN && window.MN.calTools, days = {};
    for (const [mk, M] of Object.entries(D.months)) for (const [label, items] of M.D) {
      const day = `${mk}-${String(parseInt(label)).padStart(2, '0')}`;
      if (day < lo || day > hi) continue;
      for (const [t, h] of items) {
        const n = NEWS[t]; if (!n || !n.u) continue;
        (days[day] = days[day] || []).push({ t, n, key: !!h || !!(CT && CT.isKey(t)) });
      }
    }
    const keys = Object.keys(days).sort((a, b) => (a < today) - (b < today) || (a < today ? b.localeCompare(a) : a.localeCompare(b)));   // 오늘부터 앞으로, 지난 날은 맨 아래
    CAL = keys;
    $('#nwCal').innerHTML = keys.map(day => {
      const ms = Date.parse(day + 'T00:00:00+09:00'), diff = Math.round((ms - Date.parse(today + 'T00:00:00+09:00')) / Util.DAY);
      const tag = diff === 0 ? '오늘' : diff === 1 ? '내일' : diff > 0 ? `${diff}일 뒤` : `${-diff}일 전`;
      return `<div class="nw-day${diff === 0 ? ' today' : diff < 0 ? ' past' : ''}"><h3>${+day.slice(5, 7)}월 ${+day.slice(8)}일 (${DOW[new Date(ms + 9 * 3600e3).getUTCDay()]}) <small>${tag}</small></h3><ul>${
        days[day].sort((a, b) => b.key - a.key).map(x => `<li><a href="${esc(x.n.u)}" target="_blank" rel="noopener">
          <span class="nw-ev">${x.key ? '<i>주요</i>' : ''}${esc(x.t)}</span>
          <span class="nw-t">${esc(x.n.h)}</span>
          <span class="nw-m">${esc(x.n.s || '')}${x.n.d ? ' · ' + Util.md(Date.parse(x.n.d)) : ''}</span></a></li>`).join('')}</ul></div>`;
    }).join('') || '<p class="nw-empty">이 기간 일정에 연결된 기사가 아직 없습니다.</p>';
  }

  App.register('news', {
    mount(node) { el = node; build(); cal(); },
    show() { load(); clearInterval(timer); timer = setInterval(load, 60000); },
    hide() { clearInterval(timer); timer = 0; },
  });
})();
