// src/shared/datetime.js
// 업로드 일시 포맷 + 경과시간 계산 — 모두 KST(Asia/Seoul) 기준.
//
// 배경: ytInitialPlayerResponse의 microformat.publishDate/uploadDate는
//   "2026-05-28T04:21:49-07:00"처럼 초·타임존까지 포함한 ISO 8601을 준다.
//   이 정밀도를 날짜로 깎지 말고 그대로 살려 표시/저장한다.

/**
 * ISO 8601 문자열을 KST 기준 사람이 읽는 문자열로 변환.
 * 예: "2026-05-28T04:21:49-07:00" → "2026. 5. 28. 오후 8:21:49"
 * @param {string} iso
 * @returns {string} 변환 실패 시 ''
 */
export function formatKst(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' });
}

/**
 * 두 시각 사이 경과를 "N일 N시간 N분 전" 형식으로.
 * @param {string} fromIso        과거 시각(업로드 ISO)
 * @param {string|number|Date} [now]  기준 시각 (기본: 현재)
 * @returns {string} 계산 불가 시 ''
 */
export function elapsedKorean(fromIso, now) {
  if (!fromIso) return '';
  const up = new Date(fromIso);
  if (Number.isNaN(up.getTime())) return '';
  const ref = now == null ? new Date() : new Date(now);
  if (Number.isNaN(ref.getTime())) return '';

  const ms = ref.getTime() - up.getTime();
  if (ms < 0) return '방금 (업로드 시각이 미래로 표기됨)';

  const d = Math.floor(ms / 86400000);
  const h = Math.floor((ms % 86400000) / 3600000);
  const m = Math.floor((ms % 3600000) / 60000);
  return `${d}일 ${h}시간 ${m}분 전`;
}

/**
 * 업로드 ISO로부터 표시/저장용 정보 묶음 생성.
 * @param {string} uploadIso
 * @param {string|number|Date} [now]
 * @returns {{iso:string, kst:string, elapsed:string}}
 */
export function computeUploadInfo(uploadIso, now) {
  return {
    iso: uploadIso || '',
    kst: formatKst(uploadIso),
    elapsed: elapsedKorean(uploadIso, now),
  };
}
