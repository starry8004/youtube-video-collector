// export/service.js
// export 비즈니스 규칙 — 영상별 JSON 파일 저장 흐름 조립.

import { composeVideoExport } from './model.js';
import { downloadJson, sanitizeFilename } from './repository.js';

/**
 * KST(UTC+9) 기준 작업 시각을 YYYYMMDD-HHMMSS 형식으로 반환.
 * 파일명 suffix로 붙여 동일 영상 재수집 시 Chrome의 (1)(2) 자동 접미사를 회피.
 * @returns {string}
 */
function kstStamp() {
  const now = new Date();
  const kst = new Date(now.getTime() + 9 * 60 * 60 * 1000);
  const yyyy = kst.getUTCFullYear();
  const mm = String(kst.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(kst.getUTCDate()).padStart(2, '0');
  const hh = String(kst.getUTCHours()).padStart(2, '0');
  const mi = String(kst.getUTCMinutes()).padStart(2, '0');
  const ss = String(kst.getUTCSeconds()).padStart(2, '0');
  return `${yyyy}${mm}${dd}-${hh}${mi}${ss}`;
}

/**
 * 단일 영상을 JSON 파일로 저장한다.
 *
 * 파일 경로 규칙:
 *   단독 수집(현재 영상)      → youtube-video-collector/<videoId>_<title>_<KST>.json
 *   playlist 컨텍스트 있음   → youtube-video-collector/<playlistTitle>/<NNN_title>_<KST>.json
 *     (batch 모드용 — playlist 단위는 폴더로 묶어야 의미가 있어 유지)
 *
 * @param {import('../video/model.js').Video} video
 * @param {import('../transcript/model.js').Transcript} transcript
 * @param {{playlistId:string, playlistTitle:string, position:number}|null} [sourcePlaylist=null]
 * @param {import('../comment/model.js').CommentSection|null} [comments=null]
 * @returns {Promise<string>} 저장된 파일 경로(상대)
 */
export async function saveVideoAsJson(video, transcript, sourcePlaylist = null, comments = null) {
  const exportObj = composeVideoExport(video, transcript, sourcePlaylist, comments);
  const stamp = kstStamp();

  // 자막이 비어있으면 (fetch 실패 OR 영상이 자막 트랙 미보유) 파일명에 명시.
  // Downloads 폴더에서도 한눈에 식별되어 잘못 LLM에 넣는 사고 방지.
  const hasTranscript = (transcript?.cues?.length ?? 0) > 0;
  const suffix = hasTranscript ? '' : '_NO_TRANSCRIPT';

  let filename;
  if (sourcePlaylist) {
    const folder = sanitizeFilename(
      sourcePlaylist.playlistTitle || sourcePlaylist.playlistId
    );
    const file = sanitizeFilename(
      `${String(sourcePlaylist.position).padStart(3, '0')}_${video.title || video.videoId}_${stamp}`
    );
    filename = `youtube-video-collector/${folder}/${file}${suffix}.json`;
  } else {
    const file = sanitizeFilename(`${video.videoId}_${video.title || ''}_${stamp}`);
    filename = `youtube-video-collector/${file}${suffix}.json`;
  }

  await downloadJson(exportObj, filename);
  return filename;
}
