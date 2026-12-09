/* 일정 한 건 → 그 정보가 나온 공식 출처 링크.
 * 원본 일정의 약 30%는 설명 끝에 "출처 : ○○" 가 적혀 있다. 그 기관 이름을 공식 페이지로 바꾸고,
 * 출처가 없는 일정은 제목의 종류(미국 지표·국내 지표·상장·실적 등)로 발표 기관을 추정한다.
 * 그래도 못 찾으면 뉴스 검색.  Src.links(제목, 설명) → [{label, url, guess, main}]
 *
 * 화면에서는 버튼 없이 일정 글 자체를 누르면 원문이 열린다. 원문은 Src.best 가 고른다:
 *   1) 직접 수집한 일정의 문서 주소 (예탁원 보도자료 글, 38 종목 상세, 연준·BEA·Census 일정표)
 *   2) 원본이 적은 출처 중 그 내용이 실제로 적힌 페이지 (기관 첫 화면은 빼고)
 *   3) 제목으로 추정한 발표 일정표 (미국 지표 등)
 *   4) 수집기가 찾아 둔 그 일정의 뉴스 기사 (tools/collect.py news)
 *   5) 그래도 없으면 기관 페이지 → 뉴스 검색
 */
const Src = (() => {
  const enc = encodeURIComponent;
  const U = {
    ksd: ['예탁결제원 보도자료', 'https://www.ksd.or.kr/ko/about-ksd/ksd-news/press-release'],
    kind: ['KIND 상장공시', 'https://kind.krx.co.kr/disclosure/todaydisclosure.do'],
    krxHol: ['KRX 휴장일', 'https://open.krx.co.kr/contents/MKD/01/0110/01100305/MKD01100305.jsp'],
    krx: ['한국거래소', 'https://www.krx.co.kr/'],
    dart: ['DART 공시', 'https://dart.fss.or.kr/'],
    i38: ['38커뮤니케이션 공모', 'https://www.38.co.kr/html/fund/index.htm?o=k'],
    bok: ['한국은행 통계공표', 'https://www.bok.or.kr/portal/main/main.do'],
    bokMpc: ['한국은행 금통위', 'https://www.bok.or.kr/portal/singl/crncyPolicyDrcMtg/listYear.do?mtgSe=A&menuNo=200755'],
    kostat: ['국가데이터처 공표일정', 'https://kostat.go.kr/'],
    motie: ['산업통상자원부', 'https://www.motie.go.kr/'],
    bls: ['BLS 발표일정', 'https://www.bls.gov/schedule/news_release/'],
    bea: ['BEA 발표일정', 'https://www.bea.gov/news/schedule'],
    census: ['Census 지표 일정', 'https://www.census.gov/economic-indicators/calendar-listview.html'],
    dol: ['美 노동부 실업수당', 'https://www.dol.gov/ui/data.pdf'],
    ism: ['ISM 보고서', 'https://www.ismworld.org/supply-management-news-and-reports/reports/ism-report-on-business/'],
    adp: ['ADP 고용보고서', 'https://adpemploymentreport.com/'],
    fed: ['FOMC 일정', 'https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm'],
    fedSpeech: ['연준 연설 일정', 'https://www.federalreserve.gov/newsevents/calendar.htm'],
    treas: ['美 재무부 국채 입찰', 'https://www.treasurydirect.gov/auctions/upcoming/'],
    eia: ['EIA 주간 원유재고', 'https://www.eia.gov/petroleum/supply/weekly/'],
    pmi: ['S&P Global PMI 일정', 'https://www.pmi.spglobal.com/Public/Release/ReleaseDates'],
    chi: ['시카고 연은 CFNAI', 'https://www.chicagofed.org/research/data/cfnai/current-data'],
    nyse: ['NYSE 휴장일', 'https://www.nyse.com/markets/hours-calendars'],
    ecb: ['ECB 회의 일정', 'https://www.ecb.europa.eu/press/calendars/mgcgc/html/index.en.html'],
    eurostat: ['Eurostat 발표일정', 'https://ec.europa.eu/eurostat/news/release-calendar'],
    boj: ['일본은행 회의 일정', 'https://www.boj.or.jp/en/mopo/mpmsche_minu/index.htm'],
    jpStat: ['일본 통계국', 'https://www.stat.go.jp/english/'],
    msci: ['MSCI 정기변경', 'https://www.msci.com/index-review'],
    sec: ['SEC EDGAR', 'https://www.sec.gov/edgar/search/#/q=%2522Anthropic%2522&forms=S-1'],
    kasa: ['우주항공청 월력요항', 'https://www.kasa.go.kr/'],
    nar: ['NAR 주택판매', 'https://www.nar.realtor/research-and-statistics/housing-statistics'],
    cb: ['컨퍼런스보드 소비자신뢰', 'https://www.conference-board.org/topics/consumer-confidence'],
    umich: ['미시간대 소비자심리', 'https://www.sca.isr.umich.edu/'],
    edgar: ['SEC 공시 검색', 'https://www.sec.gov/edgar/search/'],
  };
  // 해외 기업 IR (원본이 "○○ IR 공지" 로 적는 곳)
  const IR = {
    '엔비디아': 'https://investor.nvidia.com/', '애플': 'https://investor.apple.com/', 'AMD': 'https://ir.amd.com/',
    '팔란티어': 'https://investors.palantir.com/', '퀄컴': 'https://investor.qualcomm.com/', '시스코': 'https://investor.cisco.com/',
    '어플라이드 머티리얼즈': 'https://ir.appliedmaterials.com/', '월마트': 'https://stock.walmart.com/', '브로드컴': 'https://investors.broadcom.com/',
    '마이크론': 'https://investors.micron.com/', '오라클': 'https://investor.oracle.com/', '마이크로소프트': 'https://www.microsoft.com/en-us/investor',
    '테슬라': 'https://ir.tesla.com/', '알파벳': 'https://abc.xyz/investor/', '구글': 'https://abc.xyz/investor/', '아마존': 'https://ir.aboutamazon.com/',
    '메타': 'https://investor.atmeta.com/', '인텔': 'https://www.intc.com/', 'TSMC': 'https://investor.tsmc.com/', '마벨 테크놀로지': 'https://investor.marvell.com/',
    '세일즈포스': 'https://investor.salesforce.com/', '스노우플레이크': 'https://investors.snowflake.com/', '델 테크놀로지스': 'https://investors.delltechnologies.com/',
    '어도비': 'https://www.adobe.com/investor-relations.html', '코스트코': 'https://investor.costco.com/', '나이키': 'https://investors.nike.com/',
    '샌디스크': 'https://investor.sandisk.com/', 'ASML': 'https://www.asml.com/en/investors',
  };
  // 기관 첫 화면·전체 목록처럼, 그 일정이 적힌 곳이 아닌 페이지 (기사가 있으면 기사를 먼저)
  const MAIN = new Set(['krx', 'dart', 'bok', 'kostat', 'motie', 'kasa', 'jpStat', 'umich', 'adp', 'kind', 'i38', 'ksd', 'edgar', 'cb', 'msci']);
  const IRURL = new Set(Object.values(IR));
  const dartCorp = n => [`DART ${n} 공시`, `https://dart.fss.or.kr/dsab007/main.do?autoSearch=Y&option=corp&textCrpNm=${enc(n)}`];
  const news = t => ['뉴스 검색', `https://search.naver.com/search.naver?where=news&sort=1&query=${enc(t)}`];

  // "출처 : ○○" → 링크 (위에서부터 처음 맞는 것들)
  const BY_SRC = [
    [/예탁결제원/, 'ksd'], [/KIND|상장공시/, 'kind'], [/38커뮤니케이션/, 'i38'], [/DART|증권신고서|철회신고서/, 'dart'],
    [/S-1/, 'sec'], [/노동통계국|BLS/, 'bls'], [/경제분석국|BEA/, 'bea'], [/노동부/, 'dol'], [/인구조사국|Census/, 'census'],
    [/ISM/, 'ism'], [/ADP/, 'adp'], [/재무부/, 'treas'], [/금통위/, 'bokMpc'], [/한국은행/, 'bok'], [/국가데이터처|통계청/, 'kostat'],
    [/산업통상자원부/, 'motie'], [/연방준비제도|FOMC/, 'fed'], [/시카고 연은/, 'chi'], [/NYSE|뉴욕증권거래소/, 'nyse'],
    [/휴장일|월력요항/, 'krxHol'], [/한국거래소/, 'krx'], [/ECB/, 'ecb'], [/일본은행/, 'boj'], [/MSCI/, 'msci'],
  ];
  // 출처 표기가 없을 때 제목으로 추정
  const BY_TITLE = [
    [/FOMC|연준|연방준비/, t => /연설|증언|발언/.test(t) ? 'fedSpeech' : 'fed'],
    [/^美\).*(ISM)/, 'ism'], [/^美\).*ADP/, 'adp'], [/^美\).*(실업수당)/, 'dol'],
    [/^美\).*(CPI|PPI|소비자물가|생산자물가|고용보고서|비농업|실업률|구인|JOLT|수입물가|수출물가|노동생산성|단위노동비용|고용비용)/, 'bls'],
    [/^美\).*(PCE|GDP|개인소득|개인소비|무역수지|국내총생산)/, 'bea'],
    [/^美\).*(소매판매|건설지출|공장주문|내구재|주택착공|건축허가|신규주택|기업재고|도매재고)/, 'census'],
    [/^美\).*(기존주택판매|잠정주택판매)/, 'nar'], [/^美\).*컨퍼런스보드|^美\).*소비자신뢰/, 'cb'], [/^美\).*미시간/, 'umich'],
    [/(분기보고서|연차보고서|10-Q|10-K).*(제출|마감)/, t => /^(엔비디아|애플|AMD|마이크론|브로드컴|오라클|테슬라|마이크로소프트|구글|알파벳|아마존|메타|인텔|샌디스크)/.test(t) ? 'edgar' : 'dart'],
    [/^美\).*원유재고/, 'eia'], [/PMI 확정치|PMI 예비치|합성 PMI/, 'pmi'],
    [/^美\).*국채 입찰/, 'treas'], [/^美\).*(휴장|조기폐장)/, 'nyse'], [/시카고 연은/, 'chi'],
    [/^유로존\).*(ECB|유럽중앙은행)/, 'ecb'], [/^유로존\)/, 'eurostat'], [/^日\).*(BOJ|일본은행)/, 'boj'], [/^日\)/, 'jpStat'],
    [/금통위|기준금리 결정 \(/, 'bokMpc'], [/외환보유액|국제수지|국민소득|통화 및 유동성|가계신용|생산자물가지수/, 'bok'],
    [/소비자물가동향|고용동향|산업활동동향|온라인쇼핑|인구동향|가계동향/, 'kostat'], [/수출입동향/, 'motie'],
    [/옵션 만기|선물.*만기|동시만기/, 'krx'], [/휴장|폐장일|개장일/, 'krxHol'], [/MSCI/, 'msci'],
  ];

  function links(t, c) {
    const out = [], seen = new Set();
    const add = (x, guess) => { if (!x) return; const [label, url] = Array.isArray(x) ? x : U[x]; if (seen.has(url)) return; seen.add(url); out.push({ label, url, guess: !!guess, main: (!Array.isArray(x) && MAIN.has(x)) || IRURL.has(url) || /google\.com\/search|search\.naver/.test(url) }); };

    // 1) 원본이 적은 출처
    const srcs = [...(c || '').matchAll(/출처\s*[:：]\s*(.+)/g)].map(m => m[1]);
    srcs.forEach(s => {
      BY_SRC.forEach(([re, k]) => { if (re.test(s)) add(k); });
      const ir = s.match(/^(.+?) IR/); if (ir && IR[ir[1].trim()]) add([`${ir[1].trim()} IR`, IR[ir[1].trim()]]);
    });

    // 2) 종목 관련: 상장·공모·추가상장·거래정지·상장폐지·보호예수 → DART 회사 공시, KIND
    const corp = (c || '').match(/관련 종목\s*:\s*([^\n/]+)/);
    const m = t.match(/^(.+?)\s+(신규 상장|추가상장|공모 철회|거래정지|거래재개|상장폐지|보호예수 해제|공모청약|수요예측|재공시)/);
    const name = corp ? corp[1].trim() : m ? m[1].replace(/,.*$/, '').trim() : null;
    if (name) {
      add(dartCorp(name));
      if (/신규 상장|공모|수요예측/.test(t)) add('i38', true);
      if (/추가상장|거래정지|거래재개|상장폐지|재공시/.test(t)) add('kind', true);
      if (/보호예수/.test(t)) add('ksd', true);
    }

    // 3) 실적발표 → 회사 IR
    const e = t.match(/^(?:美\)\s*)?(.+?)\s*실적발표/);
    if (e) { const n = e[1].trim(); add(IR[n] ? [`${n} IR`, IR[n]] : [`${n} IR 검색`, `https://www.google.com/search?q=${enc(n + ' investor relations earnings date')}`], !IR[n]); }

    // 4) 제목으로 발표 기관 추정
    if (!srcs.length) BY_TITLE.forEach(([re, k]) => { if (re.test(t)) add(typeof k === 'function' ? k(t) : k, true); });

    // 5) 그래도 없으면 뉴스 검색 (행사·기업 이벤트)
    if (!out.length) add(news(t.replace(/\(\d+일 \d{1,2}:\d{2}\)/, '').replace(/^(美|日|中|유로존)\)\s*/, '').trim()), true);
    return out;
  }

  const html = (t, c, esc) => {
    const L = links(t, c);
    return L.length ? `<div class="srcs">${L.map(x => `<a href="${esc(x.url)}" target="_blank" rel="noopener noreferrer"${x.guess ? ' class="g" title="출처 표기가 없어 종류로 추정한 발표처"' : ''}>${esc(x.label)} ↗</a>`).join('')}</div>` : '';
  };
  /* 일정 한 건의 원문 하나. opt: { url: 직접 수집 문서 주소, news: {u, h, s} 수집기가 찾은 기사 } → {url, label} */
  function best(t, c, opt = {}) {
    if (opt.url) return { url: opt.url, label: srcName(opt.url) };
    const L = links(t, c);
    const pick = L.find(x => !x.guess && !x.main) || L.find(x => x.guess && !x.main);
    if (pick) return { url: pick.url, label: pick.label };
    const n = opt.news;
    if (n && n.u) return { url: n.u, label: `${n.s || '뉴스'} 기사`, head: n.h };
    return L[0] ? { url: L[0].url, label: L[0].label } : null;
  }
  function srcName(u) {
    if (/ksd\.or\.kr/.test(u)) return '예탁결제원 보도자료';
    if (/38\.co\.kr/.test(u)) return '38커뮤니케이션 종목 정보';
    if (/federalreserve/.test(u)) return '미 연준 FOMC 일정표';
    if (/bea\.gov/.test(u)) return '미 경제분석국 발표 일정';
    if (/census\.gov/.test(u)) return '미 인구조사국 발표 일정';
    if (/bok\.or\.kr/.test(u)) return '한국은행 금통위 일정';
    if (/dart\.fss/.test(u)) return 'DART 공시 원문';
    return '원문';
  }
  return { links, html, best, U };
})();
