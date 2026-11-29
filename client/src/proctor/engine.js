// Face and phone detection on the student's own device. Nothing from the camera leaves it here.
// MediaPipe runs the BlazeFace and EfficientDet-Lite0 models in WebAssembly; all files come from this server.
// While the face model loads, or if it cannot run, the browser's own FaceDetector stands in where there is one;
// without it, only a covered or dark camera can be noticed.
import { headTurn, isDark } from './checks.js';

export const ASSETS = `${import.meta.env.BASE_URL}proctor/0.10.21`;

let files = null;
const loaded = {};

/** Loads once and keeps it; a failure can be tried again. */
function once(key, load) {
  loaded[key] ??= load().catch((error) => {
    delete loaded[key];
    throw error;
  });
  return loaded[key];
}

async function task(kind, options) {
  const vision = await import('@mediapipe/tasks-vision');
  files ??= await vision.FilesetResolver.forVisionTasks(`${ASSETS}/wasm`);
  // The library prints its progress notes as errors; only real messages are let through.
  self.Module = { printErr: (line) => !/^(INFO:|[IW]\d{4} )/.test(line) && console.warn(line) };
  return vision[kind].createFromOptions(files, { runningMode: 'IMAGE', ...options });
}

const model = (name) => ({ baseOptions: { modelAssetPath: `${ASSETS}/models/${name}`, delegate: 'CPU' } });

// One after the other: the two share the WebAssembly loader.
let queue = Promise.resolve();
const inTurn = (load) => {
  const next = queue.then(load);
  queue = next.catch(() => {});
  return next;
};

export const loadFace = () =>
  once('face', () => inTurn(() => task('FaceDetector', { ...model('blaze_face_short_range.tflite'), minDetectionConfidence: 0.5 })));

export const loadPhone = (confidence) =>
  once(`phone-${confidence}`, () => inTurn(() => task('ObjectDetector', {
    ...model('efficientdet_lite0.tflite'), categoryAllowlist: ['cell phone'], scoreThreshold: confidence / 100, maxResults: 3,
  })));

function builtIn() {
  try {
    return 'FaceDetector' in window ? new window.FaceDetector({ fastMode: true, maxDetectedFaces: 3 }) : null;
  } catch {
    return null;
  }
}

function dimly(video, canvas) {
  const context = canvas.getContext('2d', { willReadFrequently: true });
  context.drawImage(video, 0, 0, canvas.width, canvas.height);
  return isDark(context.getImageData(0, 0, canvas.width, canvas.height).data);
}

/**
 * `needs` says which checks are on. `onChange` hears when a model arrives or fails.
 * state.face: 'loading' | 'model' | 'built-in' | 'light' ; state.phone: 'off' | 'loading' | 'model' | 'unavailable'.
 * state.settled turns true once nothing is still loading.
 */
export function createEngine(needs, onChange = () => {}) {
  const spare = builtIn();
  const state = { face: needs.face ? 'loading' : 'off', phone: needs.phone ? 'loading' : 'off', settled: !needs.face && !needs.phone };
  let faces = null;
  let phones = null;
  let closed = false;
  const tell = () => {
    state.settled = state.face !== 'loading' && state.phone !== 'loading';
    if (!closed) onChange({ ...state });
  };

  if (needs.face) {
    loadFace().then((found) => {
      faces = found;
      state.face = 'model';
      tell();
    }, () => {
      state.face = spare ? 'built-in' : 'light';
      tell();
    });
  }
  if (needs.phone) {
    loadPhone(needs.confidence).then((found) => {
      phones = found;
      state.phone = 'model';
      tell();
    }, () => {
      state.phone = 'unavailable';
      tell();
    });
  }

  const canvas = document.createElement('canvas');
  canvas.width = 80;
  canvas.height = 60;

  return {
    state: () => ({ ...state }),

    /** One look at the video. `faces`, `turn` and `phone` are null when this device could not tell. */
    async look(video, { withPhone }) {
      const seen = { faces: null, turn: null, phone: null, dark: dimly(video, canvas) };
      try {
        if (faces) {
          const { detections } = faces.detect(video);
          seen.faces = detections.length;
          const points = detections[0]?.keypoints;
          if (detections.length === 1 && points?.length >= 3) {
            seen.turn = headTurn(points.slice(0, 3).map((point) => ({ x: point.x * video.videoWidth, y: point.y * video.videoHeight })));
          }
        } else if (needs.face && spare) {
          seen.faces = (await spare.detect(video)).length;
        }
      } catch {
        seen.faces = null;
      }
      if (phones && withPhone) {
        try {
          seen.phone = phones.detect(video).detections.length > 0;
        } catch {
          seen.phone = null;
        }
      }
      return seen;
    },

    // The models stay loaded for the next quiz.
    close() {
      closed = true;
    },
  };
}
