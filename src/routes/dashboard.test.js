process.env.JWT_ACCESS_SECRET = 'x'; process.env.JWT_REFRESH_SECRET = 'y';
const path = require('path');
const root = path.resolve(__dirname, '../..');
const db = { results: [{ id: 'R1', registrationId: 'G1', totalScore: 85 }, { id: 'R2', registrationId: 'G2', totalScore: 70 }], audit: [], cohortStatus: 'ACTIVE' };
const fake = {
  courseOffering: { findFirst: async ({ where }) => where.id === 'O1' ? { id: 'O1', cohort: { status: db.cohortStatus },
    registrations: [{ id: 'G1', result: db.results[0] || null }, { id: 'G2', result: db.results[1] || null }] } : null },
  result: { delete: async ({ where }) => { db.results = db.results.filter((r) => r.id !== where.id); }, count: async () => db.results.length },
  auditLog: { create: async (a) => { db.audit.push(a.data); return a; } },
  registration: {
    count: async () => 2,
    findMany: async () => [
      { id: 'G1', studentId: 's1', student: { matricNumber: 'DIT/1', firstName: 'A', lastName: 'One' },
        offering: { course: { code: 'DIT101', title: 'M', programme: { code: 'DIT', name: 'D' } } },
        attendanceRecords: [{ status: 'PRESENT' }, { status: 'ABSENT' }, { status: 'ABSENT' }, { status: 'PRESENT' }] },
      { id: 'G2', studentId: 's2', student: { matricNumber: 'DIT/2', firstName: 'B', lastName: 'Two' },
        offering: { course: { code: 'DIT101', title: 'M', programme: { code: 'DIT', name: 'D' } } },
        attendanceRecords: [{ status: 'PRESENT' }, { status: 'LATE' }] },
    ],
  },
  programme: { findMany: async () => [{ code: 'CTE', name: 'C', _count: { students: 12 } }, { code: 'DIT', name: 'D', _count: { students: 8 } }] },
  cohort: { count: async ({ where }) => (where.status === 'ACTIVE' ? 2 : 1) },
  applicant: { count: async () => 3 },
  certificate: { count: async ({ where }) => (where.status === 'RECEIVED' ? 4 : 6) },
  $transaction: async (fn) => fn(fake),
};
require.cache[require.resolve(root + '/src/lib/prisma')] = { id: 'p', filename: 'p', loaded: true, exports: fake };
const jwt = require(root + '/node_modules/jsonwebtoken');
const express = require(root + '/node_modules/express');
const app = express(); app.use(express.json());
app.use('/api/scores', require(root + '/src/routes/scores'));
app.use('/api/dashboard', require(root + '/src/routes/dashboard'));
const tok = (role) => jwt.sign({ id: 'admin', role }, 'x');
const test = require('node:test'); const assert = require('node:assert');
let server, base;
test.before(() => new Promise((r) => { server = app.listen(0, () => { base = `http://127.0.0.1:${server.address().port}`; r(); }); }));
test.after(() => server.close());
const call = (m, p, role, body) => fetch(base + p, { method: m, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tok(role)}` }, body: body && JSON.stringify(body) });

test('dashboard: admin gets institute figures and attention list', async () => {
  const r = await call('GET', '/api/dashboard', 'ADMIN'); assert.equal(r.status, 200);
  const d = await r.json();
  assert.equal(d.totalStudents, 20); assert.equal(d.activeClasses, 2); assert.equal(d.pendingApplications, 3);
  assert.deepEqual(d.certificates, { readyForCollection: 4, awaitingFromCisco: 6 });
  assert.equal(d.attendance.belowMinimum, 1);
  assert.equal(d.attention.length, 1); assert.equal(d.attention[0].standing, 'BELOW_MINIMUM');
});
test('dashboard: lecturer gets no admissions/student totals', async () => {
  const d = await (await call('GET', '/api/dashboard', 'LECTURER')).json();
  assert.equal(d.totalStudents, undefined); assert.ok(d.attention);
});
test('dashboard: students are refused', async () => {
  assert.equal((await call('GET', '/api/dashboard', 'STUDENT')).status, 403);
});
test('unpublish: lecturer refused, reason required', async () => {
  assert.equal((await call('POST', '/api/scores/offerings/O1/unpublish', 'LECTURER', { reason: 'wrong mark' })).status, 403);
  assert.equal((await call('POST', '/api/scores/offerings/O1/unpublish', 'ADMIN', { reason: 'x' })).status, 400);
});
test('unpublish: blocked on completed class', async () => {
  db.cohortStatus = 'COMPLETED';
  assert.equal((await call('POST', '/api/scores/offerings/O1/unpublish', 'ADMIN', { reason: 'wrong mark' })).status, 409);
  db.cohortStatus = 'ACTIVE';
});
test('unpublish: removes results and audits each with the reason', async () => {
  const r = await call('POST', '/api/scores/offerings/O1/unpublish', 'ADMIN', { reason: 'Wrong exam mark entered' });
  assert.equal(r.status, 200); assert.equal((await r.json()).unpublished, 2);
  assert.equal(db.results.length, 0);
  assert.equal(db.audit.length, 2); assert.equal(db.audit[0].action, 'UNPUBLISH');
  assert.match(JSON.stringify(db.audit[0].beforeJson), /Wrong exam mark/);
});
