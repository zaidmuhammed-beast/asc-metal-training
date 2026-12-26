'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

process.env.NODE_ENV = 'test';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'portal-test-'));
process.env.ADMIN_EMAIL = 'admin@test.local';
process.env.ADMIN_PASSWORD = 'admin-password';

const app = require('../server');
const courses = require('../config/courses.json').modules;

function client(base) {
  let cookie = '';
  return async (method, url, body) => {
    const headers = cookie ? { cookie } : {};
    let payload;
    if (body instanceof FormData) payload = body;
    else if (body) { payload = JSON.stringify(body); headers['content-type'] = 'application/json'; }
    const res = await fetch(base + url, { method, headers, body: payload });
    const set = res.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0];
    const text = await res.text();
    let json; try { json = JSON.parse(text); } catch { json = text; }
    return { status: res.status, body: json };
  };
}

test('candidate journey: signup → resume → videos → shortlisted', async t => {
  const server = app.listen(0);
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}`;
  const c = client(base);

  let r = await c('POST', '/api/auth/signup', { firstName: 'Jane', lastName: 'Smith', email: 'jane@example.com', password: 'secret123' });
  assert.equal(r.status, 200);

  r = await c('GET', '/api/modules');
  assert.ok(r.body.modules.every(m => m.locked), 'videos locked before resume');
  assert.ok(!JSON.stringify(r.body).includes('answerIndex'), 'answers never sent to browser');

  const fd = new FormData();
  const resumeText = fs.readFileSync(path.join(__dirname, 'fixtures', 'resume.txt'));
  fd.append('resume', new Blob([resumeText], { type: 'text/plain' }), 'resume.txt');
  r = await c('POST', '/api/resume', fd);
  assert.equal(r.status, 200);
  assert.ok(r.body.candidate.resume.score >= 70, `resume score ${r.body.candidate.resume.score}`);

  r = await c('GET', '/api/modules');
  assert.equal(r.body.modules[0].locked, false);
  assert.ok(r.body.modules.slice(1).every(m => m.locked), 'only the first video is open');

  // Later videos refuse progress and answers until the one before is completed.
  const second = courses[1];
  r = await c('POST', `/api/modules/${second.id}/progress`, { position: second.checkpoints[0].at });
  assert.equal(r.status, 403);
  r = await c('POST', `/api/modules/${second.id}/checkpoints/${second.checkpoints[0].id}`, { choice: second.checkpoints[0].answerIndex });
  assert.equal(r.status, 403);
  r = await c('POST', `/api/modules/${second.id}/complete`);
  assert.equal(r.status, 403);

  // Cannot skip past the first question or answer ahead of the video.
  const first = courses[0];
  r = await c('POST', `/api/modules/${first.id}/progress`, { position: first.durationSec });
  assert.equal(r.body.maxWatched, first.checkpoints[0].at);
  const later = first.checkpoints.find(cp => cp.at > first.checkpoints[0].at);
  r = await c('POST', `/api/modules/${first.id}/checkpoints/${later.id}`, { choice: 0 });
  assert.equal(r.status, 400);
  r = await c('POST', `/api/modules/${first.id}/complete`);
  assert.equal(r.status, 400);

  let last;
  for (const m of courses) {
    for (const [i, cp] of m.checkpoints.entries()) {
      await c('POST', `/api/modules/${m.id}/progress`, { position: cp.at });
      // Get one question wrong overall to make sure scoring is not all-or-nothing.
      const choice = m.id === 'al' && i === 0 ? (cp.answerIndex + 1) % cp.options.length : cp.answerIndex;
      r = await c('POST', `/api/modules/${m.id}/checkpoints/${cp.id}`, { choice });
      assert.equal(r.status, 200);
      r = await c('POST', `/api/modules/${m.id}/checkpoints/${cp.id}`, { choice });
      assert.equal(r.status, 409, 'one attempt per question');
    }
    await c('POST', `/api/modules/${m.id}/progress`, { position: m.durationSec });
    last = await c('POST', `/api/modules/${m.id}/complete`);
    assert.equal(last.status, 200);
    // Completing a video unlocks exactly the next one.
    const mods = (await c('GET', '/api/modules')).body.modules;
    const idx = mods.findIndex(x => x.id === m.id);
    mods.forEach((x, j) => assert.equal(x.locked, j > idx + 1, `after ${m.id}: ${x.id} locked=${x.locked}`));
  }
  assert.equal(last.body.allDone, true);
  const result = last.body.candidate.result;
  assert.equal(result.assessment.correct, result.assessment.total - 1);
  assert.equal(result.status, 'shortlisted');

  // Recruiter sees the candidate and can override.
  const a = client(base);
  r = await a('POST', '/api/auth/login', { email: 'admin@test.local', password: 'admin-password' });
  assert.equal(r.body.role, 'admin');
  r = await a('GET', '/api/admin/candidates');
  const row = r.body.candidates.find(x => x.email === 'jane@example.com');
  assert.equal(row.status, 'shortlisted');
  r = await a('POST', `/api/admin/candidates/${row.id}/status`, { status: 'review', note: 'Check references' });
  assert.equal(r.body.candidate.result.status, 'review');
  r = await a('GET', '/api/admin/export.csv');
  assert.match(r.body, /jane@example.com/);

  // Candidates cannot reach admin endpoints.
  r = await c('GET', '/api/admin/candidates');
  assert.equal(r.status, 403);
});

test('weak candidate is not progressed', async t => {
  const server = app.listen(0);
  t.after(() => server.close());
  const c = client(`http://127.0.0.1:${server.address().port}`);
  await c('POST', '/api/auth/signup', { firstName: 'Sam', lastName: 'Lee', email: 'sam@example.com', password: 'secret123' });
  const fd = new FormData();
  fd.append('resume', new Blob(['Graphic designer making logos and brand identities in Illustrator for small studios. '.repeat(6)]), 'cv.txt');
  await c('POST', '/api/resume', fd);
  let last;
  for (const m of courses) {
    for (const cp of m.checkpoints) {
      await c('POST', `/api/modules/${m.id}/progress`, { position: cp.at });
      await c('POST', `/api/modules/${m.id}/checkpoints/${cp.id}`, { choice: (cp.answerIndex + 1) % cp.options.length });
    }
    await c('POST', `/api/modules/${m.id}/progress`, { position: m.durationSec });
    last = await c('POST', `/api/modules/${m.id}/complete`);
  }
  assert.equal(last.body.candidate.result.status, 'not_progressed');
});

test('admin login follows ADMIN_EMAIL / ADMIN_PASSWORD when they change', async t => {
  process.env.ADMIN_PASSWORD = '"new-password"'; // quotes pasted by mistake are ignored
  const fresh = require.resolve('../server');
  delete require.cache[fresh];
  const app2 = require('../server');
  const server = app2.listen(0);
  t.after(() => { server.close(); process.env.ADMIN_PASSWORD = 'admin-password'; });
  const c = client(`http://127.0.0.1:${server.address().port}`);
  let r = await c('POST', '/api/auth/login', { email: ' Admin@Test.local ', password: 'new-password' });
  assert.equal(r.body.role, 'admin');
  r = await c('POST', '/api/auth/login', { email: 'admin@test.local', password: 'admin-password' });
  assert.equal(r.status, 401);
});

test('admin can replace the course; candidates get the new videos and questions', async t => {
  const server = app.listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  const a = client(base);
  t.after(async () => { await a('POST', '/api/admin/courses/reset'); server.close(); });
  // The previous test changed the admin password, so accept either.
  for (const password of ['admin-password', 'new-password']) {
    if ((await a('POST', '/api/auth/login', { email: 'admin@test.local', password })).status === 200) break;
  }

  // Bad input is rejected with a clear message and nothing is saved.
  let r = await a('PUT', '/api/admin/courses', { modules: [{ title: 'X', durationSec: 60, videoUrl: 'javascript:alert(1)', checkpoints: [] }] });
  assert.equal(r.status, 400);
  assert.match(r.body.error, /https:\/\//);
  r = await a('PUT', '/api/admin/courses', { modules: [{ title: 'X', durationSec: 60, chapters: [{ at: 0, title: 'Hi' }], checkpoints: [{ at: 90, question: 'Q?', options: ['a', 'b'], answerIndex: 0 }] }] });
  assert.equal(r.status, 400);
  assert.match(r.body.error, /inside the video/);

  r = await a('PUT', '/api/admin/courses', { modules: [{
    title: 'Safety basics', tags: 'PPE, Lifting', videoUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', durationSec: 95,
    checkpoints: [
      { at: 60, question: 'Second?', options: ['x', 'y', 'z'], answerIndex: 2 },
      { at: 20, question: 'First?', options: ['yes', 'no'], answerIndex: 0, explanation: 'Because.' }
    ]
  }] });
  assert.equal(r.status, 200);
  const mod = r.body.modules[0];
  assert.deepEqual(mod.tags, ['PPE', 'Lifting']);
  assert.deepEqual(mod.checkpoints.map(q => q.question), ['First?', 'Second?'], 'questions sorted by time');

  // Editing keeps question ids, so answers already given still count.
  r = await a('GET', '/api/admin/courses');
  const ids = r.body.modules[0].checkpoints.map(q => q.id);
  r = await a('PUT', '/api/admin/courses', { modules: [{ ...r.body.modules[0], title: 'Safety basics v2' }] });
  assert.deepEqual(r.body.modules[0].checkpoints.map(q => q.id), ids);

  const c = client(base);
  await c('POST', '/api/auth/signup', { firstName: 'Ann', lastName: 'Ray', email: 'ann@example.com', password: 'secret123' });
  const fd = new FormData();
  fd.append('resume', new Blob([fs.readFileSync(path.join(__dirname, 'fixtures', 'resume.txt'))]), 'cv.txt');
  await c('POST', '/api/resume', fd);
  r = await c('GET', '/api/modules');
  assert.equal(r.body.modules.length, 1);
  assert.equal(r.body.modules[0].title, 'Safety basics v2');
  assert.ok(!JSON.stringify(r.body).includes('answerIndex'));
  r = await c('GET', '/api/me');
  assert.equal(r.body.showCalculator, true);

  const [q1, q2] = (await c('GET', '/api/modules')).body.modules[0].checkpoints;
  await c('POST', `/api/modules/${mod.id}/progress`, { position: q1.at });
  await c('POST', `/api/modules/${mod.id}/checkpoints/${q1.id}`, { choice: 0 });
  await c('POST', `/api/modules/${mod.id}/progress`, { position: q2.at });
  await c('POST', `/api/modules/${mod.id}/checkpoints/${q2.id}`, { choice: 2 });
  await c('POST', `/api/modules/${mod.id}/progress`, { position: 95 });
  r = await c('POST', `/api/modules/${mod.id}/complete`);
  assert.equal(r.body.allDone, true);
  assert.equal(r.body.candidate.result.assessmentScore, 100);

  // Candidates cannot read or change the course with answers.
  assert.equal((await c('GET', '/api/admin/courses')).status, 403);
  assert.equal((await c('PUT', '/api/admin/courses', { modules: [] })).status, 403);
});
