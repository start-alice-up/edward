/* 여러 뷰가 같이 쓰는 시간 규칙. 시각은 모두 UTC ms. */
const Util = (() => {
  const KST = 9 * 3600e3, H = 3600e3, DAY = 864e5, MIN = 60e3;
  // 한국거래소 휴장일(평일만). 직접 관리하는 목록이라 해가 바뀌면 채워야 한다.
  const KHOL = ['2026-12-25', '2026-12-31', '2027-01-01', '2027-02-08', '2027-02-09', '2027-03-01', '2027-03-03'];

  const kd = ms => new Date(ms + KST);                      // getUTC* 로 한국 시각을 읽는다
  const kDate = ms => kd(ms).toISOString().slice(0, 10);    // 한국 날짜 'YYYY-MM-DD'
  const kMidnight = ms => { const k = kd(ms); return Date.UTC(k.getUTCFullYear(), k.getUTCMonth(), k.getUTCDate()) - KST; };

  /* 평일 야간 구간: 월~금 18:00 ~ 다음 날 08:00.
   * 18:00 전이거나 주말이면 가장 최근에 끝난 구간을 돌려준다 (live = false). kEnd = 06:00 한국 야간선물 종료. */
  function nightWin(now = Date.now()) {
    let d = kMidnight(now);
    if (kd(now).getUTCHours() < 18) d -= DAY;
    while ([0, 6].includes(kd(d).getUTCDay())) d -= DAY;
    const start = d + 18 * H, end = start + 14 * H;
    return { start, end, live: now >= start && now < end };
  }
  /* 주간 구간: 거래일 08:00 ~ 18:00. 08:00 전·주말·휴장일이면 직전 거래일 구간을 돌려준다. */
  function dayWin(now = Date.now()) {
    let t = kMidnight(now) + 8 * H;
    if (t > now) t -= DAY;
    for (let i = 0; i < 15; i++, t -= DAY) { const w = kd(t).getUTCDay(); if (w >= 1 && w <= 5 && !KHOL.includes(kDate(t))) break; }
    return { start: t, end: t + 10 * H, live: now >= t && now < t + 10 * H };
  }
  // 미국장이 끝난 아침 06:00. 일·월 아침은 장이 없었으니 토요일 06:00 으로.
  function usCloseMorning(d) {
    while ([0, 1].includes(kd(d).getUTCDay())) d -= DAY;
    return d;
  }
  // before 이전의 마지막 한국 정규장 마감(15:30). 주말·휴장일은 건너뛴다.
  function lastKrClose(before) {
    let d = kMidnight(before);
    for (let i = 0; i < 15; i++, d -= DAY) {
      const w = kd(d).getUTCDay(), t = d + 15.5 * H;
      if (w === 0 || w === 6 || KHOL.includes(kDate(d)) || t > before) continue;
      return t;
    }
    return before - DAY;
  }
  /* 주말 구간: 가장 최근 토요일 06:00 ~ 월요일 08:00 (미국 서머타임이면 한 시간 당겨 토 05:00 ~ 월 07:00). */
  const usDST = t => new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: 'numeric', hourCycle: 'h23' }).format(t) % 24 === (kd(t).getUTCHours() - 13 + 24) % 24;
  function wkWin(now = Date.now()) {
    let d = kMidnight(now) - ((kd(now).getUTCDay() + 1) % 7) * DAY;     // 이번 주 토요일 00:00
    for (let i = 0; i < 2; i++, d -= 7 * DAY) {
      const dst = usDST(d + 7 * H), start = d + (dst ? 5 : 6) * H, end = start + 50 * H;
      if (start <= now) return { start, end, dst, live: now < end };
    }
  }
  // before 이전 마지막 미국 정규장 마감(뉴욕 16:00)
  function nyCloseBefore(before) {
    const f = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', year: 'numeric', month: 'numeric', day: 'numeric', weekday: 'short' });
    for (let i = 0; i < 8; i++) {
      const p = Object.fromEntries(f.formatToParts(before - i * DAY).map(x => [x.type, x.value]));
      if (p.weekday === 'Sat' || p.weekday === 'Sun') continue;
      for (const off of [4, 5]) {
        const t = Date.UTC(+p.year, +p.month - 1, +p.day, 16 + off);
        if (new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: 'numeric', hourCycle: 'h23' }).format(t) === '16' && t <= before) return t;
      }
    }
    return null;
  }
  // 구간이 시작한 날(한국 날짜)의 뉴욕 09:30. 서머타임이면 한국 22:30, 아니면 23:30.
  function usOpenAt(start) {
    const k = kd(start);
    for (const off of [4, 5]) {
      const t = Date.UTC(k.getUTCFullYear(), k.getUTCMonth(), k.getUTCDate(), 9 + off, 30);
      const hm = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(t);
      if (hm === '09:30') return t;
    }
    return null;
  }

  const p2 = n => String(n).padStart(2, '0');
  const hm = ms => { const k = kd(ms); return p2(k.getUTCHours()) + ':' + p2(k.getUTCMinutes()); };
  const md = ms => { const k = kd(ms); return `${k.getUTCMonth() + 1}/${k.getUTCDate()}`; };
  const mdw = ms => `${md(ms)}(${'일월화수목금토'[kd(ms).getUTCDay()]})`;

  /* 화면 세 개(야간·주간·주말)의 구간 규칙. 나머지 코드는 이 표만 보고 움직인다.
   *   win        지금 보여 줄 구간
   *   prevClose  해외 종목의 기준 시각 (그 시각에 끝나는 봉의 종가)
   *   usBaseT    미국 지수 차트의 기준 1분봉 시작 시각
   *   wkAt       '장마감 대비' 기준 시각,  kEndAt  코스피200 차트의 장마감 대비 기준 시각
   *   axPad      차트 가로축을 구간 시작보다 앞에서 시작하는 길이
   *   axis       시간 눈금 간격(시간)·요일 표시,  simple  코스피200 추정에 레벨 방식·당일 보정을 쓰지 않음
   *   fxDay      구간 밖일 때 기준환율을 가져올 날짜 */
  const G = '#0ca678', O = '#f08c00', P = '#7048e8';
  const SESS = {
    night: {
      id: 'night', win: nightWin, prevClose: s => usCloseMorning(s - 12 * H),
      usBaseT: w => usCloseMorning(w.start - 12 * H) - MIN,
      wkAt: w => w.start + 12 * H, kEndAt: w => w.start + 12 * H, kIv: '1m', fxDay: w => kDate(w.start), closedTag: '장 종료',
      kTitle: '코스피200 야간선물', kBase: '주간 종가 기준', ekLabel: '예상 코스피', opens: '18:00', range: '평일 18:00부터 다음 날 07:59까지',
      info: '<b>장마감 대비</b>는 한국 야간선물 종료 시각 <b>06:00</b> 기준입니다',
      asiaSub: '정규장 마감(15:30) 가격 대비 · 원', overSub: '직전 야간 마감(05:59) 대비 · 달러',
      marks(w) {
        const uo = usOpenAt(w.start), m = [{ t: w.start + 12 * H, label: '한국 야간선물 종료', color: O }];
        if (uo) m.unshift({ t: uo, label: '미국 정규장 시작', color: G }), m.push({ t: uo + 7.5 * H, label: '미국선물 종료', color: P, right: true });
        return { k: m, us: m };
      },
    },
    day: {
      id: 'day', win: dayWin, prevClose: s => usCloseMorning(s - 2 * H),
      usBaseT: w => usCloseMorning(w.start - 2 * H) - MIN,
      wkAt: w => w.start + 7.5 * H, kEndAt: w => w.start + 7.75 * H, kIv: '1m', fxDay: w => kDate(w.start), closedTag: '장 종료',
      kTitle: '코스피200 주간선물', kBase: '전일 종가 기준', ekLabel: '코스피', opens: '08:00', range: '거래일 08:00부터 17:59까지',
      info: '<b>장마감 대비</b>는 <b>15:30</b> 기준입니다 (주간선물 <b>15:45</b>)',
      asiaSub: '전일 정규장 마감(15:30) 가격 대비 · 원', overSub: '오늘 새벽 미국장 마감(05:59) 대비 · 달러',
      marks(w) {
        const a = [{ t: w.start + 45 * MIN, label: '주간선물 개장', color: G }, { t: w.start + H, label: '국내 정규장 시작', color: P, right: true }];
        return { k: [...a, { t: w.start + 7.75 * H, label: '주간선물 마감', color: O }], us: [...a, { t: w.start + 7.5 * H, label: '국내 정규장 마감', color: O }] };
      },
    },
    weekend: {
      id: 'weekend', win: wkWin, kIv: '5m', simple: true, axPad: H, axis: { stepH: 6, narrowH: 12, dow: true },
      prevClose: s => nyCloseBefore(kMidnight(s) - 6 * H),          // 금요일 밤 구간(금 18:00) 전 마지막 미국 정규장 마감
      usBaseT: w => kMidnight(w.start) - 17 * H - MIN,              // 금 06:59 1분봉
      wkAt: w => kMidnight(w.start) + 6 * H, kEndAt: w => kMidnight(w.start) + 6 * H,   // 토 06:00 (금요일 밤 마감)
      fxDay: w => kDate(w.start - DAY), closedTag: '주말 종료',
      kTitle: '코스피200 야간선물 (주말)', titleSuffix: ' (주말)', kBase: '금 15:30 기준', ekLabel: '예상 코스피',
      opens: '토요일 06:00(서머타임 05:00)', range: '토 06:00부터 월 07:59까지(미국 서머타임이면 한 시간 앞당김)',
      chartSub: '토 06:00 ~ 월 07:59 (미국 서머타임 토 05:00 ~ 월 06:59)',
      info: '<b>장마감 대비</b>는 한국선물 공식 종료 시각 <b>06:00</b> 기준입니다',
      asiaSub: '정규장 종가 대비 · 토 06:00 ~ 월 07:59', overSub: '정규장 종가 대비 · 토 06:00 ~ 월 07:59',
      marks: w => { const m = [{ t: w.start + H, label: '미국선물 종료', color: P, right: true, row: 2 }, { t: w.start, label: '한국 야간선물 종료', color: O, right: true, row: 1 }]; return { k: m, us: m }; },
    },
  };
  /* 야간선물 탭을 처음 열 때 평일·주말 중 무엇을 보여 줄지: 토 07:00 ~ 월 08:59 는 주말 */
  const weekendMode = (now = Date.now()) => { const k = kd(now), w = k.getUTCDay(), h = k.getUTCHours(); return (w === 6 && h >= 7) || w === 0 || (w === 1 && h < 9); };
  /* 사이트를 열 때 먼저 보일 탭: 거래일 08:00 ~ 15:30 은 주간선물, 그 밖은 야간선물 */
  const startView = (now = Date.now()) => { const k = kd(now), w = k.getUTCDay(), m = k.getUTCHours() * 60 + k.getUTCMinutes(); return w >= 1 && w <= 5 && !KHOL.includes(kDate(now)) && m >= 480 && m < 930 ? 'day' : 'live'; };

  return { H, DAY, MIN, SESS, kd, kDate, kMidnight, nightWin, dayWin, wkWin, weekendMode, startView, lastKrClose, nyCloseBefore, usOpenAt, hm, md, mdw };
})();
