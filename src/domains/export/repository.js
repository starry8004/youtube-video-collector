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

  await chrome.downloads.download({
    url: dataUrl,
    filename,
    saveAs: false,
    conflictAction: 'uniquify',
  });
}

/**
 * 파일명에서 OS-안전하지 않은 문자를 _로 치환한다.
 * @param {string} name
 * @returns {string}
 */
export function sanitizeFilename(name) {
  return name.replace(/[\\/:*?"<>|]/g, '_').slice(0, 120);
}
