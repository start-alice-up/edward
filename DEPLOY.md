# Edward 배포 안내 (Vercel)

코드는 GitHub 저장소 `start-alice-up/edward`(비공개)에 있고, 사이트는 Vercel 이 띄웁니다.
매일 06:30(한국시간)에 일정·시세·기업 행동 공시 수집이 GitHub 서버에서 돌고(10:10 에 미국 테마, 평일 16:10 에 국내 종가·원자재 보정값을 한 번 더),
결과가 커밋되면 Vercel 이 다시 배포합니다.

## 처음 한 번

### 1. Vercel 연결
1. vercel.com → **Sign Up** → **Continue with GitHub** (start-alice-up 계정)
2. **Add New… → Project** → `start-alice-up/edward` 옆 **Import**
   (목록에 없으면 **Adjust GitHub App Permissions** 에서 이 저장소를 허용)
3. **Framework Preset: Other** 그대로, Build Command·Output Directory 는 비워 둠 → **Deploy**
4. 1분쯤 뒤 `https://edward-xxxx.vercel.app` 같은 주소가 나옵니다.
   주소를 바꾸려면 프로젝트 → **Settings → Domains** 에서 `원하는이름.vercel.app` 으로 추가 (비어 있는 이름만 됨)

빌드 과정이 없는 정적 사이트라 다른 설정은 필요 없습니다. 올라가는 파일은 `.vercelignore` 가 사이트 파일만 남깁니다.

### 2. GitHub 저장소 비밀값 두 개
저장소 → **Settings** → **Secrets and variables** → **Actions** → **New repository secret**
- `DART_API_KEY`: `.env` 파일에 적어 둔 키 값 (공모청약·기업 행동 신호 탭용)
- `VERCEL_DEPLOY_HOOK`: Vercel 프로젝트 → **Settings → Git → Deploy Hooks** 에서 이름 `collect`, 브랜치 `main` 으로 만든 주소
  (비공개 저장소는 Vercel 무료 요금제에서 수집 봇이 만든 커밋의 자동 배포가 막힐 수 있어, 수집 뒤 이 주소로 직접 배포를 요청합니다)

키·주소는 이곳에만 넣고 파일로 커밋하지 않습니다(`.env`는 커밋에서 빠지도록 되어 있습니다).

### 3. 첫 수집
저장소 → **Actions** 탭 → **일정 수집** → **Run workflow**. 끝나면 Vercel 이 새 자료로 다시 배포합니다.

## 그 뒤로 고친 것을 올릴 때

GitHub 쪽에도 매일 수집 커밋이 쌓이므로, **올리기 전에 먼저 받아 옵니다.**

```powershell
git pull --rebase
```

```powershell
git push
```

push하면 1분쯤 뒤 사이트가 바뀝니다. 브라우저가 예전 화면을 보여 주면 새로고침(Ctrl+F5).

## 알아 둘 것
- **수집이 실패하면**: Actions 탭의 "일정 수집" 기록에서 빨간 X를 눌러 확인. 실패한 출처는 전날 자료를 그대로 씁니다.
- **가설노트·메뉴 순서·다크 모드**는 기기(브라우저)마다 따로 저장됩니다. 서버로 나가지 않습니다.
- **검색엔진**에는 뜨지 않도록 `noindex`를 넣어 두었습니다. 저장소는 비공개지만 사이트 주소를 아는 사람은 누구나 열 수 있습니다.
- **실시간 시세 (`api/quote.js`)**: Vercel 이 서버 함수로 함께 올립니다. 국내 종목·지수·선물(네이버), 환율(Yahoo), 원자재 월물 보정(Yahoo ÷ Hyperliquid)을 받아 investing.com 과 같은 기준(전일 종가 대비)으로 맞춥니다. 따로 설정할 것은 없습니다.
- **내 PC에서 볼 때**: `node tools/dev.js` 로 띄우면 `/api` 까지 동작합니다(http://localhost:5173). `python -m http.server` 로 띄우면 실시간 거래소 시세 없이 해외 거래소 값만 나옵니다.
- **investing.com 과 조금 다른 경우**: investing 의 국내 종목 시세는 15분쯤 늦게 나오므로 장중에는 여기 값이 더 최신입니다. 원자재 '전일' 값은 거래소 공식 정산가를 쓰므로 investing 표시와 몇 센트 다를 수 있습니다.
- **모의투자 (`api/paper.js`, 가설노트 탭)**: 주문·잔고는 서버가 아니라 각자 브라우저에만 저장됩니다. 서버 함수는 네이버 증권 시세(현재가·1분봉·일봉)만 읽어 주고, 체결 판정은 화면에서 합니다. 국내 주식과 미국 주식을 다루고, 각 시장의 정규장에만 체결됩니다(미국 1분봉과 환율은 야후). 규칙은 `js/paper.js` 맨 위에 적혀 있습니다.
