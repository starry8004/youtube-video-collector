# youtube-video-collector

YouTube 시청 페이지에서 **현재 영상**의 메타데이터 + 자막을 JSON 파일 한 개로 저장하는 Chrome Extension (Manifest V3).

LLM 요약 파이프라인의 **데이터 수집 단계** 도구. 피드/재생목록 탐색하다 정리하고 싶은 영상에서
한 번 클릭으로 JSON을 받고, 다음 영상은 YouTube 자체의 "다음" 버튼으로 이동 후 다시 클릭.

## 수집 항목 (per video)

- 영상 제목 (`title`)
- 채널명 (`channelName`) + 채널 URL (`channelUrl`)
- 영상 URL (`videoUrl`)
- 업로드 일시 (`uploadDate`) — **초·타임존 포함 ISO 8601** (예: `2026-05-28T04:21:49-07:00`)
  - `uploadDateKst` — KST 표시 문자열 (예: `2026. 5. 28. 오후 8:21:49`)
  - `elapsedAtCollection` — 수집 시각 기준 경과 (예: `17일 14시간 17분 전`)
- 영상 길이 (`durationSec`)
- 자막 스크립트 (`transcript`) — 시간축 cues + LLM ingestion용 `fullText`
- 설명란(더보기) (`description` · `descriptionLinks` · `chapters`) — 잘리지 않은 링크 전체 주소, 목차 자동 분리. 조회수·카테고리·태그도 함께.
- 댓글 (`comments`) — **인기순 최상위 댓글, 최대 1천 개**. 작성자·본문·좋아요·답글 수·작성 시점·고정/하트 여부.
  답글 본문은 수집하지 않음. `totalCount`(YouTube 표시 숫자)는 답글 포함.

자막 추출은 YouTube 내부 캡션 API(`captionTracks → &fmt=json3`)를 먼저 시도합니다.

> ⚠️ **2026-12 기준** YouTube 는 이 주소에 빈 응답(HTTP 200, 본문 0바이트)을 돌려줍니다.
> `json3` · `srv3` · 무파라미터 XML 모두, 콘텐츠 스크립트와 page world 양쪽 모두 같습니다.
> 그래서 현재는 **DOM 자막 패널 폴백이 실질적인 기본 경로**입니다.
> 어느 경로로 받았는지는 결과 JSON 의 `transcript.fetchError` 에 기록됩니다
> (`API failed, used DOM panel …` = 폴백으로 성공).

## 수집하는 방법 (3가지)

- **화면 안 버튼** (v0.17.0, v0.18.0부터 떠 있는 막대) — 영상 화면 오른쪽 아래 `⠿ 이 영상 수집`. `⠿`를 끌어서 옮기면 위치 기억. 팝업 없이 저장까지. 옆에 상태 글자
  (대기 / 수집 중… / 완료 / 이미 수집됨 / 실패: 이유). 자동화 도구용 고정 id: `#yvc-collect-current`, `#yvc-status`(`data-state`).
  이미 수집한 영상은 저장하지 않고 "이미 수집됨" → 버튼이 `다시 수집`으로 바뀜.
- **툴바 팝업** — `현재 영상 수집 → JSON 저장`.
- **단축키** — `chrome://extensions/shortcuts` 에서 등록.

## 출력 방식

1. **JSON 저장** — `현재 영상 수집 → JSON 저장` (기본). 위 항목 전체를 평탄한 JSON으로.
2. **텍스트로 복사** — `📋 최근 수집을 텍스트로 복사`. LLM 채팅창에 바로 붙여넣는 텍스트 블록
   (`[영상제목] / [채널명] / [업로드일시] / [경과시간] / [조회수] / [영상링크] / [설명] / [자막] / [댓글]`). 단축키로 수집한
   영상도 복사 대상에 포함됨.

## 도메인 구조 (DDD)

```
src/domains/
  video/         — 현재 영상 메타데이터 (ytInitialPlayerResponse 파싱)
  transcript/    — 자막 (captionTracks → json3 fetch)
  comment/       — 댓글 (InnerTube /youtubei/v1/next, 인기순 최대 1천 개)
  export/        — JSON 파일 저장 / 다운로드
  playlist/      — (deferred) 미래 batch 모드용 스캐폴드
```

각 도메인은 `model.js / repository.js / service.js`로 구성.
공용 유틸은 `src/shared/`(예: `datetime.js` — KST 포맷·경과시간).
자세한 규칙은 [AGENTS.md](./AGENTS.md), 변경 이력은 [CHANGELOG.md](./CHANGELOG.md) 참조.

## 작업 방법론

DDD 도메인 구조 + 랄프루프(Ralph Loop) 실행 원칙.
모든 작업은 `① 목표 / ② 완료 조건 / ③ 실패 처리 / ④ 결과물 저장` 4단계.

- 실패 로그: `error_log.md`
- 중단 사유: `STOP.md`
- 리뷰: `docs/reviews/`
- 기술부채: `docs/tech-debt/`

## 설치

1. 이 저장소에서 초록색 **`Code` → `Download ZIP`** 으로 받아 압축을 풉니다
   (또는 `git clone`)
2. Chrome → `chrome://extensions/` → 개발자 모드 ON
3. **"압축해제된 확장 프로그램을 로드"** → 압축 푼 폴더 선택
4. 시청 페이지(`youtube.com/watch?v=...` 또는 `youtube.com/shorts/...`)에서 팝업 열기
5. "현재 영상 수집 → JSON 저장" 클릭

저장 경로

```
Downloads/youtube-video-collector/<videoId>_<title>_<수집시각KST>.json   ← 단독 수집
Downloads/youtube-video-collector/<재생목록명>/<NNN_title>_<수집시각>.json  ← 재생목록 컨텍스트
```

자막을 못 받은 경우 파일명 끝에 `_NO_TRANSCRIPT` 가 붙습니다. LLM 에 잘못 넣는 사고를 막기 위한 표시입니다.

## 진단 도구

- [tools/probe_watch_page.js](./tools/probe_watch_page.js) — 시청 페이지에서 메타/자막 가용성 검증 (다양한 영상 타입 테스트용)
- [tools/probe_selectors.js](./tools/probe_selectors.js) — (deferred) 재생목록 페이지 DOM 셀렉터 검증

## 차별점

| 기존 프로젝트 | 본 프로젝트 |
|---|---|
| `youtube-collector` (MV2, 단일 영상 → Sheets) | MV3, **시청 페이지 1클릭 → JSON** |
| `youtube-to-sheets-extension` (MV2, → Sheets) | Sheets 의존성 없음, 로컬 파일 |
| `youtube-transcript-copier` (단일 .js, 자막만) | 정식 MV3 확장 + 메타 + 자막 통합 |
