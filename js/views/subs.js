/* 공모주 청약일정: 주마다 청약 기간을 막대로 그린 달력 + 고른 날 청약 종목 카드.
 * 배치·색·상태 규칙은 원본(나주다 증시노트)의 공모청약 탭을 그대로 옮겼다.
 * 데이터 세 곳을 합친다 (뒤에 오는 쪽이 앞을 고친다):
 *   1) 원본 DATA.SUBS      경쟁률·시가총액·유통물량·사업내용
 *   2) 38커뮤니케이션      예정 청약 (data/collected.json extra.subs)
 *   3) 금감원 DART 공시    청약일·확정 공모가·주관사·공모 규모·신고서 원문 (extra.dart_subs)
 */
(() => {
  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const DOW = '일월화수목금토';
  const PAL = [['#dbe8fd', '#1e40af'], ['#dcf3e6', '#166534'], ['#fde7d6', '#9a3412'], ['#efe3fb', '#6b21a8'], ['#fdf3c4', '#854d0e'], ['#d9f1f4', '#155e75'], ['#fbe0e6', '#9f1239'], ['#e6ebf1', '#334155']];
  const iso = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  const kstIso = () => iso(new Date(Date.now() + (new Date().getTimezoneOffset() + 540) * 60000));
  const fmt = k => { const [y, m, d] = k.split('-'); return `${+m}월 ${+d}일 (${DOW[new Date(+y, m - 1, +d).getDay()]})`; };
  const won = n => n ? n.toLocaleString('ko-KR') : '';
  const eok = n => n >= 1e12 ? (n / 1e12).toFixed(2).replace(/\.?0+$/, '') + '조원' : Math.round(n / 1e8).toLocaleString('ko-KR') + '억원';
  const dartUrl = no => `https://dart.fss.or.kr/dsaf001/main.do?rcpNo=${no}`;
  const ymd = s => s && s.length === 8 ? `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6)}` : s;
  // 이름 맞추기: 스팩은 DART에 '기업인수목적'으로 올라온다
  const ALIAS = [[/비엔케이/g, 'bnk'], [/케이비/g, 'kb'], [/엔에이치/g, 'nh'], [/아이엠/g, 'im'], [/에스케이/g, 'sk'], [/디비/g, 'db'], [/에이치비/g, 'hb'], [/케이티비/g, 'ktb'], [/유진/g, '유진']];
  const norm = n => {
    let s = String(n || '').replace(/\(주\)|㈜|주식회사|\(구\..*?\)|\s/g, '').toLowerCase();
    s = s.replace(/제?(\d+)호기업인수목적/, '스팩$1호').replace(/기업인수목적(\d+)호/, '스팩$1호');
    ALIAS.forEach(([re, to]) => { s = s.replace(re, to); });
    return s;
  };

  let SB = [], MK = [], mi = 0, sel = null, root, timer, meta = {};
  const $ = s => root.querySelector(s);

  function build(D, OWN) {
    const by = new Map();
    const get = n => { const k = norm(n); if (!by.has(k)) by.set(k, { n, src: new Set() }); return by.get(k); };
    (D.SUBS || []).forEach(r => Object.assign(get(r[0]), { s: r[1], e: r[2], p: r[3] || '', band: r[4] || '', comp: r[5] || '', lead: r[6] || '', list: r[7] || '', m: r[8] || null }).src.add('najuda'));
    const ex = (OWN && OWN.extra) || {};
    (ex.subs || []).forEach(x => {
      const o = get(x.name); o.src.add('i38');
      if (o.s && (o.s !== x.s || o.e !== x.e)) o.moved = { from: [o.s, o.e], by: '38커뮤니케이션' };
      o.s = x.s; o.e = x.e;                                      // 원본과 다르면 38 쪽이 최근 (연기·정정)
      if (!o.p && x.price && x.price !== '-') o.p = x.price;
      if (!o.band && x.band && x.band !== '-') o.band = x.band;
      if (!o.comp && x.comp) o.comp = x.comp;
      if (!o.lead && x.lead) o.lead = x.lead.replace(/,/g, ', ');
    });
    (ex.dart_subs || []).forEach(x => {
      const o = get(x.name); o.src.add('dart'); o.dart = x;
      if (o.s && (o.s !== x.s || o.e !== x.e)) o.moved = { from: [o.s, o.e], by: 'DART 증권신고서' };
      o.s = x.s; o.e = x.e;                                      // 청약일은 공시가 기준
      if (!o.n || /기업인수목적/.test(o.n)) o.n = x.name;
      if (!o.p && x.fixed && x.price) o.p = won(x.price);          // 확정가는 38·원본이 우선
      if (!o.band && x.price) o.band = won(x.price) + ' (신고서 예정가)';
      if (!o.lead && x.lead && x.lead.length) o.lead = x.lead.join(', ');
    });
    (OWN && OWN.items || []).forEach(x => {
      const m = x.src === 'i38' && x.t.match(/^(.+?) 신규 상장/); if (!m) return;
      const k = norm(m[1]); if (by.has(k)) by.get(k).list = x.d;
    });
    Object.entries(D.IPO || {}).forEach(([n, o]) => { const k = norm(n); if (by.has(k) && !by.get(k).list && o.date) by.get(k).list = o.date; });
    SB = [...by.values()].filter(x => x.s && x.e).sort((a, b) => a.s.localeCompare(b.s) || a.n.localeCompare(b.n));
    SB.forEach((x, i) => { x.c = i; });
    // 달: 가장 이른 청약 달부터 가장 늦은 달까지 (이번 달 포함)
    const T = kstIso().slice(0, 7), ks = [T, ...SB.map(x => x.s.slice(0, 7)), ...SB.map(x => x.e.slice(0, 7))].sort();
    MK = [];
    for (let [y, m] = ks[0].split('-').map(Number); `${y}-${String(m).padStart(2, '0')}` <= ks[ks.length - 1]; m === 12 ? (y++, m = 1) : m++) MK.push(`${y}-${String(m).padStart(2, '0')}`);
    meta = { najuda: Najuda.meta, own: OWN && OWN.sources && OWN.sources.dart, gen: OWN && OWN.generated };
  }

  const col = x => PAL[x.c % PAL.length];
  const stOf = (x, T) => x.e < T ? '청약 종료' : x.s > T ? '청약 예정' : T === x.e ? '청약 마감일' : '청약 중';

  function render() {
    const T = kstIso();
    if (!sel) { sel = T; const i = MK.indexOf(T.slice(0, 7)); mi = i >= 0 ? i : 0; }
    const [y, m] = MK[mi].split('-').map(Number);
    $('.sb-label').textContent = `${y}.${String(m).padStart(2, '0')}`;
    $('[data-a=prev]').disabled = mi <= 0; $('[data-a=next]').disabled = mi >= MK.length - 1;
    const first = new Date(y, m - 1, 1), start = new Date(first), last = new Date(y, m, 0);
    start.setDate(1 - first.getDay());
    let html = '';
    for (let w = new Date(start); w <= last; w.setDate(w.getDate() + 7)) {
      const days = [...Array(7)].map((_, i) => { const d = new Date(w); d.setDate(w.getDate() + i); return d; });
      const ks = days.map(iso), ws = ks[0], we = ks[6];
      let cells = '', nums = '', bars = '';
      days.forEach((d, i) => {
        const k = ks[i], cls = (i === 0 ? 'sun' : i === 6 ? 'sat' : '') + (d.getMonth() !== m - 1 ? ' out' : '');
        cells += `<div class="sbg ${cls} ${k === sel ? 'sel' : ''}" data-k="${k}" style="left:calc(100%*${i}/7)"></div>`;
        const lst = SB.filter(x => x.list === k);
        nums += `<div class="sbd ${cls}" style="grid-column:${i + 1}">${k === T ? `<span class="td">${d.getDate()}</span>` : d.getDate()}${lst.length ? `<span class="sblist" title="${esc(lst.map(x => x.n).join(', '))} 상장">상장 ${lst.length > 1 ? lst.length : esc(lst[0].n)}</span>` : ''}</div>`;
      });
      const ev = SB.filter(x => x.s <= we && x.e >= ws).sort((a, b) => a.s.localeCompare(b.s) || b.e.localeCompare(a.e));
      const lanes = [];
      ev.forEach(x => {
        const a = Math.max(0, ks.findIndex(k => k >= x.s)), b = ks.filter(k => k <= x.e).length - 1;
        let L = lanes.findIndex(e => e < a); if (L < 0) { L = lanes.length; lanes.push(-1); } lanes[L] = b;
        const [bg, fg] = col(x);
        const st = stOf(x, T), sc = st === '청약 종료' ? 'end' : st === '청약 예정' ? '' : 'now';
        bars += `<div class="sbb ${sc} ${x.s < ws ? 'cl' : ''} ${x.e > we ? 'cr' : ''}" data-c="${x.c}" title="${esc(x.n)} · ${st} · ${fmt(x.s)} ~ ${fmt(x.e)}" style="grid-column:${a + 1}/${b + 2};grid-row:${L + 2};background:${bg};color:${fg};border-color:${sc === 'now' ? fg : fg + '33'}">${sc === 'now' ? `<i class="live" style="background:${fg}"></i>` : ''}${esc(x.n)}${st === '청약 마감일' ? '<em>오늘 마감</em>' : ''}<small>${x.p ? x.p + '원' : esc(x.band)}</small></div>`;
      });
      html += `<div class="sbw">${cells}${nums}${bars}</div>`;
    }
    $('.sb-weeks').innerHTML = html;

    const on = SB.filter(x => x.s <= sel && x.e >= sel);
    $('.sb-title').textContent = fmt(sel) + ' 공모주 청약';
    let h = on.map(x => card(x, stOf(x, T))).join('');
    if (!h) {
      h = '<div class="sbe">이 날 청약 일정이 없어요.</div>';
      const up = SB.filter(x => x.s > sel);
      if (up.length) { const d0 = up[0].s; h += `<div class="sbnext">다음 청약 · ${fmt(d0)}</div>` + up.filter(x => x.s === d0).map(x => card(x, stOf(x, T))).join(''); }
    }
    $('.sb-list').innerHTML = h;
    paintSrc();
  }

  function card(x, tag) {
    const fg = col(x)[1], D = x.dart;
    const price = x.p ? `${x.p}원 <em class="ok">확정</em>` : `미정 · 희망 ${esc(x.band || '-')}원`;
    const kv = [
      ['청약', `${fmt(x.s)} ~ ${fmt(x.e)}${x.moved ? `<div class="moved">원본 일정 ${fmt(x.moved.from[0])} ~ ${fmt(x.moved.from[1])}과 다름 · ${x.moved.by} 기준</div>` : ''}`],
      ['공모가', price],
      ['경쟁률', x.comp ? '일반 ' + esc(x.comp) : '청약 후 공개'],
      ...(x.list ? [['상장일', fmt(x.list)]] : []),
      ['주관사', esc(x.lead || '-')],
    ];
    if (D) {
      /* 공모 금액: 확정 공모가가 있으면 '주식 수 × 확정가'. 신고서 금액(D.total)은 확정 전 정정신고서의 희망가 하단 기준일 수 있다. */
      const fp = +String(x.p || '').replace(/[^\d]/g, ''), amt = fp > 0 ? D.shares * fp : D.total;
      if (D.shares) kv.push(['공모주식', `${won(D.shares)}주${amt ? ` · ${eok(amt)}${fp > 0 || D.fixed ? ' (확정가 기준)' : ' (신고서 예정가 기준)'}` : ''}`]);
      if (D.alloc) kv.push(['배정공고', fmt(D.alloc)]);
      if (D.pay) kv.push(['납입·환불', fmt(D.pay)]);
    }
    if (x.m) {
      kv.push(['시가총액', esc(x.m.mcap)], ['유통물량', esc(x.m.flo)], ['구주주물량', esc(x.m.old)]);
      if (x.m.biz) kv.push(['사업내용', `<span class="sbbiz">${esc(x.m.biz)}</span>`]);
    }
    const tc = tag === '청약 중' || tag === '청약 마감일' ? 'now' : tag === '청약 종료' ? 'end' : '';
    const fix = D && D.reports ? D.reports.filter(r => /정정|발행조건확정/.test(r.nm)).length : 0;
    // 정보 칸 자체를 누르면 원문: 증권신고서가 있으면 그 원문, 없으면 그 회사의 DART 공시 목록
    const href = D ? dartUrl(D.rcept_no) : `https://dart.fss.or.kr/dsab007/main.do?autoSearch=Y&option=corp&textCrpNm=${encodeURIComponent(x.n.replace(/스팩/, '기업인수목적'))}`;
    const cap = D ? `DART 증권신고서 원문 보기 ↗ <small>${fmt(ymd(D.filed))} 제출${fix ? ` · 정정 ${fix}회` : ''}${D.cond_fixed || D.fixed ? ' · 발행조건 확정' : ''}</small>` : 'DART 공시 목록 보기 ↗';
    const src = [x.src.has('dart') && '<i class="d">DART</i>', x.src.has('i38') && '<i>38</i>', x.src.has('najuda') && '<i>원본</i>'].filter(Boolean).join('');
    return `<div class="sbc"><div class="nm"><i style="background:${fg}"></i>${esc(x.n)} <span class="sbt ${tc}">${tag}</span><span class="sbsrc">${src}</span></div>
      <a class="sbkvA" href="${href}" target="_blank" rel="noopener noreferrer" title="${D ? '증권신고서 원문 열기' : 'DART 공시 목록 열기'}"><div class="sbkv">${kv.map(([k, v]) => `<b>${k}</b><span>${v}</span>`).join('')}</div><span class="srcl">${cap}</span></a></div>`;
  }

  function paintSrc() {
    const el = $('.sb-src'), d = meta.own;
    if (!d) { el.innerHTML = 'DART 공시 연결 전 · <code>.env</code>에 오픈API 키를 넣고 <code>python tools/collect.py dart</code>'; el.className = 'sb-src warn'; return; }
    el.className = 'sb-src' + (d.ok ? '' : ' warn');
    el.textContent = d.ok ? `DART 증권신고서 ${d.n}건 · ${d.at} 수집` : `DART 수집 실패 (${d.tried}) · 지난 결과 표시 중`;
    el.title = d.ok ? '' : d.err || '';
  }

  function load(first) {
    return Promise.all([Najuda.load(), Najuda.loadOwn()]).then(([D, O]) => {
      const n = SB.length; build(D, O);
      if (first || n !== SB.length) { sel = null; }
      render();
    });
  }

  App.register('subs', {
    mount(el) {
      root = el;
      el.innerHTML = `<section class="sbv">
        <div class="sbcal">
          <div class="sbhead">
            <div class="mpick"><button class="sq" data-a="prev" type="button" aria-label="이전 달">&lsaquo;</button><span class="msel sb-label">…</span><button class="sq" data-a="next" type="button" aria-label="다음 달">&rsaquo;</button></div>
            <div class="sbleg"><span><i class="now"></i>청약 중</span><span><i></i>청약 예정</span><span><i class="end"></i>청약 종료</span><span><b class="sblist">상장</b>상장일</span></div>
          </div>
          <div class="sbdow">${[...DOW].map(x => `<div>${x}</div>`).join('')}</div>
          <div class="sb-weeks"></div>
          <div class="sb-src"></div>
        </div>
        <aside class="sbside"><h2 class="sb-title">불러오는 중…</h2><div class="sb-list"></div></aside>
      </section>`;
      $('[data-a=prev]').onclick = () => { if (mi > 0) { mi--; render(); } };
      $('[data-a=next]').onclick = () => { if (mi < MK.length - 1) { mi++; render(); } };
      $('.sb-weeks').addEventListener('click', e => {
        const b = e.target.closest('.sbb');
        if (b) { sel = SB[+b.dataset.c].s; render(); }
        else { const g = e.target.closest('.sbg'); if (g) { sel = g.dataset.k; render(); } else return; }
        if (innerWidth <= 900) $('.sbside').scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
      load(true).catch(err => { $('.sb-title').textContent = '청약 일정을 불러오지 못했어요'; console.error(err); });
    },
    show() { if (SB.length) render(); timer = setInterval(() => load(false).catch(() => {}), 5 * 60000); },
    hide() { clearInterval(timer); timer = null; },
  });
})();
