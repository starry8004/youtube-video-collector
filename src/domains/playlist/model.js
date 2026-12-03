// playlist/model.js
// 재생목록(playlist) 도메인의 개념 정의.
// 재생목록은 하나 이상의 영상을 순서 있게 포함한다.

/**
 * @typedef {Object} Playlist
 * @property {string} playlistId       - YouTube playlist ID (URL의 list= 파라미터)
 * @property {string} playlistTitle    - 재생목록 제목
 * @property {string} ownerChannelName - 재생목록 소유 채널명
 * @property {string} playlistUrl      - 재생목록 URL
 * @property {VideoRef[]} videos       - 영상 참조 목록 (메타데이터는 video 도메인이 보유)
 * @property {string} collectedAt      - ISO 8601 수집 시각
 */

/**
 * @typedef {Object} VideoRef
 * @property {string} videoId  - YouTube video ID
 * @property {number} position - 재생목록 내 순번 (1-based)
 */

export function createEmptyPlaylist(playlistId) {
  return {
    playlistId,
    playlistTitle: '',
    ownerChannelName: '',
    playlistUrl: `https://www.youtube.com/playlist?list=${playlistId}`,
    videos: [],
    collectedAt: new Date().toISOString(),
  };
}
