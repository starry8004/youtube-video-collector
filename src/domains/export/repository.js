// export/repository.js
// 파일 IO — chrome.downloads API를 통한 JSON 파일 저장.

/**
 * 객체를 JSON 파일로 다운로드한다.
 * 호출처: background service worker (chrome.downloads 가용).
 * @param {Object} obj
 * @param {string} filename - 예: "playlist_PLxxx/video_dQw4w9WgXcQ.json"
 */
export async function downloadJson(obj, filename) {
  const json = JSON.stringify(obj, null, 2);
  const blob = new Blob([json], { type: 'application/json' });

  // service worker에서는 URL.createObjectURL이 제한적이므로 data: URL 사용
  const dataUrl = `data:application/json;charset=utf-8,${encodeURIComponent(json)}`;

  // 반환값 = downloadId (v0.17.0부터 반환. 기존 호출처는 쓰지 않으므로 동작 동일)
  return await chrome.downloads.download({
    url: dataUrl,
    filename,
    saveAs: false,
    conflictAction: 'uniquify',
  });
}

/**
 * 다운로드가 실제로 디스크에 쓰였는지 확인한다 (state === 'complete').
 * chrome.downloads.download 의 resolve 는 "시작됨"일 뿐이라, 완료 표시 전에 이걸로 확인한다.
 * @param {number} downloadId
 * @param {number} [timeoutMs=15000]
 * @returns {Promise<{ok:true, path:string}|{ok:false, error:string}>}
 */
export function waitForDownloadComplete(downloadId, timeoutMs = 15_000) {
  return new Promise((resolve) => {
    let finished = false;
    const finish = (result) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      chrome.downloads.onChanged.removeListener(onChanged);
      resolve(result);
    };
    const check = async () => {
      const [item] = await chrome.downloads.search({ id: downloadId });
      if (!item) return finish({ ok: false, error: 'DOWNLOAD_NOT_FOUND' });
      if (item.state === 'complete') return finish({ ok: true, path: item.filename });
      if (item.state === 'interrupted') return finish({ ok: false, error: `DOWNLOAD_INTERRUPTED:${item.error ?? ''}` });
    };
    const onChanged = (delta) => {
      if (delta.id === downloadId && delta.state) check();
    };
    const timer = setTimeout(() => finish({ ok: false, error: 'DOWNLOAD_TIMEOUT' }), timeoutMs);
    chrome.downloads.onChanged.addListener(onChanged);
    check(); // 리스너 붙이기 전에 이미 끝났을 수 있다
  });
}

/**
 * 이 확장앱이 저장한 해당 영상의 JSON 이 다운로드 기록에 있고 파일이 아직 디스크에 있는지.
 * 자막 없이 저장된 파일(_NO_TRANSCRIPT)은 "수집됨"으로 치지 않는다.
 * (다운로드 기록을 지웠다면 찾지 못한다 — 그때는 새로 저장된다)
 * @param {string} videoId
 * @returns {Promise<string|null>} 찾은 파일 경로 또는 null
 */
export async function findSavedVideoFile(videoId) {
  const esc = videoId.replace(/[.*+?^${}()|[\]\\-]/g, '\\$&');
  const items = await chrome.downloads.search({
    filenameRegex: `youtube-video-collector[\\\\/][^\\\\/]*${esc}_.*\\.json$`,
    state: 'complete',
    exists: true,
  });
  const hit = items.find((it) => !/_NO_TRANSCRIPT(\s\(\d+\))?\.json$/.test(it.filename));
  return hit?.filename ?? null;
}

/**
 * 파일명에서 OS-안전하지 않은 문자를 _로 치환한다.
 * @param {string} name
 * @returns {string}
 */
export function sanitizeFilename(name) {
  return name.replace(/[\\/:*?"<>|]/g, '_').slice(0, 120);
}
