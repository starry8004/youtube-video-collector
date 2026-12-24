// comment/model.js
// 댓글(comment) 도메인의 개념 정의 — 영상의 최상위 댓글 목록.

/** 한 영상에서 모을 최상위 댓글 상한. 넘으면 인기순 앞쪽만 남긴다. */
export const COMMENT_LIMIT = 1000;

/**
 * @typedef {Object} Comment
 * @property {number}  rank          - 인기순 순서 (1부터)
 * @property {string}  commentId
 * @property {string}  author        - 표시 이름 (예: "@handle")
 * @property {string}  authorChannelId
 * @property {boolean} isCreator     - 영상 업로더 본인 댓글
 * @property {boolean} isPinned      - 고정 댓글
 * @property {boolean} isHearted     - 업로더가 하트 누름
 * @property {string}  text
 * @property {number}  likeCount     - 좋아요 수 (YouTube 축약 표기 "7.4만"을 환산한 근사치)
 * @property {string}  likeCountText - 원본 표기 (예: "7.4만")
 * @property {number}  replyCount    - 답글 수 (답글 본문은 수집하지 않음)
 * @property {string}  publishedTime - 상대 표기 (예: "3일 전", "(수정됨)" 포함 가능)
 */

/**
 * @typedef {Object} CommentSection
 * @property {string}    videoId
 * @property {string}    sortOrder      - 'top' (YouTube "인기순")
 * @property {number}    limit          - 수집 상한
 * @property {number|null} totalCount   - 영상에 표시된 전체 댓글 수 (답글 포함). 모르면 null
 * @property {boolean}   truncated      - 상한에 걸려 잘렸는지
 * @property {Comment[]} comments
 * @property {string}    collectedAt
 * @property {string}    [fetchError]   - 실패/부분 수집 사유
 */

export function createEmptyCommentSection(videoId) {
  return {
    videoId,
    sortOrder: 'top',
    limit: COMMENT_LIMIT,
    totalCount: null,
    truncated: false,
    comments: [],
    collectedAt: new Date().toISOString(),
  };
}
