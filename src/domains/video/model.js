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
 * @property {string} description   - 설명란(더보기) 원문. 링크는 잘리지 않은 전체 주소 (v0.16.0)
 * @property {Array<{url:string, label:string}>} descriptionLinks - 설명란의 링크 (label = 같은 줄 앞쪽 글)
 * @property {Array<{startSec:number, timestamp:string, title:string}>} chapters - 설명란 목차(타임스탬프 줄)
 * @property {number|null} viewCount - 조회수
 * @property {string[]} keywords    - 업로더가 단 태그
 * @property {string} category      - YouTube 카테고리 (예: "Science & Technology")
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
    description: '',
    descriptionLinks: [],
    chapters: [],
    viewCount: null,
    keywords: [],
    category: '',
    collectedAt: new Date().toISOString(),
  };
}
