# Edward GitHub 배포 안내

로컬 저장소를 직접 GitHub에 올리면 GitHub Pages가 사이트를 띄웁니다.
매일 06:30(한국시간)에 일정·시세·기업 행동 공시 수집이 GitHub 서버에서 돌고(10:10 에 미국 테마, 평일 16:10 에 국내 종가·원자재 보정값을 한 번 더), 끝나면 사이트가 저절로 다시 배포됩니다.

## 처음 한 번

### 1. GitHub에 빈 저장소 만들기
1. github.com 로그인 → 오른쪽 위 **+** → **New repository**
2. 이름 예: `marketnote`
3. **Public** 선택 (무료 계정의 Pages는 공개 저장소에서만 됩니다)
4. README·.gitignore·license는 **추가하지 않음** (로컬에 이미 있음) → **Create repository**

### 2. 로컬 저장소를 올리기
이 폴더(`C:\Users\USER\Claude Code\test`)에서 PowerShell로:

```powershell
git remote set-url origin https://github.com/start-alice-up/edward.git
```

```powershell
git push -u origin main
```

처음 push할 때 GitHub 로그인 창이 뜨면 로그인합니다.

### 3. Pages 켜기
저장소 → **Settings** → 왼쪽 **Pages** → Build and deployment의 **Source**를 **GitHub Actions**로 바꿉니다.

### 4. DART 키 넣기 (공모청약 탭의 금감원 자료용)
저장소 → **Settings** → **Secrets and variables** → **Actions** → **New repository secret**
- Name: `DART_API_KEY`
- Secret: `.env` 파일에 적어 둔 키 값

키는 이곳에만 넣고, 파일로 커밋하지 않습니다(`.env`는 커밋에서 빠지도록 되어 있습니다).

### 5. 첫 배포
저장소 → **Actions** 탭 → (워크플로를 켜라는 안내가 나오면 켜기)
1. **사이트 배포** → **Run workflow**. 1~2분 뒤 초록 체크가 뜨면 완료.
2. **일정 수집** → **Run workflow**. 수집이 끝나면 사이트 배포가 자동으로 한 번 더 돕니다.

사이트 주소: `https://<내아이디>.github.io/marketnote/`
(Settings → Pages 맨 위에도 나옵니다. 아빠께는 이 주소를 보내 드리면 됩니다.)

## 그 뒤로 고친 것을 올릴 때

GitHub 쪽에도 매일 수집 커밋이 쌓이므로, **올리기 전에 먼저 받아 옵니다.**

```powershell
git pull --rebase
```

```powershell
git push
```

push하면 1~2분 안에 사이트가 바뀝니다. 브라우저가 예전 화면을 보여 주면 새로고침(Ctrl+F5).

## 알아 둘 것
- **수집이 실패하면**: Actions 탭의 "일정 수집" 기록에서 빨간 X를 눌러 확인. 실패한 출처는 전날 자료를 그대로 씁니다.
- **가설노트·메뉴 순서·다크 모드**는 기기(브라우저)마다 따로 저장됩니다. 서버로 나가지 않습니다.
- **검색엔진**에는 뜨지 않도록 `noindex`를 넣어 두었습니다. 다만 주소를 아는 사람은 누구나 열 수 있습니다.
- 저장소가 공개이므로 코드와 수집 자료(`data/`)도 공개됩니다. 키·비밀번호는 절대 파일로 넣지 마세요.

## Vercel 로 배포하기 (GitHub Pages 대신, 또는 함께)
빌드 과정이 없는 정적 사이트라 설정 없이 올라갑니다. 데이터 수집은 그대로 GitHub Actions 가 하고,
수집 결과가 커밋될 때마다 Vercel 이 저절로 다시 배포합니다.

1. vercel.com → **Sign Up** → **Continue with GitHub** (start-alice-up 계정)
2. **Add New… → Project** → `start-alice-up/edward` 옆 **Import**
   (목록에 없으면 **Adjust GitHub App Permissions** 에서 이 저장소를 허용)
3. **Framework Preset: Other** 그대로, Build Command·Output Directory 는 비워 둠 → **Deploy**
4. 1분쯤 뒤 `https://edward-xxxx.vercel.app` 같은 주소가 나옵니다.
   주소를 바꾸려면 프로젝트 → **Settings → Domains** 에서 `원하는이름.vercel.app` 으로 추가 (비어 있는 이름만 됨)

GitHub Pages 를 안 쓸 거면 저장소 → Settings → Pages 를 꺼 두고, `.github/workflows/pages.yml` 을 지워도 됩니다.
