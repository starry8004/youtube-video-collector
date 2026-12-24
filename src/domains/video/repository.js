// video/repository.js
// 영상 메타데이터 접근 — 서버 fetch로 받은 ytInitialPlayerResponse 파싱.
//
// (window.ytInitialPlayerResponse는 SPA 네비게이션 시 stale — shared/page_world.js 참고)

import { fetchYprForVideoId } from '../../shared/page_world.js';

/**
 * 주어진 videoId의 fresh ytInitialPlayerResponse를 가져온다.
 * @param {string} videoId
 * @returns {Promise<object>}
 */
export async function readYtInitialPlayerResponseForVideo(videoId) {
  return await fetchYprForVideoId(videoId);
}

/**
 * 현재 URL에서 videoId 추출. /watch?v=... 와 /shorts/VIDEOID 둘 다 지원.
 * @returns {string|null}
 */
export function parseCurrentVideoIdFromUrl() {
  try {
    const u = new URL(location.href);
    if (u.pathname.startsWith('/watch')) {
      return u.searchParams.get('v');
    }
    if (u.pathname.startsWith('/shorts/')) {
      return u.pathname.split('/')[2] || null;
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * 여러 날짜 후보 중 시각(T..:..)이 포함된 값을 우선 반환.
 * YouTube가 publishDate/uploadDate 중 하나만 초·타임존까지 채우는 경우가 있어,
 * 더 정밀한 값을 골라 경과시간 계산의 정확도를 확보한다.
 * @param {...(string|undefined)} candidates
 * @returns {string}
 */
function pickPreciseDate(...candidates) {
  const vals = candidates.filter(Boolean);
  const withTime = vals.find((v) => /T\d{2}:\d{2}/.test(v));
  return withTime ?? vals[0] ?? '';
}

/**
 * ytInitialPlayerResponse로부터 Video 부분 필드 추출.
 * @param {object} ypr
 * @returns {Partial<import('./model.js').Video>}
 */
export function extractVideoMetaFromYtpr(ypr) {
  const vd = ypr?.videoDetails ?? {};
  const mfr = ypr?.microformat?.playerMicroformatRenderer ?? {};
  const channelId = vd.channelId ?? mfr.externalChannelId ?? '';

  return {
    videoId: vd.videoId ?? '',
    title: vd.title ?? mfr.title?.simpleText ?? '',
    channelName: vd.author ?? mfr.ownerChannelName ?? '',
    channelUrl:
      mfr.ownerProfileUrl ??
      (channelId ? `https://www.youtube.com/channel/${channelId}` : ''),
    videoUrl: vd.videoId ? `https://www.youtube.com/watch?v=${vd.videoId}` : '',
    // 초·타임존 포함 ISO를 그대로 보존 (날짜로 깎지 않음)
    uploadDate: pickPreciseDate(mfr.publishDate, mfr.uploadDate),
    durationSec: parseInt(vd.lengthSeconds ?? '0', 10),
    // 더보기 원문. 화면에선 링크가 "…/r..." 로 잘려 보이지만 여기엔 전체 주소가 들어 있다.
    description: vd.shortDescription ?? mfr.description?.simpleText ?? '',
    viewCount: toIntOrNull(vd.viewCount ?? mfr.viewCount),
    keywords: Array.isArray(vd.keywords) ? vd.keywords : [],
    category: mfr.category ?? '',
  };
}

function toIntOrNull(v) {
  const n = parseInt(v ?? '', 10);
  return Number.isFinite(n) ? n : null;
}
