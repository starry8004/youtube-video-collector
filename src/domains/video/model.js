// video/model.js
// 영상(video) 도메인의 개념 정의 — 영상 단위 메타데이터.

/**
 * @typedef {Object} Video
 * @property {string} videoId       - YouTube video ID
 * @property {string} title         - 영상 제목
 * @property {string} channelName   - 채널명
 * @property {string} channelUrl    - 채널 URL
 * @property {string} videoUrl      - 영상 URL (https://www.youtube.com/watch?v=...)
 * @property {string} uploadDate    - 업로드 일시 (ISO 8601, 초·타임존 포함. 예: 2026-05-28T04:21:49-07:00)
 * @property {number} durationSec   - 영상 길이 (초)
 * @property {string} collectedAt   - ISO 8601 수집 시각
 */

export function createEmptyVideo(videoId) {
  return {
    videoId,
    title: '',
    channelName: '',
    channelUrl: '',
    videoUrl: `https://www.youtube.com/watch?v=${videoId}`,
    uploadDate: '',
    durationSec: 0,
    collectedAt: new Date().toISOString(),
  };
}
