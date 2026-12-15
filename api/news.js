/* 증시 뉴스 (Vercel 서버 함수, 주소: /api/news) — 주가에 영향을 주는 최근 하루치 기사 제목과 링크
 * Google 뉴스 RSS 검색(개인용 피드 리더 용도)을 주제별로 받아 합친다. 본문은 가져오지 않고 제목·언론사·시각·링크만 넘긴다.
 * 5분 동안 Vercel 이 결과를 재사용한다.
 */
const UA = 'MarketNote-personal-collector/1.0 (personal, non-commercial)';
const TOPICS = [
  ['kr', '국내 증시', '코스피 OR 코스닥 증시'],
  ['semi', '반도체', '삼성전자 OR SK하이닉스 OR 엔비디아 주가'],
  ['us', '미국·연준', '뉴욕증시 OR 나스닥 OR 연준'],
  ['fx', '환율·금리', '원달러 환율 OR 기준금리 OR 국채금리'],
  ['cm', '유가·원자재', '국제유가 OR 금값 OR 구리 가격'],
  ['flow', '수급·공시', '외국인 순매도 OR 외국인 순매수 OR 자사주 OR 유상증자'],
];
const un = s => String(s || '').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&').trim();
const tag = (x, t) => { const m = x.match(new RegExp(`<${t}[^>]*>([\\s\\S]*?)</${t}>`)); return m ? un(m[1]) : ''; };

async function topic([id, , q]) {
  const ac = new AbortController(), to = setTimeout(() => ac.abort(), 7000);
  try {
    const r = await fetch(`https://news.google.com/rss/search?q=${encodeURIComponent(q + ' when:1d')}&hl=ko&gl=KR&ceid=KR:ko`, { headers: { 'User-Agent': UA }, signal: ac.signal });
    if (!r.ok) return [];
    const xml = await r.text();
    return (xml.match(/<item>[\s\S]*?<\/item>/g) || []).slice(0, 25).map(x => {
      const title = tag(x, 'title'), src = tag(x, 'source'), d = Date.parse(tag(x, 'pubDate'));
      return { k: id, h: src && title.endsWith(' - ' + src) ? title.slice(0, -src.length - 3) : title, s: src, d: isFinite(d) ? d : 0, u: tag(x, 'link') };
    }).filter(n => n.h && /^https:\/\/news\.google\.com\//.test(n.u));
  } catch (e) { return []; } finally { clearTimeout(to); }
}

module.exports = async (req, res) => {
  const all = (await Promise.all(TOPICS.map(topic))).flat();
  const seen = new Set(), items = [];
  for (const n of all.sort((a, b) => b.d - a.d)) {
    const key = n.h.replace(/[\s"'‘’“”…·,.\[\]()]/g, '').slice(0, 22);      // 같은 기사를 여러 언론이 받아 쓴 것은 하나만
    if (seen.has(key)) continue;
    seen.add(key); items.push(n);
  }
  res.setHeader('Cache-Control', 's-maxage=300, stale-while-revalidate=900');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify({ t: Date.now(), topics: TOPICS.map(([id, name]) => [id, name]), items: items.slice(0, 150) }));
};
