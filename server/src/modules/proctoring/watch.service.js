// What the exam page reports while a student works: events for the timeline and, in Full mode, a few photos.
// The browser is not trusted: the server decides what this quiz records, how often and how much.
import { randomBytes } from 'node:crypto';
import { HttpError } from '../../lib/httpError.js';
import * as v from '../../lib/validate.js';
import { proctorSite, effective, FACE_CHECKS, photoSettings } from './config.js';

export const EVENT_GAP_MS = 5000;
export const MAX_EVENTS = 300;
export const PHOTO_BYTES = 250 * 1024;
export const PHOTO_GAP_MS = 10_000;
const PHOTO_REASONS = ['start', 'check', ...Object.values(FACE_CHECKS).map((check) => check.event)];
const CLIPBOARD_ACTIONS = ['copy', 'cut', 'paste', 'menu'];

const wholeSeconds = (value) => (Number.isInteger(value) && value >= 0 && value <= 3600 ? value : 0);

/** The details to store for an event, or null when this quiz does not record it. */
function detailFor(body, config, mode) {
  const type = body?.type;
  const face = Object.entries(FACE_CHECKS).find(([, check]) => check.event === type);
  // Warnings mode saves nothing about the face.
  if (face) return mode === 'full' && config.checks[face[0]].on ? { seconds: wholeSeconds(body.seconds) } : null;
  // With the camera switched off for the app, there is nothing to report about it.
  if ((type === 'camera_off' || type === 'check_unavailable') && !config.camera) return null;
  if (type === 'camera_off') return {};
  if (type === 'check_unavailable') {
    if (body.check !== 'camera' && !Object.hasOwn(FACE_CHECKS, body.check)) throw v.bad('Unknown check');
    return { check: body.check };
  }
  // In strict mode leaving fullscreen is a warning instead, sent to /violation.
  if (type === 'fullscreen_exit') return config.fullscreen === 'record' ? {} : null;
  if (type === 'fullscreen_unsupported') return config.fullscreen === 'off' ? null : {};
  if (type === 'clipboard') {
    if (!CLIPBOARD_ACTIONS.includes(body.action)) throw v.bad('Unknown action');
    return config.clipboard === 'record' ? { action: body.action } : null;
  }
  throw v.bad('Unknown event');
}

/** A JPEG begins FF D8 FF and ends FF D9. The name and type the browser claims are not enough. */
export const isJpeg = (data) =>
  Buffer.isBuffer(data) && data.length > 125 && data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff && data.at(-2) === 0xff && data.at(-1) === 0xd9;

export function watchService({ db, exams, attempts, model, store }) {
  return {
    event: (user, attemptId, body) =>
      exams.holding(user.id, attemptId, async (connection, attempt, quiz, now) => {
        const config = effective(quiz.proctored, quiz.proctorCustom, await proctorSite(connection));
        if (attempt.submittedAt || !config) return { recorded: false };
        const detail = detailFor(body, config, quiz.proctored);
        if (!detail) return { recorded: false };

        const srv = (attempt.state.srv ??= {});
        const last = (srv.last ??= {});
        const key = `${body.type}:${detail.check ?? detail.action ?? ''}`;
        // A flickering check or a hostile page cannot fill the database.
        if (now - (last[key] ?? 0) < EVENT_GAP_MS || (srv.events ?? 0) >= MAX_EVENTS) return { recorded: false };
        last[key] = now;
        srv.events = (srv.events ?? 0) + 1;
        await model.event(connection, attempt.id, body.type, detail, new Date(now));
        if (body.type === 'camera_off') await model.cameraLost(connection, attempt.id);
        await attempts.keep(connection, attempt);
        return { recorded: true };
      }),

    capture: (user, attemptId, reason, data) => {
      if (!PHOTO_REASONS.includes(reason)) throw v.bad('Unknown reason');
      if (Buffer.isBuffer(data) && data.length > PHOTO_BYTES) throw new HttpError(413, 'too_large', 'The photo is larger than 250 KB');
      if (!isJpeg(data)) throw v.bad('The photo must be a JPEG image');

      return exams.holding(user.id, attemptId, async (connection, attempt, quiz, now) => {
        const config = effective(quiz.proctored, quiz.proctorCustom, await proctorSite(connection));
        if (attempt.submittedAt || !config?.photos) return { stored: false, why: 'off' };
        const taken = await model.photoCount(connection, attempt.id);
        const state = (stored, why) => ({ stored, ...(why && { why }), taken: taken + (stored ? 1 : 0), max: config.photos });
        if (taken >= config.photos) return state(false, 'limit');
        const srv = (attempt.state.srv ??= {});
        if (now - (srv.lastPhoto ?? 0) < PHOTO_GAP_MS) return state(false, 'soon');
        const { ceilingBytes } = await photoSettings(connection);
        if ((await model.storedBytes(connection)) + data.length > ceilingBytes) return state(false, 'storage');
        srv.lastPhoto = now;
        // The attempt number comes first so a left-over file can be matched to its attempt.
        const fileName = `${attempt.id}-${now}-${randomBytes(6).toString('hex')}.jpg`;
        await store.write(fileName, data);
        try {
          await model.addPhoto(connection, { attemptId: attempt.id, reason, fileName, bytes: data.length, at: new Date(now) });
          await attempts.keep(connection, attempt);
        } catch (error) {
          await store.remove([fileName]);
          throw error;
        }
        return state(true);
      });
    },
  };
}
