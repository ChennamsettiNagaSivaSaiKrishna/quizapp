import assert from 'node:assert/strict';
import { readdirSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { after, before, describe, test } from 'node:test';
import { strFromU8, unzipSync } from 'fflate';
import request from 'supertest';
import { sharedWrong } from '../src/modules/proctoring/integrity.js';
import { addUser, post, setup, signedIn } from './helpers.js';

let app;
let db;
let photoDir;
let faculty;
let subjectId;
const agents = {};
const STUDENTS = ['STU001', 'STU002', 'STU003', 'STU004'];
const QUESTIONS = Array.from({ length: 5 }, (_, i) => ({ kind: 'mcq', body: `Question ${i + 1}`, options: ['one', 'two', 'three', 'four'], answerIdx: 0 }));

/** Bytes that begin and end like a JPEG, which is all the server can honestly check. */
const jpeg = (size = 600, fill = 7) => {
  const data = Buffer.alloc(size, fill);
  data.set([0xff, 0xd8, 0xff, 0xe0], 0);
  data.set([0xff, 0xd9], size - 2);
  return data;
};
const binary = (res, done) => {
  const parts = [];
  res.on('data', (part) => parts.push(part));
  res.on('end', () => done(null, Buffer.concat(parts)));
};

async function published(settings = {}) {
  const made = await post(faculty, '/api/quizzes', { subjectId, title: 'Proctored quiz', proctored: 'full', ...settings });
  assert.equal(made.status, 201, made.text);
  for (const question of QUESTIONS) await post(faculty, `/api/quizzes/${made.body.id}/questions`, question);
  assert.equal((await post(faculty, `/api/quizzes/${made.body.id}/publish`)).status, 200);
  return made.body.id;
}

const start = (regId, quizId, body = { consent: true, camera: true }) => post(agents[regId], `/api/my-quizzes/${quizId}/start`, body);
async function begin(regId, quizId, body) {
  const res = await start(regId, quizId, body);
  assert.equal(res.status, 200, res.text);
  return (await agents[regId].get(`/api/attempts/${res.body.attemptId}`)).body;
}
/** `picks` gives the option chosen for each question in bank order. */
async function submit(regId, exam, picks, seconds) {
  const answers = Object.fromEntries(exam.questions.map((q) => [q.id, picks[QUESTIONS.findIndex((item) => item.body === q.body)]]));
  await db.execute('UPDATE test_attempts SET started_at = UTC_TIMESTAMP(3) - INTERVAL ? SECOND WHERE id = ?', [seconds, exam.id]);
  const done = await post(agents[regId], `/api/attempts/${exam.id}/submit`, { answers, rev: 1 });
  assert.equal(done.status, 200, done.text);
}

const event = (regId, attemptId, body) => post(agents[regId], `/api/attempts/${attemptId}/event`, body);
const capture = (regId, attemptId, data, reason = 'start', type = 'image/jpeg') =>
  agents[regId].post(`/api/attempts/${attemptId}/capture?reason=${reason}`).set('X-Quiz-App', '1').set('Content-Type', type).send(data);
/** Lets the next photo through without waiting ten seconds. */
const forgetLastPhoto = (attemptId) => db.execute("UPDATE test_attempts SET state = JSON_REMOVE(state, '$.srv.lastPhoto') WHERE id = ?", [attemptId]);
const typesOf = async (attemptId) => (await db.execute('SELECT type FROM proctor_events WHERE attempt_id = ? ORDER BY id', [attemptId]))[0].map((row) => row.type);
const filesOnDisk = () => {
  try {
    return readdirSync(photoDir);
  } catch {
    return [];
  }
};
const photoRows = async () => (await db.execute('SELECT COUNT(*) AS n FROM proctor_captures'))[0][0].n;

before(async () => {
  let config;
  ({ app, db, config } = await setup('quiz_proctoring_test'));
  photoDir = config.photoDir;
  await addUser(db, { regId: 'FAC001', role: 'faculty' });
  for (const regId of STUDENTS) await addUser(db, { regId });
  faculty = await signedIn(app, 'FAC001');
  for (const regId of STUDENTS) agents[regId] = await signedIn(app, regId);
  subjectId = (await post(faculty, '/api/subjects', { name: 'Data Structures' })).body.id;
});
after(() => db.end());

describe('settings per quiz', () => {
  test('each mode has defaults, and own choices are checked', async () => {
    const options = (await faculty.get('/api/quizzes/options')).body;
    assert.equal(options.proctorDefaults.full.cameraRequired, true);
    assert.deepEqual(options.proctorDefaults.full.checks.lookAway, { on: true, seconds: 6, tell: false, degrees: 40 });

    for (const proctorCustom of [{ photos: 11 }, { fullscreen: 'always' }, { checks: { phone: { confidence: 5 } } }, { checks: { noFace: { seconds: 0 } } }, 'strict', []]) {
      const res = await post(faculty, '/api/quizzes', { subjectId, title: 'Bad options', proctored: 'full', proctorCustom });
      assert.equal(res.status, 400, JSON.stringify(proctorCustom));
    }
    const quizId = await published({ proctorCustom: { photos: 5, checks: { phone: { on: false } }, nonsense: 1 } });
    const saved = (await faculty.get(`/api/quizzes/${quizId}`)).body.proctorCustom;
    assert.equal(saved.photos, 5);
    assert.equal(saved.checks.phone.on, false);
    assert.equal(saved.checks.noFace.seconds, 6);
    assert.equal(saved.nonsense, undefined);

    const seen = (await agents.STU001.get(`/api/my-quizzes/${quizId}`)).body;
    assert.deepEqual([seen.proctor.photos, seen.proctor.checks.phone.on, seen.photoDays], [5, false, 30]);
    const off = await published({ proctored: 'off' });
    assert.equal((await agents.STU001.get(`/api/my-quizzes/${off}`)).body.proctor, null);
    // Warnings mode never takes photos, whatever was asked.
    const warned = await published({ proctored: 'warnings', proctorCustom: { photos: 9 } });
    assert.equal((await agents.STU001.get(`/api/my-quizzes/${warned}`)).body.proctor.photos, 0);
  });

  test('a quiz that needs the camera cannot start without it', async () => {
    const full = await published();
    assert.equal((await start('STU001', full, { consent: true })).status, 400);
    assert.equal((await start('STU001', full, { consent: true, camera: 'yes' })).status, 400);
    const exam = await begin('STU001', full);
    assert.equal(exam.proctor.cameraRequired, true);
    const [[row]] = await db.execute('SELECT cam_ok FROM test_attempts WHERE id = ?', [exam.id]);
    assert.equal(row.cam_ok, 1);

    const relaxed = await published({ proctorCustom: { cameraRequired: false } });
    const without = await begin('STU001', relaxed, { consent: true, camera: false });
    const [[other]] = await db.execute('SELECT cam_ok FROM test_attempts WHERE id = ?', [without.id]);
    assert.equal(other.cam_ok, 0);
    await begin('STU001', await published({ proctored: 'warnings' }), { consent: true });
  });
});

describe('events', () => {
  test('Full records the timeline; flooding, other owners and finished attempts do not', async () => {
    const quizId = await published({ proctorCustom: { checks: { lookAway: { on: false } } } });
    const exam = await begin('STU001', quizId);
    assert.deepEqual((await event('STU001', exam.id, { type: 'phone', seconds: 3 })).body, { recorded: true });
    assert.deepEqual((await event('STU001', exam.id, { type: 'phone', seconds: 3 })).body, { recorded: false });
    assert.deepEqual((await event('STU001', exam.id, { type: 'look_away', seconds: 7 })).body, { recorded: false });
    await event('STU001', exam.id, { type: 'clipboard', action: 'paste' });
    await event('STU001', exam.id, { type: 'fullscreen_exit' });
    await event('STU001', exam.id, { type: 'camera_off' });
    await event('STU001', exam.id, { type: 'check_unavailable', check: 'phone' });
    assert.deepEqual(await typesOf(exam.id), ['phone', 'clipboard', 'fullscreen_exit', 'camera_off', 'check_unavailable']);

    for (const body of [{ type: 'drop table' }, { type: 'clipboard', action: 'steal' }, { type: 'check_unavailable', check: 'x' }, {}]) {
      assert.equal((await event('STU001', exam.id, body)).status, 400, JSON.stringify(body));
    }
    assert.equal((await event('STU002', exam.id, { type: 'phone' })).status, 404);
    assert.equal((await event('STU001', 999999, { type: 'phone' })).status, 404);
    assert.equal((await post(faculty, `/api/attempts/${exam.id}/event`, { type: 'phone' })).status, 403);
    // An event is never a warning, and the camera loss is remembered.
    const [[row]] = await db.execute('SELECT violations, cam_ok FROM test_attempts WHERE id = ?', [exam.id]);
    assert.deepEqual([row.violations, row.cam_ok], [0, 0]);

    await submit('STU001', exam, [0, 0, 0, 0, 0], 60);
    assert.deepEqual((await event('STU001', exam.id, { type: 'many_faces' })).body, { recorded: false });
  });

  test('Warnings only saves nothing about the face', async () => {
    const quizId = await published({ proctored: 'warnings', proctorCustom: { clipboard: 'record' } });
    const exam = await begin('STU002', quizId);
    for (const type of ['no_face', 'many_faces', 'look_away', 'phone']) {
      assert.deepEqual((await event('STU002', exam.id, { type, seconds: 9 })).body, { recorded: false });
    }
    await event('STU002', exam.id, { type: 'clipboard', action: 'copy' });
    assert.deepEqual(await typesOf(exam.id), ['clipboard']);
    assert.deepEqual((await capture('STU002', exam.id, jpeg())).body, { stored: false, why: 'off' });
    assert.equal(await photoRows(), 0);
  });

  test('leaving fullscreen is a warning only when the quiz is strict', async () => {
    const relaxed = await begin('STU002', await published());
    const leave = (id) => post(agents.STU002, `/api/attempts/${id}/violation`, { type: 'fullscreen' });
    assert.equal((await leave(relaxed.id)).body.violations, 0);
    const strict = await begin('STU002', await published({ proctorCustom: { fullscreen: 'strict' } }));
    assert.equal((await leave(strict.id)).body.violations, 1);
    // In strict mode it arrives as a warning, not as a second event.
    assert.deepEqual((await event('STU002', strict.id, { type: 'fullscreen_exit' })).body, { recorded: false });
    assert.deepEqual(await typesOf(strict.id), ['fullscreen']);
  });
});

describe('photos', () => {
  test('only real JPEGs, small, few, and not too often', async () => {
    const quizId = await published({ proctorCustom: { photos: 2 } });
    const exam = await begin('STU003', quizId);
    assert.equal((await capture('STU003', exam.id, Buffer.from('<svg onload=alert(1)>'.repeat(20)))).status, 400);
    assert.equal((await capture('STU003', exam.id, jpeg(), 'start', 'image/png')).status, 400);
    assert.equal((await capture('STU003', exam.id, jpeg(), 'selfie')).status, 400);
    assert.equal((await capture('STU003', exam.id, jpeg(251 * 1024 + 2000))).status, 413);
    assert.equal((await capture('STU004', exam.id, jpeg())).status, 404);
    assert.equal(await photoRows(), 0);

    assert.deepEqual((await capture('STU003', exam.id, jpeg())).body, { stored: true, taken: 1, max: 2 });
    assert.deepEqual((await capture('STU003', exam.id, jpeg())).body, { stored: false, why: 'soon', taken: 1, max: 2 });
    await forgetLastPhoto(exam.id);
    assert.equal((await capture('STU003', exam.id, jpeg(), 'phone')).body.taken, 2);
    await forgetLastPhoto(exam.id);
    assert.equal((await capture('STU003', exam.id, jpeg())).body.why, 'limit');
    assert.equal((await agents.STU003.get(`/api/attempts/${exam.id}`)).body.photosTaken, 2);
    assert.equal(await photoRows(), 2);
    assert.equal(filesOnDisk().length, 2);
    assert.ok(filesOnDisk().every((name) => new RegExp(`^${exam.id}-\\d+-[0-9a-f]{12}\\.jpg$`).test(name)));
  });

  test('the storage ceiling stops new photos', async () => {
    const exam = await begin('STU004', await published());
    await db.execute("INSERT INTO settings (name, value) VALUES ('photo_ceiling_mb', '1')");
    await db.execute('UPDATE proctor_captures SET bytes = 524200');
    assert.equal((await capture('STU004', exam.id, jpeg())).body.why, 'storage');
    await db.execute("DELETE FROM settings WHERE name = 'photo_ceiling_mb'");
    await db.execute('UPDATE proctor_captures SET bytes = 600');
  });
});

describe('review', () => {
  let quizId;
  const attempts = {};

  before(async () => {
    await db.execute('DELETE FROM tests');
    await app.locals.purgePhotos();
    assert.deepEqual(filesOnDisk(), []);
    quizId = await published();
    // STU001 and STU002 give the same wrong answers on three questions; STU003 is perfect and very fast.
    for (const regId of STUDENTS) attempts[regId] = await begin(regId, quizId);
    await event('STU001', attempts.STU001.id, { type: 'phone', seconds: 4 });
    await event('STU001', attempts.STU001.id, { type: 'many_faces', seconds: 5 });
    await capture('STU001', attempts.STU001.id, jpeg(700, 3), 'phone');
    await submit('STU001', attempts.STU001, [2, 3, 2, 0, 0], 300);
    await submit('STU002', attempts.STU002, [2, 3, 2, 0, 0], 320);
    await submit('STU003', attempts.STU003, [0, 0, 0, 0, 0], 12);
    await submit('STU004', attempts.STU004, [0, 0, 0, 0, 1], 400);
  });

  test('only faculty see any of it', async () => {
    const [[photo]] = await db.execute('SELECT id FROM proctor_captures LIMIT 1');
    const student = agents.STU001;
    const calls = [
      student.get('/api/proctoring'), student.get(`/api/proctoring/attempts/${attempts.STU001.id}`), student.get(`/api/proctoring/photos/${photo.id}`),
      student.get('/api/proctoring/photos/count'), student.get('/api/proctoring/backup'), student.get(`/api/quizzes/${quizId}/integrity`),
      post(student, '/api/proctoring/photos/clear', { confirm: 'DELETE' }),
    ];
    for (const res of await Promise.all(calls)) assert.equal(res.status, 403, res.text);
    assert.equal((await request(app).get(`/api/proctoring/photos/${photo.id}`)).status, 401);
    assert.equal(await photoRows(), 1);
  });

  test('levels come with their reasons, worst first', async () => {
    const report = (await faculty.get(`/api/quizzes/${quizId}/integrity`)).body;
    const by = Object.fromEntries(report.rows.map((row) => [row.regId, row]));
    assert.deepEqual(report.rows.map((row) => row.regId), ['STU001', 'STU002', 'STU003', 'STU004']);
    assert.deepEqual([by.STU001.level, by.STU002.level, by.STU003.level, by.STU004.level], ['high', 'medium', 'medium', 'clear']);
    assert.deepEqual(by.STU001.reasons, ['More than one face seen 1 time', 'Phone in view 1 time', 'Same wrong answers as STU002 on 3 questions']);
    assert.deepEqual(by.STU002.reasons, ['Same wrong answers as STU001 on 3 questions']);
    assert.match(by.STU003.reasons[0], /^Scored 100% in 1[23] s, under 8 s a question$/);
    assert.deepEqual([by.STU001.photos, by.STU004.reasons], [1, []]);
    assert.deepEqual(report.levels, { high: 1, medium: 2, low: 0, clear: 1 });

    const overview = (await faculty.get('/api/proctoring')).body;
    assert.deepEqual([overview.quizzes.length, overview.quizzes[0].attempts, overview.quizzes[0].photos], [1, 4, 1]);
    assert.deepEqual([overview.storage.count, overview.storage.bytes, overview.storage.days], [1, 700, 30]);
  });

  test('a wrong answer much of the class chose proves nothing', () => {
    const questions = [1, 2, 3].map((id) => ({ id, kind: 'mcq', answerIdx: 0 }));
    const made = Array.from({ length: 12 }, (_, i) => ({ id: i + 1, userId: i + 1, regId: `S${i}`, submittedAt: new Date(), state: { answers: { 1: 2, 2: 2, 3: 2 } } }));
    assert.equal(sharedWrong(made, questions).size, 0);
    assert.equal(sharedWrong(made.slice(0, 2), questions).size, 2);
    const typed = [{ id: 1, kind: 'tf', answerIdx: 0 }, { id: 2, kind: 'tf', answerIdx: 0 }, { id: 3, kind: 'tf', answerIdx: 0 }];
    const pair = made.slice(0, 2).map((attempt) => ({ ...attempt, state: { answers: { 1: 1, 2: 1, 3: 1 } } }));
    assert.equal(sharedWrong(pair, typed).size, 0);
  });

  test('one attempt shows its timeline and photos', async () => {
    const one = (await faculty.get(`/api/proctoring/attempts/${attempts.STU001.id}`)).body;
    assert.deepEqual(one.timeline.map((item) => item.type), ['phone', 'many_faces']);
    assert.deepEqual(one.timeline[0].detail, { seconds: 4 });
    assert.deepEqual([one.photos.length, one.photos[0].reason, one.attempt.level], [1, 'phone', 'high']);
    const picture = await faculty.get(`/api/proctoring/photos/${one.photos[0].id}`).buffer(true).parse(binary);
    assert.equal(picture.headers['content-type'], 'image/jpeg');
    assert.equal(picture.headers['cache-control'], 'no-store');
    assert.ok(picture.body.equals(jpeg(700, 3)));
    assert.equal((await faculty.get('/api/proctoring/photos/999999')).status, 404);
  });

  test('backup is a zip with a list of what is in it', async () => {
    await db.execute("UPDATE users SET name = '=cmd()' WHERE reg_id = 'STU001'");
    const res = await faculty.get(`/api/proctoring/backup?quizId=${quizId}`).buffer(true).parse(binary);
    assert.equal(res.status, 200);
    assert.match(res.headers['content-disposition'], /proctoring-photos-\d{4}-\d\d-\d\d\.zip/);
    const files = unzipSync(new Uint8Array(res.body));
    const names = Object.keys(files);
    assert.equal(names.length, 2);
    const picture = names.find((name) => name.endsWith('.jpg'));
    assert.match(picture, /^Proctored quiz \(\d+\)\/STU001_attempt1_\d+_phone\.jpg$/);
    assert.ok(Buffer.from(files[picture]).equals(jpeg(700, 3)));
    const manifest = strFromU8(files['manifest.csv']);
    assert.ok(manifest.includes(`"${picture}"`));
    // A name that looks like a formula is made harmless for spreadsheets.
    assert.ok(manifest.includes('"\'=cmd()"'));
    assert.equal((await faculty.get('/api/proctoring/backup?quizId=999999')).status, 404);
  });

  test('clearing needs the word DELETE, and old photos go by themselves', async () => {
    assert.equal((await post(faculty, '/api/proctoring/photos/clear', { confirm: 'yes' })).status, 400);
    assert.equal((await post(faculty, '/api/proctoring/photos/clear', { confirm: 'DELETE', olderThanDays: -1 })).status, 400);
    assert.deepEqual((await post(faculty, '/api/proctoring/photos/clear', { confirm: 'DELETE', olderThanDays: 7 })).body, { removed: 0, bytes: 0 });
    assert.deepEqual((await faculty.get(`/api/proctoring/photos/count?quizId=${quizId}`)).body, { count: 1, bytes: 700 });

    assert.equal(await app.locals.purgePhotos(), 0);
    await db.execute('UPDATE proctor_captures SET created_at = UTC_TIMESTAMP(3) - INTERVAL 31 DAY');
    assert.equal(await app.locals.purgePhotos(), 1);
    assert.equal(await photoRows(), 0);
    assert.deepEqual(filesOnDisk(), []);
    // The attempt and its timeline stay.
    assert.deepEqual(await typesOf(attempts.STU001.id), ['phone', 'many_faces']);
  });
});

describe('photo files', () => {
  const take = async (regId) => {
    const quizId = await published();
    const exam = await begin(regId, quizId);
    assert.equal((await capture(regId, exam.id, jpeg())).body.stored, true);
    const [[row]] = await db.execute('SELECT id, file_name AS name FROM proctor_captures WHERE attempt_id = ?', [exam.id]);
    return { quizId, exam, ...row };
  };

  test('a file lost from the disk is reported, not served', async () => {
    const taken = await take('STU001');
    rmSync(join(photoDir, taken.name));
    assert.equal((await faculty.get(`/api/proctoring/photos/${taken.id}`)).status, 404);
    const res = await faculty.get(`/api/proctoring/backup?quizId=${taken.quizId}`).buffer(true).parse(binary);
    const files = unzipSync(new Uint8Array(res.body));
    assert.deepEqual(Object.keys(files), ['manifest.csv']);
    assert.ok(strFromU8(files['manifest.csv']).includes('file missing on the server'));
  });

  test('deleting a quiz forever deletes its photo files', async () => {
    const taken = await take('STU002');
    assert.ok(filesOnDisk().includes(taken.name));
    assert.equal((await faculty.delete(`/api/quizzes/${taken.quizId}`).set('X-Quiz-App', '1')).status, 204);
    assert.equal((await post(faculty, `/api/quizzes/${taken.quizId}/purge`, { confirm: 'DELETE' })).status, 204);
    assert.ok(!filesOnDisk().includes(taken.name));
  });

  test('a left-over file is removed once it has had time to be recorded', async () => {
    const taken = await take('STU003');
    const stray = `${taken.exam.id}-1-abcdefabcdef.jpg`;
    writeFileSync(join(photoDir, stray), jpeg());
    await app.locals.purgePhotos();
    assert.ok(filesOnDisk().includes(stray), 'a new file may still be mid-save');
    const old = new Date(Date.now() - 3_600_000);
    utimesSync(join(photoDir, stray), old, old);
    await app.locals.purgePhotos();
    assert.ok(!filesOnDisk().includes(stray));
    assert.ok(filesOnDisk().includes(taken.name));
  });
});

describe('the camera switched off for the whole app', () => {
  const change = (camera) => faculty.put('/api/settings/proctoring').set('X-Quiz-App', '1').send({ camera });
  after(() => change(true));

  test('only faculty can switch it, and it says what it is', async () => {
    assert.deepEqual((await faculty.get('/api/settings/proctoring')).body, { camera: true, photoDays: 30 });
    assert.equal((await agents.STU001.get('/api/settings/proctoring')).status, 403);
    assert.equal((await agents.STU001.put('/api/settings/proctoring').set('X-Quiz-App', '1').send({ camera: false })).status, 403);
    assert.equal((await change('no')).status, 400);
    assert.deepEqual((await change(false)).body, { camera: false, photoDays: 30 });
    assert.equal((await faculty.get('/api/quizzes/options')).body.camera, false);
    assert.equal((await faculty.get('/api/proctoring')).body.camera, false);
  });

  test('no quiz asks for the camera, keeps face events or photos, and warnings stay', async () => {
    await change(false);
    const quizId = await published({ proctorCustom: { fullscreen: 'strict' } });
    const seen = (await agents.STU001.get(`/api/my-quizzes/${quizId}`)).body;
    assert.deepEqual([seen.proctor.cameraRequired, seen.proctor.photos, seen.photoDays], [false, 0, null]);
    assert.ok(Object.values(seen.proctor.checks).every((check) => !check.on));
    assert.deepEqual([seen.proctor.fullscreen, seen.proctor.clipboard], ['strict', 'record']);

    const exam = await begin('STU001', quizId, { consent: true });
    assert.equal(exam.proctor.camera, false);
    const [[row]] = await db.execute('SELECT cam_ok FROM test_attempts WHERE id = ?', [exam.id]);
    assert.equal(row.cam_ok, null);
    for (const body of [{ type: 'phone', seconds: 3 }, { type: 'no_face' }, { type: 'camera_off' }, { type: 'check_unavailable', check: 'phone' }]) {
      assert.deepEqual((await event('STU001', exam.id, body)).body, { recorded: false }, body.type);
    }
    assert.deepEqual((await capture('STU001', exam.id, jpeg())).body, { stored: false, why: 'off' });
    assert.equal((await post(agents.STU001, `/api/attempts/${exam.id}/violation`, { type: 'fullscreen' })).body.violations, 1);
    await event('STU001', exam.id, { type: 'clipboard', action: 'paste' });
    assert.deepEqual(await typesOf(exam.id), ['fullscreen', 'clipboard']);
  });

  test('switching it back on restores each quiz\u2019s own choices', async () => {
    await change(false);
    const quizId = await published({ proctorCustom: { photos: 5 } });
    await change(true);
    const seen = (await agents.STU002.get(`/api/my-quizzes/${quizId}`)).body;
    assert.deepEqual([seen.proctor.camera, seen.proctor.cameraRequired, seen.proctor.photos], [true, true, 5]);
  });
});
