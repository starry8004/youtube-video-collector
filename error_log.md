# error_log.md — 랄프루프 실패 기록

작업이 실패할 때마다 아래 형식으로 **append** 한다.
3회 연속 실패 시 `STOP.md`를 작성하고 중단한다.

---

## 형식

```
## [YYYY-MM-DD HH:MM] <작업명> — 시도 N/M
- 도메인: <playlist | video | transcript | export>
- 파일: <경로>
- 원인: <한 줄>
- 조치: <수정 내용>
```

---

<!-- 이 아래로 실제 실패 기록을 추가한다 -->
