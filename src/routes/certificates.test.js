process.env.JWT_ACCESS_SECRET = 'x'; process.env.JWT_REFRESH_SECRET = 'y';
const path = require('path');
const root = path.resolve(__dirname, '../..');
const U = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const db = { certs: [], audit: [], programmeCode: 'CCNA', students: [{ id: U(1) }, { id: U(2) }, { id: U(3) }] };
const fake = {
  cohort: { findFirst: async ({ where }) => (where.id === U(10) ? { id: U(10), programme: { id: U(20), code: db.programmeCode } } : null) },
  student: { findMany: async () => db.students },
  certificate: {
    findMany: async () => db.certs,
    findFirst: async ({ where }) => db.certs.find((c) => c.studentId === where.studentId) || null,
    findUnique: async ({ where }) => db.certs.find((c) => c.id === where.id) || null,
    create: async ({ data }) => { const r = { id: 'c' + db.certs.length, status: 'AWAITING', ...data }; db.certs.push(r); return r; },
    update: async ({ where, data }) => Object.assign(db.certs.find((c) => c.id === where.id), data),
  },
  auditLog: { create: async (a) => { db.audit.push(a.data); return a; } },
  registration: {
    findFirst: async () => ({ id: U(5), offering: { cohort: { status: 'ACTIVE' }, course: { programme: { code: db.programmeCode } }, lecturer: null } }),
  },
  assessmentComponent: { findFirst: async () => ({ id: U(6), maxScore: 60 }) },
  courseOffering: { findFirst: async () => ({ id: U(7), components: [], registrations: [], course: { programme: { code: db.programmeCode } } }) },
  $transaction: async (fn) => fn(fake),
};
require.cache[require.resolve(root + '/src/lib/prisma')] = { id: 'p', filename: 'p', loaded: true, exports: fake };
const jwt = require(root + '/node_modules/jsonwebtoken');
const express = require(root + '/node_modules/express');
const app = express(); app.use(express.json());
app.use('/api/certificates', require(root + '/src/routes/certificates'));
app.use('/api/scores', require(root + '/src/routes/scores'));
const test = require('node:test'); const assert = require('node:assert');
let server, base;
test.before(() => new Promise((r) => { server = app.listen(0, () => { base = `http://127.0.0.1:${server.address().port}`; r(); }); }));
test.after(() => server.close());
const call = (m, p, role, body) => fetch(base + p, { method: m, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${jwt.sign({ id: 'u', role }, 'x')}` }, body: body && JSON.stringify(body) });

test('certificates: admin only', async () => {
  assert.equal((await call('GET', '/api/certificates', 'LECTURER')).status, 403);
  assert.equal((await call('GET', '/api/certificates', 'STUDENT')).status, 403);
});
test('generate: refused for a non-Cisco class', async () => {
  db.programmeCode = 'CTE';
  assert.equal((await call('POST', '/api/certificates/generate', 'ADMIN', { cohortId: U(10) })).status, 409);
  db.programmeCode = 'CCNA';
});
test('generate: one AWAITING certificate per student, and not twice', async () => {
  const a = await (await call('POST', '/api/certificates/generate', 'ADMIN', { cohortId: U(10) })).json();
  assert.deepEqual(a, { created: 3, alreadyTracked: 0 });
  const b = await (await call('POST', '/api/certificates/generate', 'ADMIN', { cohortId: U(10) })).json();
  assert.deepEqual(b, { created: 0, alreadyTracked: 3 });
  assert.ok(db.certs.every((c) => c.status === 'AWAITING'));
});
test('hand-over cannot skip the received step', async () => {
  const id = db.certs[0].id;
  assert.equal((await call('PATCH', `/api/certificates/${id}/handed-over`, 'ADMIN', { collectedBy: 'Awa Jallow' })).status, 409);
});
test('received then handed over, with audit entries; collector name required', async () => {
  const id = db.certs[0].id;
  assert.equal((await call('PATCH', `/api/certificates/${id}/received`, 'ADMIN', { reference: 'CSC-123' })).status, 200);
  assert.equal(db.certs[0].status, 'RECEIVED'); assert.equal(db.certs[0].reference, 'CSC-123');
  assert.equal((await call('PATCH', `/api/certificates/${id}/received`, 'ADMIN', {})).status, 409);
  assert.equal((await call('PATCH', `/api/certificates/${id}/handed-over`, 'ADMIN', {})).status, 400);
  assert.equal((await call('PATCH', `/api/certificates/${id}/handed-over`, 'ADMIN', { collectedBy: 'Awa Jallow' })).status, 200);
  assert.equal(db.certs[0].status, 'HANDED_OVER'); assert.equal(db.certs[0].collectedBy, 'Awa Jallow');
  assert.equal((await call('PATCH', `/api/certificates/${id}/handed-over`, 'ADMIN', { collectedBy: 'Awa Jallow' })).status, 409);
  assert.deepEqual(db.audit.filter((a) => a.entityId === id).map((a) => a.action), ['CREATE', 'RECEIVED', 'HANDED_OVER']);
});
test('scores: marks cannot be entered or published for Cisco courses', async () => {
  const body = { scores: [{ registrationId: U(5), componentId: U(6), rawScore: 40 }] };
  const post = await call('POST', '/api/scores', 'ADMIN', body);
  assert.equal(post.status, 409); assert.match((await post.json()).error, /Cisco/);
  assert.equal((await call('POST', `/api/scores/offerings/${U(7)}/publish`, 'ADMIN')).status, 409);
});
