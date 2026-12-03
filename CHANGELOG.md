# Changelog

이 파일은 `youtube-video-collector`의 버전별 변경 이력을 기록합니다.
형식은 [Keep a Changelog](https://keepachangelog.com/ko/1.1.0/)를 따르며,
버전은 [유의적 버전(SemVer)](https://semver.org/lang/ko/)을 사용합니다.

> 변경 시 규칙: 코드 변경 → 이 파일에 항목 추가 → `manifest.json`의 `version` 동기화.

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

[0.14.1]: #0141---2026-12-03
[0.14.0]: #0140---2026-12-03
[0.13.0]: #0130---2026-06-15
[0.12.0]: #0120---2026-06-15
[0.11.7]: #0117---이전-pre-changelog
