/* 내 PC에서 사이트 + 서버 함수(/api/*)를 함께 띄우는 개발용 서버. Vercel 과 같은 모양으로 동작한다.
 *   node tools/dev.js        → http://localhost:5173
 * (python -m http.server 로 띄우면 /api 가 없어서, 화면은 해외 거래소 시세만으로 동작한다)
 */
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '..'), PORT = +process.env.PORT || 5173;
const CACHE = new Map();
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.webp': 'image/webp' };

http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x'), p = decodeURIComponent(url.pathname);
  try {
    if (p.startsWith('/api/')) {
      const f = path.join(ROOT, 'api', path.basename(p) + '.js');
      if (!fs.existsSync(f)) { res.statusCode = 404; return res.end('no api'); }
      delete require.cache[f];                 // 고친 함수를 바로 반영
      req.query = Object.fromEntries(url.searchParams);
      // Vercel 처럼 s-maxage 동안 같은 답을 재사용한다 (원 출처를 연달아 부르지 않도록)
      const key = req.url, hit = CACHE.get(key);
      if (hit && Date.now() < hit.until) { res.setHeader('Content-Type', 'application/json; charset=utf-8'); return res.end(hit.body); }
      const end = res.end.bind(res);
      res.end = body => {
        const m = /s-maxage=(\d+)/.exec(String(res.getHeader('Cache-Control') || ''));
        if (m && res.statusCode === 200) CACHE.set(key, { until: Date.now() + m[1] * 1000, body });
        return end(body);
      };
      return await require(f)(req, res);
    }
    let f = path.join(ROOT, p);
    if (!f.startsWith(ROOT)) { res.statusCode = 403; return res.end(); }
    if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, 'index.html');
    if (!fs.existsSync(f)) { res.statusCode = 404; return res.end('not found'); }
    res.setHeader('Content-Type', TYPES[path.extname(f)] || 'application/octet-stream');
    res.setHeader('Cache-Control', 'no-cache');
    fs.createReadStream(f).pipe(res);
  } catch (e) { res.statusCode = 500; res.end(String(e)); }
}).listen(PORT, () => console.log(`http://localhost:${PORT}`));
