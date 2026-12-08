/* 여러 뷰가 같이 쓰는 도우미 */
const Util = (() => {
  function tzParts(ms, tz) {
    return Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23',
      year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' })
      .formatToParts(ms).map(p => [p.type, +p.value]));
  }
  // 어떤 시간대의 "가장 최근 평일 h:m" 을 UTC ms 로. 서머타임은 반영하고 공휴일은 모른다.
  function lastClose({ tz, h, m }, now = Date.now()) {
    for (let d = 0; d < 8; d++) {
      const p = tzParts(now - d * 864e5, tz);
      const wall = Date.UTC(p.year, p.month - 1, p.day, h, m);          // 그 시간대의 벽시계 시각
      const q = tzParts(wall, tz);
      const off = Date.UTC(q.year, q.month - 1, q.day, q.hour, q.minute, q.second) - wall;
      const t = wall - off, dow = new Date(wall).getUTCDay();
      if (t <= now && dow >= 1 && dow <= 5) return t;
    }
    return now - 864e5;
  }
  // UTC ms → 한국 시각 'HH:MM'
  const kstHM = ms => { const p = tzParts(ms, 'Asia/Seoul'); return String(p.hour).padStart(2, '0') + ':' + String(p.minute).padStart(2, '0'); };
  const KR_CLOSE = { tz: 'Asia/Seoul', h: 15, m: 30 };
  const US_CLOSE = { tz: 'America/New_York', h: 16, m: 0 };
  return { tzParts, lastClose, kstHM, KR_CLOSE, US_CLOSE };
})();
