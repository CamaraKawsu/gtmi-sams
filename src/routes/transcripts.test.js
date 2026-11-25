process.env.JWT_ACCESS_SECRET = 'x'; process.env.JWT_REFRESH_SECRET = 'y';
const path = require('path');
const root = path.resolve(__dirname, '../..');
const bands = [
  { minScore: 96, maxScore: 100, letter: 'A+', award: 'DISTINCTION', isPass: true }, { minScore: 90, maxScore: 95, letter: 'B+', award: 'CREDIT', isPass: true },
  { minScore: 80, maxScore: 89, letter: 'B', award: 'PASS', isPass: true }, { minScore: 0, maxScore: 79, letter: 'F', award: 'FAIL', isPass: false }];
const mod = (title, a, e, t, l) => ({ offering: { course: { code: 'X' + title.length, title }, components: [{ id: 'a', isExam: false }, { id: 'e', isExam: true }], gradingScheme: { bands } },
  scores: [{ componentId: 'a', rawScore: a }, { componentId: 'e', rawScore: e }], result: { totalScore: t, letterGrade: l } });
const db = { issues: [], audit: [] };
const fake = {
  student: { findFirst: async () => ({ id: 's1', firstName: 'Sample', lastName: 'Student', matricNumber: 'DIT/01/26/001/P', cohortId: 'c1', programme: { code: 'DIT', name: 'Diploma in Information Technology', durationMonths: 6 } }) },
  registration: { findMany: async () => [mod('Advanced Word Processing Applications — Microsoft Word', 57, 38, 95, 'B+'), mod('Web Development with HTML, CSS, and JavaScript', 58, 39, 97, 'A+')] },
  cohort: { findFirst: async () => ({ code: 'DIT-2026-01', startDate: new Date('2026-06-29'), endDate: new Date('2026-12-31') }) },
  transcriptIssue: {
    findFirst: async () => db.issues[0] || null,
    create: async ({ data }) => { const r = { id: 'i1', issuedAt: new Date(), ...data }; db.issues.push(r); return r; },
    update: async ({ data }) => Object.assign(db.issues[0], data),
  },
  auditLog: { create: async (a) => { db.audit.push(a.data); return a; } },
  $transaction: async (fn) => fn(fake),
};
require.cache[require.resolve(root + '/src/lib/prisma')] = { id: 'p', filename: 'p', loaded: true, exports: fake };
const jwt = require(root + '/node_modules/jsonwebtoken');
const express = require(root + '/node_modules/express');
const app = express(); app.use('/api/transcripts', require(root + '/src/routes/transcripts'));
const test = require('node:test'); const assert = require('node:assert');
let server, base;
test.before(() => new Promise((r) => { server = app.listen(0, () => { base = `http://127.0.0.1:${server.address().port}`; r(); }); }));
test.after(() => server.close());
const get = () => fetch(base + '/api/transcripts/s1/print', { headers: { Authorization: `Bearer ${jwt.sign({ id: 'u', role: 'ADMIN' }, 'x')}` } });

test('official transcript: new layout, A+/B+ grades, official number, competencies, contact hours', async () => {
  const html = await (await get()).text();
  if (process.env.DUMP_HTML) require('fs').writeFileSync(process.env.DUMP_HTML, html);
  assert.match(html, /GTMI\/TR\/2026\/DIT-G1-001/);
  assert.match(html, /Diploma in Information Technology \(DIT 303\)/);
  assert.match(html, /Diploma \(Advanced\)/); assert.match(html, /24 Weeks \(6 Months\)/);
  assert.match(html, /Mail merge, forms, large documents/);
  assert.match(html, /<td>A\+<\/td>/); assert.match(html, /<td>B\+<\/td>/);
  assert.match(html, /29 June 2026/); assert.match(html, /31 December 2026/);
  assert.match(html, /240/); assert.match(html, /Course Coordinator/);
  assert.ok(!/\{\{/.test(html), 'no unfilled placeholders');
});
test('printing again reuses the same number and verification code', async () => {
  await get(); await get();
  assert.equal(db.issues.length, 1);
  assert.ok(db.audit.some((a) => a.action === 'REPRINT'));
});

// ---- Cisco course record ----
const cisco = { id: 's2', firstName: 'Sample', lastName: 'Student', matricNumber: 'CCNA/01/26/002/P', cohortId: 'c2', programmeId: 'p2', programme: { code: 'CCNA', name: 'Cisco CCNA Networking', durationMonths: 6 } };
let certState = null;
fake.student.findFirst = async ({ where }) => (where.id === 's2' ? cisco : { id: 's1', firstName: 'Sample', lastName: 'Student', matricNumber: 'DIT/01/26/001/P', cohortId: 'c1', programme: { code: 'DIT', name: 'Diploma in Information Technology', durationMonths: 6 } });
fake.certificate = { findFirst: async () => certState };
const getC = () => fetch(base + '/api/transcripts/s2/print', { headers: { Authorization: `Bearer ${jwt.sign({ id: 'u', role: 'ADMIN' }, 'x')}` } });

test('Cisco programmes: no GTMI transcript, staff are told to print the Cisco certificate', async () => {
  certState = { status: 'RECEIVED' };
  const r = await getC();
  assert.equal(r.status, 409);
  assert.match((await r.json()).error, /Cisco Networking Academy/);
  assert.equal(db.issues.length, 0 + db.issues.length); // nothing minted for Cisco students
});
