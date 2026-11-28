process.env.JWT_ACCESS_SECRET = 'x'; process.env.JWT_REFRESH_SECRET = 'y';
const root = require('path').resolve(__dirname, '../..');
const mails = []; const offeringUpdates = []; const notices = [];
const fake = {
  cohort: { findFirst: async () => ({ id: 'C1', code: 'CTE-2026-01', status: 'FORMING', students: [
    { firstName: 'Awa', lastName: 'Jallow', phone: '7123456', user: { email: 'awa@example.com' } },
    { firstName: 'Modou', lastName: 'Ceesay', phone: null, user: { email: 'modou@example.com' } },
    { firstName: 'Fatou', lastName: 'Sanneh', phone: '3456789', user: null },
  ] }) },
  lecturer: { findFirst: async () => ({ id: 'L1' }) },
  courseOffering: { updateMany: async (a) => { offeringUpdates.push(a); return { count: 7 }; } },
  notice: { create: async (a) => { const n = { id: 'N1', ...a.data }; notices.push(n); return n; }, update: async (a) => { Object.assign(notices[0], a.data); return notices[0]; } },
  auditLog: { create: async (a) => a }, $transaction: async (fn) => fn(fake),
};
require.cache[require.resolve(root + '/src/lib/prisma')] = { id: 'p', filename: 'p', loaded: true, exports: fake };
process.env.SMTP_HOST = 'smtp.test'; process.env.SMTP_USER = 'u'; process.env.SMTP_PASS = 'p';
const mailerPath = require.resolve(root + '/src/lib/mailer');
require.cache[mailerPath] = { id: 'm', filename: 'm', loaded: true, exports: { configured: () => true, sendMail: async (m) => { if (m.to === 'modou@example.com') throw new Error('bounce'); mails.push(m); return true; } } };
const jwt = require(root + '/node_modules/jsonwebtoken'), express = require(root + '/node_modules/express');
const app = express(); app.use(express.json()); app.use('/api/cohorts', require(root + '/src/routes/cohorts'));
const test = require('node:test'), assert = require('node:assert'); let s, b;
test.before(() => new Promise((r) => { s = app.listen(0, () => { b = 'http://127.0.0.1:' + s.address().port; r(); }); })); test.after(() => s.close());
const call = (m, p, role = 'ADMIN', body) => fetch(b + p, { method: m, headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + jwt.sign({ id: 'a', role }, 'x') }, body: body && JSON.stringify(body) });
const L = '3f2b8c1e-5d4a-4b6f-9a7c-1d2e3f4a5b6c';

test('one instructor takes every module of the class; admin only', async () => {
  const r = await call('PUT', '/api/cohorts/C1/instructor', 'ADMIN', { lecturerId: L });
  assert.equal(r.status, 200); assert.equal((await r.json()).modules, 7);
  assert.equal(offeringUpdates[0].data.lecturerId, L); assert.deepEqual(offeringUpdates[0].where, { cohortId: 'C1', deletedAt: null });
  assert.equal((await call('PUT', '/api/cohorts/C1/instructor', 'LECTURER', { lecturerId: L })).status, 403);
});

test('a notice is saved, emailed, and WhatsApp links are returned for students with phones', async () => {
  const r = await call('POST', '/api/cohorts/C1/notices', 'ADMIN', { kind: 'ORIENTATION', subject: 'Orientation CTE-2026-01', body: 'Orientation is on Saturday at 10:00 at GTMI.', sendEmail: true });
  assert.equal(r.status, 201); const d = await r.json();
  assert.equal(d.total, 3); assert.equal(d.sent, 1); assert.equal(d.failed, 1);
  assert.equal(mails.length, 1); assert.equal(mails[0].to, 'awa@example.com');
  assert.match(d.people[0].whatsapp, /^https:\/\/wa\.me\/2207123456\?text=/);
  assert.equal(d.people[1].whatsapp, null);
  assert.equal(notices[0].emailsSent, 1); assert.equal(notices[0].emailsFailed, 1);
  assert.equal((await call('POST', '/api/cohorts/C1/notices', 'LECTURER', { kind: 'GENERAL', subject: 'abc', body: 'x'.repeat(12) })).status, 403);
  assert.equal((await call('POST', '/api/cohorts/C1/notices', 'ADMIN', { kind: 'NOPE', subject: 'abc', body: 'x'.repeat(12) })).status, 400);
});
