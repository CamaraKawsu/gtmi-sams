process.env.JWT_ACCESS_SECRET = 'x'; process.env.JWT_REFRESH_SECRET = 'y';
const path = require('path');
const root = path.resolve(__dirname, '../..');
const ID = 'a1b2c3d4-0000-4000-8000-000000000000';
const fake = {
  applicant: { findFirst: async ({ where }) => (where.email === 'awa@x.com' && ID.startsWith(where.id.startsWith.slice(0, 8).toLowerCase())
    ? { id: ID, firstName: 'Awa', email: 'awa@x.com', status: 'PENDING', programmeId: 'p1', paymentRef: null, programme: { code: 'CTE', name: 'CTE' }, student: null } : null) },
  feeStructure: { findFirst: async () => ({ amount: 3500, currency: 'GMD' }) },
  transcriptIssue: { findFirst: async ({ where }) => (where.verifyHash.startsWith === 'abcdef012345'
    ? { serial: 'GTMI-DIT-2026-008', isRevoked: false, issuedAt: new Date('2026-11-01'), student: { firstName: 'Lamin', lastName: 'Sanneh', programme: { name: 'Diploma in IT' } } } : null) },
  student: { count: async () => 64 }, graduationRecord: { count: async () => 12 }, cohort: { count: async () => 5 }, programme: { count: async () => 5 },
};
require.cache[require.resolve(root + '/src/lib/prisma')] = { id: 'p', filename: 'p', loaded: true, exports: fake };
const express = require(root + '/node_modules/express');
const app = express(); app.use(express.json());
app.use('/api/public', require(root + '/src/routes/public'));
const test = require('node:test'); const assert = require('node:assert');
let server, base;
test.before(() => new Promise((r) => { server = app.listen(0, () => { base = `http://127.0.0.1:${server.address().port}`; r(); }); }));
test.after(() => server.close());
const post = (p, b) => fetch(base + p, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) });

test('track: right reference and email returns the status', async () => {
  const r = await post('/api/public/track', { reference: 'a1b2c3d4', email: 'awa@x.com' });
  assert.equal(r.status, 200); const d = await r.json();
  assert.equal(d.reference, 'A1B2C3D4'); assert.match(d.detail, /1,750 GMD/);
});
test('track: wrong email and unknown reference give the same not-found answer', async () => {
  const a = await post('/api/public/track', { reference: 'A1B2C3D4', email: 'other@x.com' });
  const b = await post('/api/public/track', { reference: 'ZZZZZZZZ', email: 'awa@x.com' });
  assert.equal(a.status, 404); assert.equal(b.status, 404);
  assert.equal((await a.json()).error, (await b.json()).error);
});
test('track: missing fields are refused', async () => {
  assert.equal((await post('/api/public/track', { reference: 'A1B2C3D4' })).status, 400);
});
test('verify: genuine code shows name, programme and date only (no marks)', async () => {
  const r = await fetch(base + '/api/public/verify/abcdef012345'); assert.equal(r.status, 200);
  const d = await r.json(); assert.equal(d.valid, true); assert.equal(d.student, 'Lamin Sanneh');
  assert.deepEqual(Object.keys(d).sort(), ['issuedAt', 'programme', 'revoked', 'serial', 'student', 'valid']);
});
test('verify: unknown or malformed code is not found', async () => {
  assert.equal((await fetch(base + '/api/public/verify/000000000000')).status, 404);
  assert.equal((await fetch(base + '/api/public/verify/GTMI-DIT-2026-008')).status, 404);
});
test('stats: counts only', async () => {
  assert.deepEqual(await (await fetch(base + '/api/public/stats')).json(), { students: 64, graduates: 12, classesCompleted: 5, programmes: 5 });
});
test('rules: includes the three official bank accounts and contact details', async () => {
  const d = await (await fetch(base + '/api/public/rules')).json();
  assert.deepEqual(d.bankAccounts.map((b) => b.number), ['201103969110', '11010724601', '6240041410', '0040010000551']);
  assert.equal(d.contact.email, 'info@gtmi.edu.gm');
  assert.ok(d.beforeYouPay.some((r) => /cash/i.test(r.text)));
});
