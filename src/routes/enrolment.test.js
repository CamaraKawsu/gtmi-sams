process.env.JWT_ACCESS_SECRET = 'x'; process.env.JWT_REFRESH_SECRET = 'y';
const path = require('path');
const root = path.resolve(__dirname, '../..');
const U = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
let hasProof = false;
const db = { users: [], students: [], payments: [], audit: [], applicantStatus: 'PENDING', cohortStudents: [], cohortStatus: 'FORMING', programmeCode: 'CTE', priorStudy: null };
const fake = {
  applicant: {
    findFirst: async () => ({ id: U(1), programmeId: U(2), firstName: 'Awa', lastName: 'Jallow', email: 'awa@x.com', priorStudy: db.priorStudy, programme: { id: U(2), code: db.programmeCode, name: 'P' } }),
    update: async ({ data }) => ({ id: U(1), ...data }),
  },
  user: { create: async ({ data }) => { const u = { id: U(30 + db.users.length), ...data }; db.users.push(u); return u; } },
  student: {
    count: async () => 0,
    findFirst: async () => null,
    create: async ({ data }) => { const s = { id: U(40 + db.students.length), ...data }; db.students.push(s); return s; },
    update: async ({ where, data }) => Object.assign(db.cohortStudents.find((s) => s.id === where.id), data),
  },
  feeStructure: { findFirst: async () => ({ id: U(50), amount: 10000, currency: 'GMD' }) },
  payment: { create: async ({ data }) => { db.payments.push(data); } },
  paymentProof: { findUnique: async () => (hasProof ? { id: 'proof1' } : null) },
  auditLog: { create: async (a) => { db.audit.push(a.data); } },
  cohort: {
    findFirst: async ({ where }) => (where.id === U(60)
      ? { id: U(60), code: `${db.programmeCode}-2026-01`, status: db.cohortStatus, minStudents: 1, programmeId: U(2), programme: { code: db.programmeCode, durationMonths: 3 }, students: db.cohortStudents, _count: { students: db.cohortStudents.length } }
      : null),
  },
  $transaction: async (fn) => {
    const snap = { users: db.users.length, students: db.students.length, payments: db.payments.length };
    try { return await fn(fake); } catch (e) { db.users.length = snap.users; db.students.length = snap.students; db.payments.length = snap.payments; throw e; }
  },
};
require.cache[require.resolve(root + '/src/lib/prisma')] = { id: 'p', filename: 'p', loaded: true, exports: fake };
const realCohorts = require(root + '/src/lib/cohorts');
require.cache[require.resolve(root + '/src/lib/cohorts')].exports = { ...realCohorts,
  findOrCreateOpenCohort: async () => ({ id: U(60), code: 'CTE-2026-01', status: 'FORMING', minStudents: 20 }),
  registerForCohortOfferings: async () => {} };
const jwt = require(root + '/node_modules/jsonwebtoken');
const express = require(root + '/node_modules/express');
const app = express(); app.use(express.json());
app.use('/api/admissions', require(root + '/src/routes/admissions'));
app.use('/api/cohorts', require(root + '/src/routes/cohorts'));
const test = require('node:test'); const assert = require('node:assert');
let server, base;
test.before(() => new Promise((r) => { server = app.listen(0, () => { base = `http://127.0.0.1:${server.address().port}`; r(); }); }));
test.after(() => server.close());
const call = (m, p, body) => fetch(base + p, { method: m, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${jwt.sign({ id: 'a', role: 'ADMIN' }, 'x')}` }, body: body && JSON.stringify(body) });

test('approve: refused without a payment, and nothing is created', async () => {
  const r = await call('POST', `/api/admissions/${U(1)}/approve`, {});
  assert.equal(r.status, 400); assert.equal(db.users.length, 0);
});
test('approve: under 50% is refused and rolled back', async () => {
  const r = await call('POST', `/api/admissions/${U(1)}/approve`, { payment: { amount: 4000, receiptNo: 'GTMI-1' }, entryChecked: true });
  assert.equal(r.status, 409); assert.match((await r.json()).error, /4,000 of 10,000/);
  assert.equal(db.users.length, 0); assert.equal(db.students.length, 0); assert.equal(db.payments.length, 0);
});
test('approve: the entry requirement must be confirmed first', async () => {
  const r = await call('POST', `/api/admissions/${U(1)}/approve`, { payment: { amount: 5000, receiptNo: 'GTMI-1' } });
  assert.equal(r.status, 409);
  assert.match((await r.json()).error, /entry requirement/i);
});
test('approve: an applicant from another institution needs face-to-face vetting', async () => {
  db.programmeCode = 'CIT'; db.priorStudy = 'ELSEWHERE';
  try {
    const r = await call('POST', `/api/admissions/${U(1)}/approve`, { payment: { amount: 5000, receiptNo: 'GTMI-2' }, entryChecked: true });
    assert.equal(r.status, 409);
    assert.match((await r.json()).error, /Admissions Interview/i);
  } finally { db.programmeCode = 'CTE'; db.priorStudy = null; }
});
test('approve: no receipt number is refused', async () => {
  const r = await call('POST', `/api/admissions/${U(1)}/approve`, { payment: { amount: 6000, receiptNo: '' } });
  assert.equal(r.status, 400); assert.equal(db.students.length, 0);
});
test('approve: a bank receipt on file is enough when no reference is typed', async () => {
  hasProof = true;
  const r = await call('POST', `/api/admissions/${U(1)}/approve`, { payment: { amount: 5000, receiptNo: '' }, entryChecked: true });
  hasProof = false;
  assert.equal(r.status, 200); assert.equal(db.payments[0].receiptNo, 'SEE ATTACHED RECEIPT');
  db.users.length = 0; db.students.length = 0; db.payments.length = 0; // leave the shared state clean for the next test
});
test('approve: 50% with a bank slip reference creates the student and records the payment', async () => {
  const r = await call('POST', `/api/admissions/${U(1)}/approve`, { payment: { amount: 5000, receiptNo: 'GTMI-0412', bankRec: 'SLIP-9' }, employmentLetterReceived: true, entryChecked: true });
  assert.equal(r.status, 200);
  assert.equal(db.students.length, 1); assert.equal(db.payments.length, 1);
  assert.equal(db.payments[0].receiptNo, 'GTMI-0412'); assert.equal(db.payments[0].amount, 5000);
  assert.ok(db.students[0].employmentLetterAt, 'CTE is a uniform programme, so the employment letter is recorded');
});
test('approve: the employment letter is ignored for Cisco courses (no uniform)', async () => {
  db.students.length = 0; db.programmeCode = 'CCNA';
  await call('POST', `/api/admissions/${U(1)}/approve`, { payment: { amount: 5000, receiptNo: 'GTMI-7' }, employmentLetterReceived: true, entryChecked: true });
  assert.equal(db.students.length, 1); assert.equal(db.students[0].employmentLetterAt, undefined);
  db.programmeCode = 'CTE';
});

test('start class: blocked until every student has attended orientation (CTE)', async () => {
  db.cohortStudents = [{ id: U(70), orientationAt: new Date() }, { id: U(71), orientationAt: null }];
  const r = await call('POST', `/api/cohorts/${U(60)}/start`, {});
  assert.equal(r.status, 409); assert.match((await r.json()).error, /1 of 2 admitted students? (has|have) not attended/);
});
test('orientation: set who attended, then the gate no longer applies', async () => {
  const r = await call('PUT', `/api/cohorts/${U(60)}/orientation`, { attendedIds: [U(70), U(71)] });
  assert.equal(r.status, 200); const d = await r.json(); assert.deepEqual([d.marked, d.attended, d.total], [1, 2, 2]);
  assert.ok(db.cohortStudents.every((s) => s.orientationAt));
  assert.ok(db.audit.some((a) => a.action === 'ORIENTATION'));
});
test('orientation is refused for programmes that do not need it (DIT)', async () => {
  db.programmeCode = 'DIT';
  assert.equal((await call('PUT', `/api/cohorts/${U(60)}/orientation`, { attendedIds: [] })).status, 409);
  db.programmeCode = 'CTE';
});
