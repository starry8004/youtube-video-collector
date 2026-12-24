# Changelog

이 파일은 `youtube-video-collector`의 버전별 변경 이력을 기록합니다.
형식은 [Keep a Changelog](https://keepachangelog.com/ko/1.1.0/)를 따르며,
버전은 [유의적 버전(SemVer)](https://semver.org/lang/ko/)을 사용합니다.

> 변경 시 규칙: 코드 변경 → 이 파일에 항목 추가 → `manifest.json`의 `version` 동기화.

## [0.18.2] - 2026-12-24

### Added
- 떠 있는 막대 **최소화**(`#yvc-min`, `–` / `+`, aria-expanded). 상태를 기억한다(`inPageButtonMin`).
  최소화해도 수집 버튼은 남는다(`수집`) — 자동화 도구가 펼치지 않고 바로 누를 수 있게. 상태 글자는 색 점으로 보이지만
  `#yvc-status` 의 글자·`data-state` 는 그대로라 읽을 수 있다. 막대에 마우스를 올리면 상태 글자가 툴팁으로 보인다.

## [0.18.1] - 2026-12-24

### Changed
- 떠 있는 막대에 이름 `Video Collector` 표시(`#yvc-name`). 배치판과 구분되게.

## [0.18.0] - 2026-12-24

### Changed
- **"이 영상 수집" 버튼을 떠 있는 작은 막대로.** 제목 아래 고정 → 화면 오른쪽 아래에 떠 있고, 스크롤해도 보인다.
  `⠿` 손잡이(`#yvc-drag`)를 끌거나 포커스 후 화살표 키로 옮기면 위치를 기억한다(`inPageButtonPos`). 창 크기가 바뀌어도 화면 안에 남는다.
  버튼·상태 id(`#yvc-collect-current`, `#yvc-status`)와 동작은 그대로.

### Fixed
- **확장앱을 새로고침하면 이미 열려 있던 유튜브 탭에 버튼이 안 보이던 문제.** 크롬은 content script 를 새로 여는 페이지에만 넣는다.
  설치·업데이트·새로고침 때(`runtime.onInstalled`) 열린 유튜브 탭에 바로 넣는다(새 권한 없음).
  로드 가드도 "살아 있는 사본이 있을 때만" 건너뛰게 바꿨다 — 끊긴 이전 사본의 표시가 페이지에 남아 새 사본을 막고 있었다.

## [0.17.0] - 2026-12-24

### Added
- **화면 안 "이 영상 수집" 버튼.** /watch 화면의 제목 바로 아래. 팝업 없이 수집부터 저장까지 끝난다.
  툴바 아이콘·팝업을 누를 수 없는 브라우저 자동화 도구(Claude in Chrome 등)도 쓸 수 있게 하려는 것.
  - 고정 id: 버튼 `#yvc-collect-current`, 상태 `#yvc-status`(`role="status"`, `aria-live`,
    `data-state` = `idle` · `collecting` · `done` · `duplicate` · `error`, `data-video-id`).
  - 상태 글자: 대기 / 수집 중… / 완료 / 이미 수집됨 / 실패: (이유). 자막 트랙이 없으면 "실패: 스크립트 없음".
  - **"완료"는 파일이 디스크에 다 쓰인 뒤에만**(`chrome.downloads` state=complete 확인). 확인 실패면 "실패: 저장 실패".
  - **이미 수집됨:** 다운로드 기록에서 이 확장앱이 저장한 같은 영상 JSON(자막 있는 것)이 아직 디스크에 있으면
    저장하지 않고 "이미 수집됨". 버튼이 "다시 수집"으로 바뀌고, 누르면 예전처럼 시각이 붙은 새 파일로 저장한다.
  - SPA 이동: 영상 ID 가 바뀌면 상태 초기화, 버튼은 하나만 유지. 수집 도중 영상을 옮기면 그 결과는
    **저장하지도 표시하지도 않는다**(자막 패널이 새 영상 것으로 섞일 수 있어서). 이전 수집이 끝날 때까지 다음 수집은 기다린다.
  - 수집 중에는 버튼 비활성화. YouTube 테마 변수로 라이트/다크 모두 대응.
- export: `saveVideoAsJsonConfirmed()`(저장 완료 확인) · `findSavedVideoFile()`(다운로드 기록 조회).
- background: `FIND_SAVED_VIDEO` 메시지, `EXPORT_VIDEO_JSON` 의 `confirmSave` 옵션(버튼만 켬).

### Changed
- content.js 의 수집 함수를 "수집"과 "저장" 두 단계로 나눴다. 팝업·단축키 동작은 같다(저장 형식·파일명·위치 그대로).

### Notes
- 새 권한 없음. 이미 있던 `downloads`(기록 조회·완료 확인)와 `storage`(자막 언어 설정)만 쓴다.
- 자막이 없는 영상도 메타·설명·댓글은 기존 규칙대로 `_NO_TRANSCRIPT` 파일로 저장된다. 그 파일은 "이미 수집됨"으로 치지 않는다.
- 다운로드 기록을 지운 영상은 "이미 수집됨"으로 찾지 못하고 새로 저장된다.

## [0.16.0] - 2026-12-24

### Added
- **설명란(더보기) 수집.** 화면에선 링크가 `github.com/kstost/cokactail/r...` 처럼 잘려 보이지만,
  이미 받아 오던 `ytInitialPlayerResponse.videoDetails.shortDescription` 에 **잘리지 않은 원문**이 있다.
  추가 요청 없음(수집 시간 그대로).
- JSON 새 필드: `description`(원문) · `descriptionLinks[]`(`{url, label}` — label 은 같은 줄 앞쪽 글,
  예: "Tailscale (두 컴퓨터 모두)") · `chapters[]`(`{startSec, timestamp, title}`) · `viewCount` · `category` · `keywords[]`.
  - 목차는 YouTube 챕터 규칙과 같게 **0:00 으로 시작하고 시간이 늘어나는 줄이 3개 이상**일 때만 인정.
    본문 속 우연한 시각 표기("3:00에 만나요")를 목차로 오인하지 않기 위해서다.
- "텍스트로 복사"에 `[조회수]` · `[설명]` 섹션 추가(링크·목차는 설명 원문에 이미 있어 반복하지 않음).
- 팝업 결과 패널에 `설명` 행(글자 수 · 링크 수 · 목차 수).

### Notes
- 좋아요 수는 이 응답에 없다(`/next` 쪽). 이번엔 넣지 않았다.
- 화면 아래쪽의 AI "요약"·"질문하기" 블록은 YouTube 가 화면에서 따로 만드는 것이라 수집 대상이 아니다.

## [0.15.0] - 2026-12-07

### Added
- **댓글 수집.** 새 도메인 `src/domains/comment/`(model · repository · service).
  - YouTube **인기순** 그대로 최상위 댓글을 모으고, **1천 개를 넘으면 앞쪽 1천 개까지만** 남긴다(`COMMENT_LIMIT`).
  - 항목: `rank` · 작성자 · 채널ID · 본문 · 좋아요(`likeCount` 환산값 + `likeCountText` 원본 "7.4만") ·
    답글 수 · 작성 시점("3일 전") · 고정/업로더/업로더 하트 여부.
  - 답글 본문은 모으지 않는다(`replyCount` 만). 답글까지 받으면 요청 수가 크게 늘어난다.
  - 경로: InnerTube `/youtubei/v1/next` 를 page world 에서 호출(background `PAGE_INNERTUBE_POST`, 쿠키 미전송).
    페이지당 20개 → 1천 개면 약 50회 요청, 실측 약 23초. 자막 수집과 동시에 진행한다.
  - 실패해도 영상 저장은 막지 않는다. 중간 실패면 그때까지 모은 댓글 + `comments.fetchError`.
- JSON 에 `comments` 객체 추가: `{ sortOrder, limit, totalCount, collectedCount, truncated, items[], fetchError? }`.
  `totalCount` 는 YouTube 표시 숫자라 **답글이 포함**된다(최상위 개수보다 크다).
- "텍스트로 복사" 블록 끝에 `[댓글]` 섹션 추가.
- 팝업 결과 패널에 `댓글` 행, 수집 기록에 `💬N` 표시.

### Notes
- 실측(2026-12-07): `dQw4w9WgXcQ` 1,000개(51회 요청, 23.2초, 중복 0, `truncated: true`) ·
  `LL5fUknT7aw` 190개(답글 포함 전체 299).
- 본문이 빈 댓글이 가끔 있다(1천 개 중 25개). YouTube 응답 자체가 빈 문자열이다(스티커·이미지 댓글로 추정).
- **YouTube "인기순" 목록은 최상위 댓글을 전부 주지 않는다.** 1천 개 미만인데도 `totalCount` 와 맞지 않는 건 이 때문이다.
  실측 `XJZ3bGT8qtA`(2026-12-07): 인기순 862개 · 최신순 1,079개 → 217개(약 20%)가 인기순에서 빠졌다.
  표시 숫자 1,637 = 최상위 1,079 + 답글. YouTube 가 품질 낮은 댓글(스팸성·무반응)을 인기순에서 거르는 것으로 보인다.
  - **결정: 최신순으로 채우지 않는다.** LLM 요약에 쓸 신호는 인기순 앞쪽에 몰려 있고, 보충분은 반응 없는 댓글이라
    요약에 거의 영향이 없는데 요청 10–50회(10–50초)가 더 든다. 순위(`rank`)도 끝까지 같은 의미로 유지된다.
  - 반응을 빠짐없이 세는 통계(예: 부정 댓글 비율)가 필요해지면 그때 최신순 보충을 옵션으로 추가한다.

## [0.14.1] - 2026-12-03

### Fixed
- **자막을 두 번 긁어 cue 가 2배가 되던 문제.** 자막 패널이 두 개 떠 있으면
  `document.querySelectorAll` 이 양쪽을 모두 긁었다. 수집해 둔 파일 5개 중 **3개가 정확히 2배**였다
  (626→313 · 1526→763 · 626→313). `startSec` 이 한 번 0으로 되돌아가는 것으로 확인된다.
  - 조회 범위를 `ytd-transcript-segment-list-renderer` 한 패널로 좁혔다.
  - `cutAtRestart()` 신설 — `startSec` 이 뒤로 가는 지점에서 자른다. 정상 파일은 그대로 둔다.

## [0.14.0] - 2026-12-03

### Fixed
- **DOM 패널 폴백에서 타임스탬프가 자막 글에 들러붙던 문제.** 화면에는 `1:04` 로 보이지만
  `segment.textContent` 에는 접근성 라벨 `1분 4초` 가 섞여 나와, 기존 `text.startsWith(ts)`
  제거가 통하지 않았다. 실측: 314개 cue 중 **299개 오염 → 1개**(마지막 cue 1건은 정상 범위).
  `stripLeadingTimestamp()` 신설 — `1:04` · `1:02:05` · `39초` · `1분 4초` · `1시간 2분 5초` 를 모두 제거.
- **DOM 폴백 cue 의 `endSec` 이 `startSec` 과 같던 문제.** 패널은 구간 길이를 주지 않는다.
  `fillEndSec()` 신설 — 다음 cue 의 `startSec` 으로 채운다. 실측: **314개 → 1개**.
- `parseTimestampToSec()` 이 한국어 표기를 못 읽던 문제. `1분 4초` 가 **1초**로 계산됐다.

### Notes
- 2026-12-03 기준 YouTube 의 `timedtext` 는 `json3` · `srv3` · 무파라미터 XML **모두 빈 body**(HTTP 200)를
  돌려준다. 콘텐츠 스크립트와 page world 양쪽 모두 동일. 따라서 현재는 **DOM 패널 폴백이 기본 경로**다.
  수집 결과의 `transcript.fetchError` 에 어느 경로로 받았는지 기록된다.

## [0.13.0] - 2026-06-15

### Added
- **텍스트로 복사** 기능. 팝업에 `📋 최근 수집을 텍스트로 복사` 버튼 추가 — LLM 채팅창에
  바로 붙여넣는 텍스트 블록(`[영상제목] / [채널명] / [업로드일시] / [경과시간] / [영상링크] / [자막]`)을
  클립보드로 복사. 자막은 `0:00 …`, 1시간 초과 시 `1:02:05 …` 형식의 타임스탬프 + 텍스트.
- 최근 수집물의 텍스트 블록을 `chrome.storage.local`(`lastCopyText`)에 보관 — 팝업을 다시 열거나
  **단축키로 수집한 영상**도 복사 대상에 포함.
- `export/model.js`에 `composeVideoText(video, transcript)` 추가.

## [0.12.0] - 2026-06-15

### Added
- 업로드 **일시**를 초·타임존까지 보존(예: `2026-05-28T04:21:49-07:00`). 기존에는 팝업이
  날짜(`YYYY-MM-DD`)로만 표시하고 JSON도 정밀도를 활용하지 않았음.
- JSON 출력에 `uploadDateKst`(KST 표시 문자열), `elapsedAtCollection`(수집 시각 기준 경과) 추가.
- 팝업 "업로드" 행을 **KST 시:분:초 + 현재 기준 실시간 경과시간**으로 표시. 수집 기록 도트
  툴팁/메타줄에도 경과시간 노출.
- 공용 유틸 `src/shared/datetime.js`(`formatKst` / `elapsedKorean` / `computeUploadInfo`) 신설.

### Changed
- `video/repository.js`: `publishDate`/`uploadDate` 후보 중 **시각(`T..:..`)이 포함된 값을 우선**
  선택(`pickPreciseDate`)하여 경과시간 계산 정확도 확보.

## [0.11.7] - 이전 (pre-changelog)

CHANGELOG 도입 이전 버전. DOM/캡션 API 기반 메타·자막 수집, 단축키 수집, 수집 기록 패널,
JSON 저장 등 기본 기능 구현.

[0.15.0]: #0150---2026-12-07
[0.14.1]: #0141---2026-12-03
[0.14.0]: #0140---2026-12-03
[0.13.0]: #0130---2026-06-15
[0.12.0]: #0120---2026-06-15
[0.11.7]: #0117---이전-pre-changelog
