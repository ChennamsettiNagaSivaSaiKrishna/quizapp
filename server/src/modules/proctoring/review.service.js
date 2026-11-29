// What faculty see afterwards: the integrity report, one attempt's timeline and photos, and photo storage.
import { ZipArchive } from 'archiver';
import { HttpError } from '../../lib/httpError.js';
import * as v from '../../lib/validate.js';
import { notFound } from '../quizzes/quizzes.service.js';
import { cameraOn, photoSettings } from './config.js';
import { assess, FAST, sharedWrong } from './integrity.js';

const DAY_MS = 86_400_000;
// A file with no row may be a photo still being saved, so it is left alone for a while.
const SETTLE_MS = 10 * 60_000;
const seconds = (attempt) => (attempt.submittedAt ? Math.max(0, Math.round((attempt.submittedAt - attempt.startedAt) / 1000)) : null);
const camera = (value) => (value === null ? null : Boolean(value));

/** A spreadsheet treats text starting with these as a formula. */
const csvCell = (value) => {
  const text = String(value ?? '');
  return `"${(/^[=+\-@\t\r]/.test(text) ? `'${text}` : text).replace(/"/g, '""')}"`;
};
const safeName = (text) => String(text).replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/^[.\s]+|[.\s]+$/g, '').slice(0, 80) || 'quiz';

export function reviewService({ db, model, quizzes, questions, exams, store }) {
  async function quizOr404(quizId) {
    const quiz = await quizzes.find(quizId);
    if (!quiz || quiz.deletedAt) throw notFound();
    return quiz;
  }

  /** Every attempt of one quiz, judged. */
  async function judged(quiz) {
    await exams.settleExpired(quiz.id);
    const [attempts, counted, photos, bank] = await Promise.all([
      model.attempts({ quizId: quiz.id }), model.eventsOfQuiz(quiz.id), model.photoCounts(quiz.id), questions([quiz.id]),
    ]);
    const events = new Map();
    for (const row of counted) {
      if (!events.has(row.attemptId)) events.set(row.attemptId, {});
      events.get(row.attemptId)[row.type] = row.n;
    }
    const shared = sharedWrong(attempts, bank);
    return attempts.map((attempt) => {
      const own = events.get(attempt.id) ?? {};
      const taken = seconds(attempt);
      return {
        attemptId: attempt.id,
        regId: attempt.regId,
        name: attempt.name,
        year: attempt.year,
        attemptNo: attempt.attemptNo,
        submittedAt: attempt.submittedAt,
        reason: attempt.reason,
        score: attempt.score,
        total: attempt.total,
        percent: attempt.submittedAt && attempt.total ? Math.round((attempt.score / attempt.total) * 100) : null,
        timeSec: taken,
        warnings: attempt.violations,
        camera: camera(attempt.camOk),
        photos: photos.get(attempt.id) ?? 0,
        events: own,
        ...assess({ attempt, events: own, mode: quiz.proctored, shared: shared.get(attempt.id), seconds: taken }),
      };
    });
  }

  const filterOf = (query) => {
    const quizId = v.optionalId(query?.quizId, 'Quiz');
    const raw = query?.olderThanDays;
    const days = raw === undefined || raw === null || raw === '' ? 0 : Number(raw);
    if (!Number.isInteger(days) || days < 0 || days > 3650) throw v.bad('Days must be from 0 to 3650');
    return { quizId, before: days ? new Date(Date.now() - days * DAY_MS) : null };
  };

  /** Removes photo files nothing points to: their quiz or student was deleted, or a save failed. */
  async function sweep() {
    const files = await store.list();
    if (!files.length) return 0;
    const used = await model.filesInUse();
    const loose = files.filter((name) => !used.has(name));
    const attemptOf = (name) => Number(name.split('-')[0]);
    const alive = await model.attemptsIn([...new Set(loose.map(attemptOf).filter(Number.isInteger))]);
    const dead = [];
    for (const name of loose) {
      const info = await store.info(name);
      if (info && (!alive.has(attemptOf(name)) || Date.now() - info.mtimeMs > SETTLE_MS)) dead.push(name);
    }
    await store.remove(dead);
    return dead.length;
  }

  async function remove(filter) {
    const files = await model.removePhotos(filter);
    await store.remove(files);
    return files.length;
  }

  return {
    sweep,

    async overview() {
      const [list, usage, settings] = await Promise.all([model.quizzes(), model.usage(), photoSettings(db)]);
      return { quizzes: list, camera: await cameraOn(db), storage: { ...usage, ceilingBytes: settings.ceilingBytes, days: settings.days } };
    },

    /** Worst first, then by ID. */
    async integrity(quizId) {
      const quiz = await quizOr404(quizId);
      if (quiz.status === 'draft') throw new HttpError(409, 'state', 'A draft has no attempts');
      const rows = await judged(quiz);
      rows.sort((a, b) => b.points - a.points || a.regId.localeCompare(b.regId) || a.attemptNo - b.attemptNo);
      const levels = { high: 0, medium: 0, low: 0, clear: 0 };
      for (const row of rows) levels[row.level] += 1;
      return { quiz: { id: quiz.id, title: quiz.title, subject: quiz.subject, proctored: quiz.proctored }, rows, levels, fast: FAST, generatedAt: new Date() };
    },

    /** One attempt: its facts, the timeline and which photos there are. */
    async attempt(attemptId) {
      const [found] = await model.attempts({ attemptId });
      if (!found) throw new HttpError(404, 'not_found', 'Attempt not found');
      const quiz = await quizOr404(found.quizId);
      // Judged with the rest of the class, so shared answers show here too.
      const row = (await judged(quiz)).find((item) => item.attemptId === attemptId);
      const [events, photos] = await Promise.all([model.timeline(attemptId), model.photosOf(attemptId)]);
      const at = (moment) => Math.max(0, Math.round((moment - found.startedAt) / 1000));
      return {
        quiz: { id: quiz.id, title: quiz.title, proctored: quiz.proctored },
        attempt: { ...row, startedAt: found.startedAt },
        timeline: events.map((event) => ({ type: event.type, detail: event.detail, atSec: at(event.at) })),
        photos: photos.map((photo) => ({ id: photo.id, reason: photo.reason, atSec: at(photo.at) })),
      };
    },

    /** The file to send for one photo. */
    async photo(id) {
      const name = await model.photoFile(id);
      if (!name) throw new HttpError(404, 'not_found', 'Photo not found');
      if (!(await store.info(name))) throw new HttpError(404, 'not_found', 'The photo file is no longer on the server');
      return store.pathOf(name);
    },

    /** How many photos a clear-out would remove. */
    async count(query) {
      const { count, bytes } = await model.usage(filterOf(query));
      return { count, bytes };
    },

    async clear(body) {
      const filter = filterOf(body);
      if (body?.confirm !== 'DELETE') throw v.bad('Type DELETE to remove the photos');
      const { bytes } = await model.usage(filter);
      const removed = await remove(filter);
      return { removed, bytes };
    },

    /** Removes photos past their keeping time. Runs on its own. */
    async purgeExpired() {
      const { days } = await photoSettings(db);
      const removed = await remove({ before: new Date(Date.now() - days * DAY_MS) });
      await sweep();
      return removed;
    },

    /** The photos and a list of them as one zip, streamed from disk so memory stays small. */
    async backup(query, response) {
      const rows = await model.manifest(filterOf(query));
      if (!rows.length) throw new HttpError(404, 'not_found', 'There are no photos to back up');
      const fileOf = (row) => `${safeName(row.quiz)} (${row.quizId})/${safeName(row.regId)}_attempt${row.attemptNo}_${row.id}_${safeName(row.reason)}.jpg`;
      const there = [];
      for (const row of rows) there.push(Boolean(await store.info(row.fileName)));
      const head = ['File', 'Quiz', 'Roll no', 'Student', 'Attempt', 'Taken at (UTC)', 'Why', 'Bytes'];
      const lines = rows.map((row, i) => [there[i] ? fileOf(row) : 'file missing on the server', row.quiz, row.regId, row.name, row.attemptNo, row.at.toISOString(), row.reason, row.bytes]);

      response.setHeader('Content-Type', 'application/zip');
      response.setHeader('Content-Disposition', `attachment; filename="proctoring-photos-${new Date().toISOString().slice(0, 10)}.zip"`);
      // JPEGs are already compressed, so they are only stored.
      const zip = new ZipArchive({ store: true });
      zip.on('error', (error) => response.destroy(error));
      response.on('close', () => zip.abort());
      zip.pipe(response);
      zip.append(`\uFEFF${[head, ...lines].map((line) => line.map(csvCell).join(',')).join('\r\n')}\r\n`, { name: 'manifest.csv' });
      rows.forEach((row, i) => {
        if (there[i]) zip.file(store.pathOf(row.fileName), { name: fileOf(row) });
      });
      await zip.finalize();
    },
  };
}
