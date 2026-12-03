// video/service.js
// 영상 비즈니스 규칙 — 현재 시청 페이지의 영상 메타 조립 + 필수 필드 검증.

import { createEmptyVideo } from './model.js';
import {
  readYtInitialPlayerResponseForVideo,
  parseCurrentVideoIdFromUrl,
  extractVideoMetaFromYtpr,
} from './repository.js';

// 사용자 요구: LLM 요약 시 제목/채널/링크는 반드시 있어야 함.
const REQUIRED_FIELDS = ['videoId', 'title', 'channelName', 'videoUrl'];

/**
 * 현재 시청 페이지의 영상 메타를 수집한다.
 * 필수 필드(제목/채널/링크) 누락 시 throw.
 * 호출처: content script.
 * @returns {Promise<import('./model.js').Video>}
 */
export async function collectCurrentVideo() {
  const urlVideoId = parseCurrentVideoIdFromUrl();
  if (!urlVideoId) {
    throw new Error(
      'VIDEO_ID_NOT_FOUND: 시청 페이지(/watch?v=... 또는 /shorts/...)가 아닙니다.'
    );
  }

  const ypr = await readYtInitialPlayerResponseForVideo(urlVideoId);
  if (!ypr) {
    throw new Error(
      'YTPR_NOT_FOUND: 서버에서 ytInitialPlayerResponse를 가져오지 못함.'
    );
  }

  const base = createEmptyVideo(urlVideoId);
  const meta = extractVideoMetaFromYtpr(ypr);
  // URL의 videoId가 권위 있음
  const video = { ...base, ...meta, videoId: urlVideoId };

  const missing = findMissingRequiredFields(video);
  if (missing.length > 0) {
    throw new Error(`REQUIRED_FIELDS_MISSING:${missing.join(',')}`);
  }

  return video;
}

/**
 * 필수 필드 검증. 결손 시 필드명 배열 반환 (빈 배열이면 OK).
 * @param {import('./model.js').Video} video
 * @returns {string[]}
 */
export function findMissingRequiredFields(video) {
  return REQUIRED_FIELDS.filter((k) => !video[k]);
}
