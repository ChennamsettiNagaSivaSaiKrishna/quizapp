// A replaced site shows a notice with the new address and takes nothing more.
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import request from 'supertest';
import { loadConfig } from '../src/config.js';
import { addUser, post, SECRET, setup } from './helpers.js';

const TO = 'https://new.example.com';

describe('a site that has moved', () => {
  let main;
  before(async () => {
    main = await setup('quiz_moved_test', { MOVED_TO: TO });
    await addUser(main.db, { regId: 'ST001' });
  });
  after(() => main.db.end());

  test('every page is the notice, with the new address and the old credentials', async () => {
    for (const path of ['/', '/sign-in', '/student/lab', '/assets/index.js']) {
      const res = await request(main.app).get(path);
      assert.equal(res.status, 200, path);
      assert.match(res.text, /href="https:\/\/new\.example\.com\/"/);
      assert.match(res.text, /under maintenance[\s\S]*Use your old credentials/);
      assert.equal(res.headers['cache-control'], 'no-store');
    }
    // The security policy would refuse these.
    assert.doesNotMatch((await request(main.app).get('/')).text, /<style|<script|style=/);
    const css = await request(main.app).get('/moved.css');
    assert.match(css.headers['content-type'], /text\/css/);
  });

  test('sign-ins and uploads are refused, also from a page left open; the health check stays', async () => {
    const login = await post(request(main.app), '/api/auth/login', { regId: 'ST001', password: 'River7stone' });
    assert.equal(login.status, 410);
    assert.match(login.body.message, /new site: https:\/\/new\.example\.com/);
    assert.equal(login.headers['set-cookie'], undefined);
    for (const path of ['/api/auth/me', '/api/lab/1/problems/1', '/api/practice/problems/1/solved', '/api/backup/download']) {
      assert.equal((await request(main.app).get(path)).status, 410, path);
    }
    assert.equal((await request(main.app).get('/api/health')).status, 200);
  });

  test('only an https address switches it on, and without one nothing changes', () => {
    const load = (MOVED_TO) => loadConfig({ DATABASE_URL: 'mysql://x@127.0.0.1/x', JWT_SECRET: SECRET, MOVED_TO }).movedTo;
    assert.equal(load(''), '');
    assert.equal(load(undefined), '');
    assert.equal(load(' https://new.example.com '), 'https://new.example.com/');
    for (const bad of ['http://new.example.com', 'new.example.com', 'javascript:alert(1)']) assert.throws(() => load(bad), /MOVED_TO/, bad);
  });
});
