// playlist/service.js
// 재생목록 비즈니스 규칙 — 식별, 수집 흐름 조립, 검증.

import { createEmptyPlaylist } from './model.js';
import {
  parsePlaylistIdFromUrl,
  scrapeVideoRefs,
  scrapePlaylistMeta,
  savePlaylist,
} from './repository.js';

/**
 * 현재 페이지에서 재생목록을 수집해 저장한다.
 * 영상 단위 메타/자막 수집은 video / transcript 도메인이 담당.
 * @param {string} currentUrl
 * @returns {Promise<import('./model.js').Playlist>}
 */
export async function collectPlaylistFromCurrentPage(currentUrl) {
  const playlistId = parsePlaylistIdFromUrl(currentUrl);
  if (!playlistId) {
    throw new Error('PLAYLIST_ID_NOT_FOUND: URL에 list= 파라미터가 없습니다.');
  }

  const playlist = createEmptyPlaylist(playlistId);

  const meta = scrapePlaylistMeta();
  playlist.playlistTitle = meta.playlistTitle;
  playlist.ownerChannelName = meta.ownerChannelName;

  playlist.videos = await scrapeVideoRefs();

  if (playlist.videos.length === 0) {
    throw new Error('NO_VIDEOS_FOUND: 재생목록에서 영상을 찾지 못했습니다. (선택자 변경 가능성)');
  }

  await savePlaylist(playlist);
  return playlist;
}
