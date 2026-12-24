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
  video.descriptionLinks = parseDescriptionLinks(video.description);
  video.chapters = parseDescriptionChapters(video.description);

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

const TIMESTAMP_RE = /^\s*(?:(\d{1,2}):)?(\d{1,2}):(\d{2})\s*[-–—:|·]?\s*(.+?)\s*$/;
const URL_RE = /https?:\/\/[^\s<>"')\]]+/g;

/**
 * 설명란에서 목차 줄("00:00 제목", "1:02:05 - 제목")을 뽑는다.
 * YouTube 챕터 규칙과 같게, 0:00 으로 시작하고 시간이 늘어나는 줄이 3개 이상일 때만 목차로 본다.
 * 그 외에는 본문 속 우연한 시각 표기일 수 있어 빈 배열.
 * @param {string} description
 * @returns {Array<{startSec:number, timestamp:string, title:string}>}
 */
export function parseDescriptionChapters(description) {
  const out = [];
  for (const line of String(description ?? '').split('\n')) {
    const m = line.match(TIMESTAMP_RE);
    if (!m) continue;
    const startSec = (parseInt(m[1] ?? '0', 10) * 3600) + parseInt(m[2], 10) * 60 + parseInt(m[3], 10);
    if (out.length > 0 && startSec <= out[out.length - 1].startSec) continue;
    out.push({ startSec, timestamp: line.trim().split(/\s/)[0], title: m[4] });
  }
  if (out.length < 3 || out[0].startSec !== 0) return [];
  return out;
}

/**
 * 설명란의 링크를 뽑는다. label 은 같은 줄에서 링크 앞쪽 글(예: "Tailscale (두 컴퓨터 모두)").
 * 같은 주소는 한 번만.
 * @param {string} description
 * @returns {Array<{url:string, label:string}>}
 */
export function parseDescriptionLinks(description) {
  const seen = new Set();
  const out = [];
  for (const line of String(description ?? '').split('\n')) {
    for (const m of line.matchAll(URL_RE)) {
      const url = m[0].replace(/[.,;:!?]+$/, '');
      if (seen.has(url)) continue;
      seen.add(url);
      const label = line.slice(0, m.index).replace(/[\s:：\-–—|·]+$/, '').trim();
      out.push({ url, label });
    }
  }
  return out;
}
