# Userscripts

Tampermonkey용 스크립트 모음입니다. 사소한 기능을 하나씩 쪼개지 않고 **쓰는 상황별로 5개**로 묶었습니다. 설치 링크를 크롬에서 열면 Tampermonkey 설치 화면이 뜹니다. 이 저장소의 main 브랜치에 수정본을 올리고 `@version`을 올리면 모든 PC에 자동 업데이트됩니다.

| 스크립트 | 상황 | 묶은 기능 | 설치 |
|---|---|---|---|
| 영상 레퍼런스 툴킷 | 영상 볼 때 (모든 사이트) | 미니 툴바(배속 숫자+📌, 📌로 고정+전체 기능), 배속(휠·직접 입력·길게 누르기), 프레임 이동, A-B 반복, 원본 프레임 PNG, 프레임 팔레트, 다운로드 안내(yt-dlp/ffmpeg 명령), 릴스·틱톡 탐색바 | [install](https://raw.githubusercontent.com/veryJune/veryjune.github.io/main/userscripts/video-toolkit.user.js) |
| 페이지 에셋 인스펙터 | 이미지·디자인 수집 (모든 사이트) | 오른쪽 위 플로팅 아이콘, 페이지 미디어 일괄 수집(크기 슬라이더 필터)·원본 화질 저장, Alt+클릭 이미지 뚫기, 우클릭 해제(사이트별), 스포이드, 페이지 팔레트·CSS 색 변수, 글꼴 검사, 사용 폰트 목록 | [install](https://raw.githubusercontent.com/veryJune/veryjune.github.io/main/userscripts/asset-inspector.user.js) |
| 쇼핑 실단가 계산기 | 쇼핑몰 | 상품명 수량 해석(500g×3개, 1L 24펫, 2+1, 100매×10팩…) → 100g·100ml·개당 배지, 목록 최저~5위 표시, 쿠폰·적립액 제외, 사이트 표기 단가와 교차 검증(⚠), 배지 클릭=계산 근거 | [install](https://raw.githubusercontent.com/veryJune/veryjune.github.io/main/userscripts/unit-price.user.js) |
| 네이버 블로그 리더 | 네이버 블로그 | iframe 벗기기, 본문만 보기, 텍스트·이미지 링크 복사, 이미지 전체 저장, 복사 제한 해제 | [install](https://raw.githubusercontent.com/veryJune/veryjune.github.io/main/userscripts/naver-blog-reader.user.js) |
| 방해 요소 클리너 | 팝업·배너가 귀찮을 때 (모든 사이트) | `Alt+X`로 쿠키 동의 거절, 구독·가입 유도 모달, 앱 설치 배너, 화면 덮는 오버레이 제거 + 스크롤 잠금·흐림 해제. 고른 사이트만 자동 실행 | [install](https://raw.githubusercontent.com/veryJune/veryjune.github.io/main/userscripts/annoyance-cleaner.user.js) |

## 처음 한 번
1. `chrome://extensions` → Tampermonkey **세부정보** → **사용자 스크립트 허용** 켜기 (Chrome 138+)
2. 다운로드가 반응 없으면: Tampermonkey 대시보드 → 설정 → 설정 모드 **고급** → **Downloads BETA** → 다운로드 모드 `Browser API`, 허용 확장자에 `jpg|jpeg|png|webp|gif|avif|svg|mp4|webm|mp3` 추가

## 단축키 (맥은 Alt 대신 Option)

| 스크립트 | 키 | 동작 |
|---|---|---|
| 영상 | 툴바 배속 숫자 | 클릭=직접 입력, 휠=±0.05, 우클릭=1.0x |
| 영상 | 툴바 📌 | 고정 + 전체 기능 펼치기(−/+ 길게 누르기, 캡처, 프레임, 반복, 팔레트, 다운로드). 상태 기억 |
| 영상 | `[` `]` `\` | 배속 -0.1 / +0.1 / 1.0 |
| 영상 | `,` `.` | 1프레임 뒤/앞 (유튜브는 자체 기능) |
| 영상 | `Alt+S` | 현재 프레임 원본 해상도 PNG |
| 영상 | `Alt+A` `Alt+B` `Alt+L` | 반복 시작 / 끝 / 해제 |
| 에셋 | 오른쪽 위 아이콘 / `Alt+I` | 패널 (미디어·컬러·폰트). 아이콘은 위아래로 끌어 이동, 메뉴에서 사이트별 숨김 |
| 에셋 | `Alt+클릭` | 커서 아래 이미지 뚫기 |
| 에셋 | `Alt+K` | 스포이드 |
| 에셋 | `Alt+T` | 글꼴 검사 모드 (클릭=CSS 복사, Esc 종료) |
| 실단가 | `Alt+U` | 드래그한 상품명·가격으로 계산 |
| 실단가 | 배지 클릭 | 계산 근거 보기 + 오류 신고용 복사 |
| 블로그 | `Alt+R` / `Esc` | 리더 열기·닫기 / 원문 |
| 클리너 | `Alt+X` | 방해 요소 걷어내기 (되돌리기 = 새로고침) |
| 클리너 | 메뉴 "이 사이트는 자동으로" | 그 사이트는 열 때마다 자동 실행 (늦게 뜨는 팝업 대비 4번 확인 후 종료) |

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

## 방해 요소: 클리너와 uBlock Origin Lite 같이 쓰기
- **uBlock Origin Lite**(크롬 웹스토어) → 설정 → 필터 목록에서 **Annoyances** 계열(쿠키 알림·오버레이·기타 방해 요소)을 켜면, 수천 개 사이트의 팝업을 브라우저가 미리 막아 줍니다. 상시 차단은 이쪽이 가장 가볍습니다.
- 클리너는 거기서 놓친 것(국내 사이트 앱 배너, 스크롤 잠금 등)을 `Alt+X` 한 번으로 정리하는 보조 도구입니다.

## 가볍고 안정적으로 쓰기
- 모든 사이트용 스크립트(영상 툴킷·에셋 인스펙터)는 페이지마다 이벤트 감지만 걸어 두고, 영상이 있거나 패널을 열 때만 실제 동작합니다.
- 구글 독스·지메일·피그마·캔바는 단축키 충돌을 막으려고 기본 제외합니다. 더 빼고 싶으면 대시보드 → 스크립트 → 설정 탭 → **사용자 제외**에 주소 추가.
- 은행·관공서처럼 민감한 사이트는 위와 같은 방법으로 제외하는 걸 권합니다.
- 무거워졌다 싶으면 크롬 작업 관리자(`Shift+Esc`)에서 해당 탭 메모리를 스크립트 끄기 전/후로 비교하세요.

## 여러 PC 동기화
- **이 저장소 스크립트**: 각 PC에서 위 설치 링크로 한 번 설치 → 이후 자동 업데이트
- **그 밖의 스크립트까지 통째로**: Tampermonkey 설정 → 설정 모드 초급/고급 → **Script Sync** → Google Drive 선택 후 켜기
