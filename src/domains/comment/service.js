// comment/service.js
// 댓글 비즈니스 규칙 — 인기순으로 최상위 댓글을 상한(COMMENT_LIMIT)까지 모은다.
//
// 규칙:
//  - 정렬은 YouTube "인기순"(기본값) 그대로. 1천 개를 넘으면 앞쪽 1천 개만 남는다.
//  - 답글 본문은 모으지 않는다 (replyCount 만 기록) — 답글까지 받으면 요청 수가 폭증.
//  - 중간에 실패하면 그때까지 모은 댓글은 살리고 fetchError 에 사유를 남긴다.
//  - 댓글 실패가 영상 수집 전체를 막지 않는다 (호출측이 그대로 저장).

import { COMMENT_LIMIT, createEmptyCommentSection } from './model.js';
import { postInnertube, extractInitialCommentToken, parseCommentPage } from './repository.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * @param {string} videoId
 * @param {{limit?: number, delayMs?: number, post?: typeof postInnertube, onProgress?: (n:number)=>void}} [opts]
 * @returns {Promise<import('./model.js').CommentSection>}
 */
export async function collectVideoComments(videoId, opts = {}) {
  const limit = opts.limit ?? COMMENT_LIMIT;
  const delayMs = opts.delayMs ?? 120;
  const post = opts.post ?? postInnertube;

  const section = createEmptyCommentSection(videoId);
  section.limit = limit;

  let token;
  try {
    token = extractInitialCommentToken(await post('next', { videoId }));
  } catch (e) {
    section.fetchError = `INITIAL: ${e?.message ?? e}`;
    return section;
  }
  if (!token) {
    section.fetchError = 'NO_COMMENT_SECTION (댓글 사용 중지 또는 섹션 없음)';
    return section;
  }

  const seen = new Set();
  // 페이지당 ~20개. 빈 페이지가 이어지는 이상 상황 대비 안전장치.
  const maxPages = Math.ceil(limit / 10) + 10;

  for (let page = 0; token && page < maxPages; page++) {
    if (page > 0 && delayMs) await sleep(delayMs);
    let parsed;
    try {
      parsed = parseCommentPage(await post('next', { continuation: token }));
    } catch (e) {
      section.fetchError = `PAGE_${page + 1}: ${e?.message ?? e} (부분 수집 ${section.comments.length}개)`;
      break;
    }
    if (parsed.totalCount != null && section.totalCount == null) {
      section.totalCount = parsed.totalCount;
    }
    let leftOver = false;
    for (let i = 0; i < parsed.comments.length; i++) {
      const c = parsed.comments[i];
      if (!c.commentId || seen.has(c.commentId)) continue;
      seen.add(c.commentId);
      section.comments.push({ rank: section.comments.length + 1, ...c });
      if (section.comments.length >= limit) {
        leftOver = i < parsed.comments.length - 1;
        break;
      }
    }
    opts.onProgress?.(section.comments.length);

    if (section.comments.length >= limit) {
      section.truncated = leftOver || Boolean(parsed.nextToken);
      break;
    }
    token = parsed.nextToken;
  }

  return section;
}
