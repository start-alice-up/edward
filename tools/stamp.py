"""index.html 의 css/js 주소 뒤에 ?v=<파일 내용 해시> 를 붙인다.

파일 내용이 바뀌면 주소가 바뀌므로, 브라우저가 예전 파일을 저장해 두었어도 새 파일을 받는다.
바뀌지 않은 파일은 주소도 그대로라 저장해 둔 것을 계속 쓴다.

실행:  python tools/stamp.py                (index.html 고치기)
       python tools/stamp.py --check        (고칠 게 있으면 종료 코드 1, 고치지는 않음)
       python tools/stamp.py --install-hook (이 PC의 git 커밋 직전에 자동 실행되게)
"""
import hashlib
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
INDEX = ROOT / 'index.html'
REF = re.compile(r'((?:href|src)=")((?:css|js)/[^"?]+\.(?:css|js))(?:\?v=[0-9a-f]*)?(")')


def digest(rel):
    data = (ROOT / rel).read_bytes().replace(b'\r\n', b'\n')   # 줄바꿈 방식(윈도/리눅스)이 달라도 같은 값
    return hashlib.sha1(data).hexdigest()[:8]


def stamped(text):
    return REF.sub(lambda m: f'{m[1]}{m[2]}?v={digest(m[2])}{m[3]}', text)


HOOK = '''#!/bin/sh
# 마켓노트: 커밋 직전에 css/js 버전 번호를 갱신한다 (tools/stamp.py)
python tools/stamp.py >/dev/null && git add index.html
'''


def main(argv):
    if '--install-hook' in argv:
        hook = ROOT / '.git' / 'hooks' / 'pre-commit'
        if hook.exists() and 'stamp.py' not in hook.read_text(encoding='utf-8', errors='ignore'):
            print(f'이미 다른 pre-commit 훅이 있어 건드리지 않았습니다: {hook}')
            return 1
        hook.write_text(HOOK, encoding='utf-8', newline='\n')
        hook.chmod(0o755)
        print(f'설치: {hook}')
        return 0
    raw = INDEX.read_bytes()
    crlf = b'\r\n' in raw
    text = raw.decode('utf-8').replace('\r\n', '\n')
    new = stamped(text)
    if '--check' in argv:
        if new != text:
            print('index.html 의 버전 번호가 오래됨: python tools/stamp.py 를 실행하세요')
            return 1
        print('버전 번호 최신')
        return 0
    if new != text:
        INDEX.write_bytes((new.replace('\n', '\r\n') if crlf else new).encode('utf-8'))
        print('index.html 버전 번호 갱신')
    else:
        print('바뀐 파일 없음')
    return 0


if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf-8')
    sys.exit(main(sys.argv[1:]))
