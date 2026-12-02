#!/usr/bin/env python3
"""옮겨 적은 가격표 줄(p1.txt …)을 모아 prices.js 를 만든다. 절차는 tools/price-survey.md 참고.

사용: python3 tools/build_prices.py p1.txt p2.txt …   (저장소 맨 위 폴더에서 실행)
"""
import datetime
import os
import sys

# 이번 조사에서 뺄 곳(장소번호)과 값을 고칠 곳. 조사할 때마다 눈으로 보고 새로 정한다.
# 아래는 2026-12 조사 때의 값이다.
DROP = set("""185883989 556043450 565206443 662591475 1065038622 1097935568 1356806321 1445751575 1476682631
1599458024 1604731903 1664064623 1760455353 1794701342 1872266978 1891230501 1983857770 2137203023 1659940376
553659469 1852435310""".split())
FIX = {  # 장소번호: (1인 금액, 나눠 계산 표시 '1' 또는 '')
    '181713341': (90000, ''), '581758692': (14600, ''), '337886403': (14000, '1'), '378151984': (18000, ''),
    '16543048': (30000, '1'), '16402764': (12000, ''), '1073470243': (11000, ''), '16631537': (14000, '1'), '2008607330': (15500, ''),
    '308374446': (35000, ''), '1010191499': (120000, ''), '1419717948': (36000, '1'), '1798986194': (45000, ''), '1756458673': (22700, '1'),
}

HEAD = """/* 지역 단위로 조사한 가격표. 줄 형식: 카카오맵 장소번호|1인 금액|메뉴 가격;메뉴 가격|나눠 계산 표시(1)
   카카오맵 장소 페이지에 등록된 메뉴를 한 곳씩 열어 보고(%s), 앞쪽 메뉴의 가운데 값으로 정한 어림값이다.
   여럿이 나눠 먹는 메뉴(찜·전골·회·피자·치킨 등)는 인원수로 나눠 계산했다. 접시·꼬치·100g 단위로만 값이 나온 곳과 술집은 뺐다.
   범위: 경기 과천시, 안양시 평촌·평촌역·범계·범계역 (카페·디저트 제외). 다시 조사하는 법: tools/price-survey.md */
"""


def main(paths):
    if not paths:
        sys.exit(__doc__)
    today = datetime.date.today()
    out, seen = [], set()
    for path in paths:
        with open(path, encoding='utf-8') as fh:
            for line in fh.read().splitlines():
                if not line.strip():
                    continue
                a = line.split('|')
                if a[0] in DROP or a[0] in seen:
                    continue
                if a[0] in FIX:
                    p, flag = FIX[a[0]]
                    a = [a[0], str(p), a[2]] + ([flag] if flag else [])
                ok = len(a) in (3, 4) and a[0].isdigit() and a[1].isdigit() and not any(ch in a[2] for ch in '`$\\')
                if not ok:
                    sys.exit('줄 형식이 맞지 않습니다: ' + line)
                seen.add(a[0])
                out.append('|'.join(a))
    js = (HEAD % today.isoformat()
          + 'window.PRICE_AT = "%d년 %d월";\n' % (today.year, today.month)
          + 'window.PRICE_TXT = `\n' + '\n'.join(out) + '\n`;\n')
    with open(os.path.join(os.getcwd(), 'prices.js'), 'w', encoding='utf-8') as fh:
        fh.write(js)
    print('prices.js: %d곳' % len(out))


if __name__ == '__main__':
    main(sys.argv[1:])
