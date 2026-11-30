# Userscripts

Tampermonkey용 스크립트 모음입니다. 사소한 기능을 하나씩 쪼개지 않고 **쓰는 상황별로 4개**로 묶었습니다. 설치 링크를 크롬에서 열면 Tampermonkey 설치 화면이 뜹니다. 이 저장소의 main 브랜치에 수정본을 올리고 `@version`을 올리면 모든 PC에 자동 업데이트됩니다.

| 스크립트 | 상황 | 묶은 기능 | 설치 |
|---|---|---|---|
| 영상 레퍼런스 툴킷 | 영상 볼 때 (모든 사이트) | 쇼츠→일반 플레이어, 릴스·틱톡 탐색바, 0.1x 단위 배속, 프레임 이동, A-B 반복, 원본 프레임 PNG, 컷 리듬 측정, 세이프존, 9:16·4:5·1:1 리프레임 가이드, 프레임 팔레트, 다운로드 안내(yt-dlp/ffmpeg 명령) | [install](https://raw.githubusercontent.com/veryJune/veryjune.github.io/main/userscripts/video-toolkit.user.js) |
| 페이지 에셋 인스펙터 | 이미지·디자인 수집 (모든 사이트) | 페이지 미디어 일괄 수집·원본 화질 저장, Alt+클릭 이미지 뚫기, 우클릭 해제(사이트별), 스포이드, 페이지 팔레트·CSS 색 변수, 글꼴 검사, 사용 폰트 목록 | [install](https://raw.githubusercontent.com/veryJune/veryjune.github.io/main/userscripts/asset-inspector.user.js) |
| 쇼핑 실단가 계산기 | 쇼핑몰 | 상품명 수량 해석(500g×3개, 2+1, 100매×10팩…) → 100g·100ml·개당 배지, 목록 최저 3개 강조, 선택 글자 계산 | [install](https://raw.githubusercontent.com/veryJune/veryjune.github.io/main/userscripts/unit-price.user.js) |
| 네이버 블로그 리더 | 네이버 블로그 | iframe 벗기기, 본문만 보기, 텍스트·이미지 링크 복사, 이미지 전체 저장, 복사 제한 해제 | [install](https://raw.githubusercontent.com/veryJune/veryjune.github.io/main/userscripts/naver-blog-reader.user.js) |

## 처음 한 번
1. `chrome://extensions` → Tampermonkey **세부정보** → **사용자 스크립트 허용** 켜기 (Chrome 138+)
2. 다운로드가 반응 없으면: Tampermonkey 대시보드 → 설정 → 설정 모드 **고급** → **Downloads BETA** → 다운로드 모드 `Browser API`, 허용 확장자에 `jpg|jpeg|png|webp|gif|avif|svg|mp4|webm|mp3` 추가

## 단축키 (맥은 Alt 대신 Option)

| 스크립트 | 키 | 동작 |
|---|---|---|
| 영상 | `[` `]` `\` | 배속 -0.1 / +0.1 / 1.0 |
| 영상 | `,` `.` | 1프레임 뒤/앞 (유튜브는 자체 기능) |
| 영상 | `Alt+S` | 현재 프레임 원본 해상도 PNG |
| 영상 | `Alt+C` | 컷 지점 찍기 → ☰ 버튼으로 컷 리듬 표 |
| 영상 | `Alt+A` `Alt+B` `Alt+L` | 반복 시작 / 끝 / 해제 |
| 영상 | `Alt+G` | 세이프존 (릴스→쇼츠→틱톡→끔, 대략값) |
| 영상 | `Alt+9` | 리프레임 가이드 (9:16→4:5→1:1→끔, 드래그 이동) |
| 에셋 | `Alt+I` | 패널 (미디어·컬러·폰트) |
| 에셋 | `Alt+클릭` | 커서 아래 이미지 뚫기 |
| 에셋 | `Alt+K` | 스포이드 |
| 에셋 | `Alt+T` | 글꼴 검사 모드 (클릭=CSS 복사, Esc 종료) |
| 실단가 | `Alt+U` | 드래그한 상품명·가격으로 계산 |
| 블로그 | `Alt+R` / `Esc` | 리더 열기·닫기 / 원문 |

각 스크립트는 Tampermonkey 아이콘 메뉴에서 사이트별 끄기·옵션 변경이 됩니다.

## 저장이 안 될 때

| 상황 | 방법 |
|---|---|
| 우클릭이 막힘 | 에셋 인스펙터 메뉴 → "이 사이트 우클릭·복사 제한 해제" |
| 이미지 위에 투명 막 | `Alt+클릭` |
| 작은 썸네일만 받아짐 | 패널의 "원본 후보" 배지 = 주소 규칙(X `name=orig`, 핀터레스트 `originals`, 유튜브 `maxresdefault`, 워드프레스 크기 접미사, `?w=` 등 제거)으로 원본 시도. 실패 시 원래 주소로 자동 재시도 |
| 스크롤해야 뜨는 이미지 | 패널 "끝까지 스크롤 후 스캔" |
| 영상 주소가 `blob:` | 스트리밍 조각 방식 → `yt-dlp "페이지주소"` (툴킷 ⬇ 버튼이 명령을 복사해 줌) |
| `.m3u8` / `.mpd` | `ffmpeg -headers "Referer: 사이트/" -i "주소" -c copy out.mp4` |
| 인스타·X·핀터레스트 게시물 통째로 | `gallery-dl "페이지주소"` (로그인 필요 시 `--cookies-from-browser chrome`) |
| 캔버스·WebGL 그림 | 패널의 캔버스 항목 PNG 저장, 막히면 OS 캡처 |
| 영상 캡처가 막힘(교차 출처) | OS 캡처 `Win+Shift+S` / 맥 `Cmd+Shift+4` |
| DRM 영상(넷플릭스 등) | 기술적으로 불가 |

`yt-dlp`, `gallery-dl`, `ffmpeg`는 PC에 한 번 설치하면 됩니다(윈도우: `winget install yt-dlp.yt-dlp Gyan.FFmpeg`, `pip install gallery-dl`). 저작권·약관 판단은 사용자 몫입니다.

## 여러 PC 동기화
- **이 저장소 스크립트**: 각 PC에서 위 설치 링크로 한 번 설치 → 이후 자동 업데이트
- **그 밖의 스크립트까지 통째로**: Tampermonkey 설정 → 설정 모드 초급/고급 → **Script Sync** → Google Drive 선택 후 켜기
