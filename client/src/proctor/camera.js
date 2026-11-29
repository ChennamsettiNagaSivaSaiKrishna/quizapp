// One camera stream shared by the start screen and the exam, so the student is asked once.
import { useCallback, useEffect, useState } from 'react';

const IDLE_MS = 1500; // moving from the start screen to the exam must not switch the camera off
const PHOTO_WIDTH = 480;
const PHOTO_BYTES = 250 * 1024;

let stream = null;
let pending = null;
let holders = 0;
let stopper = null;

const live = () => stream?.getVideoTracks()[0]?.readyState === 'live';

function stopSoon() {
  clearTimeout(stopper);
  stopper = setTimeout(() => {
    if (holders) return;
    stream?.getTracks().forEach((track) => track.stop());
    stream = null;
  }, IDLE_MS);
}

async function openCamera() {
  clearTimeout(stopper);
  if (live()) return stream;
  if (!navigator.mediaDevices?.getUserMedia) throw new DOMException('no camera support', 'NotSupportedError');
  pending ??= navigator.mediaDevices
    .getUserMedia({ audio: false, video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } } })
    .finally(() => {
      pending = null;
    });
  stream = await pending;
  if (!holders) stopSoon(); // everyone left while the browser was still asking
  return stream;
}

const PROBLEMS = { NotAllowedError: 'blocked', SecurityError: 'blocked', NotFoundError: 'none', OverconstrainedError: 'none', NotSupportedError: 'unsupported' };

export const PROBLEM_TEXT = {
  blocked: ['The camera is blocked', 'Allow the camera for this site in your browser settings, then try again.'],
  none: ['No camera was found', 'Connect a camera, or use a device that has one, then try again.'],
  busy: ['The camera is busy', 'Close other apps or tabs that use the camera, then try again.'],
  unsupported: ['This browser cannot use the camera', 'Open the quiz in a current version of Chrome, Edge, Firefox or Safari.'],
  stopped: ['Your camera stopped', 'Turn it back on to carry on being seen.'],
};

/** The camera while `wanted`. `problem` is null while it works or is still being asked for. */
export function useCamera(wanted) {
  const [state, setState] = useState({ stream: null, problem: null });
  const [round, setRound] = useState(0);

  useEffect(() => {
    if (!wanted) return undefined;
    let current = true;
    let track = null;
    const ended = () => setState({ stream: null, problem: 'stopped' });
    holders += 1;
    setState((now) => ({ ...now, problem: null }));
    openCamera().then((opened) => {
      if (!current) return;
      [track] = opened.getVideoTracks();
      track.addEventListener('ended', ended);
      setState({ stream: opened, problem: null });
    }, (error) => {
      if (current) setState({ stream: null, problem: PROBLEMS[error.name] ?? 'busy' });
    });
    return () => {
      current = false;
      track?.removeEventListener('ended', ended);
      holders -= 1;
      if (!holders) stopSoon();
    };
  }, [wanted, round]);

  const retry = useCallback(() => setRound((now) => now + 1), []);
  return { ...state, retry };
}

const toJpeg = (canvas, quality) => new Promise((done) => canvas.toBlob(done, 'image/jpeg', quality));

/** A small JPEG of what the camera shows now, or null if it cannot be made. */
export async function takePhoto(video) {
  if (!video?.videoWidth) return null;
  const canvas = document.createElement('canvas');
  canvas.width = Math.min(PHOTO_WIDTH, video.videoWidth);
  canvas.height = Math.round((canvas.width / video.videoWidth) * video.videoHeight);
  canvas.getContext('2d').drawImage(video, 0, 0, canvas.width, canvas.height);
  for (const quality of [0.7, 0.45]) {
    const blob = await toJpeg(canvas, quality);
    if (blob && blob.size <= PHOTO_BYTES) return blob;
  }
  return null;
}
