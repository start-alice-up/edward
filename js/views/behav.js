/* 기업 행동 신호: IT탐구 보고서 「한국 주식시장의 효율성과 기업 행동 데이터를 활용한 초과수익 창출 방법」을 옮긴 탭.
 *  - 기업 행동 데이터: 기업이 의사결정 과정에서 밖으로 드러낼 수밖에 없는 행동(수주·시설투자·특허·인수합병·
 *    자사주·IR·최대주주 변동·경영진 교체)을 상장사 공시에서 모은다. 여러 종류가 한꺼번에 나타날수록 신호가 강하다(3-나-2).
 *  - 그레이엄 안전마진 = 유동자산 − 부채총계 − 시가총액 (1-나-2). 시가총액이 순유동자산의 2/3 이하면 그레이엄 기준 충족.
 * 데이터: data/behav.json (tools/collect.py behav, 매일 06:30 DART 오픈API + 전일 종가)
 */
(() => {
  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const COL = { supply: '#2563eb', capex: '#0d9488', patent: '#7c3aed', mna: '#c2410c', payout: '#16a34a', ir: '#64748b', owner: '#b45309', org: '#be185d', risk: '#dc2626' };
  const MKT = { Y: '코스피', K: '코스닥' };
  const dartUrl = no => `https://dart.fss.or.kr/dsaf001/main.do?rcpNo=${no}`;
  const md = s => `${+s.slice(4, 6)}.${+s.slice(6, 8)}`;
  const won = n => {
    const a = Math.abs(n), s = n < 0 ? '−' : '';
    if (a >= 1e12) return s + (a / 1e12).toFixed(a >= 1e14 ? 0 : 1) + '조';
    return s + Math.round(a / 1e8).toLocaleString('ko-KR') + '억';
  };
  let el, B = null, CAT = {}, LIST = [], opt = { m: '', cats: new Set(), sort: 'k', graham: false, q: '' }, shown = 60, open = null;
  const $ = s => el.querySelector(s);

  function prep(d) {
    CAT = Object.fromEntries(d.cats);
    const by = {};
    d.rows.forEach(line => {
      const [code, cat, nm, no] = line.split('|');
      (by[code] = by[code] || []).push({ cat, nm, no, d: no.slice(0, 8) });
    });
    LIST = Object.entries(d.corps).map(([code, c]) => {
      const rows = by[code] || [], cats = {};
      rows.forEach(r => { cats[r.cat] = (cats[r.cat] || 0) + 1; });
      const g = c.g, ncav = g ? g.ca - g.tl : null;
      return { code, ...c, rows, cats, ncav, ratio: g && ncav > 0 ? g.cap / ncav : null, pass: !!(g && ncav > 0 && g.cap <= ncav * 2 / 3) };
    });
  }

  function filtered() {
    const q = opt.q.trim().toLowerCase();
    let L = LIST.filter(c => (!opt.m || c.m === opt.m) && (!opt.graham || c.pass) &&
      (!q || c.n.toLowerCase().includes(q) || c.s.includes(q)) && [...opt.cats].every(k => c.cats[k]));
    const S = {
      k: (a, b) => b.k - a.k || b.p - a.p || a.r - b.r || b.last.localeCompare(a.last),
      mg: (a, b) => (b.g ? b.g.mg / b.g.cap : -1e9) - (a.g ? a.g.mg / a.g.cap : -1e9) || b.k - a.k,
      last: (a, b) => b.last.localeCompare(a.last) || b.k - a.k,
    };
    return L.sort(S[opt.sort]);
  }

  const badge = (k, n) => `<span class="bh-b" style="--c:${COL[k]}" title="${esc(CAT[k])}">${esc(CAT[k])}${n > 1 ? ` <i>${n}</i>` : ''}</span>`;

  function margin(c) {
    if (!c.g) return '<td class="bh-mg muted">—</td><td class="bh-rt muted">—</td>';
    const cls = c.g.mg >= 0 ? 'up' : 'down';
    const rt = c.ncav > 0 ? `${c.ratio.toFixed(c.ratio < 10 ? 2 : 0)}배` : '<span class="muted">순유동자산 −</span>';
    return `<td class="bh-mg ${cls}">${won(c.g.mg)}${c.pass ? ' <em class="bh-pass" title="시가총액 ≤ 순유동자산 × ⅔">그레이엄</em>' : ''}</td><td class="bh-rt">${rt}</td>`;
  }

  function detail(c) {
    const g = c.g, ncav = c.ncav;
    const calc = g ? `
      <div class="bh-calc">
        <h4>그레이엄 안전마진 <small>${esc(g.dt)} ${g.fs === 'CFS' ? '연결' : '별도'} 재무제표 · 주가 ${esc(g.pxd)} 종가</small></h4>
        <div class="bh-eq">
          <span>유동자산 <b>${won(g.ca)}</b></span><i>−</i><span>부채총계 <b>${won(g.tl)}</b></span><i>−</i>
          <span>시가총액 <b>${won(g.cap)}</b><small>${g.px.toLocaleString('ko-KR')}원 × ${g.sh.toLocaleString('ko-KR')}주</small></span><i>=</i>
          <span class="${g.mg >= 0 ? 'up' : 'down'}">안전마진 <b>${won(g.mg)}</b></span>
        </div>
        <p>${ncav > 0
          ? `시가총액이 순유동자산(${won(ncav)})의 <b>${(c.ratio * 100).toFixed(0)}%</b> — 그레이엄은 ⅔(67%) 이하를 권했습니다. ${c.pass ? '<b class="up">기준 충족</b>' : '기준에는 못 미칩니다.'}`
          : `부채총계가 유동자산보다 커서 순유동자산이 마이너스(${won(ncav)})입니다. 청산가치 기준으로는 안전마진이 없습니다.`}</p>
      </div>` : '<div class="bh-calc"><p class="muted">안전마진은 행동 신호가 강한 상위 150개 회사만 계산합니다 (재무제표·주가 조회 수 제한).</p></div>';
    const tl = c.rows.map(r => `<li><time>${md(r.d)}</time>${badge(r.cat, 1)}<a href="${dartUrl(r.no)}" target="_blank" rel="noopener">${esc(r.nm)}</a></li>`).join('');
    return `<tr class="bh-det"><td colspan="5"><div class="bh-detw">${calc}<div class="bh-tl"><h4>공시 타임라인 <small>최근 ${B.days}일 · 누르면 DART 원문</small></h4><ul>${tl}</ul></div></div></td></tr>`;
  }

  function render() {
    const L = filtered(), vis = L.slice(0, shown);
    $('#bhN').textContent = `${L.length.toLocaleString('ko-KR')}개 회사`;
    $('#bhBody').innerHTML = vis.map(c => {
      const pos = Object.keys(CAT).filter(k => k !== 'risk' && c.cats[k]);
      return `<tr class="bh-r${open === c.code ? ' on' : ''}" data-c="${c.code}">
        <td class="bh-nm"><button type="button" class="stk-btn" data-stock="${c.s}" data-stock-name="${esc(c.n)}" title="주가 그래프 보기"><b>${esc(c.n)}</b></button><small>${MKT[c.m]} · ${c.s}</small></td>
        <td><div class="bh-bs"><span class="bh-k" title="서로 다른 행동 종류 수">${c.k}</span>${pos.map(k => badge(k, c.cats[k])).join('')}${c.cats.risk ? badge('risk', c.cats.risk) : ''}</div></td>
        ${margin(c)}
        <td class="bh-last">${md(c.last)}</td></tr>` + (open === c.code ? detail(c) : '');
    }).join('') || '<tr><td colspan="5" class="bh-empty">조건에 맞는 회사가 없습니다</td></tr>';
    $('#bhMore').hidden = L.length <= shown;
    $('#bhMore').textContent = `더 보기 (${(L.length - shown).toLocaleString('ko-KR')}개 남음)`;
  }

  function build() {
    el.innerHTML = `
      <section class="hero bh-hero">
        <p class="hero-eyebrow">CORPORATE BEHAVIORAL DATA</p>
        <h1>기업 행동 신호</h1>
        <p>공시로 드러난 기업의 행동을 모아, 여러 행동이 한꺼번에 나타나는 회사와 그레이엄 안전마진을 함께 봅니다.</p>
      </section>
      <section class="card bh-why">
        <div><b>왜 행동인가</b><p>한국 시장은 공개 정보가 주가에 반영되기까지 시차가 있는 '약·준강형' 시장입니다. 재무제표 같은 과거 실적보다, 기업이 앞으로 하려는 일을 먼저 드러내는 행동이 사전 신호가 됩니다.</p></div>
        <div><b>무엇을 세나</b><p>수주·시설투자·특허·인수합병·자사주·IR·최대주주 변동·경영진 교체. 한 가지보다 <em>서로 다른 행동이 동시에</em> 나타날 때 전략 변화일 가능성이 큽니다. 숫자 배지가 그 종류 수입니다.</p></div>
        <div><b>안전마진</b><p>유동자산 − 부채총계 − 시가총액. 시가총액이 순유동자산의 ⅔ 이하면 그레이엄 기준 충족. 효율적인 시장에선 이것만으로 초과수익이 어렵기에 행동 신호와 함께 봅니다.</p></div>
      </section>
      <section class="card bh-main">
        <div class="bh-ctl">
          <div class="bh-seg" id="bhMkt"><button data-m="" class="on">전체</button><button data-m="Y">코스피</button><button data-m="K">코스닥</button></div>
          <select id="bhSort" aria-label="정렬"><option value="k">복합 신호 순</option><option value="mg">안전마진 순 (시총 대비)</option><option value="last">최근 공시 순</option></select>
          <label class="bh-chk"><input type="checkbox" id="bhG"> 그레이엄 기준 충족만</label>
          <input id="bhQ" type="search" placeholder="회사명·종목코드" aria-label="회사 검색">
          <small id="bhN"></small>
        </div>
        <div class="bh-cats" id="bhCats"></div>
        <div class="bh-tw"><table class="bh-t">
          <thead><tr><th>회사</th><th>행동 <small>(종류 수 · 건수)</small></th><th>안전마진</th><th>시총 ÷ 순유동자산</th><th>최근</th></tr></thead>
          <tbody id="bhBody"><tr><td colspan="5" class="bh-empty">불러오는 중…</td></tr></tbody>
        </table></div>
        <button class="bh-more" id="bhMore" hidden></button>
        <p class="bh-src" id="bhSrc"></p>
      </section>`;
    $('#bhMkt').onclick = e => { const b = e.target.closest('button'); if (!b) return; opt.m = b.dataset.m; el.querySelectorAll('#bhMkt button').forEach(x => x.classList.toggle('on', x === b)); shown = 60; render(); };
    $('#bhSort').onchange = e => { opt.sort = e.target.value; shown = 60; render(); };
    $('#bhG').onchange = e => { opt.graham = e.target.checked; shown = 60; render(); };
    $('#bhQ').oninput = e => { opt.q = e.target.value; shown = 60; render(); };
    $('#bhMore').onclick = () => { shown += 60; render(); };
    $('#bhCats').onclick = e => {
      const b = e.target.closest('button'); if (!b) return;
      const k = b.dataset.k; opt.cats.has(k) ? opt.cats.delete(k) : opt.cats.add(k);
      b.classList.toggle('on', opt.cats.has(k)); shown = 60; render();
    };
    $('#bhBody').onclick = e => {
      if (e.target.closest('a')) return;
      const r = e.target.closest('.bh-r'); if (!r) return;
      open = open === r.dataset.c ? null : r.dataset.c; render();
    };
  }

  async function load() {
    try {
      const r = await fetch('data/behav.json', { cache: 'no-store' });
      if (!r.ok) throw new Error(r.status);
      B = await r.json();
    } catch (e) {
      $('#bhBody').innerHTML = '<tr><td colspan="5" class="bh-empty">아직 수집된 데이터가 없습니다 (python tools/collect.py behav)</td></tr>';
      return;
    }
    prep(B);
    $('#bhCats').innerHTML = B.cats.map(([k, n]) => `<button data-k="${k}" style="--c:${COL[k]}">${esc(n)}</button>`).join('');
    const nm = LIST.filter(c => c.g).length;
    $('#bhSrc').innerHTML = `금감원 DART 공시 ${B.rows.length.toLocaleString('ko-KR')}건 (${md(B.from)}~${md(B.to)}, 코스피·코스닥, 정정 공시 제외) · ` +
      `안전마진 ${nm}개 회사(최근 분기 재무제표 + 전일 종가, 보통주 기준) · ${esc(B.at)} 수집 · 투자 권유가 아닌 참고 자료입니다`;
    render();
  }

  App.register('behav', {
    mount(node) { el = node; build(); load(); },
  });
})();
