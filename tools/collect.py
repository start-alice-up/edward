"""마켓노트 일정 수집기: 공식 출처에서 직접 일정을 받아 data/collected.json 을 만든다.

나주다 증시노트가 출처로 적어 둔 기관 중, 자동으로 받을 수 있는 곳만 모은다.
  ksd     한국예탁결제원  월간 「의무보유등록 해제 예정」 보도자료(PDF 붙임 표)
  i38     38커뮤니케이션  신규상장 일정 (+ 공모청약 일정은 따로 저장)
  fomc    미 연방준비제도  FOMC 회의·의사록
  bea     미 경제분석국    GDP·PCE·무역수지·경상수지
  census  미 인구조사국    소매판매·건설지출·공장주문·주택·내구재 등
  bok     한국은행        금통위 통화정책방향 결정회의
  dart    금감원 DART     증권신고서(지분증권)로 공모 청약일·공모가·주관사 (오픈API 키 필요)
  mkt     Yahoo·Hyperliquid  실제 종가(코스피·삼성전자 등)와 원자재 근월물 배율 (실시간 시세 보정용)
  behav   금감원 DART     상장사 기업 행동 공시(수주·시설투자·특허·M&A·자사주 등) + 그레이엄 안전마진 (키 필요)
BLS(CPI·고용보고서 등)는 자동 접속을 막아 두어서 모으지 않는다.

실행:  python tools/collect.py            (전부)
       python tools/collect.py ksd fomc   (일부만)
한 출처가 실패하면 그 출처는 지난번 결과를 그대로 두고 나머지만 바꾼다.

라이브러리:  python -m pip install -r tools/requirements.txt
자동 실행:  .github/workflows/collect.yml (깃허브에 올리면 매일 06:30 한국시간에 돌고 결과를 커밋)
"""
import io
import os
import json
import re
import sys
import time
import datetime as dt
from pathlib import Path
from urllib.parse import urlencode, urljoin, quote
import xml.etree.ElementTree as ElementTree
from zoneinfo import ZoneInfo

import requests
from bs4 import BeautifulSoup

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'data' / 'collected.json'
BEHAV_OUT = ROOT / 'data' / 'behav.json'
KST, ET = ZoneInfo('Asia/Seoul'), ZoneInfo('America/New_York')
# 개인용 수집기임을 그대로 밝힌다 (브라우저인 척하지 않음)
S = requests.Session()
S.headers['User-Agent'] = 'MarketNote-personal-collector/1.0 (personal, non-commercial)'


class _OldTLS(requests.adapters.HTTPAdapter):
    """38커뮤니케이션 서버는 오래된 TLS 암호 방식만 받는다. 그 사이트에만 허용 수준을 한 단계 낮춘다."""
    def init_poolmanager(self, *a, **kw):
        import ssl
        ctx = ssl.create_default_context()
        ctx.set_ciphers('DEFAULT:@SECLEVEL=1')
        kw['ssl_context'] = ctx
        return super().init_poolmanager(*a, **kw)


S.mount('https://www.38.co.kr/', _OldTLS())

TODAY = dt.datetime.now(KST).date()
KEEP_FROM = TODAY - dt.timedelta(days=45)      # 지난 일정은 45일까지만
KEEP_TO = TODAY + dt.timedelta(days=200)
MONTHS_EN = {m: i for i, m in enumerate(['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August',
                                         'September', 'October', 'November', 'December'], 1)}
MON3 = {k[:3]: v for k, v in MONTHS_EN.items()}


def get(url, **kw):
    r = S.get(url, timeout=40, **kw)
    r.raise_for_status()
    return r


def soup(url, enc=None, **kw):
    r = get(url, **kw)
    return BeautifulSoup(r.content.decode(enc) if enc else r.text, 'html.parser')


def item(day, t, c, key, h=0, url=None):
    """day: date (발표 기관 현지 날짜 — 원본처럼 그 날짜 칸에 둔다), key: 원본과 겹침 판단용 정규식,
    url: 그 내용이 실제로 적힌 문서 주소 (없으면 출처의 일정 페이지)"""
    x = {'d': day.isoformat(), 't': t, 'h': h, 'c': c, 'key': key}
    if url:
        x['url'] = url
    return x


def et_kst(day, hm):
    """미 동부 날짜 + '8:30 AM' → 한국시간 datetime"""
    t = dt.datetime.strptime(hm.replace('.', '').upper(), '%I:%M %p').time()
    return dt.datetime.combine(day, t, ET).astimezone(KST)


def kst_tag(k):
    return f'({k.day}일 {k:%H:%M})'


# ── 한국예탁결제원: 의무보유등록 해제 예정 ──
def ksd():
    api = 'https://www.ksd.or.kr/ko/api'
    lst = get(f'{api}/content', params={'menuId': 'KR_ABT_070200', 'pageIndex': 1, 'pageUnit': 40}).json()['body']['list']
    out = []
    for p in lst:
        m = re.search(r'(\d{4})년\s*(\d{1,2})월 의무보유등록 해제 예정', p['bbsSj'])
        if not m:
            continue
        y, mon = int(m[1]), int(m[2])
        if dt.date(y, mon, 28) < KEEP_FROM:
            continue
        files = get(f'{api}/content/attach/{p["atchFileId"]}', params={'fileStreCours': 'KR_NOT_000003'}).json()['body']['list']
        f = next((x for x in files if x['fileExtsn'].lower() == '.pdf'), None)
        if not f:
            continue
        from pypdf import PdfReader
        pdf = get(f'{api}/download/attach', params=f).content
        pdf_url = f'https://www.ksd.or.kr/ko/about-ksd/ksd-news/press-release/{p["nttId"]}'   # 그 보도자료 글 (PDF 첨부). 일정을 누르면 이것이 열린다
        text = '\n'.join(pg.extract_text() or '' for pg in PdfReader(io.BytesIO(pdf)).pages)
        pub = dt.datetime.strptime(p['frstRegistPnttm'][:8], '%Y%m%d').date()
        base = re.search(r'작성기준일\s*:\s*[’\']?(\d{2})\.(\d{1,2})\.(\d{1,2})', text)
        base_s = f'{int(base[2])}.{int(base[3])}' if base else ''
        src = f'한국예탁결제원 「{y}년 {mon}월 의무보유등록 해제 예정」 보도자료({pub:%Y.%m.%d}, 작성기준일 {base_s})'
        body = text[text.find('붙'):]
        parts = body.split('합계')            # 첫 표 = 유가증권시장, 둘째 = 코스닥시장
        for market, blk in zip(['유가증권', '코스닥'], parts[:2]):
            blk = re.sub(r'\(단위:\s*주\)|-\d+-|\n', '', blk)
            # 열이 붙어 나온다: '12.1.브릴스777,017712.1.에이텀…' → 비율 뒤에 다음 행의 '해제월.' 이 오는 것으로 나눈다
            for r in re.finditer(rf'({mon})\.(\d{{1,2}})\.\s*([^\d]*?)\s*(\d{{1,3}}(?:,\d{{3}})+|\d{{1,3}})(\d{{1,3}}|-)(?={mon}\.\d{{1,2}}\.|$|\s)', blk):
                mm, dd, name, sh, pct = int(r[1]), int(r[2]), r[3].strip(), r[4], r[5]
                if mm != mon:
                    continue
                day = dt.date(y, mm, dd)
                nm = name or '(종목명 인식 실패)'
                pc = '0.5% 미만' if pct == '-' else f'{pct}%'
                out.append(item(day, f'{nm} 보호예수 해제',
                                f'- {nm}({market}) 의무보유등록 {sh}주({pc})가 {dd}일 해제될 예정.\n- 출처 : {src}',
                                re.escape(nm) + '.*보호예수' if name else f'보호예수.*{sh}', url=pdf_url))
    return out


# ── 38커뮤니케이션: 신규상장 (+ 공모청약) ──
def i38():
    clean = lambda n: re.sub(r'\s*\(구\..*?\)', '', n).strip()
    rows = lambda s: [[x.get_text(' ', strip=True) for x in r.find_all('td')] for r in s.find_all('tr') if not r.find('table')]
    subs, lead = [], {}
    for c in rows(soup('https://www.38.co.kr/html/fund/index.htm?o=k', 'euc-kr')):
        if len(c) >= 6 and re.match(r'20\d\d\.\d\d\.\d\d~\d\d\.\d\d$', c[1]):
            s, e = c[1].split('~')
            sd = dt.datetime.strptime(s, '%Y.%m.%d').date()
            ed = dt.date(sd.year + (1 if int(e[:2]) < sd.month else 0), int(e[:2]), int(e[3:]))
            n = clean(c[0]); lead[n] = c[5]
            subs.append({'name': n, 's': sd.isoformat(), 'e': ed.isoformat(), 'price': c[2], 'band': c[3], 'comp': c[4], 'lead': c[5]})
    out = []
    for tr in soup('https://www.38.co.kr/html/fund/index.htm?o=nw', 'euc-kr').find_all('tr'):
        if tr.find('table'):
            continue
        c = [x.get_text(' ', strip=True) for x in tr.find_all('td')]
        a = tr.find('a', href=True)
        href = urljoin('https://www.38.co.kr/html/fund/index.htm', a['href']) if a else None
        if len(c) >= 5 and re.match(r'20\d\d/\d\d/\d\d$', c[1]):
            day = dt.datetime.strptime(c[1], '%Y/%m/%d').date()
            n = clean(c[0])
            lines = [f'- {n}이(가) {day.day}일 신규 상장할 예정.']
            if lead.get(n): lines.append(f'- 주관사 : {lead[n]}')
            if c[4] not in ('', '-'): lines.append(f'- 공모가 : {c[4]}원')
            lines.append('- 출처 : 38커뮤니케이션 신규상장 일정')
            out.append(item(day, f'{n} 신규 상장', '\n'.join(lines), re.escape(n) + '.*상장', 1, url=href))
    return out, {'subs': subs}


# ── 미 연준: FOMC ──
def fomc():
    s = soup('https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm')
    out = []
    for p in s.select('.panel'):
        y = re.search(r'(20\d\d) FOMC Meetings', p.get_text(' '))
        if not y:
            continue
        y = int(y[1])
        for mt in p.select('.fomc-meeting'):
            mon = mt.select_one('.fomc-meeting__month').get_text(strip=True)
            dates = mt.select_one('.fomc-meeting__date').get_text(' ', strip=True)
            dm = re.match(r'(\d+)\s*-\s*(\d+)(\*?)', dates)
            if not dm or 'notation' in dates.lower() or 'unscheduled' in dates.lower():
                continue
            m1 = MON3[mon.split('/')[0][:3]]
            m2 = MON3[mon.split('/')[-1][:3]]
            d1, d2, sep = int(dm[1]), int(dm[2]), dm[3] == '*'
            dec = dt.date(y, m2, d2)
            k = et_kst(dec, '2:00 PM')
            out.append(item(dec, f'美) FOMC 기준금리 결정{"·경제전망" if sep else ""} {kst_tag(k)}',
                            f'- FOMC {m1}월 {d1}~{d2}일 회의 결과(성명서){", 경제전망(SEP)·점도표" if sep else ""} 발표, 30분 뒤 의장 기자회견.\n'
                            f'- 발표 : {dec.day}일 14:00(미 동부) = 한국시간 {k.day}일 {k:%H:%M}\n- 출처 : 미 연방준비제도 FOMC 일정',
                            r'FOMC.*(결정|발표)', 1))
            rel = re.search(r'Released (\w+) (\d+), (\d{4})', mt.get_text(' '))
            md = dt.date(int(rel[3]), MONTHS_EN[rel[1]], int(rel[2])) if rel else dec + dt.timedelta(days=21)
            k = et_kst(md, '2:00 PM')
            out.append(item(md, f'美) FOMC {m1}월 회의 의사록 {kst_tag(k)}',
                            f'- {m1}월 {d1}~{d2}일 회의 의사록 공개(결정 3주 뒤 공개 원칙).\n'
                            f'- 발표 : {md.day}일 14:00(미 동부) = 한국시간 {k.day}일 {k:%H:%M}\n- 출처 : 미 연방준비제도 FOMC 일정',
                            r'FOMC.*의사록'))
    return out


# ── 미 경제분석국 ──
def bea():
    s = soup('https://www.bea.gov/news/schedule/full')
    year = None
    out = []
    for tr in s.select('table tr'):
        c = [x.get_text(' ', strip=True) for x in tr.find_all(['td', 'th'])]
        if not c:
            continue
        y = re.match(r'Year (\d{4})', c[0])
        if y:
            year = int(y[1]); continue
        m = re.match(r'(\w+) (\d+) (\d+:\d+ [AP]M)', c[0])
        if not (m and year and len(c) >= 3):
            continue
        day = dt.date(year, MONTHS_EN[m[1]], int(m[2]))
        k, name = et_kst(day, m[3]), c[2]           # 열: 날짜·시각 | 'News' | 발표명 | 'View'
        q = re.search(r'(\d)(?:st|nd|rd|th) Quarter', name)
        mo = re.search(r'(' + '|'.join(MONTHS_EN) + r')(?= \d{4})', name)   # "October and November 2025" → 마지막 달
        if name.startswith(('GDP', 'Gross Domestic Product')):
            est = '속보치' if 'Advance' in name else '잠정치' if re.search('Second|Updated', name) else '확정치' if 'Third' in name else ''
            if not (q and est):                     # 주·산업별 GDP 등 다른 보고서는 빼기
                continue
            t, h, key, desc = f'{q[1] if q else ""}분기 GDP {est}', 1, r'GDP', f'미 경제분석국(BEA) {q[1] if q else ""}분기 GDP {est} 발표.'
        elif name.startswith('Personal Income and Outlays'):
            mm = MONTHS_EN[mo[1]] if mo else ''
            t, h, key, desc = f'{mm}월 개인소비지출(PCE) 물가', 1, r'PCE|개인소득', f'미 경제분석국(BEA) {mm}월 개인소득·지출 및 PCE 물가 발표.'
        elif name.startswith('U.S. International Trade in Goods and Services'):
            mm = MONTHS_EN[mo[1]] if mo else ''
            t, h, key, desc = f'{mm}월 무역수지', 0, r'무역수지', f'미 상무부(인구조사국·경제분석국) {mm}월 상품·서비스 무역수지 발표.'
        elif name.startswith('U.S. International Transactions'):
            t, h, key, desc = f'{q[1] if q else ""}분기 경상수지', 0, r'경상수지', f'미 경제분석국(BEA) {q[1] if q else ""}분기 국제수지(경상수지) 발표.'
        else:
            continue
        out.append(item(day, f'美) {t} {kst_tag(k)}', f'- {desc}\n- 발표 : 한국시간 {k.day}일 {k:%H:%M}\n- 출처 : 미 경제분석국(BEA) 발표 일정', key, h))
    return out


# ── 미 인구조사국 ──
CENSUS = [
    (r'^Construction Spending', '건설지출', r'건설지출', 0),
    (r"^Full Report - Manufacturers' Shipments", '공장주문', r'공장주문', 0),
    (r'^Monthly Wholesale Trade', '도매재고', r'도매재고', 0),
    (r'^Advance Monthly Sales for Retail', '소매판매', r'소매판매', 1),
    (r'^Manufacturing and Trade', '기업재고', r'기업재고', 0),
    (r'^New Residential Construction', '주택착공, 건축허가', r'주택착공|건축허가', 0),
    (r'^New Residential Sales', '신규주택판매', r'신규주택', 0),
    (r'^Advance Report on Durable Goods', '내구재주문', r'내구재', 0),
]


def census():
    s = soup('https://www.census.gov/economic-indicators/calendar-listview.html')
    out = []
    for tr in s.select('table tr'):
        c = [re.sub(r'\s+', ' ', x.get_text(' ', strip=True)) for x in tr.find_all('td')]
        if len(c) < 4:
            continue
        rule = next((r for r in CENSUS if re.search(r[0], c[0])), None)
        dm = re.match(r'(\w+) (\d+), (\d{4})', c[1])
        if not (rule and dm):
            continue
        day = dt.date(int(dm[3]), MONTHS_EN[dm[1]], int(dm[2]))
        k = et_kst(day, c[2])
        pm = re.match(r'(\w+) \d{4}', c[3])
        mm = MONTHS_EN.get(pm[1], '') if pm else ''
        out.append(item(day, f'美) {mm}월 {rule[1]} {kst_tag(k)}',
                        f'- 미 상무부 인구조사국 {mm}월 {rule[1]} 발표.\n- 발표 : 한국시간 {k.day}일 {k:%H:%M}\n- 출처 : 미 인구조사국(Census) 발표 일정',
                        rule[2], rule[3]))
    return out


# ── 한국은행 금통위 ──
def bok():
    out = []
    for y in (TODAY.year, TODAY.year + 1):
        s = soup('https://www.bok.or.kr/portal/singl/crncyPolicyDrcMtg/listYear.do', params={'mtgSe': 'A', 'menuNo': '200755', 'pYear': y})
        for d in re.findall(r'(\d{2})월 (\d{2})일\([월화수목금토일]\)', s.get_text(' ')):
            day = dt.date(y, int(d[0]), int(d[1]))
            out.append(item(day, '한국은행 기준금리 결정 (금통위)',
                            '- 한국은행 금융통화위원회 통화정책방향 결정회의.\n- 출처 : 한국은행 금통위 일정', r'기준금리 결정|금통위', 1))
    return out


# ── 금감원 DART 오픈API: 공모주 증권신고서 ──
# 키는 환경변수 DART_API_KEY (깃허브는 저장소 Secrets) 또는 프로젝트 폴더의 .env 파일에서만 읽는다.
# 키가 오류 메시지나 결과 파일에 남지 않도록 주의한다.
def dart_key():
    k = os.environ.get('DART_API_KEY', '').strip()
    env = ROOT / '.env'
    if not k and env.exists():
        for line in env.read_text(encoding='utf-8').splitlines():
            if line.strip().startswith('DART_API_KEY'):
                k = line.split('=', 1)[1].strip().strip('"\'')
    return k


def dart_get(api, **params):
    key = dart_key()
    if not key:
        raise RuntimeError('DART_API_KEY 가 없음 (.env 또는 깃허브 Secrets 에 넣기)')
    try:
        r = S.get(f'https://opendart.fss.or.kr/api/{api}.json', params={'crtfc_key': key, **params}, timeout=30)
        r.raise_for_status()
        j = r.json()
    except Exception as e:                       # 오류 문구에 들어간 키 지우기
        raise RuntimeError(f'{api}: {type(e).__name__}: {str(e).replace(key, "***")}') from None
    if j.get('status') not in ('000', '013'):    # 013 = 조회된 데이터 없음
        raise RuntimeError(f'{api}: {j.get("status")} {j.get("message")}')
    return j


def _dates(txt, year=None):
    """'2026년 12월 15일 ~ 2026년 12월 16일', '2026.12.15~12.16' 같은 표기에서 날짜들을 뽑는다."""
    out = []
    for y, m, d in re.findall(r'(?:(\d{4})\s*[년.\-/]\s*)?(\d{1,2})\s*[월.\-/]\s*(\d{1,2})\s*일?', txt or ''):
        y = int(y) if y else (out[-1].year if out else year)
        if not y:
            continue
        try:
            out.append(dt.date(y, int(m), int(d)))
        except ValueError:
            pass
    return out


def dart():
    bgn = (TODAY - dt.timedelta(days=89)).strftime('%Y%m%d')     # 회사 지정 없이는 3개월까지만 검색된다
    end = TODAY.strftime('%Y%m%d')
    filings, page = [], 1
    while True:                                  # 비상장 법인(E)의 증권신고서(지분증권) = 공모주
        j = dart_get('list', bgn_de=bgn, end_de=end, pblntf_detail_ty='C001', corp_cls='E', page_no=page, page_count=100)
        filings += j.get('list', [])
        if page >= int(j.get('total_page') or 1):
            break
        page += 1
    corps = {}
    for f in sorted(filings, key=lambda f: f['rcept_no']):
        c = corps.setdefault(f['corp_code'], {'name': f['corp_name'], 'reports': []})
        c['reports'].append(f)
    subs = []
    for code, c in corps.items():
        last = c['reports'][-1]
        if '철' in (last.get('rm') or '') or '철회' in last['report_nm']:
            continue
        j = dart_get('estkRs', corp_code=code, bgn_de=bgn, end_de=end)
        g = {x.get('title'): x.get('list', []) for x in j.get('group', [])}
        gen = sorted(g.get('일반사항', []), key=lambda x: x['rcept_no'])
        if not gen:
            continue
        rno = gen[-1]['rcept_no']                # 가장 최근 신고서(정정 포함) 기준
        days = _dates(gen[-1].get('sbd'), int(rno[:4]))
        if not days:
            continue
        kinds = [x for x in g.get('증권의종류', []) if x['rcept_no'] == rno] or g.get('증권의종류', [])
        stock = next((x for x in kinds if '보통' in (x.get('stksen') or '')), kinds[0] if kinds else {})
        und = [x for x in g.get('인수인정보', []) if x['rcept_no'] == rno] or g.get('인수인정보', [])
        lead = []
        for x in und:
            if '대표' in (x.get('actsen') or '') and x.get('actnmn') not in lead:
                lead.append(x['actnmn'])
        if not lead:
            lead = list(dict.fromkeys(x['actnmn'] for x in und if x.get('actnmn')))
        num = lambda v: int(re.sub(r'[^\d]', '', v or '') or 0)
        pay, asg = _dates(gen[-1].get('pymd'), days[0].year), _dates(gen[-1].get('asand'), days[0].year)
        subs.append({
            'name': c['name'], 'corp_code': code, 's': days[0].isoformat(), 'e': days[-1].isoformat(),
            # estkRs 는 처음 낸 신고서의 예정가(밴드 하단)를 주는 경우가 많다. 확정가로 쓰지 않는다
            'price': num(stock.get('slprc')), 'fixed': any('발행조건확정' in r['report_nm'] and r['rcept_no'] == rno for r in c['reports']),
            'cond_fixed': any('발행조건확정' in r['report_nm'] for r in c['reports']),
            'shares': num(stock.get('stkcnt')), 'total': num(stock.get('slta')), 'method': stock.get('slmthn') or '',
            'lead': lead, 'pay': pay[0].isoformat() if pay else '', 'alloc': asg[0].isoformat() if asg else '',
            'rcept_no': rno, 'filed': c['reports'][0]['rcept_dt'], 'updated': last['rcept_dt'],
            'reports': [{'no': r['rcept_no'], 'nm': re.sub(r'\s+', ' ', r['report_nm']).strip(), 'dt': r['rcept_dt']} for r in c['reports']][-6:],
        })
    subs.sort(key=lambda x: (x['s'], x['name']))
    return [], {'dart_subs': subs}


# ── 기업 행동 신호 (IT탐구 보고서 「한국 주식시장의 효율성과 기업 행동 데이터를 활용한 초과수익 창출 방법」) ──
# 기업이 의사결정 과정에서 밖으로 드러낼 수밖에 없는 행동(수주·시설투자·특허·인수합병·자사주·IR·최대주주 변동·
# 경영진 교체)을 상장사 공시에서 모으고, 여러 종류가 한꺼번에 나타나는 회사를 위로 올린다 (보고서 3-나-2).
# 거기에 그레이엄 안전마진 = 유동자산 − 부채총계 − 시가총액 (보고서 1-나-2 공식) 을 붙인다.
BEHAV_DAYS = 60
BEHAV = [   # (분류, 이름, 공시 이름에 들어가는 말). 위에서부터 먼저 맞는 것
    ('risk', '자금조달·위험', r'유상증자결정|전환사채권발행결정|신주인수권부사채권발행결정|교환사채권발행결정|감자결정|소송등의제기|'
                             r'판매ㆍ공급계약해지|생산중단|영업정지|불성실공시법인지정$|주권매매거래정지$|횡령|배임|회생절차|부도'),
    ('supply', '수주·공급계약', r'단일판매ㆍ공급계약체결'),
    ('capex', '시설투자', r'신규시설투자|유형자산취득결정|유형자산양수결정'),
    ('patent', '특허·기술', r'특허권취득|기술이전|기술도입'),
    ('mna', '인수·합병', r'타법인주식및출자증권(취득|양수)결정|회사합병결정|영업양수결정|주식교환ㆍ이전결정|주권관련사채권양수결정'),
    ('payout', '자사주·주주환원', r'자기주식취득(신탁계약체결)?결정$|주식소각결정|기업가치제고계획|현금ㆍ현물배당결정'),
    ('ir', 'IR 개최', r'기업설명회'),
    ('owner', '최대주주 변동', r'최대주주등소유주식변동신고서|최대주주변경$|최대주주변경을수반하는주식양수도계약체결'),
    ('org', '경영진·조직', r'대표이사변경|회사분할결정'),
]


def _qreport(day):
    """그날 기준으로 이미 나왔을 가장 최근 정기보고서 (연도, 보고서 코드). 분기 45일·연간 90일 뒤에 낸다."""
    y, md = day.year, (day.month, day.day)
    if md >= (11, 20): return [(y, '11014'), (y, '11012')]
    if md >= (8, 20): return [(y, '11012'), (y, '11013')]
    if md >= (5, 20): return [(y, '11013'), (y - 1, '11011')]
    if md >= (4, 5): return [(y - 1, '11011'), (y - 1, '11014')]
    return [(y - 1, '11014'), (y - 1, '11012')]


def behav():
    bgn = (TODAY - dt.timedelta(days=BEHAV_DAYS)).strftime('%Y%m%d')
    end = TODAY.strftime('%Y%m%d')
    rules = [(k, re.compile(p)) for k, _, p in BEHAV]
    corps, rows = {}, []
    for ty in ('B', 'I'):                         # 주요사항보고 · 거래소공시
        for cls in ('Y', 'K'):                    # 코스피 · 코스닥
            page = 1
            while True:
                j = dart_get('list', bgn_de=bgn, end_de=end, pblntf_ty=ty, corp_cls=cls, page_no=page, page_count=100)
                for f in j.get('list', []):
                    nm = re.sub(r'\s', '', f['report_nm'])
                    if nm.startswith('[') and not nm.startswith('[발행조건확정]'):
                        continue                  # 기재정정·첨부정정은 같은 행동을 두 번 세지 않게 뺀다
                    base = re.sub(r'^\[.*?\]', '', nm)
                    if base.startswith('주요사항보고서(') and base.endswith(')'):
                        base = base[8:-1]
                    cat = next((k for k, rx in rules if rx.search(base)), None)
                    if not cat or not f.get('stock_code'):
                        continue
                    corps.setdefault(f['corp_code'], {'n': f['corp_name'], 's': f['stock_code'], 'm': cls})
                    rows.append([f['rcept_dt'], f['corp_code'], cat, base[:40], f['rcept_no']])
                if page >= int(j.get('total_page') or 1):
                    break
                page += 1
                time.sleep(0.15)
    rows.sort(key=lambda r: r[4], reverse=True)
    pos = [k for k, _, _ in BEHAV if k != 'risk']
    for code, c in corps.items():
        mine = [r for r in rows if r[1] == code]
        kinds = {r[2] for r in mine if r[2] != 'risk'}
        c['k'] = len(kinds)                                        # 서로 다른 행동 종류 수 = 복합 신호
        c['p'] = sum(1 for r in mine if r[2] != 'risk')
        c['r'] = sum(1 for r in mine if r[2] == 'risk')
        c['last'] = mine[0][0]
        c['cats'] = {k: sum(1 for r in mine if r[2] == k) for k in pos + ['risk'] if any(r[2] == k for r in mine)}
    # 안전마진은 행동 신호가 강한 회사부터 (한 번에 100개씩 재무 조회)
    top = sorted(corps, key=lambda k: (-corps[k]['k'], -corps[k]['p'], corps[k]['r']))[:150]
    fin = {}
    for y, rc in _qreport(TODAY):
        need = [k for k in top if k not in fin]
        for i in range(0, len(need), 100):
            try:
                j = dart_get('fnlttMultiAcnt', corp_code=','.join(need[i:i + 100]), bsns_year=str(y), reprt_code=rc)
            except RuntimeError:
                continue
            got = {}
            for x in j.get('list', []):
                if x['account_nm'] in ('유동자산', '부채총계'):
                    v = int(re.sub(r'[^\d-]', '', x.get('thstrm_amount') or '') or 0)
                    got.setdefault(x['corp_code'], {}).setdefault(x['fs_div'], {})[x['account_nm']] = v
                    got[x['corp_code']]['dt'] = (x.get('thstrm_dt') or '').split()[0]
            for k, g in got.items():
                fs = g.get('CFS') if len(g.get('CFS', {})) == 2 else g.get('OFS')
                if fs and len(fs) == 2:
                    fin[k] = {'ca': fs['유동자산'], 'tl': fs['부채총계'], 'fs': 'CFS' if fs is g.get('CFS') else 'OFS', 'dt': g['dt'], 'rep': f'{y}-{rc}'}
    shr_rep = [(TODAY.year, '11012'), (TODAY.year - 1, '11011')] if TODAY.month >= 9 else [(TODAY.year - 1, '11011'), (TODAY.year - 1, '11012')]
    ok = 0
    for code in top:
        if code not in fin:
            continue
        c, f = corps[code], fin[code]
        shares = 0
        for y, rc in shr_rep:
            try:
                j = dart_get('stockTotqySttus', corp_code=code, bsns_year=str(y), reprt_code=rc)
            except RuntimeError:
                continue
            row = next((x for x in j.get('list', []) if x.get('se') == '보통주'), None) or \
                next((x for x in j.get('list', []) if x.get('se') == '합계'), None)
            shares = int(re.sub(r'[^\d]', '', (row or {}).get('istc_totqy') or '') or 0)
            if shares:
                break
        try:                                      # 주가: 한국거래소 정규장 종가 (Yahoo. 네이버 현재가는 시간외 가격이 섞인다)
            m = get(f'https://query1.finance.yahoo.com/v8/finance/chart/{c["s"]}.{"KS" if c["m"] == "Y" else "KQ"}',
                    params={'range': '5d', 'interval': '1d'}).json()['chart']['result'][0]['meta']
            px = m.get('regularMarketPrice') or 0
            pxd = dt.datetime.fromtimestamp(m.get('regularMarketTime', 0), KST).strftime('%Y-%m-%d')
        except Exception:
            px, pxd = 0, ''
        time.sleep(0.25)
        if not shares or not px:
            continue
        ncav, cap = f['ca'] - f['tl'], round(shares * px)
        c['g'] = {**f, 'sh': shares, 'px': px, 'pxd': pxd, 'cap': cap, 'mg': ncav - cap}
        ok += 1
    print(f'    행동 공시 {len(rows)}건 · 회사 {len(corps)}곳 · 안전마진 {ok}곳')
    if not rows:
        raise RuntimeError('행동 공시를 하나도 못 받음')
    # 파일을 가볍게: 행동이 하나라도 있는 회사만, 공시 한 건은 '회사코드|분류|공시이름|접수번호' 한 줄 (날짜는 접수번호 앞 8자리)
    keep = {k for k, c in corps.items() if c['p']}
    for c in corps.values():
        del c['cats']
    # 양이 많아 data/behav.json 에 따로 둔다 (홈 등 다른 탭이 읽는 collected.json 을 무겁게 하지 않게)
    data = {'at': dt.datetime.now(KST).strftime('%Y-%m-%d %H:%M'), 'from': bgn, 'to': end, 'days': BEHAV_DAYS,
            'cats': [[k, n] for k, n, _ in BEHAV], 'corps': {k: corps[k] for k in keep},
            'rows': ['|'.join(r[1:]) for r in rows if r[1] in keep]}
    BEHAV_OUT.write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    return [], {'behav': {'n': len(data['rows']), 'corps': len(keep), 'margin': ok, 'file': 'data/behav.json'}}


# ── 실시간 시세 보정값 (Hyperliquid 가격을 실제 시장 기준에 맞추는 데 쓴다) ──
#  kr  실제 종가: 코스피·코스피200·삼성전자·SK하이닉스·키옥시아. '15:30 대비'와 예상 코스피의 기준
#  cm  원자재 근월물 배율: Hyperliquid 원자재는 만기 교체(롤오버) 중 다음 달물과 섞인 값이라 네이버·거래소 근월물과
#      몇 %까지 차이 난다. 같은 1분에 Yahoo 근월물 ÷ Hyperliquid 가격을 재 두고 화면에서 곱한다.
#      등락률은 네이버처럼 전일 정산가(pc) 대비. pc 는 거래일 sd 에만 맞다 (다음 거래일이 시작되면 화면은 원래 방식으로)
# 지수는 네이버(거래소 공식), 종목은 Yahoo: 네이버 종목 일봉·현재가는 넥스트레이드 시간외(~20:00) 가격이 섞여 15:30 정규장 종가와 다르다
MKT_KR = {'kospi': 'index/KOSPI', 'k200': 'index/KPI200', 'smsn': '005930.KS', 'skhx': '000660.KS', 'kiox': '285A.T'}
# 원자재는 investing.com 과 같은 월물에 맞춘다 (api/quote.js 의 CM 과 같은 규칙. 화면은 그쪽 실시간 값을 먼저 쓰고, 이 값은 대비용)
MKT_CM = {'xyz:CL': 'wti', 'xyz:BRENTOIL': 'brent', 'xyz:GOLD': 'GC=F', 'xyz:SILVER': 'SI=F', 'xyz:COPPER': 'HG=F', 'xyz:NATGAS': 'NG=F'}
MCODE = 'FGHJKMNQUVXZ'


def _lastbiz(y, m, back=0):
    """그 달의 마지막 영업일에서 back 영업일 앞 (주말만 뺀다)"""
    d = dt.date(y + m // 12, m % 12 + 1, 1) - dt.timedelta(days=1)
    n = 0
    while d.weekday() >= 5 or n < back:
        if d.weekday() < 5:
            n += 1
        d -= dt.timedelta(days=1)
    return d


def _front(kind, day):
    """investing.com 이 보여 주는 월물의 Yahoo 기호.
    브렌트: M월물은 M-2월 마지막 영업일에 끝난다.  WTI: M월물은 M-1월 22일 무렵 끝나고, investing 은 그 열흘쯤 전(12일)에 다음 월물로 넘어간다.
    구리(네이버 기준, 지금은 안 씀): M월물은 M월 마지막에서 3번째 영업일에 끝난다."""
    y, m = day.year, day.month
    if kind == 'wti':
        k = 1 if day.day < 12 else 2
        sym, ex = 'CL', 'NYM'
    elif kind == 'brent':
        k = 2 if day <= _lastbiz(y, m) else 3
        sym, ex = 'BZ', 'NYM'
    else:
        k = 0 if day <= _lastbiz(y, m, 2) else 1
        sym, ex = 'HG', 'CMX'
    yy, mm = y + (m - 1 + k) // 12, (m - 1 + k) % 12 + 1
    return f'{sym}{MCODE[mm - 1]}{yy % 100:02d}.{ex}'


def mkt():
    old = (json.loads(OUT.read_text(encoding='utf-8')).get('extra', {}).get('mkt') if OUT.exists() else None) or {}
    now = dt.datetime.now(KST)
    kr = {}
    closed = lambda day: day < now.date() or now.hour * 60 + now.minute >= 15 * 60 + 45   # 오늘 값은 장이 끝난 뒤에만 종가
    for k, t in MKT_KR.items():
        d = {}
        if '/' in t:                                       # 국내 지수: 네이버 증권 일봉
            r = get(f'https://api.stock.naver.com/chart/domestic/{t}/day',
                    params={'startDateTime': (now - dt.timedelta(days=14)).strftime('%Y%m%d0000'), 'endDateTime': now.strftime('%Y%m%d2359')}).json()
            for x in r:
                day = dt.datetime.strptime(x['localDate'], '%Y%m%d').date()
                if x.get('closePrice') and closed(day):
                    d[day.isoformat()] = x['closePrice']
        else:                                              # 종목: Yahoo (한국거래소·도쿄 정규장 종가)
            r = get(f'https://query1.finance.yahoo.com/v8/finance/chart/{t}', params={'range': '10d', 'interval': '1d'}).json()['chart']['result'][0]
            for ts, c in zip(r.get('timestamp') or [], r['indicators']['quote'][0].get('close') or []):
                day = dt.datetime.fromtimestamp(ts, KST).date()
                if c and closed(day):
                    d[day.isoformat()] = round(c, 2)
            me = r['meta']                                 # 가장 최근 날은 봉 배열에 종가가 비어 있을 때가 있어 요약 값으로
            day = dt.datetime.fromtimestamp(me.get('regularMarketTime', 0), KST).date()
            if me.get('regularMarketPrice') and closed(day):
                d[day.isoformat()] = round(me['regularMarketPrice'], 2)
        kr[k] = dict(sorted(d.items())[-7:])
        time.sleep(0.3)
    ctx = {}
    m, c = requests.post('https://api.hyperliquid.xyz/info', json={'type': 'metaAndAssetCtxs', 'dex': 'xyz'}, timeout=20,
                         headers={'User-Agent': S.headers['User-Agent']}).json()
    for a, x in zip(m['universe'], c):
        ctx[a['name']] = x
    cm = dict(old.get('cm', {}))
    for coin, t in MKT_CM.items():
        if '=' not in t:
            t = _front(t, now.date())
        try:
            r = get(f'https://query1.finance.yahoo.com/v8/finance/chart/{t}', params={'range': '1d', 'interval': '1m'}).json()['chart']['result'][0]
            bars = [(ts, v) for ts, v in zip(r.get('timestamp') or [], r['indicators']['quote'][0].get('close') or []) if v]
            if not bars or time.time() - bars[-1][0] > 6 * 3600:
                continue                                  # 거래소가 쉬는 중(주말 등): 지난번 배율 그대로. 거래가 드문 월물은 몇 시간 전 체결도 쓴다 (같은 1분의 Hyperliquid 가격과 비교하므로)
            ts, yv = bars[-1]
            hc = requests.post('https://api.hyperliquid.xyz/info', timeout=20, headers={'User-Agent': S.headers['User-Agent']},
                               json={'type': 'candleSnapshot', 'req': {'coin': coin, 'interval': '1m', 'startTime': (ts - 120) * 1000, 'endTime': (ts + 60) * 1000}}).json()
            hv = next((float(k['c']) for k in hc if k['t'] // 1000 == ts), None) or float(ctx[coin]['midPx'] or ctx[coin]['markPx'])
            ratio = yv / hv
            # 전일 정산가 (네이버 '전일'과 같은 값)와 그것이 기준인 거래일 (미국 동부, 18:00 ET 에 다음 거래일 시작).
            # 연결 기호(CL=F 등)의 일봉 기록은 지난 월물이 섞여 있어 쓰지 않는다
            pc = r['meta'].get('chartPreviousClose')
            sd = (dt.datetime.fromtimestamp(ts, ET) + dt.timedelta(hours=6)).date().isoformat()
            if 0.8 < ratio < 1.25:
                cm[coin] = {'r': round(ratio, 5), 'y': t, 'yv': round(yv, 4), 'hv': hv, 'pc': pc, 'sd': sd,
                            'at': dt.datetime.fromtimestamp(ts, KST).strftime('%Y-%m-%d %H:%M')}
        except Exception as e:
            print(f'    {t}: {type(e).__name__}')
        time.sleep(0.3)
    if not kr.get('kospi'):
        raise RuntimeError('코스피 종가를 못 받음')
    return [], {'mkt': {'kr': kr, 'cm': cm, 'n': sum(map(len, kr.values())) + len(cm)}}


# ── 미국 테마 종목 (주간선물 탭 '미국 테마'). 미국장 마감 뒤 06:30 수집이면 그날 낮 동안 쓸 값이 된다 ──
USQ = ['FTNT', 'OKTA', 'CRWD', 'PANW', 'LAES', 'IONQ', 'QUBT', 'RGTI', 'CRWV', 'NBIS', 'IREN', 'APLD',
       'VRT', 'GEV', 'ETN', 'CEG', 'SPCX', 'RKLB', 'ASTS', 'PL', 'COHR', 'LITE', 'ANET', 'CIEN',
       'LLY', 'NVO', 'VKTX', 'AMGN', 'OKLO', 'SMR', 'BWXT', 'NNE']


def usq():
    """원본과 같은 기준: 시간외(장 마감 뒤·장 전) 거래까지 포함한 마지막 가격 ÷ 전일 정규장 종가.
    1분봉(시간외 포함) 하루치의 마지막 값을 쓴다. 거래대금 순서는 정규장 가격 × 정규장 거래량."""
    q, miss = {}, []
    for t in USQ:
        try:
            m = get(f'https://query1.finance.yahoo.com/v8/finance/chart/{t}',
                    params={'range': '1d', 'interval': '1m', 'includePrePost': 'true'}).json()['chart']['result'][0]
            meta = m['meta']
            bars = [(ts, c) for ts, c in zip(m.get('timestamp') or [], m['indicators']['quote'][0].get('close') or []) if c]
            prev = meta.get('chartPreviousClose') or meta.get('previousClose')
            rp = meta.get('regularMarketPrice')
            if bars and rp and bars[-1][0] > meta.get('regularMarketTime', 0) + 6 * 3600:
                prev = rp           # 다음 날 장전 거래가 시작됐으면 기준은 어제 정규장 종가
            p = bars[-1][1] if bars else rp
            if not p or not prev:
                miss.append(t); continue
            at = bars[-1][0] if bars else meta.get('regularMarketTime', 0)
            q[t] = {'p': round(p, 4), 'c': round(prev, 4), 'rp': round(rp or p, 4), 'v': meta.get('regularMarketVolume') or 0,
                    'at': dt.datetime.fromtimestamp(at, KST).strftime('%Y-%m-%d %H:%M')}
        except Exception:
            miss.append(t)
        time.sleep(0.3)
    if len(q) < len(USQ) // 2:
        raise RuntimeError(f'시세 {len(q)}/{len(USQ)}개만 받음')
    return [], {'usq': {'q': q, 'miss': miss}}


# ── 일정별 원문 기사: 원본 일정 제목으로 Google 뉴스(RSS)를 찾아, 그 내용이 실제 적힌 기사 하나를 고른다 ──
#   공식 일정표·공시가 있는 일정은 화면에서 그쪽을 먼저 쓰고, 기사는 그런 원문이 없을 때 쓴다 (js/srclinks.js).
#   한 번 찾은 기사는 저장해 두고 새 일정만 찾는다. 제목의 핵심 낱말이 기사 제목에 없으면 버린다.
NEWS_V = 3          # 고르는 규칙을 바꾸면 올린다 (예전 규칙으로 찾은 기사는 다시 찾음)
NEWS_PREFIX = {'美': '미국', '日': '일본', '中': '중국', '유로존': '유로존'}
NEWS_STOP = set('월 분기 발표 예정 미국 일본 중국 유로존 지수 확정치 예비치 잠정치 속보치 수정치 결과 일정 기준 관련 주요 회의'.split())


def _news_query(t):
    q = re.sub(r'\(\d+일 \d{1,2}:\d{2}\)', '', t)
    m = re.match(r'^\s*(美|日|中|유로존)\)\s*', q)
    if m:
        q = NEWS_PREFIX[m[1]] + ' ' + q[m.end():]
    q = re.sub(r'\((예정|예상|미확정)[^)]*\)', '', q)
    return re.sub(r'\s+', ' ', q).strip()


def _news_keys(q):
    q = re.sub(r'\(([A-Za-z]{2,6})\)', '', q)          # '소비자물가지수(CPI)' 의 괄호 약어는 같은 말이라 따로 요구하지 않음
    words = [w for w in re.split(r'[\s·,()\[\]/\-]+', q) if len(w) >= 2 and w not in NEWS_STOP and not re.fullmatch(r'[\d.%]+월?', w)]
    return sorted(words, key=len, reverse=True)[:3]


def najuda_data():
    html = get('https://najudastocknote.com/').text
    i = html.index('const DATA=')
    j = html.index('};\n', i)
    return json.loads(html[i + 11:j + 1])


def news():
    old = (json.loads(OUT.read_text(encoding='utf-8')).get('extra', {}).get('news', {}) if OUT.exists() else {})
    data = najuda_data()
    today = dt.datetime.now(KST).date()
    lo, hi = today - dt.timedelta(days=3), today + dt.timedelta(days=42)
    want = {}
    for k, m in data['months'].items():
        y, mon = int(k[:4]), int(k[5:])
        for label, items in m['D']:
            d = dt.date(y, mon, int(re.match(r'\d+', label)[0]))
            if lo <= d <= hi:
                for t, _h, _ci in items:
                    if '보호예수' not in t:
                        want[t] = d
    out, asked = {}, 0
    for t, d in want.items():
        o = old.get(t)
        # 찾은 기사는 그대로, 못 찾은 일정은 3일에 한 번 다시
        if o and o.get('v') == NEWS_V and (o.get('u') or (today - dt.date.fromisoformat(o['at'])).days < 3):
            out[t] = o
            continue
        q = _news_query(t)
        keys = _news_keys(q)
        mon = re.search(r'(\d{1,2})월', q)                    # '11월 CPI' 면 기사도 11월 이야기여야 (지난달 기사 제외)
        qtr = re.search(r'(\d)분기', q)
        cm = re.match(r'^\s*(美|日|中|유로존)\)', t)              # 나라 표시가 있으면 기사도 그 나라 이야기여야
        ctry = {'美': '미국|美|뉴욕|연준', '日': '일본|日|日銀|엔화', '中': '중국|中|위안', '유로존': '유로|ECB|독일'}[cm[1]] if cm else None
        rec = {'at': today.isoformat(), 'v': NEWS_V}
        try:
            r = get('https://news.google.com/rss/search', params={'q': q + ' when:60d', 'hl': 'ko', 'gl': 'KR', 'ceid': 'KR:ko'})
            for it in ElementTree.fromstring(r.content).iter('item'):
                title = it.findtext('title') or ''
                head = title.rsplit(' - ', 1)[0]
                flat = re.sub(r'\s+', '', head)
                alias = {k: a for k, a in re.findall(r'(\S+?)\(([A-Za-z]{2,6})\)', q)}
                if not keys or not all(re.sub(r'\s+', '', k) in flat or (alias.get(k) and alias[k] in flat) for k in keys):
                    continue
                if ctry and not re.search(ctry, head):
                    continue
                if mon and not re.search(rf'(?<!\d){mon[1]}월', head):
                    continue
                if qtr and not re.search(rf'{qtr[1]}분기|{qtr[1]}Q', head):
                    continue
                rec.update(u=it.findtext('link'), h=head, s=it.findtext('source') or '', d=it.findtext('pubDate') or '')
                break
        except Exception as e:
            rec['err'] = type(e).__name__
        out[t] = rec
        asked += 1
        time.sleep(1.0)
    found = sum(1 for v in out.values() if v.get('u'))
    print(f'    기사 찾기: 일정 {len(want)}건 중 새로 {asked}건 검색, 기사 연결 {found}건')
    return [], {'news': out}


SOURCES = {
    'ksd': ('한국예탁결제원 의무보유 해제', 'https://www.ksd.or.kr/ko/about-ksd/ksd-news/press-release', ksd),
    'i38': ('38커뮤니케이션 신규상장', 'https://www.38.co.kr/html/fund/index.htm?o=nw', i38),
    'fomc': ('미 연준 FOMC', 'https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm', fomc),
    'bea': ('미 경제분석국(BEA)', 'https://www.bea.gov/news/schedule/full', bea),
    'census': ('미 인구조사국(Census)', 'https://www.census.gov/economic-indicators/calendar-listview.html', census),
    'dart': ('금감원 DART 증권신고서', 'https://dart.fss.or.kr/dsab007/main.do', dart),
    'behav': ('DART 기업 행동 공시·안전마진', 'https://dart.fss.or.kr/dsac001/mainY.do', behav),
    'mkt': ('실시간 시세 보정(종가·근월물)', 'https://finance.yahoo.com/', mkt),
    'usq': ('미국 테마 종목 시세(Yahoo)', 'https://finance.yahoo.com/', usq),
    'news': ('일정별 원문 기사(Google 뉴스)', 'https://news.google.com/', news),
    'bok': ('한국은행 금통위', 'https://www.bok.or.kr/portal/singl/crncyPolicyDrcMtg/listYear.do?mtgSe=A&menuNo=200755', bok),
}


def main(argv):
    only = [a for a in argv if a in SOURCES] or list(SOURCES)
    old = json.loads(OUT.read_text(encoding='utf-8')) if OUT.exists() else {'sources': {}, 'items': [], 'extra': {}}
    items = [x for x in old.get('items', []) if x.get('src') not in only]
    sources, extra = old.get('sources', {}), old.get('extra', {})
    now = dt.datetime.now(KST).strftime('%Y-%m-%d %H:%M')
    for sid in only:
        label, url, fn = SOURCES[sid]
        try:
            res = fn()
            got, ext = res if isinstance(res, tuple) else (res, None)
            got = [dict(x, src=sid, url=x.get('url') or url) for x in got if KEEP_FROM.isoformat() <= x['d'] <= KEEP_TO.isoformat()]
            seen, uniq = set(), []
            for x in got:
                if (x['d'], x['t']) not in seen:
                    seen.add((x['d'], x['t'])); uniq.append(x)
            items += uniq
            if ext: extra.update(ext)
            n = len(uniq) or sum(len(v) if isinstance(v, list) else v['n'] if isinstance(v.get('n'), int) else len(v.get('q', v)) for v in (ext or {}).values() if isinstance(v, (list, dict)))
            sources[sid] = {'label': label, 'url': url, 'ok': True, 'n': n, 'at': now}
            print(f'  ✓ {label}: {n}건')
        except Exception as e:                       # 실패한 출처는 지난 결과 유지
            items += [x for x in old.get('items', []) if x.get('src') == sid]
            prev = old.get('sources', {}).get(sid, {})
            sources[sid] = {**prev, 'label': label, 'url': url, 'ok': False, 'err': f'{type(e).__name__}: {e}'[:200], 'tried': now}
            print(f'  ✗ {label}: {type(e).__name__}: {e}')
    items.sort(key=lambda x: (x['d'], x['src'], x['t']))
    OUT.write_text(json.dumps({'generated': now, 'sources': sources, 'items': items, 'extra': extra},
                              ensure_ascii=False, indent=1), encoding='utf-8')
    print(f'→ {OUT.relative_to(ROOT)}: 일정 {len(items)}건')


if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf-8')
    main(sys.argv[1:])
