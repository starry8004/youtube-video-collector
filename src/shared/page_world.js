// src/shared/page_world.js
// 현재 영상의 ytInitialPlayerResponse(YPR)를 가져오는 헬퍼.
//
// 중요한 발견 (2026-05-24):
//   YouTube의 window.ytInitialPlayerResponse는 페이지 최초 로드 시점의 영상으로
//   고정되며, SPA 네비게이션('다음 영상' 클릭)에는 갱신되지 않는다.
//   → window 직접 읽기 방식은 다음 영상에서 stale data를 줌 (제목 그대로, 자막 URL stale).
//
//   따라서 background가 매번 https://www.youtube.com/watch?v=ID 를 fetch해서
//   서버가 반환하는 fresh YPR을 추출하여 사용. videoId 기준 캐시.

let _cachedYpr = null;
let _cachedVideoId = null;

/**
 * 주어진 videoId의 ytInitialPlayerResponse를 가져온다 (서버 fetch 기반).
 * @param {string} videoId
 * @param {{forceRefresh?: boolean}} [opts]
 * @returns {Promise<object>}
 */
export async function fetchYprForVideoId(videoId, opts = {}) {
  if (!videoId) throw new Error('VIDEO_ID_REQUIRED');

  if (!opts.forceRefresh && _cachedYpr && _cachedVideoId === videoId) {
    return _cachedYpr;
  }

  const resp = await chrome.runtime.sendMessage({
    type: 'FETCH_YPR_FOR_VIDEO_ID',
    videoId,
  });
  if (!resp?.ok) {
    throw new Error(resp?.error ?? 'FETCH_YPR_FAILED');
  }
  if (!resp.ypr) {
    throw new Error('FETCH_YPR_NULL');
  }

  _cachedYpr = resp.ypr;
  _cachedVideoId = videoId;
  return resp.ypr;
}

/**
 * 캐시 무효화 (수동).
 */
export function clearYprCache() {
  _cachedYpr = null;
  _cachedVideoId = null;
}
