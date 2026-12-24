// comment/repository.js
// 댓글 데이터 접근 — YouTube InnerTube `/youtubei/v1/next` 응답 요청·파싱.
//
// 흐름 (2026-12-07 실측):
//   1. next({videoId})        → 댓글 섹션(sectionIdentifier='comment-item-section')의 첫 continuation 토큰
//   2. next({continuation})   → 댓글 20개 + 다음 토큰. 기본 정렬이 "인기순"(sortMenu selected)
//   3. 댓글 본문은 frameworkUpdates.entityBatchUpdate.mutations 의 commentEntityPayload 에 있고,
//      스레드(commentThreadRenderer.commentViewModel)는 commentKey 로 그것을 가리킨다.
//   구형 응답(commentThreadRenderer.comment.commentRenderer)도 폴백으로 읽는다.

/**
 * page world 에서 InnerTube POST 실행 (background 경유).
 * ytcfg 의 INNERTUBE_CONTEXT 를 쓰고 쿠키는 보내지 않는다 (공개 데이터, 로그인 헤더 불일치 회피).
 * @param {string} endpoint - 예: 'next'
 * @param {object} body     - context 를 뺀 요청 본문
 * @returns {Promise<object>}
 */
export async function postInnertube(endpoint, body) {
  const resp = await chrome.runtime.sendMessage({ type: 'PAGE_INNERTUBE_POST', endpoint, body });
  if (!resp?.ok) throw new Error(`INNERTUBE_${resp?.error ?? 'FAILED'}`);
  if (resp.status >= 400) throw new Error(`INNERTUBE_HTTP_${resp.status}`);
  return resp.json;
}

/** 객체 트리를 깊이 우선으로 돌며 visit(node) 가 값을 돌려주면 그 값을 반환. */
function findDeep(node, visit) {
  if (!node || typeof node !== 'object') return undefined;
  const hit = visit(node);
  if (hit !== undefined) return hit;
  for (const k of Object.keys(node)) {
    const r = findDeep(node[k], visit);
    if (r !== undefined) return r;
  }
  return undefined;
}

function tokenOf(continuationItemRenderer) {
  const r = continuationItemRenderer ?? {};
  return (
    r.continuationEndpoint?.continuationCommand?.token ??
    r.button?.buttonRenderer?.command?.continuationCommand?.token ??
    null
  );
}

/**
 * next({videoId}) 응답에서 댓글 섹션의 첫 continuation 토큰을 찾는다.
 * 댓글이 꺼진 영상이면 null.
 * @param {object} nextResponse
 * @returns {string|null}
 */
export function extractInitialCommentToken(nextResponse) {
  const section = findDeep(nextResponse, (n) =>
    n.itemSectionRenderer?.sectionIdentifier === 'comment-item-section'
      ? n.itemSectionRenderer
      : undefined
  );
  if (!section) return null;
  const token = findDeep(section, (n) =>
    n.continuationItemRenderer ? tokenOf(n.continuationItemRenderer) ?? undefined : undefined
  );
  return token ?? null;
}

/**
 * YouTube 축약 숫자 표기를 정수로. "7.4만"→74000, "1.2천"→1200, "3억", "1.2K", "1,234", "" → 0
 * @param {string} text
 * @returns {number}
 */
export function parseCountText(text) {
  const m = String(text ?? '').replace(/,/g, '').match(/(\d+(?:\.\d+)?)\s*([천만억KMB])?/i);
  if (!m) return 0;
  const mult = { '천': 1e3, '만': 1e4, '억': 1e8, k: 1e3, m: 1e6, b: 1e9 }[
    (m[2] ?? '').toLowerCase()
  ] ?? 1;
  return Math.round(parseFloat(m[1]) * mult);
}

function runsText(t) {
  if (!t) return '';
  if (typeof t === 'string') return t;
  if (t.simpleText) return t.simpleText;
  if (Array.isArray(t.runs)) return t.runs.map((r) => r.text ?? '').join('');
  if (typeof t.content === 'string') return t.content;
  return '';
}

/** 신형: commentViewModel + entity mutations → Comment */
function commentFromViewModel(vm, entities, toolbarStates) {
  const ent = entities.get(vm.commentKey);
  if (!ent) return null;
  const p = ent.properties ?? {};
  const tb = ent.toolbar ?? {};
  const state = toolbarStates.get(vm.toolbarStateKey ?? p.toolbarStateKey);
  const likeText = tb.likeCountNotliked ?? '';
  return {
    commentId: p.commentId ?? vm.commentId ?? '',
    author: ent.author?.displayName ?? p.authorButtonA11y ?? '',
    authorChannelId: ent.author?.channelId ?? '',
    isCreator: Boolean(ent.author?.isCreator),
    isPinned: Boolean(vm.pinnedText),
    isHearted: state?.heartState === 'TOOLBAR_HEART_STATE_HEARTED',
    text: p.content?.content ?? '',
    likeCount: parseCountText(likeText),
    likeCountText: likeText.trim(),
    replyCount: parseCountText(tb.replyCount),
    publishedTime: p.publishedTime ?? '',
  };
}

/** 구형: commentRenderer → Comment */
function commentFromLegacyRenderer(cr) {
  const likeText = runsText(cr.voteCount);
  return {
    commentId: cr.commentId ?? '',
    author: runsText(cr.authorText),
    authorChannelId: cr.authorEndpoint?.browseEndpoint?.browseId ?? '',
    isCreator: Boolean(cr.authorIsChannelOwner),
    isPinned: Boolean(cr.pinnedCommentBadge),
    isHearted: Boolean(cr.actionButtons?.commentActionButtonsRenderer?.creatorHeart
      ?.creatorHeartRenderer?.isHearted),
    text: runsText(cr.contentText),
    likeCount: parseCountText(likeText),
    likeCountText: likeText.trim(),
    replyCount: Number(cr.replyCount ?? 0),
    publishedTime: runsText(cr.publishedTimeText),
  };
}

/**
 * next({continuation}) 응답 한 페이지를 파싱.
 * @param {object} resp
 * @returns {{comments: Omit<import('./model.js').Comment,'rank'>[], nextToken: string|null, totalCount: number|null}}
 */
export function parseCommentPage(resp) {
  const entities = new Map();
  const toolbarStates = new Map();
  for (const m of resp?.frameworkUpdates?.entityBatchUpdate?.mutations ?? []) {
    const p = m.payload ?? {};
    if (p.commentEntityPayload) entities.set(m.entityKey, p.commentEntityPayload);
    if (p.engagementToolbarStateEntityPayload) {
      toolbarStates.set(m.entityKey, p.engagementToolbarStateEntityPayload);
    }
  }

  const comments = [];
  let nextToken = null;
  let totalCount = null;

  const actions = [
    ...(resp?.onResponseReceivedEndpoints ?? []),
    ...(resp?.onResponseReceivedActions ?? []),
  ];
  for (const a of actions) {
    const cmd = a.reloadContinuationItemsCommand ?? a.appendContinuationItemsAction;
    for (const item of cmd?.continuationItems ?? []) {
      if (item.commentsHeaderRenderer) {
        const txt = runsText(item.commentsHeaderRenderer.countText);
        if (txt) totalCount = parseCountText(txt);
      } else if (item.commentThreadRenderer) {
        const th = item.commentThreadRenderer;
        const vm = th.commentViewModel?.commentViewModel;
        const c = vm
          ? commentFromViewModel(vm, entities, toolbarStates)
          : th.comment?.commentRenderer
            ? commentFromLegacyRenderer(th.comment.commentRenderer)
            : null;
        if (c) comments.push(c);
      } else if (item.continuationItemRenderer) {
        nextToken = tokenOf(item.continuationItemRenderer) ?? nextToken;
      }
    }
  }

  return { comments, nextToken, totalCount };
}
