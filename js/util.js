/* 여러 뷰가 같이 쓰는 시간 규칙. 시각은 모두 UTC ms. */
const Util = (() => {
  const KST = 9 * 3600e3, H = 3600e3, DAY = 864e5, MIN = 60e3;
  // 한국거래소 휴장일(평일만). 직접 관리하는 목록이라 해가 바뀌면 채워야 한다.
  const KHOL = ['2026-12-25', '2026-12-31', '2027-01-01', '2027-02-08', '2027-02-09', '2027-03-01'];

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
    return { start, end, kEnd: start + 12 * H, live: now >= start && now < end };
  }
  // 직전 야간 구간의 마감(06:00). 월요일 밤이면 토요일 06:00.
  function prevNightClose(start) {
    let d = start - 12 * H;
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

  return { H, DAY, MIN, kd, kDate, nightWin, prevNightClose, lastKrClose, usOpenAt, hm, md, mdw };
})();
