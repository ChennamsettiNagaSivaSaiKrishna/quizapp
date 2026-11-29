// Words for the proctoring review screens.
import { API } from '../../api/client.js';

export const LEVELS = [['high', 'High'], ['medium', 'Medium'], ['low', 'Low'], ['clear', 'Clear']];
export const LEVEL_NAME = Object.fromEntries(LEVELS);

export const photoUrl = (id) => `${API}/proctoring/photos/${id}`;
export const backupUrl = (quizId) => `${API}/proctoring/backup${quizId ? `?quizId=${quizId}` : ''}`;

export const size = (bytes) => {
  if (bytes < 1024 * 1024) return `${Math.ceil(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1).replace(/\.0$/, '')} MB`;
};

const CHECK_NAMES = { camera: 'The camera', noFace: 'The face check', manyFaces: 'The more-than-one-face check', lookAway: 'The looking-away check', phone: 'The phone check' };
const REASONS = { start: 'Start', check: 'Check', no_face: 'No face', many_faces: 'Two faces', look_away: 'Looked away', phone: 'Phone' };
const CLIPBOARD = { copy: 'copy', cut: 'cut', paste: 'paste', menu: 'open the right-click menu' };
const WARNINGS = { tab: 'Left the tab', window: 'Switched window', away: 'Was away too long', fullscreen: 'Left fullscreen' };
const lasting = (detail) => (detail?.seconds ? ` for ${detail.seconds} s` : '');

export const photoCaption = (reason) => REASONS[reason] ?? 'Photo';

/** One timeline row: [text, kind], where kind is 'warn' for a warning and 'face' for what the camera noticed. */
function eventLine({ type, detail }) {
  if (WARNINGS[type]) return [WARNINGS[type], 'warn'];
  if (type === 'no_face') return [`No face in view${lasting(detail)}`, 'face'];
  if (type === 'many_faces') return [`More than one face${lasting(detail)}`, 'face'];
  if (type === 'look_away') return [`Looked away${lasting(detail)}`, 'face'];
  if (type === 'phone') return [`Phone in view${lasting(detail)}`, 'face'];
  if (type === 'camera_off') return ['The camera stopped or was blocked', 'face'];
  if (type === 'check_unavailable') return [`${CHECK_NAMES[detail?.check] ?? 'A check'} could not run on this device`, ''];
  if (type === 'fullscreen_exit') return ['Left fullscreen (recorded, not a warning)', ''];
  if (type === 'fullscreen_unsupported') return ['This device cannot go fullscreen', ''];
  if (type === 'clipboard') return [`Tried to ${CLIPBOARD[detail?.action] ?? 'copy or paste'}`, ''];
  return [type, ''];
}

/** The start, everything recorded and the end, in order. */
export function timelineRows(timeline, attempt, ended) {
  let warning = 0;
  const rows = [{ atSec: 0, text: attempt.camera === false ? 'Started without a camera' : 'Started', kind: '' }];
  for (const event of timeline) {
    let [text, kind] = eventLine(event);
    if (kind === 'warn') text = `${text} (warning ${(warning += 1)})`;
    rows.push({ atSec: event.atSec, text, kind });
  }
  if (attempt.submittedAt) {
    rows.push({ atSec: Math.max(attempt.timeSec, rows.at(-1).atSec), text: ended[attempt.reason] ?? 'Submitted', kind: '' });
  }
  return rows;
}
