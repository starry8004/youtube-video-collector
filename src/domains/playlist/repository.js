// playlist/repository.js
// 재생목록 데이터 접근 — YouTube 페이지 DOM scrape + chrome.storage 저장.
//
// 주의: YouTube DOM은 가상 스크롤이라 모든 영상을 로드하려면 끝까지 스크롤해야 한다.
// 선택자는 YT 리디자인에 취약하므로 fallback을 다단계로 둔다.

/**
 * 현재 URL에서 재생목록 ID를 추출한다.
 * @param {string} url
 * @returns {string|null}
 */
export function parsePlaylistIdFromUrl(url) {
  try {
    const u = new URL(url);
    return u.searchParams.get('list');
  } catch {
    return null;
  }
}

/**
 * 가상 스크롤된 재생목록을 끝까지 펼친다.
 * idle 라운드(영상 개수 변화 없음)가 maxIdleRounds 회 연속이면 종료.
 * @param {{maxIdleRounds?: number, pauseMs?: number, timeoutMs?: number}} [opts]
 */
async function autoScrollToEnd(opts = {}) {
  const maxIdleRounds = opts.maxIdleRounds ?? 3;
  const pauseMs = opts.pauseMs ?? 800;
  const timeoutMs = opts.timeoutMs ?? 60_000;

  const startedAt = Date.now();
  let lastCount = -1;
  let idleRounds = 0;

  while (idleRounds < maxIdleRounds) {
    if (Date.now() - startedAt > timeoutMs) break;

    const count = document.querySelectorAll('ytd-playlist-video-renderer').length;
    if (count === lastCount) {
      idleRounds += 1;
    } else {
      idleRounds = 0;
      lastCount = count;
    }
    window.scrollTo(0, document.documentElement.scrollHeight);
    await new Promise((r) => setTimeout(r, pauseMs));
  }
}

/**
 * 재생목록 페이지에서 영상 ID 목록을 순서대로 추출한다.
 * 호출처: content script (DOM 접근 가능 환경).
 * @returns {Promise<{videoId: string, position: number}[]>}
 */
export async function scrapeVideoRefs() {
  await autoScrollToEnd();

  const rows = document.querySelectorAll('ytd-playlist-video-renderer');
  const refs = [];
  rows.forEach((row, idx) => {
    const link =
      row.querySelector('a#video-title') ||
      row.querySelector('a[href*="watch?v="]');
    if (!link) return;

    const href = link.getAttribute('href') || '';
    const m = href.match(/[?&]v=([\w-]{11})/);
    if (!m) return;

    refs.push({
      videoId: m[1],
      position: idx + 1,
    });
  });
  return refs;
}

/**
 * 재생목록의 메타데이터(제목, 소유 채널명)를 추출한다.
 * 신/구 레이아웃 모두 대응하기 위해 다단계 fallback.
 * @returns {{playlistTitle: string, ownerChannelName: string}}
 */
export function scrapePlaylistMeta() {
  const titleEl =
    document.querySelector('ytd-playlist-header-renderer yt-formatted-string.title') ||
    document.querySelector('yt-page-header-view-model h1') ||
    document.querySelector('yt-dynamic-sizing-formatted-string') ||
    document.querySelector('#title yt-formatted-string') ||
    document.querySelector('h1');

  const channelEl =
    document.querySelector('ytd-playlist-byline-renderer yt-formatted-string a') ||
    document.querySelector('yt-content-metadata-view-model a[href^="/@"]') ||
    document.querySelector('yt-content-metadata-view-model a[href^="/channel"]') ||
    document.querySelector('#owner-text a, #owner a');

  return {
    playlistTitle: (titleEl?.textContent ?? '').trim(),
    ownerChannelName: (channelEl?.textContent ?? '').trim(),
  };
}

/**
 * chrome.storage.local에 재생목록을 저장한다.
 * @param {import('./model.js').Playlist} playlist
 */
export async function savePlaylist(playlist) {
  await chrome.storage.local.set({ [`playlist:${playlist.playlistId}`]: playlist });
}

/**
 * 저장된 재생목록을 로드한다.
 * @param {string} playlistId
 * @returns {Promise<import('./model.js').Playlist|null>}
 */
export async function loadPlaylist(playlistId) {
  const key = `playlist:${playlistId}`;
  const result = await chrome.storage.local.get(key);
  return result[key] ?? null;
}
