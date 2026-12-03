// transcript/repository.js
// 자막 데이터 접근 — DOM이 아닌 YouTube 내부 캡션 API를 직접 호출한다.
//
// 핵심 설계: 자막 버튼/패널 DOM은 영상마다 크게 다르므로 의도적으로 의존하지 않는다.
// 대신 ytInitialPlayerResponse.captions.playerCaptionsTracklistRenderer.captionTracks[]
// 에서 baseUrl을 얻어 fetch — 같은 origin이라 쿠키 자동 전달.
//
// 응답 포맷 폴백 체인 (YouTube가 영상/시간대별로 다르게 줌):
//   1. baseUrl + &fmt=json3   → JSON ({ events: [...] })
//   2. baseUrl + &fmt=srv3    → JSON 대체
//   3. baseUrl (무파라미터)    → XML (<transcript><text start=...>)
// 빈 body 받으면 다음 포맷으로 자동 재시도.
//
// YPR은 page-world에 있어 콘텐츠 스크립트에서 직접 접근 불가. shared/page_world.js가 우회.

import { fetchYprForVideoId } from '../../shared/page_world.js';

/**
 * @typedef {Object} CaptionTrackInfo
 * @property {string} baseUrl
 * @property {string} languageCode
 * @property {string} name
 * @property {string} kind           - 'asr' = 자동생성, '' = 수동
 * @property {boolean} isTranslatable
 */

/**
 * 주어진 videoId의 fresh YPR에서 자막 트랙 목록 추출.
 * videoId 기준으로 캐싱되어 video 도메인과 같은 YPR을 공유.
 * @param {string} videoId
 * @returns {Promise<CaptionTrackInfo[]>}
 */
export async function listCaptionTracks(videoId) {
  const ypr = await fetchYprForVideoId(videoId);
  const tracks =
    ypr?.captions?.playerCaptionsTracklistRenderer?.captionTracks ?? [];

  return tracks.map((t) => ({
    baseUrl: t.baseUrl ?? '',
    languageCode: t.languageCode ?? '',
    name: t.name?.simpleText ?? t.name?.runs?.[0]?.text ?? '',
    kind: t.kind ?? '',
    isTranslatable: Boolean(t.isTranslatable),
  }));
}

/**
 * 선호 언어에 맞는 자막 트랙 선택.
 * 우선순위: 수동(preferred) > 자동(preferred) > 수동(any) > 자동(any) > 첫 트랙.
 * @param {CaptionTrackInfo[]} tracks
 * @param {string} preferredLanguage
 * @returns {CaptionTrackInfo|null}
 */
export function pickPreferredTrack(tracks, preferredLanguage) {
  if (!tracks.length) return null;

  const matchLang = (code) =>
    code === preferredLanguage || code.startsWith(preferredLanguage + '-');

  const manualPref = tracks.find((t) => matchLang(t.languageCode) && t.kind !== 'asr');
  if (manualPref) return manualPref;

  const autoPref = tracks.find((t) => matchLang(t.languageCode) && t.kind === 'asr');
  if (autoPref) return autoPref;

  const anyManual = tracks.find((t) => t.kind !== 'asr');
  if (anyManual) return anyManual;

  const anyAuto = tracks.find((t) => t.kind === 'asr');
  if (anyAuto) return anyAuto;

  return tracks[0];
}

// ──────────────────────────────────────────────────────────────
// 캡션 fetch — 다중 포맷 폴백
// ──────────────────────────────────────────────────────────────

function appendParam(url, key, value) {
  return url + (url.includes('?') ? '&' : '?') + `${key}=${value}`;
}

async function fetchRawText(url) {
  // credentials는 same-origin 기본 — content script가 youtube.com에서 호출되므로 쿠키 자동.
  // 'include'는 CORS preflight를 유발할 수 있어 피함.
  const resp = await fetch(url);
  if (!resp.ok) {
    throw new Error(`HTTP_${resp.status}:${resp.statusText}`);
  }
  return await resp.text();
}

/**
 * background를 거쳐 page world에서 fetch — 콘텐츠 스크립트 fetch가 빈 응답을
 * 받는 경우(YouTube가 pot 토큰 / 세션 컨텍스트를 요구) 우회용.
 */
async function fetchRawTextInPageWorld(url) {
  const resp = await chrome.runtime.sendMessage({ type: 'PAGE_FETCH_TEXT', url });
  if (!resp?.ok) {
    throw new Error(`PAGE_WORLD_${resp?.error ?? 'FAILED'}`);
  }
  if (resp.status && resp.status >= 400) {
    throw new Error(`HTTP_${resp.status}`);
  }
  return resp.text ?? '';
}

/**
 * 콘텐츠 스크립트 fetch → 빈 응답이거나 실패면 page world fetch로 재시도.
 * @param {string} url
 * @returns {Promise<{text: string, via: 'cs' | 'page'}>}
 */
async function fetchWithFallback(url) {
  // 1차: content script context
  try {
    const text = await fetchRawText(url);
    if (text?.trim()) return { text, via: 'cs' };
  } catch (_csErr) {
    // 폴백으로 진행
  }
  // 2차: page world context (YouTube 페이지 컨텍스트와 동일한 권한/쿠키/토큰)
  const text = await fetchRawTextInPageWorld(url);
  return { text: text ?? '', via: 'page' };
}

function parseJson3(text) {
  const data = JSON.parse(text);
  const events = data?.events ?? [];
  return events
    .map((ev) => {
      const startMs = ev.tStartMs ?? 0;
      const durMs = ev.dDurationMs ?? 0;
      const t = (ev.segs ?? [])
        .map((s) => s.utf8 ?? '')
        .join('')
        .replace(/\n/g, ' ')
        .trim();
      return {
        startSec: Math.round((startMs / 1000) * 1000) / 1000,
        endSec: Math.round(((startMs + durMs) / 1000) * 1000) / 1000,
        text: t,
      };
    })
    .filter((c) => c.text);
}

let _entityDecoder = null;
function decodeHtmlEntities(s) {
  if (!_entityDecoder) {
    _entityDecoder = document.createElement('textarea');
  }
  _entityDecoder.innerHTML = s;
  return _entityDecoder.value;
}

function parseXmlTranscript(xmlText) {
  const parser = new DOMParser();
  const doc = parser.parseFromString(xmlText, 'application/xml');
  const nodes = doc.querySelectorAll('text');
  return Array.from(nodes)
    .map((node) => {
      const start = parseFloat(node.getAttribute('start') ?? '0');
      const dur = parseFloat(node.getAttribute('dur') ?? '0');
      const raw = node.textContent ?? '';
      const text = decodeHtmlEntities(raw).replace(/\n/g, ' ').trim();
      return {
        startSec: Math.round(start * 1000) / 1000,
        endSec: Math.round((start + dur) * 1000) / 1000,
        text,
      };
    })
    .filter((c) => c.text);
}

/**
 * caption track의 baseUrl로부터 cue 배열을 가져온다.
 * 포맷 폴백 체인: json3 → srv3(JSON 변종) → 무파라미터(XML).
 * @param {string} baseUrl
 * @returns {Promise<import('./model.js').TranscriptCue[]>}
 */
export async function fetchTrackAsCues(baseUrl) {
  if (!baseUrl) throw new Error('CAPTION_BASEURL_EMPTY');

  const attempts = [
    { label: 'json3', url: appendParam(baseUrl, 'fmt', 'json3'), parse: parseJson3 },
    { label: 'srv3',  url: appendParam(baseUrl, 'fmt', 'srv3'),  parse: parseJson3 },
    { label: 'xml',   url: baseUrl,                              parse: parseXmlTranscript },
  ];

  const errors = [];
  for (const { label, url, parse } of attempts) {
    try {
      const { text, via } = await fetchWithFallback(url);
      const trimmed = text?.trim() ?? '';
      if (!trimmed) {
        errors.push(`${label}[${via}]: empty body`);
        continue;
      }
      const cues = parse(text);
      if (cues.length > 0) return cues;
      errors.push(`${label}[${via}]: parsed 0 cues (len=${trimmed.length}, preview="${trimmed.slice(0, 60)}")`);
    } catch (e) {
      errors.push(`${label}: ${String(e?.message ?? e)}`);
    }
  }

  throw new Error(`CAPTION_FETCH_FAILED_ALL: ${errors.join(' | ')}`);
}

// ──────────────────────────────────────────────────────────────
// DOM 패널 폴백 — captionTracks API가 모두 빈 응답일 때만 사용
// ──────────────────────────────────────────────────────────────

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * 타임스탬프 문자열을 초로 변환.
 * 지원 표기: "0:15", "1:23:45" (화면 표시) / "15초", "1분 4초", "1시간 2분 5초" (접근성 라벨)
 */
function parseTimestampToSec(ts) {
  const raw = (ts ?? '').trim();
  if (!raw) return 0;

  // 한국어 표기 — 접근성 라벨이 이 형태로 나온다
  const ko = raw.match(/(?:(\d+)\s*시간)?\s*(?:(\d+)\s*분)?\s*(?:(\d+)\s*초)?/);
  if (ko && (ko[1] || ko[2] || ko[3])) {
    return (+(ko[1] || 0)) * 3600 + (+(ko[2] || 0)) * 60 + (+(ko[3] || 0));
  }

  const parts = raw.split(':').map((p) => parseInt(p, 10));
  if (parts.length === 0 || parts.some(Number.isNaN)) return 0;
  if (parts.length === 1) return parts[0];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return 0;
}

/**
 * 자막 글 앞에 들러붙은 타임스탬프를 제거한다.
 * 화면에는 "1:04" 로 보이지만 segment.textContent 에는 접근성 라벨 "1분 4초" 가
 * 섞여 나오는 경우가 있어, 두 표기를 모두 지운다. 둘 다 붙은 경우도 있어 반복한다.
 * @param {string} text
 * @param {string} ts  타임스탬프 엘리먼트에서 읽은 값 (있으면 우선 제거)
 */
function stripLeadingTimestamp(text, ts) {
  let out = (text ?? '').replace(/\s+/g, ' ').trim();
  const TS_PATTERN =
    /^(?:\d{1,2}(?::\d{2}){1,2}|(?:\d+\s*시간)?\s*(?:\d+\s*분)?\s*\d+\s*초)\s*/;
  for (let i = 0; i < 3; i += 1) {
    const before = out;
    if (ts && out.startsWith(ts)) out = out.slice(ts.length).trim();
    out = out.replace(TS_PATTERN, '').trim();
    if (out === before) break;
  }
  return out;
}

/**
 * endSec 이 비어 있는 cue 들을 다음 cue 의 startSec 으로 채운다.
 * DOM 패널은 구간 길이를 주지 않으므로 이렇게 복원한다.
 * @param {Array<{startSec:number, endSec:number, text:string}>} cues
 */
function fillEndSec(cues) {
  for (let i = 0; i < cues.length; i += 1) {
    const next = cues[i + 1];
    if (next && next.startSec > cues[i].startSec) {
      cues[i].endSec = next.startSec;
    }
  }
  return cues;
}

/**
 * 자막 패널이 두 개 떠 있으면 같은 자막을 두 번 긁는다.
 * (실측: 626개 중 313개가 같은 내용의 반복, startSec 이 한 번 0으로 되돌아감)
 * startSec 이 뒤로 가는 지점에서 자른다.
 * @param {Array<{startSec:number}>} cues
 */
function cutAtRestart(cues) {
  for (let i = 1; i < cues.length; i += 1) {
    if (cues[i].startSec < cues[i - 1].startSec) return cues.slice(0, i);
  }
  return cues;
}

/**
 * 자막 패널의 segment들을 cue 배열로 변환.
 * 2가지 YouTube 레이아웃 지원:
 *   1. 새 디자인 (2026~): transcript-segment-view-model (web component)
 *      - timestamp: div.ytwTranscriptSegmentViewModelTimestamp (leaf)
 *      - text: 형제 div (class 이름 비공식, segment.textContent에서 timestamp 제거 방식 사용)
 *   2. 구 디자인 (Polymer): ytd-transcript-segment-renderer
 *      - timestamp: .segment-timestamp
 *      - text: .segment-text
 * @returns {import('./model.js').TranscriptCue[]}
 */
function readDomCues() {
  // ── 새 디자인 우선 시도 ───────────────────────────────────
  // 패널이 두 개 떠 있을 수 있어 하나로 범위를 좁힌다
  const panel =
    document.querySelector('ytd-transcript-segment-list-renderer') ||
    document.querySelector('ytd-transcript-renderer') ||
    document;
  const newSegments = panel.querySelectorAll('transcript-segment-view-model');
  if (newSegments.length > 0) {
    const built = Array.from(newSegments)
      .map((seg) => {
        const tsEl =
          seg.querySelector('.ytwTranscriptSegmentViewModelTimestamp') ||
          seg.querySelector('[class*="Timestamp"]');
        const ts = tsEl?.textContent?.trim() ?? '';
        // segment의 전체 텍스트에서 timestamp prefix 제거하는 방식이
        // 내부 text element class 이름 변경에 가장 견고함.
        const text = stripLeadingTimestamp(seg.textContent ?? '', ts);
        const startSec = parseTimestampToSec(ts);
        return { startSec, endSec: startSec, text };
      })
      .filter((c) => c.text);
    return fillEndSec(cutAtRestart(built));
  }

  // ── 구 디자인 fallback ────────────────────────────────────
  const oldRenderers = panel.querySelectorAll('ytd-transcript-segment-renderer');
  if (oldRenderers.length === 0) return [];

  const oldBuilt = Array.from(oldRenderers)
    .map((r) => {
      const tsEl =
        r.querySelector('.segment-timestamp') ||
        r.querySelector('[class*="timestamp"]');
      const textEl =
        r.querySelector('.segment-text') ||
        r.querySelector('yt-formatted-string.segment-text') ||
        r.querySelector('yt-formatted-string') ||
        r.querySelector('[class*="segment-text"]');
      const ts = tsEl?.textContent?.trim() ?? '';
      const text = stripLeadingTimestamp(textEl?.textContent ?? '', ts);
      const startSec = parseTimestampToSec(ts);
      return { startSec, endSec: startSec, text };
    })
    .filter((c) => c.text);
  return fillEndSec(cutAtRestart(oldBuilt));
}

/**
 * "스크립트 표시" / "Show transcript" 버튼을 찾아 클릭. 다양한 위치 시도.
 * @returns {Promise<boolean>} 클릭 성공 여부
 */
async function tryOpenTranscriptPanel() {
  // 영상 설명을 먼저 펼쳐야 버튼이 노출되는 케이스가 많음.
  const expandBtn =
    document.querySelector('tp-yt-paper-button#expand') ||
    document.querySelector('#expand') ||
    document.querySelector('ytd-text-inline-expander #expand');
  if (expandBtn && expandBtn.offsetParent !== null) {
    expandBtn.click();
    await sleep(400);
  }

  // 1) "스크립트 표시" 직링크 버튼 (펼친 설명 하단에 종종 있음)
  const directButtons = [
    ...document.querySelectorAll('button[aria-label*="스크립트"]'),
    ...document.querySelectorAll('button[aria-label*="ranscript" i]'),
    ...document.querySelectorAll('ytd-button-renderer button'),
    ...document.querySelectorAll('yt-button-shape button'),
  ];
  const directBtn = directButtons.find((b) => {
    const label = (b.getAttribute('aria-label') ?? '') + ' ' + (b.textContent ?? '');
    return /스크립트\s*표시|show\s*transcript|transcript/i.test(label);
  });
  if (directBtn) {
    directBtn.click();
    return true;
  }

  // 2) 3-dot 메뉴 → 스크립트 표시 (직링크 없을 때)
  const moreBtn =
    document.querySelector('ytd-watch-metadata #button-shape button[aria-label*="자세히"]') ||
    document.querySelector('ytd-watch-metadata button[aria-label*="More" i]') ||
    document.querySelector('ytd-menu-renderer button');
  if (moreBtn) {
    moreBtn.click();
    await sleep(400);
    const menuItems = [
      ...document.querySelectorAll('ytd-menu-service-item-renderer'),
      ...document.querySelectorAll('tp-yt-paper-item'),
    ];
    const transcriptItem = menuItems.find((el) => {
      const t = el.textContent ?? '';
      return /스크립트|transcript/i.test(t);
    });
    if (transcriptItem) {
      transcriptItem.click();
      return true;
    }
    // 메뉴 닫기 (다음 시도 방해 방지)
    document.body.click();
  }

  return false;
}

/**
 * 자막 segment들이 DOM에 나타나고 안정화될 때까지 적응형 polling.
 *
 * 단계:
 *   1. initialGrace (10초): 첫 cue 등장 기다림. 0개로 끝나면 빠른 실패.
 *   2. 로딩 추적: cue count가 변하는 동안 계속 대기 (lazy 렌더링).
 *   3. 안정화 (1초): count 1초 동안 동일 → 로딩 완료로 판정.
 *   4. maxWait (30초): 강제 ceiling. partial이라도 반환.
 *
 * Brave 같은 느린 브라우저에서도 끝까지 기다리되, 자막 없는 영상은 빠르게 실패.
 *
 * @param {{initialGraceMs?:number, stableMs?:number, maxWaitMs?:number}} [opts]
 */
async function waitForDomCues(opts = {}) {
  const initialGraceMs = opts.initialGraceMs ?? 10_000;
  const stableMs = opts.stableMs ?? 1_000;
  const maxWaitMs = opts.maxWaitMs ?? 30_000;
  const pollMs = 400;

  const start = Date.now();
  let firstCueAt = 0;
  let lastCount = -1;
  let stableSince = 0;

  while (Date.now() - start < maxWaitMs) {
    const cues = readDomCues();
    const now = Date.now();

    if (cues.length === 0) {
      // 첫 cue 등장 전. initialGrace 초과면 빠른 포기.
      if (!firstCueAt && now - start > initialGraceMs) {
        return [];
      }
    } else {
      if (!firstCueAt) firstCueAt = now;
      if (cues.length === lastCount) {
        if (now - stableSince >= stableMs) return cues;
      } else {
        lastCount = cues.length;
        stableSince = now;
      }
    }

    await sleep(pollMs);
  }

  // maxWait 도달 — partial이라도 반환
  return readDomCues();
}

/**
 * DOM 자막 패널을 열고 segment들을 긁어 cue 배열로 반환.
 * @param {{timeoutMs?: number}} [opts]
 * @returns {Promise<import('./model.js').TranscriptCue[]>}
 */
export async function scrapeTranscriptFromDomPanel(_opts = {}) {
  // 이미 패널이 열려있으면 바로 긁기 (사용자가 수동 prewarm한 경우)
  let cues = readDomCues();
  if (cues.length > 0) return cues;

  const opened = await tryOpenTranscriptPanel();
  if (!opened) {
    throw new Error('DOM_PANEL_BUTTON_NOT_FOUND');
  }

  // 적응형 대기 (Brave 등 느린 환경 고려). default: 10s grace + 30s max.
  cues = await waitForDomCues();
  if (cues.length === 0) {
    throw new Error('DOM_PANEL_NO_SEGMENTS_AFTER_OPEN');
  }
  return cues;
}
