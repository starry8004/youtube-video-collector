// popup.js — extension popup UI (entry point)
// 역할: 시청 페이지 판별 → "수집" 트리거 → content script 보장 주입 후 메시지 전달.
// 도메인 로직은 직접 호출하지 않는다.

const $status = document.getElementById('status');
const $btn = document.getElementById('btn-collect');
const $btnCopy = document.getElementById('btn-copy-text');
const $log = document.getElementById('log');
const $meta = document.getElementById('meta');
const $lang = document.getElementById('lang');

const LAST_COPY_KEY = 'lastCopyText';

let activeTabId = null;
let activeVideoId = null;

function log(msg) {
  const line = document.createElement('div');
  line.textContent = `[${new Date().toLocaleTimeString()}] ${msg}`;
  $log.prepend(line);
}

function setStatus(text, kind = '') {
  $status.textContent = text;
  $status.className = `status ${kind}`.trim();
}

async function sendToTab(tabId, message) {
  return new Promise((resolve) => {
    chrome.tabs.sendMessage(tabId, message, (resp) => {
      if (chrome.runtime.lastError) {
        resolve({ ok: false, error: chrome.runtime.lastError.message });
      } else {
        resolve(resp ?? { ok: false, error: 'EMPTY_RESPONSE' });
      }
    });
  });
}

/**
 * content.js가 탭에 주입되어 있는지 확인하고, 없으면 강제 주입한다.
 * 확장앱 설치 이전부터 열려있던 YouTube 탭이나, content_scripts 자동 주입 실패 시 대응.
 * content.js의 __YPC_CONTENT_LOADED__ 가드로 중복 주입 안전.
 */
async function ensureContentScript(tabId) {
  const ping = await sendToTab(tabId, { type: 'PING' });
  if (ping?.ok) return true;

  try {
    await chrome.scripting.executeScript({
      target: { tabId },
      files: ['content.js'],
    });
    log('content.js 주입 완료');
    // 주입 직후 한 번 더 PING으로 가용 확인
    const ping2 = await sendToTab(tabId, { type: 'PING' });
    return Boolean(ping2?.ok);
  } catch (e) {
    log(`content.js 주입 실패: ${e?.message ?? e}`);
    return false;
  }
}

function detectVideoIdFromTabUrl(url) {
  try {
    const u = new URL(url);
    if (u.pathname.startsWith('/watch')) return u.searchParams.get('v');
    if (u.pathname.startsWith('/shorts/')) return u.pathname.split('/')[2] || null;
    return null;
  } catch {
    return null;
  }
}

async function onCollectClick() {
  if (!activeTabId) return;
  $btn.disabled = true;
  setStatus('수집 중... (인기 댓글 최대 1천 개 포함, 20–30초 걸릴 수 있음)');
  log(`COLLECT_CURRENT_VIDEO 전송 (videoId=${activeVideoId}, lang=${$lang.value})`);

  // content script 보장
  const ready = await ensureContentScript(activeTabId);
  if (!ready) {
    setStatus('content script 주입 실패 — 탭을 새로고침해 주세요.', 'err');
    $btn.disabled = false;
    return;
  }

  const resp = await sendToTab(activeTabId, {
    type: 'COLLECT_CURRENT_VIDEO',
    preferredLanguage: $lang.value,
  });

  if (!resp?.ok) {
    setStatus(`실패: ${resp?.error ?? 'unknown'}`, 'err');
    log(`실패: ${resp?.error}`);
    $btn.disabled = false;
    return;
  }

  const s = resp.summary;
  $meta.hidden = false;
  const $label = document.getElementById('last-label');
  if ($label) $label.hidden = false;
  $meta.innerHTML = renderMeta(s, resp.filename);

  // 상단 상태 — 자막 실패면 명시적으로 warning 톤
  const reds = countRed(s);
  if (reds > 0) setStatus(`⚠ 저장됨 (${reds}개 항목 누락)`, 'warn');
  else setStatus('✓ 저장 완료', 'ok');

  log(`✓ ${s.title} — cues=${s.transcriptCues}, lang=${s.transcriptLanguage || '-'}, 댓글=${s.commentCount ?? 0}`);
  await refreshCopyButton();
  $btn.disabled = false;
}

// ──────────────────────────────────────────────────────────────
// 텍스트로 복사 — 최근 수집 영상을 LLM 붙여넣기용 텍스트 블록으로
// (background가 storage[lastCopyText]에 보관. 단축키 수집분도 포함)
// ──────────────────────────────────────────────────────────────

async function getLastCopy() {
  try {
    const { [LAST_COPY_KEY]: last } = await chrome.storage.local.get(LAST_COPY_KEY);
    return last && last.text ? last : null;
  } catch {
    return null;
  }
}

async function refreshCopyButton() {
  if (!$btnCopy) return;
  const last = await getLastCopy();
  $btnCopy.classList.remove('copied');
  if (last) {
    $btnCopy.disabled = false;
    $btnCopy.textContent = '📋 최근 수집을 텍스트로 복사';
    $btnCopy.title = `복사 대상: ${last.title || last.videoId || ''}`;
  } else {
    $btnCopy.disabled = true;
    $btnCopy.textContent = '📋 텍스트로 복사 (수집 기록 없음)';
    $btnCopy.title = '먼저 영상을 수집하세요';
  }
}

async function onCopyTextClick() {
  const last = await getLastCopy();
  if (!last) return;
  try {
    await navigator.clipboard.writeText(last.text);
    $btnCopy.classList.add('copied');
    $btnCopy.textContent = '✓ 복사됨';
    log(`📋 텍스트 복사: ${last.title || last.videoId}`);
    setTimeout(refreshCopyButton, 1500);
  } catch (e) {
    setStatus(`복사 실패: ${e?.message ?? e}`, 'err');
    log(`복사 실패: ${e?.message ?? e}`);
  }
}

// ──────────────────────────────────────────────────────────────
// 수집 결과 렌더링 — 항목별 신호등 인디케이터
// ──────────────────────────────────────────────────────────────

function fmtDuration(sec) {
  if (!sec) return '';
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  if (m >= 60) {
    const h = Math.floor(m / 60);
    return `${h}:${String(m % 60).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${m}:${String(s).padStart(2, '0')}`;
}

// 업로드 일시(ISO) → KST 표시 문자열. (src/shared/datetime.js의 popup용 인라인 사본)
function fmtUploadKst(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' });
}

// 업로드 ISO → "현재" 기준 "N일 N시간 N분 전". popup 열 때마다 실시간 재계산.
function fmtElapsed(iso) {
  if (!iso) return '';
  const up = new Date(iso);
  if (Number.isNaN(up.getTime())) return '';
  const ms = Date.now() - up.getTime();
  if (ms < 0) return '방금';
  const d = Math.floor(ms / 86400000);
  const h = Math.floor((ms % 86400000) / 3600000);
  const m = Math.floor((ms % 3600000) / 60000);
  return `${d}일 ${h}시간 ${m}분 전`;
}

function escapeHtmlMeta(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * 수집 결과를 항목별 인디케이터로 렌더.
 * 🟢 정상 / 🟡 주의(DOM 폴백 등) / 🔴 실패(누락/에러) / ⚪ 정보 없음
 */
function renderMeta(s, filename) {
  const rows = [];

  // 메타 필드들 (모두 필수)
  rows.push(mkRow(s.title,       '제목',   '제목 누락'));
  rows.push(mkRow(s.channelName, '채널',   '채널명 누락'));
  rows.push(mkRow(s.videoUrl,    '링크',   '링크 누락', 'mono'));

  // 업로드 — KST 시:분:초 + 현재 기준 실시간 경과시간
  const upKst = fmtUploadKst(s.uploadDate);
  if (upKst) {
    const el = fmtElapsed(s.uploadDate);
    rows.push({ ind: '🟢', lbl: '업로드', val: `${upKst}${el ? `  ·  ${el}` : ''}` });
  } else {
    rows.push({ ind: '🔴', lbl: '업로드', val: '(업로드일자 누락)', cls: 'err' });
  }

  rows.push(mkRow(fmtDuration(s.durationSec), '길이', '길이 정보 없음'));

  // 설명란(더보기) — 예전 기록(필드 없음)은 표시 안 함. 설명이 없는 영상도 있어 빨강 대신 회색
  if (s.descriptionLength !== undefined) {
    if (s.descriptionLength > 0) {
      const extra = [
        s.descriptionLinks ? `링크 ${s.descriptionLinks}` : '',
        s.chapterCount ? `목차 ${s.chapterCount}` : '',
      ].filter(Boolean).join(' · ');
      rows.push({ ind: '🟢', lbl: '설명', val: `${s.descriptionLength.toLocaleString('ko-KR')}자${extra ? ' · ' + extra : ''}` });
    } else {
      rows.push({ ind: '⚪', lbl: '설명', val: '설명란 비어 있음', cls: 'muted' });
    }
  }

  // 자막 — 4단계 상태
  let trInd, trVal, trCls = '';
  if (s.hasTranscript) {
    const usedDom = String(s.transcriptError ?? '').includes('DOM panel');
    trInd = usedDom ? '🟡' : '🟢';
    const auto = s.transcriptIsAuto ? ' auto' : '';
    const lang = s.transcriptLanguage || '?';
    trVal = `${s.transcriptCues} cues (${lang}${auto})${usedDom ? ' · DOM 폴백' : ' · API'}`;
  } else if (s.transcriptError) {
    trInd = '🔴';
    trVal = `실패: ${(s.transcriptError || '').slice(0, 100)}`;
    trCls = 'err';
  } else {
    trInd = '⚪';
    trVal = '자막 트랙 없음 (영상이 자막 미보유)';
    trCls = 'muted';
  }
  rows.push({ ind: trInd, lbl: '자막', val: trVal, cls: trCls });

  // 댓글 — 인기순 최대 1천 개. 예전 기록(필드 없음)은 표시 안 함
  if (s.commentCount !== undefined) {
    const total = s.commentTotal != null ? ` / 답글 포함 전체 ${Number(s.commentTotal).toLocaleString('ko-KR')}` : '';
    if (s.commentCount > 0) {
      const partial = s.commentError ? ' · 부분 수집' : '';
      rows.push({
        ind: s.commentError ? '🟡' : '🟢',
        lbl: '댓글',
        val: `${s.commentCount}개 (인기순${s.commentTruncated ? ', 1천 개에서 자름' : ''}${total})${partial}`,
      });
    } else if (s.commentError) {
      const off = String(s.commentError).startsWith('NO_COMMENT_SECTION');
      rows.push(off
        ? { ind: '⚪', lbl: '댓글', val: '댓글 사용 중지 또는 없음', cls: 'muted' }
        : { ind: '🟡', lbl: '댓글', val: `실패: ${String(s.commentError).slice(0, 100)}`, cls: 'err' });
    } else {
      rows.push({ ind: '⚪', lbl: '댓글', val: '댓글 없음', cls: 'muted' });
    }
  }

  // 파일 경로 (인디케이터는 📁)
  rows.push({ ind: '📁', lbl: '파일', val: filename, cls: 'mono' });

  // 상단 종합 상태
  const reds = rows.filter((r) => r.ind === '🔴').length;
  const yellows = rows.filter((r) => r.ind === '🟡').length;
  const fieldRows = rows.filter((r) => r.ind !== '📁'); // 파일은 통계에서 제외
  const okCount = fieldRows.filter((r) => r.ind === '🟢').length;

  let summary;
  if (reds > 0) {
    summary = `<div class="summary err">🔴 ${reds}개 항목 실패 / ${okCount}개 정상 — 자막 없이 메타만 저장됨</div>`;
  } else if (yellows > 0) {
    summary = `<div class="summary warn">🟡 ${yellows}개 주의 / ${okCount}개 정상 — 전체 저장 완료</div>`;
  } else {
    summary = `<div class="summary ok">🟢 모두 정상 — ${fieldRows.length}개 항목 OK</div>`;
  }

  const rowsHtml = rows
    .map(
      (r) =>
        `<div class="row"><span class="ind">${r.ind}</span><span class="lbl">${r.lbl}</span><span class="val${r.cls ? ' ' + r.cls : ''}">${escapeHtmlMeta(r.val)}</span></div>`
    )
    .join('');

  return summary + rowsHtml;
}

function mkRow(value, label, missingMsg, cls = '') {
  if (value) {
    return { ind: '🟢', lbl: label, val: value, cls };
  }
  return { ind: '🔴', lbl: label, val: `(${missingMsg})`, cls: 'err' };
}

function countRed(s) {
  let n = 0;
  if (!s.title) n++;
  if (!s.channelName) n++;
  if (!s.videoUrl) n++;
  if (!s.uploadDate) n++;
  if (!s.hasTranscript && s.transcriptError) n++;
  return n;
}

/**
 * Storage의 log entry 포맷을 renderMeta가 기대하는 summary 포맷으로 변환.
 */
function logEntryToSummary(e) {
  return {
    videoId: e.videoId,
    title: e.title,
    channelName: e.channelName,
    videoUrl: e.videoUrl,
    uploadDate: e.uploadDate,
    durationSec: e.durationSec,
    descriptionLength: e.descriptionLength,
    descriptionLinks: e.descriptionLinks,
    chapterCount: e.chapterCount,
    hasTranscript: (e.transcriptCues ?? 0) > 0,
    transcriptCues: e.transcriptCues ?? 0,
    transcriptLanguage: e.transcriptLanguage,
    transcriptIsAuto: e.transcriptIsAuto,
    transcriptError: e.fetchError ?? null,
    commentCount: e.commentCount,
    commentTotal: e.commentTotal ?? null,
    commentTruncated: e.commentTotal != null && e.commentCount >= 1000,
    commentError: e.commentError ?? null,
  };
}

/**
 * popup 열 때 또는 새 수집 발생 시, 가장 최근 log entry를 메타 패널에 표시.
 */
async function showLatestEntryInMeta() {
  try {
    const { [LOG_KEY]: log = [] } = await chrome.storage.local.get(LOG_KEY);
    const $label = document.getElementById('last-label');
    if (log.length === 0) {
      if ($label) $label.hidden = true;
      $meta.hidden = true;
      return;
    }
    const latest = log[0];
    if ($label) $label.hidden = false;
    $meta.hidden = false;
    $meta.innerHTML = renderMeta(logEntryToSummary(latest), latest.filename);
  } catch {}
}

async function restoreLanguagePreference() {
  try {
    const { preferredLanguage } = await chrome.storage.local.get('preferredLanguage');
    if (preferredLanguage) {
      $lang.value = preferredLanguage;
    }
  } catch {}
}

function persistLanguagePreference() {
  chrome.storage.local.set({ preferredLanguage: $lang.value }).catch(() => {});
}

function showVersion() {
  try {
    const { version } = chrome.runtime.getManifest();
    const $v = document.getElementById('version');
    if ($v) $v.textContent = `v${version}`;
  } catch {}
}

async function showShortcut() {
  const $kbd = document.getElementById('shortcut-key');
  if (!$kbd) return;
  try {
    const commands = await chrome.commands.getAll();
    const cmd = commands.find((c) => c.name === 'collect-current-video');
    if (cmd?.shortcut) {
      $kbd.textContent = cmd.shortcut;
      $kbd.classList.remove('unset');
      $kbd.title = `현재 등록된 단축키 (${cmd.description ?? ''})`;
    } else {
      $kbd.textContent = '(미설정)';
      $kbd.classList.add('unset');
      $kbd.title = 'Chrome 내장 단축키와 충돌했거나 미등록 — "변경"으로 등록';
    }
  } catch {
    $kbd.textContent = '(읽기 실패)';
    $kbd.classList.add('unset');
  }
}

function wireEditShortcut() {
  const $btn = document.getElementById('btn-edit-shortcut');
  if (!$btn) return;
  $btn.addEventListener('click', () => {
    chrome.tabs.create({ url: 'chrome://extensions/shortcuts' });
  });
}

// ──────────────────────────────────────────────────────────────
// 수집 기록 (background가 chrome.storage.local에 영속 저장)
// ──────────────────────────────────────────────────────────────

const LOG_KEY = 'collectionLog';

const STATUS_META = {
  ok:       { cls: 'ok',       label: (e) => `✓ ${e.transcriptCues}cue` },
  dom:      { cls: 'dom',      label: (e) => `⚠ DOM ${e.transcriptCues}cue` },
  fail:     { cls: 'fail',     label: ()  => '✗ 실패' },
  noScript: { cls: 'noScript', label: ()  => '자막없음' },
};

const TRANSCRIPT_DOT = {
  ok:       { cls: 'ok',    desc: 'API 정상' },
  dom:      { cls: 'warn',  desc: 'DOM 폴백 사용' },
  fail:     { cls: 'err',   desc: '수집 실패' },
  noScript: { cls: 'muted', desc: '자막 트랙 없음' },
};

/**
 * 각 log entry의 항목별 신호등 도트 5개 생성.
 * 순서: 제목 / 채널 / 링크 / 업로드일자 / 자막
 */
function buildDotsHtml(e) {
  const tr = TRANSCRIPT_DOT[e.status] ?? TRANSCRIPT_DOT.fail;
  const dots = [
    { cls: e.title       ? 'ok' : 'err',  label: `제목: ${e.title       ? '정상' : '누락'}` },
    { cls: e.channelName ? 'ok' : 'err',  label: `채널: ${e.channelName ? '정상' : '누락'}` },
    { cls: e.videoUrl    ? 'ok' : 'err',  label: `링크: ${e.videoUrl    ? '정상' : '누락'}` },
    { cls: e.uploadDate  ? 'ok' : 'warn', label: `업로드: ${e.uploadDate ? `${fmtUploadKst(e.uploadDate)} · ${fmtElapsed(e.uploadDate)}` : '누락'}` },
    { cls: tr.cls,                         label: `자막: ${tr.desc}${e.transcriptCues ? ` (${e.transcriptCues}cue)` : ''}` },
  ];
  return `<span class="dots">${dots
    .map((d) => `<span class="dot ${d.cls}" title="${escapeHtml(d.label)}"></span>`)
    .join('')}</span>`;
}

function escapeHtml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatHistoryTime(tsMs) {
  const d = new Date(tsMs);
  const today = new Date();
  const sameDay =
    d.getFullYear() === today.getFullYear() &&
    d.getMonth() === today.getMonth() &&
    d.getDate() === today.getDate();
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  if (sameDay) return `${hh}:${mm}`;
  return `${d.getMonth() + 1}/${d.getDate()} ${hh}:${mm}`;
}

function renderHistoryEntry(e) {
  const dotsHtml = buildDotsHtml(e);
  const titleHtml = escapeHtml(e.title || e.videoId);
  const channelHtml = escapeHtml(e.channelName || '');
  const langPart = e.transcriptLanguage
    ? `${escapeHtml(e.transcriptLanguage)}${e.transcriptIsAuto ? ' auto' : ''}`
    : '';
  const cuePart = (e.transcriptCues > 0 ? ` · ${e.transcriptCues}cue` : '')
    + (e.commentCount > 0 ? ` · 💬${e.commentCount}` : '');
  const errorHint = e.status === 'fail' && e.fetchError
    ? ` · <span title="${escapeHtml(e.fetchError)}" style="color:#a00;cursor:help">⚠ 자막 fetch 실패 사유</span>`
    : '';
  return `
    <div class="h-entry">
      <div class="title-row">
        ${dotsHtml}<span class="title-text"><a href="${escapeHtml(e.videoUrl)}" target="_blank" rel="noopener">${titleHtml}</a></span>
      </div>
      <div class="meta-row">
        ${formatHistoryTime(e.ts)} · ${channelHtml}${e.uploadDate ? ' · ⬆ ' + escapeHtml(fmtElapsed(e.uploadDate)) : ''}${langPart ? ' · ' + langPart : ''}${cuePart}${errorHint}
      </div>
    </div>
  `;
}

async function loadHistory() {
  const $count = document.getElementById('history-count');
  const $list = document.getElementById('history-list');
  const $actions = document.getElementById('history-actions');
  if (!$count || !$list) return;

  try {
    const result = await chrome.storage.local.get(LOG_KEY);
    const log = result[LOG_KEY] ?? [];
    $count.textContent = `(${log.length})`;

    if (log.length === 0) {
      $list.innerHTML = '<div class="history-empty">아직 수집한 영상이 없습니다.</div>';
      if ($actions) $actions.hidden = true;
      return;
    }

    $list.innerHTML = log.map(renderHistoryEntry).join('');
    if ($actions && !$list.hidden) $actions.hidden = false;
  } catch {
    $list.innerHTML = '<div class="history-empty">기록 로드 실패</div>';
  }
}

function wireHistory() {
  const $header = document.getElementById('history-toggle');
  const $list = document.getElementById('history-list');
  const $actions = document.getElementById('history-actions');
  const $clear = document.getElementById('btn-history-clear');
  if (!$header || !$list) return;

  $header.addEventListener('click', () => {
    const open = $header.classList.toggle('open');
    $list.hidden = !open;
    if ($actions) $actions.hidden = !open || $list.querySelector('.h-entry') === null;
  });

  $clear?.addEventListener('click', async () => {
    if (!confirm('수집 기록을 모두 삭제할까요? (파일 자체는 Downloads 폴더에 그대로 남습니다)')) return;
    await chrome.storage.local.set({ [LOG_KEY]: [] });
    await loadHistory();
  });

  // background가 새 entry 추가 시 storage change 발생 → 자동 갱신
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    if (changes[LOG_KEY]) {
      loadHistory();
      showLatestEntryInMeta();
    }
    if (changes[LAST_COPY_KEY]) {
      refreshCopyButton();
    }
  });
}

async function init() {
  showVersion();
  await showShortcut();
  wireEditShortcut();
  wireHistory();
  await loadHistory();
  await showLatestEntryInMeta();
  await refreshCopyButton();
  $btnCopy?.addEventListener('click', onCopyTextClick);
  await restoreLanguagePreference();
  $lang.addEventListener('change', persistLanguagePreference);

  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.url?.includes('youtube.com')) {
    setStatus('YouTube 페이지가 아닙니다.', 'warn');
    return;
  }

  const videoId = detectVideoIdFromTabUrl(tab.url);
  if (!videoId) {
    setStatus('시청 페이지(/watch?v=... 또는 /shorts/...)가 아닙니다.', 'warn');
    return;
  }

  activeTabId = tab.id;
  activeVideoId = videoId;
  setStatus(`영상 감지됨: ${videoId}`);
  $btn.disabled = false;
  $btn.addEventListener('click', onCollectClick);
}

init();
