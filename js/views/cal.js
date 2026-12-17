/* 증시 주요일정: 한 달 달력 + 고른 날의 일정 목록, 주간(날짜별 카드) 보기.
 * 분류·정렬·표시 규칙은 원본(나주다 증시노트)의 달력 스크립트를 그대로 옮겼다.
 * 데이터는 js/najuda.js (원본 DATA.months) 에서 받는다.
 */
// VIEW = 'main' (증시 주요일정) 또는 'lock' (보호예수 해제: 같은 달력을 보호예수 모드로)
const makeCal = VIEW => {
  // ── 원본 규칙 ──
  // 재공시 기한 일정은 한국 시가총액 상위 100 종목(2026-11-20 기준)만
  const TOP100 = new Set(["삼성전자", "SK하이닉스", "SK스퀘어", "LG에너지솔루션", "삼성바이오로직스", "삼성전기", "KB금융", "현대차", "셀트리온", "삼성생명", "삼성물산", "신한지주", "기아", "하나금융지주", "SK", "삼성SDI", "한화에어로스페이스", "현대모비스", "두산에너빌리티", "HD현대중공업", "NAVER", "우리금융지주", "삼성화재", "메리츠금융지주", "LG전자", "HMM", "POSCO홀딩스", "KT&G", "한국전력", "LS ELECTRIC", "삼성에스디에스", "SK이노베이션", "한진칼", "HD한국조선해양", "고려아연", "효성중공업", "현대글로비스", "기업은행", "SK텔레콤", "한미반도체", "LG화학", "HD현대일렉트릭", "포스코퓨처엠", "카카오", "LG", "삼성중공업", "한화오션", "알테오젠", "삼성E&A", "대한항공", "KT", "S-Oil", "DB손해보험", "미래에셋증권", "카카오뱅크", "한국항공우주", "삼양식품", "크래프톤", "HD현대", "에코프로", "한화시스템", "에코프로비엠", "에이피알", "삼성에피스홀딩스", "NH투자증권", "현대건설", "포스코인터내셔널", "아모레퍼시픽", "HD현대마린솔루션", "하이브", "현대오토에버", "레인보우로보틱스", "LIG디펜스앤에어로스페이스", "코웨이", "한국타이어앤테크놀로지", "두산", "GS", "LG씨엔에스", "한국금융지주", "SK바이오팜", "주성엔지니어링", "현대로템", "LG유플러스", "LG이노텍", "가온전선", "삼성증권", "유한양행", "한미약품", "LS", "이수페타시스", "키움증권", "두산밥캣", "JB금융지주", "삼성카드", "오리온", "맥쿼리인프라", "카카오페이", "한화솔루션", "대우건설", "에스원"]);
  // 인구동향·관광통계 일정은 숨김
  const keepEv = t => !/인구동향|관광통계/.test(t) && (!/재공시/.test(t) || t.split(',')[0].split(/[·ㆍ]/).some(p => TOP100.has(p.trim())));

  // 휴장·조기폐장·배당 (원본 스크립트에 손으로 적혀 있는 표)
  const HOL = {
    '2026-11-11': [['us2', '美 채권휴장', '미국 채권시장 재향군인의 날 휴장 (주식시장은 정상거래)']],
    '2026-11-19': [['kr2', '국내 10시 개장', '수능일 — 정규장 10:00~16:30 (1시간 순연)']],
    '2026-11-26': [['us', '美 휴장', '미국 증시 추수감사절(Thanksgiving Day) 휴장']],
    '2026-11-27': [['us2', '美 조기폐장', '미국 증시 추수감사절 다음날 조기폐장 (현지 13:00 마감)']],
    '2026-12-24': [['us2', '美 조기폐장', '미국 증시 크리스마스 이브 조기폐장 (현지 13:00 마감)']],
    '2026-12-25': [['kr', '국내 휴장', '성탄절 공휴일 — 국내 증시 휴장'], ['us', '美 휴장', '미국 증시 크리스마스 휴장']],
    '2026-12-28': [['div', '💰 배당 매수 마감', '12월 결산법인 배당 받으려면 오늘까지 매수 (T+2 → 30일 결제, 배당기준일 31일) · 거래소 공식 공지 전 예상, 기준일을 바꾼 기업은 별도']],
    '2026-12-29': [['div', '💰 배당락일', '12월 결산법인 배당락일 — 오늘부터 매수하면 올해 배당 못 받음 (거래소 공식 공지 전 예상)']],
    '2026-12-30': [['kr2', '국내 폐장일', '2026년 마지막 거래일 (31일 연말 휴장)']],
    '2026-12-31': [['kr', '국내 휴장', '연말 휴장일 — 국내 증시 휴장']],
    '2027-01-01': [['kr', '국내 휴장', '신정 공휴일 — 국내 증시 휴장'], ['us', '美 휴장', "미국 증시 신정(New Year's Day) 휴장"]],
    '2027-01-04': [['kr2', '국내 개장일', '2027년 첫 거래일 — 개장식으로 통상 10시 개장 (거래소 공지 전)']],
    '2027-01-18': [['us', '美 휴장', '미국 증시 마틴 루터 킹 데이 휴장']],
    '2027-02-08': [['kr', '국내 휴장', '설 연휴 — 국내 증시 휴장']],
    '2027-02-09': [['kr', '국내 휴장', '설날 대체공휴일 — 국내 증시 휴장']],
    '2027-02-15': [['us', '美 휴장', "미국 증시 대통령의 날(Presidents' Day) 휴장"]],
    '2027-03-01': [['kr', '국내 휴장', '삼일절 — 국내 증시 휴장']],
    '2027-03-26': [['us', '美 휴장', '미국 증시 성금요일(Good Friday) 휴장']],
  };
  const HNAME = { '2026-12-25': '크리스마스', '2027-01-01': '신정', '2027-02-06': '설 연휴', '2027-02-07': '설날', '2027-02-08': '설 연휴', '2027-02-09': '대체공휴일', '2027-03-01': '삼일절' };

  const isLock = t => /보호예수 해제/.test(t);
  const isIpo = t => /신규 상장|공모청약|상장\(|수요예측|보호예수|스팩/.test(t);
  const KEYRE = /엔비디아|NVIDIA|애플(?!리)|Apple|마이크로소프트|Microsoft|구글|Google|알파벳|마이크론|Micron|샌디스크|SanDisk|AMD|인텔(?!리)|Intel(?!li)|블룸에너지|Bloom Energy|TSMC|ASML|브로드컴|Broadcom|코히런트|Coherent|루멘텀|Lumentum|코닝|Corning|FOMC|나스닥.{0,4}상장|CPI|PPI|소비자물가지수|생산자물가지수|MSCI|고용보고서|동시만기|오라클|Oracle|쿼드러플|금통위|GDP 속보치|(?<![A-Za-z])CES(?![A-Za-z])|삼성전자.{0,6}잠정실적|앤트로픽|Anthropic|PCE|매치법|MATCH Act/i;
  const FOREIGN = /^\s*(대만|독일|유로존|중국|中|일본|日|영국|프랑스|호주|캐나다|인도|홍콩)\s*\)?/;
  const JPRATE = /(日|일본|BOJ).*(금리결정|기준금리)/;
  const isKey = t => /수능.*개장/.test(t) || JPRATE.test(t) || (KEYRE.test(t) && !FOREIGN.test(t));
  const isEarn = t => /실적발표/.test(t);
  const isGlobal = t => /^(美|中|日|유로존|독일|영국|프랑스|대만|호주|캐나다|일본|중국|미국)|현지시간/.test(t);

  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const DOW = '일월화수목금토';

  // 국기 (원본과 같은 SVG)
  const FLAG_US = '<svg class="flag" viewBox="0 0 19 10" width="17" height="9" aria-hidden="true"><rect width="19" height="10" fill="#fff"/><g fill="#b22234"><rect y="0" width="19" height=".77"/><rect y="1.54" width="19" height=".77"/><rect y="3.08" width="19" height=".77"/><rect y="4.62" width="19" height=".77"/><rect y="6.15" width="19" height=".77"/><rect y="7.69" width="19" height=".77"/><rect y="9.23" width="19" height=".77"/></g><rect width="7.6" height="5.38" fill="#3c3b6e"/><g fill="#fff"><circle cx="1.3" cy="1.1" r=".35"/><circle cx="3.1" cy="1.1" r=".35"/><circle cx="4.9" cy="1.1" r=".35"/><circle cx="6.5" cy="1.1" r=".35"/><circle cx="2.2" cy="2.3" r=".35"/><circle cx="4" cy="2.3" r=".35"/><circle cx="5.8" cy="2.3" r=".35"/><circle cx="1.3" cy="3.5" r=".35"/><circle cx="3.1" cy="3.5" r=".35"/><circle cx="4.9" cy="3.5" r=".35"/><circle cx="6.5" cy="3.5" r=".35"/><circle cx="2.2" cy="4.6" r=".35"/><circle cx="4" cy="4.6" r=".35"/><circle cx="5.8" cy="4.6" r=".35"/></g><rect width="19" height="10" fill="none" stroke="rgba(0,0,0,.18)" stroke-width=".5"/></svg>';
  const FLAG_JP = '<svg class="flag" viewBox="0 0 15 10" width="14" height="9" aria-hidden="true"><rect width="15" height="10" fill="#fff"/><circle cx="7.5" cy="5" r="3" fill="#bc002d"/><rect width="15" height="10" fill="none" stroke="rgba(0,0,0,.22)" stroke-width=".5"/></svg>';
  const FLAG_CN = '<svg class="flag" viewBox="0 0 15 10" width="14" height="9" aria-hidden="true"><rect width="15" height="10" fill="#de2910"/><g fill="#ffde00"><polygon points="2.5,0.9 2.97,2.35 4.5,2.35 3.26,3.25 3.73,4.7 2.5,3.8 1.27,4.7 1.74,3.25 0.5,2.35 2.03,2.35"/><circle cx="5" cy="1" r=".45"/><circle cx="6" cy="2" r=".45"/><circle cx="6" cy="3.4" r=".45"/><circle cx="5" cy="4.4" r=".45"/></g></svg>';
  const FLAG_EU = '<svg class="flag" viewBox="0 0 15 10" width="14" height="9" aria-hidden="true"><rect width="15" height="10" fill="#003399"/><g fill="#ffcc00"><circle cx="7.50" cy="2.00" r=".42"/><circle cx="9.00" cy="2.40" r=".42"/><circle cx="10.10" cy="3.50" r=".42"/><circle cx="10.50" cy="5.00" r=".42"/><circle cx="10.10" cy="6.50" r=".42"/><circle cx="9.00" cy="7.60" r=".42"/><circle cx="7.50" cy="8.00" r=".42"/><circle cx="6.00" cy="7.60" r=".42"/><circle cx="4.90" cy="6.50" r=".42"/><circle cx="4.50" cy="5.00" r=".42"/><circle cx="4.90" cy="3.50" r=".42"/><circle cx="6.00" cy="2.40" r=".42"/></g></svg>';
  const CTY = { '美': [FLAG_US, '미국'], '日': [FLAG_JP, '일본'], '中': [FLAG_CN, '중국'], '유로존': [FLAG_EU, '유로존'] };
  // 맨 앞 '美)'·'日)'·'中)'·'유로존)' 을 국기 + 나라 이름으로
  function ttl(s) {
    const e = esc(s), m = e.match(/^(美|日|中|유로존)\)\s*/), c = m && CTY[m[1]];
    return c ? `<span class="cty">${c[0]}${c[1]}</span> ` + e.slice(m[0].length) : e;
  }
  const sinSvg = sz => `<svg class="sin" width="${sz}" height="${sz}" viewBox="0 0 15 15" aria-label="신규상장"><circle cx="7.5" cy="7.5" r="7.5" fill="#1f9d47"/><text x="7.5" y="10.9" text-anchor="middle" font-size="9.5" font-weight="800" fill="#fff">신</text></svg>`;

  // 주간 보기 도우미: 제목의 "(D일 HH:MM)" 이 한국 시각
  const wTime = (t, d) => { const m = t.match(/\((\d+)일 (\d{1,2}:\d{2})/); return m ? { tm: m[2], nx: +m[1] !== d } : null; };
  const wClean = t => t.replace(/\s*\(\d+일 \d{1,2}:\d{2}\)/, '').replace(/\(\d+일 \d{1,2}:\d{2},\s*/, '(').trim();
  const wSub = c => { const l = (c || '').split('\n').map(x => x.replace(/^-\s*/, '').trim()).filter(x => x && !/^출처/.test(x)); return l.length ? l[0] : ''; };

  // ── 상태 ──
  let OWN = null;
  let DATA = null, MKEYS = [], cur, YEAR, MONTH, FIRST_DOW, LAST, byDay = {};
  let filter = 'all', query = '', sel = null;
  let WMODE = 'm';
  try { if (VIEW === 'main' && localStorage.getItem('mn-cal-wmode') === 'w') WMODE = 'w'; } catch (e) {}
  let root, $ = s => root.querySelector(s);
  let today, todayKey;

  const ipoKey = t => { const m = t.match(/^(.+?) 신규 상장/); return m && DATA.IPO && DATA.IPO[m[1]] ? m[1] : null; };
  const hkey = d => `${cur}-${String(d).padStart(2, '0')}`;
  const isToday = d => cur === todayKey && d === today.d;
  function kstToday() {
    const k = Util.kd(Date.now());
    return { y: k.getUTCFullYear(), m: k.getUTCMonth() + 1, d: k.getUTCDate() };
  }
  const setToday = () => { today = kstToday(); todayKey = `${today.y}-${String(today.m).padStart(2, '0')}`; };

  function pass(it) {
    if (filter === 'hi' && !it.h) return false;
    if (filter === 'key' && !isKey(it.t)) return false;
    if (filter === 'ipo' && !isIpo(it.t)) return false;
    if (filter === 'earn' && !isEarn(it.t)) return false;
    if (filter === 'global' && !isGlobal(it.t)) return false;
    if (filter === 'own' && !it.own && !it.ver) return false;
    if (query && !(it.t + it.c).toLowerCase().includes(query)) return false;
    return true;
  }

  function loadMonth(k) {
    cur = k; [YEAR, MONTH] = k.split('-').map(Number);
    FIRST_DOW = new Date(Date.UTC(YEAR, MONTH - 1, 1)).getUTCDay();
    LAST = new Date(Date.UTC(YEAR, MONTH, 0)).getUTCDate();
    byDay = {};
    const M = DATA.months[k] || { D: [], C: [] };
    M.D.forEach(([label, items]) => {
      byDay[parseInt(label)] = { label, items: items.filter(([t]) => keepEv(t)).map(([t, h, ci]) => ({ t, h: !!h, c: M.C[ci] || '' })) };
    });
    mergeOwn(k);
    $('.mlabel').textContent = `${YEAR}.${String(MONTH).padStart(2, '0')}`;
    $('.msel select').value = k;
    $('[data-a=prev]').disabled = MKEYS.indexOf(k) === 0;
    $('[data-a=next]').disabled = MKEYS.indexOf(k) === MKEYS.length - 1;
  }

  // 직접 수집한 일정 합치기: 원본에 같은 일정(앞뒤 하루 안, key 정규식)이 있으면 그 일정에 '공식 확인' 표시만,
  // 없으면 새 일정으로 넣는다
  function mergeOwn(k) {
    if (!OWN) return;
    const label = s => (OWN.sources[s] || {}).label || s;
    OWN.items.forEach(x => {
      if (x.d.slice(0, 7) !== k) return;
      const d = +x.d.slice(8), re = new RegExp(x.key);
      const near = [d, d - 1, d + 1].flatMap(n => byDay[n] ? byDay[n].items : []);
      const hit = near.find(it => !it.own && re.test(it.t + ' ' + it.c));
      if (hit) { hit.ver = label(x.src); if (x.url && !hit.url) hit.url = x.url; return; }
      if (!keepEv(x.t)) return;
      (byDay[d] = byDay[d] || { label: '', items: [] }).items.push({ t: x.t, h: !!x.h, c: x.c, own: label(x.src), url: x.url });
    });
  }
  const ownTag = it => it.own ? `<span class="tag own" title="${esc(it.own)}에서 직접 수집">직접수집</span>` : '';
  const verMark = it => it.ver ? `<span class="ver" title="${esc(it.ver)}에서 직접 받은 일정과 일치">✓</span>` : '';

  /* 원문: 따로 '출처' 버튼을 두지 않고, 펼친 설명 글 자체를 누르면 그 내용이 실제로 적힌 문서·기사가 열린다.
   * 무엇을 고르는지는 js/srclinks.js 의 Src.best */
  const NEWS = () => (OWN && OWN.extra && OWN.extra.news) || {};
  const srcOf = it => Src.best(it.t, it.c, { url: it.url, news: NEWS()[it.t] });
  function srcBox(it, inner, cls, tag = 'div') {
    const s = srcOf(it);
    if (!s) return `<${tag} class="${cls}">${inner}</${tag}>`;
    return `<a class="${cls} srcA" href="${esc(s.url)}" target="_blank" rel="noopener noreferrer" title="${esc(s.head ? s.head + ' — ' : '')}${esc(s.label)} 열기">${inner}<span class="srcl">${esc(s.label)}에서 원문 보기 ↗</span></a>`;
  }
  const hbHtml = hl => hl.map(x => `<span class="hb ${x[0]}" title="${esc(x[2])}">${esc(x[1])}</span>`).join('');

  // ── 달력 칸용 짧은 키워드 ──
  const CELL_MAX = 4;
  const CTRY = /^\s*(美|日|中|유로존|독일|영국|프랑스|대만|호주|캐나다|인도|홍콩)\)\s*/;
  const KW = [
    [/개인소비지출\s*\(PCE\)\s*물가|PCE 물가/, 'PCE 물가'],
    [/소비자물가지수\s*\(CPI\)/, 'CPI'], [/생산자물가지수\s*\(PPI\)/, 'PPI'],
    [/ISM 비제조업\s*\(서비스업\)\s*지수|ISM 비제조업지수|ISM 서비스업 PMI/, 'ISM 서비스업'],
    [/ISM 제조업 PMI|ISM 제조업지수/, 'ISM 제조업'],
    [/신규 실업수당 청구건수/, '실업수당 청구'], [/ADP\s*(민간고용|취업자 변동)/, 'ADP 고용'],
    [/FOMC (회의 발표|기준금리 결정(·경제전망)?|회의 결과 발표)/, 'FOMC 금리결정'],
    [/FOMC (\d+월 )?(회의 )?의사록( 공개)?/, 'FOMC 의사록'],
    [/한국은행 기준금리 결정\s*\(금통위\)/, '금통위 금리결정'],
    [/일본은행\s*\(BOJ\)\s*기준금리 결정|일본은행\s*\(BOJ\)/, 'BOJ'], [/유럽중앙은행\s*\(ECB\)/, 'ECB'],
    [/선물\/옵션 동시 만기일/, '선물옵션 동시만기'], [/분기보고서 제출 마감일/, '분기보고서 마감'],
    [/^소비자물가지수$/, 'CPI'], [/^생산자물가지수/, 'PPI'], [/^개인소득, 개인소비지출$/, '개인소득·지출'],
    [/고용동향보고서|고용상황보고서/, '고용보고서'], [/^(.+?) 엔비디아 CEO, /, '$1 '],
    [/\s*실적발표/, ' 실적'], [/\s*신규 상장/, ' 상장'],
    [/\s*추가상장\(.+\)$/, ' 추가상장'], [/\s*보호예수 해제/, ' 보호예수'],
  ];
  function kw(t) {
    let s = t.replace(CTRY, '')
      .replace(/\s*\(\d+일[^)]*\)/g, '')                       // (10일 00:00) 같은 한국시간 표기
      .replace(/\s*\((예정|예상|미확정|예정·미확정|예상·미확정)\)/g, '')
      .replace(/^(\d{1,2}월|\d분기|주간)\s+/, '')
      .replace(/\s+[—–]\s.*$/, '')                             // ' — 부연 설명' 잘라내기
      .replace(/\s*\((?![^)]*(?:CPI|PPI|PCE|GDP|BOJ|ECB|금통위|FOMC))[^)]*\)/g, '');  // 괄호 속 부연 (지표 약어는 남김)
    KW.forEach(([re, to]) => { s = s.replace(re, to); });
    return s.replace(/\s+발표( 예정)?$/, '').trim();
  }
  // 국기만 (나라 이름 없이). 국기가 없는 나라는 짧은 글자
  function flagOf(t) {
    const m = t.match(CTRY); if (!m) return '';
    const c = { '美': FLAG_US, '日': FLAG_JP, '中': FLAG_CN, '유로존': FLAG_EU }[m[1]];
    return c ? `<span class="fl">${c}</span>` : `<span class="fl tx">${esc(m[1])}</span>`;
  }

  // ── '+N건' 상자: 그날 일정 전체를 종류별로, 한국시간 순서로 ──
  const GROUPS = [
    ['ipo', '신규상장', x => ipoKey(x.t)],
    ['key', '🔥 핵심', x => isKey(x.t)],
    ['hi', '주요 일정', x => x.h],
    ['earn', '실적', x => isEarn(x.t)],
    ['glob', '해외 지표·이벤트', x => isGlobal(x.t)],
    ['list', '공모·상장', x => isIpo(x.t)],
    ['etc', '국내·기타', () => true],
  ];
  let popDay = null;
  function openPop(d, anchor) {
    if (VIEW === 'lock') { const P = $('.daypop'); P.innerHTML = lockPopHtml(d); return placePop(P, d, anchor); }
    const day = byDay[d], dow = DOW[(FIRST_DOW + d - 1) % 7];
    const items = day ? day.items.map((x, ix) => ({ ...x, ix })).filter(x => pass(x) && !isLock(x.t)) : [];
    const left = new Set(items);
    const tkey = x => { const t = wTime(x.t, d); return t ? (t.nx ? '2' : '1') + t.tm.padStart(5, '0') : '0'; };
    const groups = GROUPS.map(([id, name, f]) => {
      const g = [...left].filter(f); g.forEach(x => left.delete(x));
      return [id, name, g.sort((a, b) => tkey(a).localeCompare(tkey(b)))];
    }).filter(g => g[2].length);
    const notice = (HOL[hkey(d)] || []).map(x => `<div class="pnote ${x[0]}"><b>${esc(x[1])}</b> ${esc(x[2])}</div>`).join('');
    const row = x => {
      const tm = wTime(x.t, d);
      return `<div class="prow"><button class="pr" type="button" aria-expanded="false" title="${esc(x.t)}">
        <span class="ptm ${tm ? '' : 'none'}">${tm ? (tm.nx ? '<small>+1일</small>' : '') + tm.tm : '종일'}</span>
        <span class="ptx">${ipoKey(x.t) ? sinSvg(14) : flagOf(x.t)}<b>${esc(kw(x.t))}</b>${x.own ? '<em class="pown">직접수집</em>' : ''}${x.ver ? '<em class="pver" title="공식 출처와 일치">✓</em>' : ''}</span>
        <span class="pcar">▾</span></button>
        <div class="pd">${srcBox(x, `<span class="pfull">${esc(x.t)}</span>${x.c ? `<span class="pc">${esc(x.c)}</span>` : ''}`, 'pdx')}</div></div>`;
    };
    const P = $('.daypop');
    P.innerHTML = `<div class="ph"><b>${MONTH}월 ${d}일 (${dow})</b><span>${items.length}건</span><button class="px" type="button" aria-label="닫기">×</button></div>
      <div class="pbody">${notice}${groups.map(([id, name, g]) => `<div class="pg ${id}"><div class="pgh">${name}<small>${g.length}</small></div>${g.map(row).join('')}</div>`).join('') || '<div class="pempty">조건에 맞는 일정이 없어요.</div>'}</div>`;
    placePop(P, d, anchor);
  }
  function placePop(P, d, anchor) {
    P.hidden = false;
    popDay = d;
    // 칸 위에 겹쳐 띄우되 달력 밖으로 나가지 않게
    const box = $('.cv-cal').getBoundingClientRect(), r = anchor.getBoundingClientRect();
    const w = Math.min(380, box.width - 16);
    P.style.width = w + 'px';
    P.style.left = Math.max(8, Math.min(r.left - box.left - 8, box.width - w - 8)) + 'px';
    P.style.maxHeight = Math.min(520, box.height - 16) + 'px';
    P.style.top = Math.max(8, Math.min(r.top - box.top - 4, box.height - P.offsetHeight - 8)) + 'px';
    P.querySelector('.px').focus({ preventScroll: true });
  }
  function closePop() { const P = $('.daypop'); if (P) P.hidden = true; popDay = null; }

  // ── 보호예수 모드 (원본 lockList·manTxt 규칙) ──
  const lockInfo = it => {
    const m = (it.c || '').match(/([\d,]+)주\((?:([\d.]+)%|[^)]*)\)/);
    return { name: it.t.replace(/\s*보호예수 해제.*/, ''), sh: m ? m[1] : '', pct: m && m[2] ? parseFloat(m[2]) : 0 };
  };
  const manTxt = sh => { const n = parseInt(String(sh).replace(/,/g, '')) || 0; return n >= 10000 ? `${Math.floor(n / 10000).toLocaleString()}만주` : `${n.toLocaleString()}주`; };
  function lockList(d) {
    const day = byDay[d];
    const a = (day ? day.items.filter(x => isLock(x.t) && pass(x)) : []).map(x => ({ ...lockInfo(x), kind: '보호예수', c: x.c, own: x.own, ver: x.ver, url: x.url }));
    (DATA.LOCK && DATA.LOCK[hkey(d)] || []).forEach(([nm, per, sh, ld, rcp, rd]) => {
      if (query && !(nm + ' 의무확약').toLowerCase().includes(query)) return;
      a.push({ name: nm, sh, pct: 0, kind: '기관확약 ' + per, ld, rcp, rd });
    });
    const n = x => parseInt(String(x.sh).replace(/,/g, '')) || 0;
    return a.sort((x, y) => ((x.kind !== '보호예수') - (y.kind !== '보호예수')) || n(y) - n(x));
  }
  // 상장주식의 20% 이상이거나 1,000만주 이상이면 '대량' 표시 (주가에 부담이 될 만한 물량)
  const shN = x => parseInt(String(x.sh).replace(/,/g, '')) || 0;
  const isBig = x => x.pct >= 20 || shN(x) >= 1e7;
  function lockPopHtml(d) {
    const L = lockList(d), dow = DOW[(FIRST_DOW + d - 1) % 7];
    const G = [['lk', '🔒 보호예수 해제', L.filter(x => x.kind === '보호예수')], ['hw', '🏦 기관 의무확약 해제', L.filter(x => x.kind !== '보호예수')]].filter(g => g[2].length);
    const tot = L.reduce((a, x) => a + shN(x), 0);
    const row = x => `<div class="prow lprow ${isBig(x) ? 'big' : ''}"><div class="pr static"><span class="ptm">${manTxt(x.sh)}</span><span class="ptx"><b data-stock-q="${esc(x.name)}" title="주가 그래프 보기" style="cursor:pointer">${esc(x.name)}</b>${isBig(x) ? '<em class="pbig">대량</em>' : ''}${x.ver ? '<em class="pver" title="예탁결제원 보도자료와 일치">✓</em>' : ''}</span><span class="pkind">${x.kind === '보호예수' ? (x.pct ? `상장주식의 ${x.pct}%` : '') : esc(x.kind.replace('기관확약 ', '확약 '))}</span></div></div>`;
    return `<div class="ph"><b>${MONTH}월 ${d}일 (${dow}) 보호예수 해제</b><span>${L.length}종목 · 합계 ${manTxt(tot)}</span><button class="px" type="button" aria-label="닫기">×</button></div>
      <div class="pbody">${G.map(([id, name, g]) => `<div class="pg ${id}"><div class="pgh">${name}<small>${g.length}</small></div>${g.map(row).join('')}</div>`).join('')}</div>`;
  }

  function lockCell(d, dow) {
    const L = lockList(d), hl = HOL[hkey(d)] || [];
    const lm = L.slice(0, CELL_MAX).map(x => `<div class="lk ${x.kind !== '보호예수' ? 'hw' : ''} ${isBig(x) ? 'big' : ''}" title="${esc(x.name)} ${x.sh}주"><span class="ln">${esc(x.name)}${x.kind !== '보호예수' ? `<em class="lkk">${x.kind.replace('기관확약 ', '확약')}</em>` : ''}</span><span class="lp">${manTxt(x.sh)}</span></div>`).join('') +
      (L.length > CELL_MAX ? `<button class="more" type="button" data-more="${d}" title="이날 해제 ${L.length}건 모두 보기">+${L.length - CELL_MAX}건</button>` : '');
    const cls = ['cell', hl.some(x => x[0] === 'kr') && 'off', dow === 0 && 'sun', dow === 6 && 'sat', isToday(d) && 'today', d === sel && 'sel'].filter(Boolean).join(' ');
    const hb = hbHtml(hl);
    return `<div class="${cls}" data-d="${d}"><div class="num"><span>${d}${HNAME[hkey(d)] ? `<em class="hname">${HNAME[hkey(d)]}</em>` : ''}</span><span>${L.length ? `<span class="lcnt">🔓${L.length}</span>` : ''}</span></div><div class="mini lkmini">${lm}</div>${hb ? `<div class="hbs">${hb}</div>` : ''}<div class="mob">${L.length ? `<span class="mlk">🔓${L.length}</span>` : ''}</div></div>`;
  }
  function lockListHtml() {
    const L = lockList(sel), dow = DOW[(FIRST_DOW + sel - 1) % 7];
    $('.dayTitle').innerHTML = `${MONTH}월 ${sel}일 (${dow}) 보호예수 해제<small>${L.length}종목</small>`;
    const notice = (HOL[hkey(sel)] || []).map(x => `<div class="hnote ${x[0]}"><b>${esc(x[1])}</b> ${esc(x[2])}</div>`).join('');
    if (!L.length) { $('.list').innerHTML = notice + '<div class="empty-msg">이날은 풀리는 보호예수가 없어요.</div>'; return; }
    // 종목 이름을 누르면 원문: 기관확약은 그 종목의 DART 증권발행실적보고서, 보호예수는 예탁원 보도자료 글
    const href = x => x.rcp ? `https://dart.fss.or.kr/dsaf001/main.do?rcpNo=${x.rcp}` : x.url || 'https://www.ksd.or.kr/ko/about-ksd/ksd-news/press-release';
    const tip = x => x.rcp ? 'DART 증권발행실적보고서 원문 열기' : x.url ? '예탁결제원 보도자료 원문 열기' : '예탁결제원 보도자료 목록 열기';
    $('.list').innerHTML = notice + `<div class="lhead"><span>종목</span><span>구분</span><span>해제 물량</span></div>` +
      L.map(x => `<div class="lrow ${x.kind !== '보호예수' ? 'hw' : ''}"><b><a class="lsrc" href="${esc(href(x))}" target="_blank" rel="noopener noreferrer" title="${tip(x)}">${esc(x.name)}</a><button type="button" class="stk-chip" data-stock-q="${esc(x.name)}" title="주가 그래프 보기">차트</button>${x.ver ? '<span class="ver" title="예탁결제원 보도자료와 일치">✓</span>' : ''}${x.own ? '<span class="tag own">직접수집</span>' : ''}</b><span class="lkind">${esc(x.kind)}${x.ld ? `<small>상장 ${x.ld.slice(2).replace(/-/g, '.')}</small>` : x.pct ? `<small>상장주식의 ${x.pct}%</small>` : ''}</span><span class="lpct">${manTxt(x.sh)}</span></div>`).join('') +
      `<div class="lnote">보호예수: 한국예탁결제원 월간 「의무보유등록 해제 예정」 보도자료 · 기관확약: DART 증권발행실적보고서 '의무보유확약기간별 배정현황' 기준, 상장일+확약기간(주말·휴장일이면 다음 거래일)</div>`;
  }

  function renderGrid() {
    let h = '';
    for (let i = 0; i < FIRST_DOW; i++) h += '<div class="cell empty"></div>';
    for (let d = 1; d <= LAST; d++) {
      const dow = (FIRST_DOW + d - 1) % 7, day = byDay[d];
      if (VIEW === 'lock') { h += lockCell(d, dow); continue; }
      const items = day ? day.items.filter(x => pass(x) && !isLock(x.t)) : [];   // 보호예수 해제는 보호예수 탭에서만
      const ipos = items.filter(x => ipoKey(x.t));
      const keys = items.filter(x => !ipoKey(x.t) && isKey(x.t));
      const his = items.filter(x => !ipoKey(x.t) && !isKey(x.t) && x.h);
      // 칸에는 신규상장 → 🔥핵심 → 주요일정 순서로 짧은 키워드만, 최대 CELL_MAX 줄. 나머지는 '+N건' 상자에서
      const shown = [...ipos, ...keys, ...his].slice(0, CELL_MAX);
      let mini = shown.map(x => ipoKey(x.t)
        ? `<div class="i" title="${esc(x.t)}">${sinSvg(15)}<span class="it">${esc(kw(x.t))}</span></div>`
        : `<div class="${isKey(x.t) ? 'k' : 'h'}" title="${esc(x.t)}">${flagOf(x.t)}<span class="it">${esc(kw(x.t))}</span></div>`).join('');
      const more = items.length - shown.length;
      if (more > 0) mini += `<button class="more" type="button" data-more="${d}" title="이날 일정 ${items.length}건 모두 보기">+${more}건</button>`;
      const hl = HOL[hkey(d)] || [], krOff = hl.some(x => x[0] === 'kr'), hb = hbHtml(hl);
      const cls = ['cell', krOff && 'off', dow === 0 && 'sun', dow === 6 && 'sat', isToday(d) && 'today', d === sel && 'sel', keys.length && 'haskey'].filter(Boolean).join(' ');
      const mob = ipos.map(() => sinSvg(13)).join('') + (keys.length ? `<span class="mk">🔥${keys.length > 1 ? keys.length : ''}</span>` : '') +
        (his.length ? `<span class="mh">${his.length}</span>` : '') +
        hl.map(x => `<span class="mhol ${x[0]}">${esc(x[1].replace('국내 ', '').replace('💰 ', '').replace('배당 매수 마감', '배당매수'))}</span>`).join('');
      h += `<div class="${cls}" data-d="${d}"><div class="num"><span>${d}${HNAME[hkey(d)] ? `<em class="hname">${HNAME[hkey(d)]}</em>` : ''}</span><span>${keys.length ? `<span class="kcnt">🔥${keys.length}</span>` : ''}</span></div><div class="mini">${mini}</div>${hb ? `<div class="hbs">${hb}</div>` : ''}<div class="mob">${mob}</div></div>`;
    }
    const tail = (7 - (FIRST_DOW + LAST) % 7) % 7;
    for (let i = 0; i < tail; i++) h += '<div class="cell empty"></div>';
    $('.grid').innerHTML = h;
  }

  function renderList() {
    if (VIEW === 'lock') return lockListHtml();
    const day = byDay[sel], dow = DOW[(FIRST_DOW + sel - 1) % 7];
    const items = day ? day.items.filter(x => pass(x) && !isLock(x.t)) : [];
    $('.dayTitle').innerHTML = `${MONTH}월 ${sel}일 (${dow})<small>${items.length}건</small>`;
    const L = $('.list');
    const notice = (HOL[hkey(sel)] || []).map(x => `<div class="hnote ${x[0]}"><b>${esc(x[1])}</b> ${esc(x[2])}</div>`).join('');
    if (!items.length) { L.innerHTML = notice + '<div class="empty-msg">조건에 맞는 일정이 없어요.</div>'; return; }
    const sorted = [...items].sort((a, b) => (!!ipoKey(b.t)) - (!!ipoKey(a.t)) || isKey(b.t) - isKey(a.t) || b.h - a.h);
    L.innerHTML = notice + sorted.map(it => {
      const k = ipoKey(it.t);
      const tag = k ? '<span class="tag ipo">신규상장</span>' : isEarn(it.t) ? '<span class="tag d">실적</span>' : isIpo(it.t) ? '<span class="tag d">공모·상장</span>' : isGlobal(it.t) ? '<span class="tag d">해외</span>' : '';
      if (k) {
        const o = DATA.IPO[k];
        const warn = o.note ? `<div class="warn">공모가 ${esc(o.note)}</div>` : '';
        const ceo = o.ceo ? `<div class="ceo"><span class="cl">대표</span><b>${esc(o.ceo)}</b>${o.home ? `<a href="https://${esc(o.home.replace(/^https?:\/\//, ''))}" target="_blank" rel="noopener">홈페이지 ↗</a>` : ''}</div>` : '';
        const boss = o.ceo ? o.ceo.replace(/\s*\(.*\)/, '') : '';
        const photo = o.ceo ? `<a class="photo" href="https://www.google.com/search?tbm=isch&q=${encodeURIComponent(k + ' ' + boss.split(',')[0] + ' 대표')}" target="_blank" rel="noopener">📷 ${esc(boss)} 대표 사진 구글에서 보기 ↗</a>` : '';
        return `<div class="item h ipo open"><div class="t">${tag}<b>${esc(it.t)}</b><button class="btn" data-copy="${esc(k)}" type="button">복사</button></div><div class="c">${ceo}${warn}${srcBox(it, `<pre>${esc(o.text)}</pre>`, 'ipotx')}${photo}</div></div>`;
      }
      const body = srcBox(it, esc(it.c), 'c');
      if (isKey(it.t)) return `<div class="item key"><div class="t"><span class="tag kb">🔥 핵심</span>${ownTag(it)}<b>${ttl(it.t)}${verMark(it)}</b></div>${body}</div>`;
      return `<div class="item ${it.h ? 'h' : ''}"><div class="t">${tag}${ownTag(it)}<b>${ttl(it.t)}${verMark(it)}</b></div>${body}</div>`;
    }).join('');
  }

  // 한국시간 기준 날짜로 옮기기: 미국 날짜 칸에 있던 일정도 "(D일 HH:MM)" 의 한국 날짜 칸으로
  function wMap() {
    const m = {}, ok = x => pass(x) && !isLock(x.t), put = (d, it) => (m[d] = m[d] || []).push(it);
    for (const k in byDay) {
      const d = +k;
      byDay[k].items.forEach(it => {
        if (!ok(it)) return;
        const t = it.t.match(/\((\d+)일 \d{1,2}:\d{2}/);
        if (!t) { put(d, it); return; }
        if (+t[1] >= d) put(+t[1], it);
      });
    }
    const pk = MKEYS[MKEYS.indexOf(cur) - 1];
    if (pk && DATA.months[pk]) {
      const P = DATA.months[pk];
      P.D.forEach(([label, items]) => {
        const d = parseInt(label);
        items.forEach(([t, h, ci]) => {
          if (!keepEv(t)) return;
          const it = { t, h: !!h, c: P.C[ci] || '' };
          if (!ok(it)) return;
          const mm = t.match(/\((\d+)일 \d{1,2}:\d{2}/);
          if (mm && +mm[1] < d) put(+mm[1], it);
        });
      });
    }
    return m;
  }

  function renderWeek() {
    if (WMODE !== 'w') return;
    const WM = wMap(), dot = t => ipoKey(t) || isIpo(t) ? 'ipo' : isEarn(t) ? 'earn' : isGlobal(t) ? 'us' : 'kr';
    const stars = it => { const n = isKey(it.t) ? 3 : it.h ? 2 : 1; return '<i>' + '★'.repeat(n) + '</i>' + '★'.repeat(3 - n); };
    let h = '', wk = -1;
    for (let d = 1; d <= LAST; d++) {
      const dow = (FIRST_DOW + d - 1) % 7, w = Math.floor((FIRST_DOW + d - 1) / 7);
      const items = WM[d] || [], hl = HOL[hkey(d)] || [];
      if (!items.length && !hl.length && (dow === 0 || dow === 6)) continue;
      if (w !== wk) { wk = w; const s = Math.max(1, d - dow); h += `<div class="wk-h">${MONTH}월 ${w + 1}주차 · ${MONTH}/${s} ~ ${MONTH}/${Math.min(LAST, d - dow + 6)}</div>`; }
      const key = it => { const t = wTime(it.t, d); return t ? (t.nx ? '2' : '1') + t.tm.padStart(5, '0') : '0'; };
      const sorted = [...items].sort((a, b) => (!!ipoKey(b.t)) - (!!ipoKey(a.t)) || isKey(b.t) - isKey(a.t) || key(a).localeCompare(key(b)) || b.h - a.h);
      const rows = sorted.map(it => {
        const tm = wTime(it.t, d), k = ipoKey(it.t), sub = k ? '' : wSub(it.c);
        return `<div class="wrow ${isKey(it.t) ? 'key' : ''}"><div class="wl"><span class="dot ${dot(it.t)}"></span><span class="st">${stars(it)}</span><span class="tx">${isKey(it.t) ? '🔥 ' : ''}${ownTag(it)}<b>${ttl(wClean(it.t))}${verMark(it)}</b>${sub ? ` <span class="sub">· ${esc(sub)}</span>` : ''}</span><span class="tm ${tm ? '' : 'none'}">${tm ? tm.tm + (tm.nx ? '<small>다음날</small>' : '') : '—'}</span></div>${srcBox(it, esc(k ? DATA.IPO[k].text : it.c), 'wc')}</div>`;
      }).join('');
      const hb = hbHtml(hl);
      h += `<div class="wday ${dow === 0 ? 'sun' : ''} ${dow === 6 ? 'sat' : ''} ${isToday(d) ? 'today' : ''} ${hl.some(x => x[0] === 'kr') ? 'off' : ''}" data-d="${d}"><div class="wdate"><b>${d}</b><span>${MONTH}월 · ${DOW[dow]}요일</span>${hb ? `<div class="hbw">${hb}</div>` : ''}</div><div class="wrows">${rows || '<div class="wempty">조건에 맞는 일정이 없어요.</div>'}</div></div>`;
    }
    $('.wlist').innerHTML = h || '<div class="wempty">조건에 맞는 일정이 없어요.</div>';
  }

  function wScroll() {
    if (WMODE !== 'w') return;
    const t = $('.wlist .wday.today') || $(`.wlist .wday[data-d="${sel}"]`);
    if (t && t.getBoundingClientRect().top > innerHeight * 0.5) t.scrollIntoView({ block: 'start' });
  }

  function render() { renderGrid(); renderList(); renderWeek(); }
  function select(d) { sel = d; render(); }
  function goMonth(k, day) { closePop(); loadMonth(k); select(day || (cur === todayKey ? today.d : 1)); }

  function setWMode(m) {
    WMODE = m;
    try { localStorage.setItem('mn-cal-wmode', m); } catch (e) {}
    $('.cv').classList.toggle('wmode', m === 'w');
    root.querySelectorAll('.vmode button').forEach(b => b.classList.toggle('on', b.dataset.vm === m));
    renderWeek();
  }

  function useData(d) {
    const first = !DATA;
    DATA = d;
    // 원본 달 + 직접 수집으로만 있는 달
    const first0 = Object.keys(DATA.months).sort()[0] || '';
    MKEYS = [...new Set([...Object.keys(DATA.months), ...(OWN ? OWN.items.map(x => x.d.slice(0, 7)).filter(k => k >= first0) : [])])].sort();
    $('.msel select').innerHTML = MKEYS.map(k => `<option value="${k}">${k.replace('-', '.')}</option>`).join('');
    setToday();
    if (first || !MKEYS.includes(cur)) goMonth(MKEYS.includes(todayKey) ? todayKey : MKEYS[0]);
    else { const s = sel; loadMonth(cur); select(Math.min(s, LAST)); }
    paintSrc();
  }

  function paintSrc() {
    const hm = t => `${t.getMonth() + 1}/${t.getDate()} ${String(t.getHours()).padStart(2, '0')}:${String(t.getMinutes()).padStart(2, '0')}`;
    const t = Najuda.meta.t ? new Date(Najuda.meta.t) : null;
    const a = Najuda.meta.src === 'snapshot' ? '원본: 저장된 스냅샷' : t ? `원본 ${hm(t)}` : '';
    let b = '', tip = '';
    if (OWN) {
      const S = Object.entries(OWN.sources).filter(([k]) => k !== 'usq').map(([, v]) => v), ok = S.filter(s => s.ok).length;   // 시세 출처는 일정 출처 수에서 뺀다
      b = ` · 직접 수집 ${OWN.generated.slice(5).replace('-', '/')} (${ok}/${S.length}곳)`;
      tip = S.map(s => `${s.ok ? '✓' : '✗'} ${s.label}${s.ok ? ` ${s.n}건` : ` — ${s.err}`}`).join('\n');
    } else tip = '아직 수집한 자료가 없어요 (python tools/collect.py 를 돌리면 생겨요)';
    const el = $('.cv-src');
    el.textContent = a + b;
    el.title = tip;
    el.classList.toggle('warn', !!OWN && Object.entries(OWN.sources).some(([k, s]) => k !== 'usq' && !s.ok));
  }

  function mount(el) {
    root = el;
    el.innerHTML = `<div class="cv${VIEW === 'lock' ? ' vlock' : ''}">
      <div class="cv-tools">
        <input class="cv-q" type="search" placeholder="${VIEW === 'lock' ? '종목 검색' : '종목·키워드 검색 (예: 실적, CPI, 엔비디아)'}" aria-label="일정 검색">
        <button class="chip on" data-f="all" type="button">전체</button>
        <button class="chip keychip" data-f="key" type="button">🔥 핵심</button>
        <button class="chip" data-f="hi" type="button">주요일정</button>
        <button class="chip" data-f="ipo" type="button">상장·공모</button>
        <button class="chip" data-f="earn" type="button">실적</button>
        <button class="chip" data-f="global" type="button">해외</button>
        <button class="chip ownchip" data-f="own" type="button" title="공식 출처에서 직접 받은 일정, 원본과 일치 확인된 일정">직접수집</button>
        <span class="cv-src"></span>
      </div>
      <div class="cv-main">
        <section class="cv-cal">
          <div class="calhead">
            <div class="mpick">
              <button class="sq" data-a="prev" type="button" aria-label="이전 달">&lsaquo;</button>
              <label class="msel"><span class="mlabel">…</span><span class="caret">▾</span><select aria-label="월 선택"></select></label>
              <button class="sq" data-a="next" type="button" aria-label="다음 달">&rsaquo;</button>
            </div>
            ${VIEW === 'lock' ? '<div class="lleg"><span><i class="g"></i>보호예수 해제</span><span><i class="b"></i>기관 의무확약 해제</span></div>' : '<div class="vmode"><button data-vm="m" type="button">월간</button><button data-vm="w" type="button">주간</button></div>'}
          </div>
          <div class="dow">${[...DOW].map(x => `<div>${x}</div>`).join('')}</div>
          <div class="grid"></div>
          <div class="wlist"></div>
          <div class="daypop" role="dialog" aria-label="이날 일정 전체" hidden></div>
        </section>
        <aside class="side"><h2 class="dayTitle">불러오는 중…</h2><div class="list"></div></aside>
      </div>
    </div>`;

    $('.cv-tools').addEventListener('click', e => {
      const c = e.target.closest('.chip'); if (!c) return;
      root.querySelectorAll('.cv-tools .chip').forEach(x => x.classList.toggle('on', x === c));
      filter = c.dataset.f; closePop(); if (DATA) render();
    });
    $('.cv-q').addEventListener('input', e => { query = e.target.value.trim().toLowerCase(); if (DATA) render(); });
    $('[data-a=prev]').onclick = () => { const i = MKEYS.indexOf(cur); if (i > 0) goMonth(MKEYS[i - 1]); };
    $('[data-a=next]').onclick = () => { const i = MKEYS.indexOf(cur); if (i < MKEYS.length - 1) goMonth(MKEYS[i + 1]); };
    $('.msel select').onchange = e => goMonth(e.target.value);
    root.querySelectorAll('.vmode button').forEach(b => b.onclick = () => { setWMode(b.dataset.vm); if (b.dataset.vm === 'w') requestAnimationFrame(wScroll); });
    $('.grid').addEventListener('click', e => {
      const m = e.target.closest('[data-more]');
      if (m) { e.stopPropagation(); const d = +m.dataset.more; select(d); openPop(d, $(`.cell[data-d="${d}"]`)); return; }
      const c = e.target.closest('.cell[data-d]'); if (!c) return;
      closePop();
      select(+c.dataset.d);
      if (innerWidth <= 600) $('.side').scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
    $('.list').addEventListener('click', async e => {
      const b = e.target.closest('[data-copy]');
      if (b) {
        e.stopPropagation();
        try { await navigator.clipboard.writeText(DATA.IPO[b.dataset.copy].text); b.textContent = '복사됨 ✓'; }
        catch (_) { const r = document.createRange(); r.selectNodeContents(b.closest('.item').querySelector('pre')); const s = getSelection(); s.removeAllRanges(); s.addRange(r); b.textContent = '선택됨 · Ctrl+C'; }
        setTimeout(() => b.textContent = '복사', 1500);
        return;
      }
      if (e.target.closest('a')) return;
      const t = e.target.closest('.item .t'); if (t) t.parentElement.classList.toggle('open');
    });
    $('.wlist').addEventListener('click', e => { if (e.target.closest('a')) return; const r = e.target.closest('.wrow'); if (r) r.classList.toggle('open'); });
    $('.daypop').addEventListener('click', e => {
      if (e.target.closest('.px')) { closePop(); return; }
      if (e.target.closest('a')) return;
      const b = e.target.closest('.pr'); if (!b) return;
      const r = b.parentElement, o = r.classList.toggle('open'); b.setAttribute('aria-expanded', o);
    });
    root.addEventListener('keydown', e => { if (e.key === 'Escape' && popDay) closePop(); });
    root.addEventListener('pointerdown', e => { if (popDay && !e.target.closest('.daypop, [data-more]')) closePop(); });
    setWMode(WMODE);
    Promise.all([Najuda.load(), Najuda.loadOwn()])
      .then(([d, o]) => { OWN = o; useData(d); })
      .catch(err => { $('.dayTitle').textContent = '일정을 불러오지 못했어요'; console.error(err); });
  }

  let timer = null;
  function show() {
    // 날짜가 바뀌었으면 오늘로, 데이터가 1시간 넘었으면 다시 받기
    const tick = () => {
      if (!DATA) return;
      const was = cur === todayKey && sel === today.d, prev = todayKey + today.d;
      setToday();
      if (prev !== todayKey + today.d && was && MKEYS.includes(todayKey)) goMonth(todayKey, today.d);
      Promise.all([Najuda.load(), Najuda.loadOwn()]).then(([d, o]) => {
        const ownChanged = (o && o.generated) !== (OWN && OWN.generated);
        OWN = o;
        if (d !== DATA || ownChanged) useData(d);
      });
    };
    tick();
    timer = setInterval(tick, 60000);
  }
  function hide() { closePop(); clearInterval(timer); timer = null; }

  App.register(VIEW, { mount, show, hide });
  if (VIEW !== 'main') return;
  window.MN = window.MN || {};
  window.MN.cal = { get data() { return DATA; }, byDay: () => byDay, pass, isKey, ipoKey };
  window.MN.calTools = { keepEv, isKey, isLock, isIpo, isEarn, kw, flagOf, esc };     // 홈 화면이 같은 규칙으로 오늘 일정을 줄여 보여 줄 때
};
makeCal('main');
makeCal('lock');
