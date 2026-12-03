// tools/probe_watch_page.js
// YouTube 시청 페이지의 메타/자막 수집 가능성을 검증하는 콘솔 스니펫.
//
// 목적: 다양한 영상(일반/쇼츠/멤버십/연령제한/음악/팟캐스트/외국어/자막없음 등)에서
//       이 확장앱이 정상 수집할 수 있는지 사전 검증.
//
// 검증 항목:
//   1. window.ytInitialPlayerResponse 존재 여부
//   2. 필수 메타 필드(videoId, title, author, lengthSeconds, uploadDate) 존재 여부
//   3. captionTracks 목록 (언어 / 자동/수동 / baseUrl)
//   4. 첫 번째 트랙 fetch 테스트 (json3 cue count)
//   5. DOM fallback 후보 (참고용)
//
// 사용법:
//   1. YouTube 시청 페이지(/watch?v=... 또는 /shorts/...)에서 F12 → Console
//   2. 이 파일 내용 전체 복사 → 콘솔에 붙여넣고 Enter
//   3. 우측 상단 빨간 배너의 [📋 클립보드 복사] 클릭
//   4. 결과 JSON을 Claude에게 붙여넣기

(async () => {
  const result = {
    url: location.href,
    pageTitle: document.title,
    timestamp: new Date().toISOString(),
    userAgent: navigator.userAgent,
  };

  // === 1. URL 파싱 ===
  try {
    const u = new URL(location.href);
    if (u.pathname.startsWith('/watch')) {
      result.urlVideoId = u.searchParams.get('v');
      result.pageType = 'watch';
    } else if (u.pathname.startsWith('/shorts/')) {
      result.urlVideoId = u.pathname.split('/')[2] || null;
      result.pageType = 'shorts';
    } else {
      result.urlVideoId = null;
      result.pageType = 'other';
    }
  } catch (e) {
    result.urlVideoId = null;
    result.urlParseError = String(e?.message ?? e);
  }

  // === 2. ytInitialPlayerResponse 검증 ===
  const ypr = window.ytInitialPlayerResponse ?? null;
  result.yprPresent = Boolean(ypr);

  if (ypr) {
    const vd = ypr.videoDetails ?? {};
    const mfr = ypr.microformat?.playerMicroformatRenderer ?? {};
    result.meta = {
      videoId: vd.videoId ?? null,
      title: vd.title ?? null,
      author: vd.author ?? null,
      channelId: vd.channelId ?? null,
      ownerProfileUrl: mfr.ownerProfileUrl ?? null,
      lengthSeconds: vd.lengthSeconds ?? null,
      uploadDate: mfr.uploadDate ?? null,
      publishDate: mfr.publishDate ?? null,
      isLiveContent: vd.isLiveContent ?? null,
      isPrivate: vd.isPrivate ?? null,
      viewCount: vd.viewCount ?? null,
      keywords: (vd.keywords ?? []).slice(0, 5),
    };
    result.metaFieldsPresent = {
      videoId: !!vd.videoId,
      title: !!vd.title,
      channelName: !!vd.author,
      uploadDate: !!(mfr.uploadDate || mfr.publishDate),
    };
    const requiredOk = result.metaFieldsPresent.videoId &&
                       result.metaFieldsPresent.title &&
                       result.metaFieldsPresent.channelName;
    result.metaRequiredOk = requiredOk;
  }

  // === 3. captionTracks 인벤토리 ===
  const tracksRaw = ypr?.captions?.playerCaptionsTracklistRenderer?.captionTracks ?? [];
  result.captionTracks = tracksRaw.map((t) => ({
    languageCode: t.languageCode ?? null,
    name: t.name?.simpleText ?? t.name?.runs?.[0]?.text ?? null,
    kind: t.kind ?? '',          // 'asr' = 자동, '' = 수동
    isTranslatable: Boolean(t.isTranslatable),
    baseUrlPresent: Boolean(t.baseUrl),
    baseUrlPreview: t.baseUrl ? t.baseUrl.slice(0, 120) + (t.baseUrl.length > 120 ? '…' : '') : null,
  }));
  result.captionTrackCount = tracksRaw.length;

  // === 4. 첫 트랙 fetch 실행 테스트 (확장앱이 실제로 할 동작) ===
  if (tracksRaw.length > 0 && tracksRaw[0].baseUrl) {
    const base = tracksRaw[0].baseUrl;
    const testUrl = base + (base.includes('?') ? '&' : '?') + 'fmt=json3';
    try {
      const resp = await fetch(testUrl, { credentials: 'include' });
      const ok = resp.ok;
      let cueCount = null, sampleCues = null, parseError = null;
      if (ok) {
        try {
          const data = await resp.json();
          const events = data?.events ?? [];
          const cues = events
            .map((ev) => ({
              startSec: (ev.tStartMs ?? 0) / 1000,
              text: (ev.segs ?? []).map((s) => s.utf8 ?? '').join('').trim(),
            }))
            .filter((c) => c.text);
          cueCount = cues.length;
          sampleCues = cues.slice(0, 3);
        } catch (e) {
          parseError = String(e?.message ?? e);
        }
      }
      result.captionFetchTest = {
        url: testUrl.slice(0, 200),
        status: resp.status,
        ok,
        cueCount,
        sampleCues,
        parseError,
      };
    } catch (e) {
      result.captionFetchTest = {
        url: testUrl.slice(0, 200),
        networkError: String(e?.message ?? e),
      };
    }
  } else {
    result.captionFetchTest = { skipped: '자막 트랙 없음' };
  }

  // === 5. DOM fallback 후보 (참고용) ===
  function probe(label, selectors) {
    return selectors.map((sel) => {
      try {
        const nodes = document.querySelectorAll(sel);
        return {
          selector: sel,
          matchCount: nodes.length,
          firstText: (nodes[0]?.textContent ?? '').trim().slice(0, 60) || null,
        };
      } catch (e) {
        return { selector: sel, error: String(e?.message ?? e) };
      }
    });
  }

  result.domProbes = {
    titleElement: probe('titleElement', [
      'h1.ytd-watch-metadata yt-formatted-string',
      'h1.title yt-formatted-string',
      '#title h1',
      'h1',
    ]),
    channelElement: probe('channelElement', [
      '#owner ytd-channel-name a',
      'ytd-channel-name a',
      '#owner a',
      'a.ytd-channel-name',
    ]),
    transcriptButton: probe('transcriptButton', [
      'button[aria-label*="스크립트"]',
      'button[aria-label*="transcript" i]',
      'ytd-button-renderer button[aria-label*="스크립트"]',
      'ytd-menu-service-item-renderer',
    ]),
    transcriptSegment: probe('transcriptSegment', [
      'ytd-transcript-segment-renderer',
      'ytd-transcript-segment-list-renderer',
    ]),
  };

  // === 6. 출력 + 배너 ===
  const out = JSON.stringify(result, null, 2);
  console.log('%c[YPC Watch-Page Probe]', 'color:#fff;background:#06c;padding:2px 6px;border-radius:3px;font-weight:bold', result);
  console.log('수동 복사용 JSON:\n' + out);

  const oldBanner = document.getElementById('__ypc_watch_probe_banner__');
  if (oldBanner) oldBanner.remove();

  const banner = document.createElement('div');
  banner.id = '__ypc_watch_probe_banner__';
  banner.style.cssText =
    'position:fixed;top:12px;right:12px;z-index:2147483647;' +
    'background:#06c;color:#fff;padding:12px 14px;border-radius:8px;' +
    'font-family:system-ui,-apple-system,"Segoe UI",sans-serif;font-size:13px;' +
    'box-shadow:0 6px 20px rgba(0,0,0,.35);min-width:300px;';

  const summaryLine =
    `메타 OK: ${result.metaRequiredOk ? '✓' : '✗'} · ` +
    `자막 트랙: ${result.captionTrackCount}개 · ` +
    `fetch: ${result.captionFetchTest?.ok ? `✓ ${result.captionFetchTest.cueCount}cue` : (result.captionFetchTest?.skipped ?? '✗')}`;

  banner.innerHTML =
    `<div style="font-weight:bold;margin-bottom:6px">[YPC Watch Probe] ${out.length}자</div>` +
    `<div style="font-size:11px;opacity:.95;margin-bottom:8px">${summaryLine}</div>` +
    `<button id="__ypc_wcopy__" style="background:#fff;color:#06c;border:0;padding:8px 14px;border-radius:5px;cursor:pointer;font-weight:bold;font-size:13px">📋 클립보드 복사</button>` +
    `<button id="__ypc_wclose__" style="background:transparent;color:#fff;border:1px solid rgba(255,255,255,.6);padding:8px 12px;border-radius:5px;cursor:pointer;margin-left:6px;font-size:12px">닫기</button>`;
  document.body.appendChild(banner);

  const copyBtn = document.getElementById('__ypc_wcopy__');
  const closeBtn = document.getElementById('__ypc_wclose__');

  copyBtn.onclick = async () => {
    try {
      await navigator.clipboard.writeText(out);
      copyBtn.textContent = '✓ 복사 완료';
      copyBtn.style.background = '#0a0';
      copyBtn.style.color = '#fff';
    } catch (e) {
      const ta = document.createElement('textarea');
      ta.value = out;
      ta.style.cssText = 'position:fixed;top:-9999px;left:-9999px';
      document.body.appendChild(ta);
      ta.select();
      let ok = false;
      try { ok = document.execCommand('copy'); } catch {}
      ta.remove();
      copyBtn.textContent = ok ? '✓ 복사됨 (legacy)' : '✗ 실패';
      copyBtn.style.background = ok ? '#0a0' : '#444';
    }
  };

  closeBtn.onclick = () => banner.remove();
  setTimeout(() => banner.remove(), 180_000);

  return '✓ Watch-page probe 완료 — 우측 상단 배너의 [📋] 클릭';
})();
