// What a proctored exam does on the device: camera checks, fullscreen, copy and paste, and photos.
// It only reports. The server decides what is recorded, what counts as a warning and which photos to keep.
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../api/client.js';
import { takePhoto, useCamera } from './camera.js';
import { createTimers, readLook } from './checks.js';
import { createEngine } from './engine.js';
import { canFullscreen, enterFullscreen, inFullscreen } from './screen.js';

const EVENTS = { noFace: 'no_face', manyFaces: 'many_faces', lookAway: 'look_away', phone: 'phone' };
const NOTICES = {
  noFace: 'No face in view. Please sit where the camera can see you.',
  dark: 'The camera is covered or too dark.',
  manyFaces: 'More than one face in view.',
  lookAway: 'Please look at your screen.',
  phone: 'A phone is in view. Please put it away.',
};
const NAMES = { noFace: 'no face', manyFaces: 'more than one face', lookAway: 'looking away', phone: 'phone' };
const LOOK_MS = 600;
const PHOTO_GAP_MS = 10_500;
const CLIPBOARD_NOTICE_MS = 4000;

export const needsCamera = (proctor) => Boolean(proctor && (proctor.cameraRequired || proctor.photos > 0 || Object.values(proctor.checks).some((check) => check.on)));

export const engineNeeds = (proctor) => ({
  face: Boolean(proctor && (proctor.checks.noFace.on || proctor.checks.manyFaces.on || proctor.checks.lookAway.on)),
  phone: Boolean(proctor?.checks.phone.on),
  confidence: proctor?.checks.phone.confidence,
});

/** Checks this device cannot run, given what loaded. */
function missing(proctor, state) {
  if (!proctor || !state) return [];
  const out = [];
  const on = (name) => proctor.checks[name].on;
  if (state.face === 'light') out.push(...['noFace', 'manyFaces'].filter(on));
  if ((state.face === 'light' || state.face === 'built-in') && on('lookAway')) out.push('lookAway');
  if (state.phone === 'unavailable') out.push('phone');
  return out;
}

export function useProctor({ attemptId, exam }) {
  const proctor = exam?.proctor ?? null;
  const full = exam?.quiz.proctored === 'full';
  const wanted = needsCamera(proctor);
  const videoRef = useRef(null);
  const { stream, problem, retry } = useCamera(wanted);

  const [models, setModels] = useState(null);
  const [look, setLook] = useState(null); // { faces, dark, active }
  const [clip, setClip] = useState(false);
  const [screen, setScreen] = useState(() => ({ inside: inFullscreen(), possible: canFullscreen() }));

  const told = useRef(new Set());

  const send = useCallback((body) => {
    // A lost report costs a line on the timeline, never the student's answers.
    // The server ignores anything sent after the paper is in.
    api(`/attempts/${attemptId}/event`, { method: 'POST', body, retries: 0 }).catch(() => {});
  }, [attemptId]);
  const sendOnce = useCallback((key, body) => {
    if (told.current.has(key)) return;
    told.current.add(key);
    send(body);
  }, [send]);

  /* ---------- Photos ---------- */
  const photos = useRef({ taken: 0, max: 0, last: 0, busy: false });
  useEffect(() => {
    if (!exam) return;
    photos.current.taken = exam.photosTaken;
    photos.current.max = exam.proctor?.photos ?? 0;
  }, [exam]);

  const snap = useCallback(async (reason) => {
    const state = photos.current;
    if (state.busy || state.taken >= state.max || Date.now() - state.last < PHOTO_GAP_MS) return;
    state.busy = true;
    try {
      const blob = await takePhoto(videoRef.current);
      if (blob) {
        const reply = await api(`/attempts/${attemptId}/capture?reason=${reason}`, { method: 'POST', body: blob, retries: 0 });
        state.last = Date.now();
        if (reply.stored || reply.why === 'limit') state.taken = reply.taken;
        // No room, or this quiz takes none: stop asking.
        else if (reply.why === 'storage' || reply.why === 'off') state.max = 0;
      }
    } catch {
      // The next check may manage it.
    }
    state.busy = false;
  }, [attemptId]);

  // One photo soon after beginning, once the picture has settled.
  useEffect(() => {
    if (!stream || !exam) return undefined;
    const timer = setTimeout(() => {
      if (photos.current.taken === 0) snap('start');
    }, 2500);
    return () => clearTimeout(timer);
  }, [stream, Boolean(exam), snap]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ---------- The camera itself ---------- */
  const hadCamera = useRef(false);
  useEffect(() => {
    if (!proctor || !wanted) return;
    if (stream) {
      hadCamera.current = true;
      told.current.delete('camera_off');
    } else if (problem) {
      // A camera that was working, or had to be, has gone. One that was never needed is only noted.
      if (hadCamera.current || proctor.cameraRequired) sendOnce('camera_off', { type: 'camera_off' });
      else sendOnce('no_camera', { type: 'check_unavailable', check: 'camera' });
    }
  }, [stream, problem, proctor, wanted, sendOnce]);

  /* ---------- Looking through it ---------- */
  useEffect(() => {
    if (!proctor || !stream) return undefined;
    const engine = createEngine(engineNeeds(proctor), setModels);
    setModels(engine.state());
    const timers = createTimers(proctor.checks);
    let timer = null;
    let stopped = false;
    let count = 0;

    const step = async () => {
      const began = performance.now();
      const video = videoRef.current;
      if (video?.videoWidth && document.visibilityState === 'visible') {
        count += 1;
        // The phone model is the slower one, so it looks half as often.
        const seen = await engine.look(video, { withPhone: count % 2 === 0 });
        if (stopped) return;
        const { fired, active } = timers(readLook(seen, proctor.checks), Date.now());
        setLook({ faces: seen.faces, dark: seen.dark, active });
        for (const { name, seconds } of fired) {
          if (full) {
            send({ type: EVENTS[name], seconds });
            snap(EVENTS[name]);
          }
        }
      }
      // A slow device looks less often, and keeps the exam usable.
      if (!stopped) timer = setTimeout(step, Math.max(LOOK_MS, (performance.now() - began) * 3));
    };
    step();

    return () => {
      stopped = true;
      clearTimeout(timer);
      engine.close();
      setLook(null);
    };
  }, [proctor, stream, full, send, snap]);

  const unavailable = missing(proctor, models);
  useEffect(() => {
    if (!models?.settled) return;
    for (const check of missing(proctor, models)) sendOnce(`missing-${check}`, { type: 'check_unavailable', check });
  }, [models, proctor, sendOnce]);

  /* ---------- Fullscreen ---------- */
  const mode = proctor?.fullscreen ?? 'off';
  const violate = useRef(() => {});
  useEffect(() => {
    if (!proctor || mode === 'off') return undefined;
    if (!canFullscreen()) {
      sendOnce('no-fullscreen', { type: 'fullscreen_unsupported' });
      return undefined;
    }
    let inside = inFullscreen();
    setScreen({ inside, possible: true });
    let leaving = false;
    const changed = () => {
      const now = inFullscreen();
      setScreen((was) => ({ ...was, inside: now }));
      if (inside && !now && !leaving) {
        if (mode === 'strict') violate.current('fullscreen');
        else send({ type: 'fullscreen_exit' });
      }
      inside = now;
    };
    // A reload or a closed tab leaves fullscreen by itself.
    const gone = () => {
      leaving = true;
    };
    const returned = () => {
      leaving = false;
    };
    document.addEventListener('fullscreenchange', changed);
    window.addEventListener('pagehide', gone);
    window.addEventListener('beforeunload', gone);
    window.addEventListener('pageshow', returned);
    return () => {
      document.removeEventListener('fullscreenchange', changed);
      window.removeEventListener('pagehide', gone);
      window.removeEventListener('beforeunload', gone);
      window.removeEventListener('pageshow', returned);
    };
  }, [proctor, mode, send, sendOnce]);

  const goFullscreen = useCallback(async () => {
    const worked = await enterFullscreen();
    // A device that says it can and then cannot is not held to it.
    if (!worked) {
      setScreen((was) => ({ ...was, possible: false }));
      sendOnce('no-fullscreen', { type: 'fullscreen_unsupported' });
    }
  }, [sendOnce]);

  /* ---------- Copy, paste and right-click ---------- */
  const clipboard = proctor?.clipboard ?? 'off';
  useEffect(() => {
    if (clipboard === 'off') return undefined;
    let hide = null;
    const stop = (e) => {
      e.preventDefault();
      const action = e.type === 'contextmenu' ? 'menu' : e.type === 'drop' ? 'paste' : e.type;
      setClip(true);
      clearTimeout(hide);
      hide = setTimeout(() => setClip(false), CLIPBOARD_NOTICE_MS);
      if (clipboard === 'record') send({ type: 'clipboard', action });
    };
    const noDrag = (e) => e.preventDefault();
    const kinds = ['copy', 'cut', 'paste', 'contextmenu', 'drop'];
    kinds.forEach((kind) => document.addEventListener(kind, stop, true));
    document.addEventListener('dragstart', noDrag, true);
    return () => {
      clearTimeout(hide);
      setClip(false);
      kinds.forEach((kind) => document.removeEventListener(kind, stop, true));
      document.removeEventListener('dragstart', noDrag, true);
    };
  }, [clipboard, send]);

  /* ---------- What to show ---------- */
  const shows = (name) => look?.active.includes(name) && proctor.checks[name].tell;
  const notices = [];
  if (problem && wanted) notices.push({ id: 'camera', text: `${problem === 'stopped' ? 'Your camera stopped.' : 'Your camera is off.'} Turn it back on.`, action: retry });
  if (shows('noFace')) notices.push({ id: 'noFace', text: look.dark ? NOTICES.dark : NOTICES.noFace });
  for (const name of ['manyFaces', 'phone', 'lookAway']) if (shows(name)) notices.push({ id: name, text: NOTICES[name] });
  if (clip) notices.push({ id: 'clipboard', text: 'Copy, paste and right-click are off during this quiz.' });

  // Presence, for the badge on the picture. Checks the student is not told about do not show there.
  let status = { text: 'Camera on', ok: true };
  const tells = (name) => proctor?.checks[name].on && proctor.checks[name].tell;
  if (!stream) status = { text: problem ? 'Camera off' : 'Starting camera…', ok: false };
  else if (models?.face === 'loading') status = { text: 'Starting checks…', ok: true };
  else if (look && tells('noFace') && look.dark) status = { text: 'Covered or too dark', ok: false };
  else if (look && tells('noFace') && look.faces === 0) status = { text: 'No face', ok: false };
  else if (look && tells('manyFaces') && look.faces > 1) status = { text: 'More than one face', ok: false };
  else if (look && look.faces === 1) status = { text: 'In view', ok: true };

  return {
    camera: wanted ? { stream, videoRef, status, retry, problem } : null,
    basic: models?.face === 'built-in' || models?.face === 'light',
    unavailable: unavailable.map((name) => NAMES[name]),
    notices,
    fullscreen: {
      // Strict: the paper is covered until the student is back.
      required: mode === 'strict' && screen.possible && !screen.inside,
      offer: mode === 'record' && screen.possible && !screen.inside,
      enter: goFullscreen,
    },
    /** The exam says how to count a warning. */
    onViolation: (report) => {
      violate.current = report;
    },
  };
}
