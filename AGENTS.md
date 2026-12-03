# AGENTS.md — youtube-video-collector

## 프로젝트 정체성

YouTube **시청 페이지**(/watch?v=... 또는 /shorts/...)에서 현재 영상의
**제목 / 채널명 / 영상 URL / 업로드 일자 / 자막 스크립트**를 수집해
**영상별 JSON 파일**로 저장하는 Chrome Extension (Manifest V3).

진짜 가치는 **자막을 LLM에 넣어 요약**하는 다운스트림 워크플로이며, 이 확장앱은
그 입력 데이터 수집을 담당한다. 사용자는 피드/재생목록을 탐색하다 "이거 정리하고 싶은데"
싶은 영상에서 한 번 클릭으로 JSON을 받는다.

- 단위는 **영상 1개**. YouTube의 "다음 영상" 버튼으로 자연스럽게 순회 가능.
- `playlist` 도메인은 deferred — 미래 batch 모드용 스캐폴드.
- 기존 `youtube-collector` / `youtube-to-sheets-extension` (MV2, Sheets)와 다름.
- 기존 `youtube-transcript-copier`(단일 .js)와 달리 정식 MV3 확장 + 메타+JSON.

---

## [A] DDD 도메인 구조 원칙 (절대 규칙)

### 1. 도메인 폴더
비즈니스 개념 단위로 폴더를 분리한다. 현재 도메인:

```
src/domains/
  playlist/      — 재생목록 자체 (재생목록ID, 영상목록 추출, 메타)
  video/         — 영상 메타데이터 (제목, 채널명, URL, 업로드일자)
  transcript/    — 자막 스크립트 (언어, 시간축, 텍스트)
  export/        — JSON 파일 저장 / 다운로드
```

### 2. 각 도메인은 반드시 3개 파일로 구성한다

- `model.js` → 개념 정의 (데이터 구조 / 타입)
- `repository.js` → 데이터 접근 (DOM scrape, chrome.storage, fetch, 파일 IO)
- `service.js` → 비즈니스 규칙 처리 (조립, 검증, 변환)

### 3. 네이밍은 비즈니스 언어와 일치시킨다

| ❌ 금지 | ✅ 사용 |
|---|---|
| `dataProcessor` | `playlistService` |
| `handleStuff` | `collectVideoMeta` |
| `helper.js` | `transcriptRepository` |
| `genericUtil` | `exportService` |

### 4. 도메인 간 의존성은 최소화한다

- `playlist` → `video` → `transcript` → `export` 단방향 흐름이 기본.
- 역방향(`video`가 `playlist`를 import) 금지.
- 공유 유틸이 필요하면 `src/shared/`에 두되, 비즈니스 로직은 절대 두지 않는다.

### 5. 새 기능 추가 절차 (랄프루프 ①~④ 적용 전 선행 단계)

1. 해당 도메인 폴더의 `model.js / repository.js / service.js`를 **먼저 읽는다**
2. 기존 패턴(네이밍, 구조, 에러 처리)을 파악한다
3. **동일한 패턴**으로 기능을 추가한다
4. 다른 도메인 파일은 건드리지 않는다

---

## [B] 랄프루프 실행 원칙 (모든 작업 필수)

모든 작업은 아래 4가지를 반드시 포함한다:

1. **① 목표 (What)** — 1~3줄로 명확히 서술. 도메인 / 입력값 / 출력값 포함.
2. **② 완료 조건 (Done Condition)** — 검증 가능한 체크리스트. "잘 되면" 금지.
3. **③ 실패 처리 (Fail Handling)** — `error_log.md` 기록 → 재시도 → N회 실패 시 `STOP.md` 작성 후 중단.
4. **④ 결과물 저장 (Output)** — 모든 결과는 파일로 저장. 채팅 응답만으로 끝내지 않는다.

### 실패 로그 형식 (`error_log.md` append)

```
## [YYYY-MM-DD HH:MM] <작업명> — 시도 N/M
- 도메인: <playlist | video | transcript | export>
- 파일: <경로>
- 원인: <한 줄>
- 조치: <수정 내용>
```

### 중단 로그 형식 (`STOP.md` overwrite)

```
# STOP — <작업명>
- 발생일시: YYYY-MM-DD HH:MM
- 실패 횟수: N/N
- 마지막 원인: <한 줄>
- 다음 단계 제안: <한 줄>
```

---

## [C] Chrome Extension 특수 규칙

- **Manifest V3 고정.** MV2 API 사용 금지.
- **Service Worker는 비영속.** 전역 상태에 의존하지 않는다. 영속이 필요하면 `chrome.storage.local`.
- **`localStorage` 금지** (service worker에서 미지원). `chrome.storage.local` 사용.
- **`axios` 금지.** 네이티브 `fetch` 사용 (모노레포 루트 규칙).
- **버전 증가 필수.** 기능 변경 시 `manifest.json`의 `version` 반드시 올린다.
- **변경 로그 필수.** 기능 변경 시 `CHANGELOG.md`에 항목을 추가하고 `manifest.json` 버전과 동기화한다.
- **ES module 임포트:** `background.js`는 `manifest.json`의 `"background": { "type": "module" }` 설정으로 `src/domains/**`를 import. content script는 import 제한이 있으므로 빌드 없이 갈 경우 IIFE 또는 단일 파일 번들 패턴 사용.
- 콘텐츠 스크립트 ↔ 백그라운드 통신은 `chrome.runtime.sendMessage`.
- target URL은 `manifest.json`의 `content_scripts[].matches`에서 관리.

---

## [D] 결과물 저장 경로 규약

| 종류 | 경로 |
|---|---|
| 도메인 코드 | `src/domains/<domain>/{model,repository,service}.js` |
| 공유 유틸 | `src/shared/` (비즈니스 로직 금지) |
| 코드 리뷰 보고서 | `docs/reviews/review_report_YYYY-MM-DD.md` |
| 기술부채 보고서 | `docs/tech-debt/tech_debt_report.md` |
| 기술부채 해결 계획 | `docs/tech-debt/tech_debt_plan.md` |
| 실행 실패 로그 | `error_log.md` (루트, append) |
| 중단 사유 | `STOP.md` (루트, overwrite) |
| 수집 결과(JSON) | 사용자가 지정한 다운로드 폴더 (extension default downloads) |

---

## [E] 모노레포 규칙 상속

루트 [AGENTS.md](../AGENTS.md)의 Chrome Extension Common Patterns 및 Golden Rules를
**전부 상속**한다. 충돌 시 루트 규칙이 우선한다.

특히:
- 시크릿(API 키 등)은 절대 커밋 금지
- 새 기능 시 manifest 버전 증가
- Encoding은 UTF-8

---

## [F] 작업 입력 템플릿 (사용자가 매번 요청 시)

```
## 작업 도메인: [playlist | video | transcript | export]
## 요청 기능: [구체적 기능명]

### ① 목표 (What)
### ② 완료 조건 (Done Condition)
### ③ 실패 처리 (Fail Handling)
### ④ 결과물 저장 (Output)
```
