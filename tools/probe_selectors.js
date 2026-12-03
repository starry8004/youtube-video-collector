// tools/probe_selectors.js
// YouTube DOM 셀렉터 검증 콘솔 스니펫 (v2).
//
// 지원하는 페이지:
// - /playlist?list=...           → 전용 재생목록 페이지 (전체 영상, 페이지 헤더)
// - /watch?v=...&list=...        → 시청 페이지 사이드바 큐 (가시영역만)
//
// 사용법:
// 1. YouTube 페이지에서 F12 → Console
// 2. 이 파일 내용 전체 복사 → 콘솔에 붙여넣고 Enter
// 3. 우측 상단에 빨간색 배너가 뜸 → "📋 클립보드 복사" 버튼 클릭
//    (버튼 클릭은 user gesture라 페이지 포커스 문제 없음)
// 4. Claude에게 그대로 붙여 보내기

(() => {
  const isWatch = location.pathname.startsWith('/watch');
  const isPlaylistPage = location.pathname.startsWith('/playlist');

  const results = {
    url: location.href,
    pageType: isPlaylistPage ? 'playlist' : isWatch ? 'watch' : 'other',
    pageTitle: document.title,
    timestamp: new Date().toISOString(),
    userAgent: navigator.userAgent,
    scrollHeight: document.documentElement.scrollHeight,
    viewportHeight: window.innerHeight,
    candidates: {},
  };

  function probe(label, selectors, root) {
    const parent = root || document;
    results.candidates[label] = selectors.map((sel) => {
      try {
        const nodes = parent.querySelectorAll(sel);
        return {
          selector: sel,
          matchCount: nodes.length,
          firstText: (nodes[0]?.textContent ?? '').trim().slice(0, 100) || null,
          firstHref: nodes[0]?.getAttribute?.('href') ?? null,
          firstTag: nodes[0]?.tagName?.toLowerCase() ?? null,
        };
      } catch (e) {
        return { selector: sel, error: String(e?.message ?? e) };
      }
    });
  }

  // === 영상 행 컨테이너 (페이지 타입별) ===
  if (isPlaylistPage) {
    probe('playlistPage_videoRow', [
      'ytd-playlist-video-renderer',
      'ytd-playlist-video-list-renderer ytd-playlist-video-renderer',
      'yt-lockup-view-model',
    ]);
  }
  if (isWatch) {
    probe('watchPage_sidebarRow', [
      'ytd-playlist-panel-video-renderer',
      'ytd-playlist-panel-renderer ytd-playlist-panel-video-renderer',
    ]);
  }

  // === 첫 행 내부 구조 ===
  const firstRow =
    document.querySelector('ytd-playlist-video-renderer') ||
    document.querySelector('ytd-playlist-panel-video-renderer');

  if (firstRow) {
    results.candidates['_firstRowTag'] = firstRow.tagName.toLowerCase();
    results.candidates['_firstRowOuterHTML_preview'] =
      firstRow.outerHTML.slice(0, 500) + (firstRow.outerHTML.length > 500 ? '…' : '');

    probe('row_link', [
      'a#video-title',
      'a[href*="watch?v="]',
      '#video-title-link',
      'a#wc-endpoint',
    ], firstRow);

    probe('row_title', [
      '#video-title',
      'span#video-title',
      'yt-formatted-string#video-title',
      'h3 yt-formatted-string',
      'h3 a',
    ], firstRow);

    probe('row_channel', [
      'ytd-channel-name a',
      '.byline a',
      '#byline a',
      'span#owner a',
      'a[href^="/@"]',
      'a[href^="/channel"]',
      'yt-formatted-string.style-scope.ytd-playlist-panel-video-renderer',
    ], firstRow);

    probe('row_index', [
      '#index',
      'yt-formatted-string#index',
      '.index-message',
      '#video-index',
    ], firstRow);

    probe('row_meta_uploadedHint', [
      '#video-info',
      '.metadata-stats',
      '#metadata',
      '.byline',
    ], firstRow);
  } else {
    results.candidates['_firstRow'] = '(없음)';
  }

  // === 재생목록 페이지 헤더(제목 / 소유 채널) ===
  if (isPlaylistPage) {
    probe('header_playlistTitle', [
      'ytd-playlist-header-renderer yt-formatted-string.title',
      'ytd-playlist-header-renderer h1',
      'yt-page-header-view-model h1',
      'yt-dynamic-sizing-formatted-string',
      'h1.dynamic-text-view-model-wiz__h1',
      'yt-page-header-view-model yt-dynamic-text-view-model',
      '#title yt-formatted-string',
      'h1.title',
      'h1',
    ]);

    probe('header_ownerChannel', [
      'ytd-playlist-header-renderer ytd-playlist-byline-renderer a',
      'ytd-playlist-byline-renderer yt-formatted-string a',
      'yt-content-metadata-view-model a[href^="/@"]',
      'yt-content-metadata-view-model a[href^="/channel"]',
      'yt-page-header-view-model a[href^="/@"]',
      '#owner-text a',
      '#owner a',
    ]);

    probe('header_stats', [
      'ytd-playlist-byline-renderer yt-formatted-string',
      'yt-page-header-view-model yt-content-metadata-view-model',
      'yt-content-metadata-view-model',
      '.metadata-stats',
    ]);
  }

  // === 시청 페이지: 사이드바 플레이리스트 박스 ===
  if (isWatch) {
    probe('watchSidebar_title', [
      'ytd-playlist-panel-renderer .title',
      'ytd-playlist-panel-renderer h3',
      'ytd-playlist-panel-renderer #publisher-container .title',
      '#publisher-container h3',
    ]);
    probe('watchSidebar_owner', [
      'ytd-playlist-panel-renderer #publisher-container a',
      'ytd-playlist-panel-renderer .byline a',
      'ytd-playlist-panel-renderer a[href^="/@"]',
    ]);
  }

  // === 카운트 / 진행 가늠 ===
  results.counts = {
    playlistVideoRenderer: document.querySelectorAll('ytd-playlist-video-renderer').length,
    playlistPanelVideoRenderer: document.querySelectorAll('ytd-playlist-panel-video-renderer').length,
    ytLockupViewModel: document.querySelectorAll('yt-lockup-view-model').length,
  };

  // === 결과 직렬화 + UI 배너 ===
  const out = JSON.stringify(results, null, 2);
  console.log(
    '%c[YPC Selector Probe v2]',
    'color:#fff;background:#c00;padding:2px 6px;border-radius:3px;font-weight:bold',
    results
  );
  console.log('수동 복사용 JSON:\n' + out);

  // 기존 배너 제거
  const oldBanner = document.getElementById('__ypc_probe_banner__');
  if (oldBanner) oldBanner.remove();

  // 새 배너 생성 — user gesture(click)로 clipboard 호출하여 포커스 문제 회피
  const banner = document.createElement('div');
  banner.id = '__ypc_probe_banner__';
  banner.style.cssText =
    'position:fixed;top:12px;right:12px;z-index:2147483647;' +
    'background:#c00;color:#fff;padding:12px 14px;border-radius:8px;' +
    'font-family:system-ui,-apple-system,"Segoe UI",sans-serif;font-size:13px;' +
    'box-shadow:0 6px 20px rgba(0,0,0,.35);min-width:260px;';
  banner.innerHTML =
    `<div style="font-weight:bold;margin-bottom:8px">[YPC Probe v2] ${out.length}자 결과</div>` +
    `<div style="font-size:11px;opacity:.9;margin-bottom:8px">페이지 타입: <b>${results.pageType}</b></div>` +
    `<button id="__ypc_copy_btn__" style="background:#fff;color:#c00;border:0;padding:8px 14px;border-radius:5px;cursor:pointer;font-weight:bold;font-size:13px">📋 클립보드 복사</button>` +
    `<button id="__ypc_close_btn__" style="background:transparent;color:#fff;border:1px solid rgba(255,255,255,.6);padding:8px 12px;border-radius:5px;cursor:pointer;margin-left:6px;font-size:12px">닫기</button>`;
  document.body.appendChild(banner);

  const copyBtn = document.getElementById('__ypc_copy_btn__');
  const closeBtn = document.getElementById('__ypc_close_btn__');

  copyBtn.onclick = async () => {
    try {
      await navigator.clipboard.writeText(out);
      copyBtn.textContent = '✓ 복사 완료';
      copyBtn.style.background = '#0a0';
      copyBtn.style.color = '#fff';
    } catch (e) {
      // legacy execCommand fallback
      const ta = document.createElement('textarea');
      ta.value = out;
      ta.style.cssText = 'position:fixed;top:-9999px;left:-9999px';
      document.body.appendChild(ta);
      ta.select();
      let ok = false;
      try { ok = document.execCommand('copy'); } catch {}
      ta.remove();
      copyBtn.textContent = ok ? '✓ 복사됨 (legacy)' : '✗ 복사 실패 — 콘솔의 JSON 수동 복사';
      copyBtn.style.background = ok ? '#0a0' : '#444';
    }
  };

  closeBtn.onclick = () => banner.remove();
  setTimeout(() => banner.remove(), 180_000);

  return '✓ 프로브 v2 완료 — 우측 상단 배너의 [📋 클립보드 복사] 버튼 클릭';
})();
