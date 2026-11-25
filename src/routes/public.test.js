process.env.JWT_ACCESS_SECRET = 'x'; process.env.JWT_REFRESH_SECRET = 'y';
const path = require('path');
const root = path.resolve(__dirname, '../..');
const prog = (code, name, extra = {}) => ({ code, name, fieldOfEducation: 'ICT', durationMonths: null, entryRequirements: null, courses: [{ title: 'M1', offerings: [] }], feeStructures: [], cohorts: [], ...extra });
const fake = { programme: { findMany: async () => [
  prog('CCNA', 'Cisco CCNA Networking'),
  prog('DIT', 'Diploma', { durationMonths: 6, feeStructures: [{ amount: '9500', currency: 'GMD' }], cohorts: [{ code: 'DIT-2026-02', minStudents: 20, _count: { students: 8 } }] }),
  prog('ITE', 'Cisco IT Essentials'),
  prog('CTE', 'CTE', { durationMonths: 3 }),
] } };
require.cache[require.resolve(root + '/src/lib/prisma')] = { id: 'p', filename: 'p', loaded: true, exports: fake };
const express = require(root + '/node_modules/express');
const app = express(); app.use(express.json());
app.use('/api/public', require(root + '/src/routes/public'));
const test = require('node:test'); const assert = require('node:assert');
let server, base;
test.before(() => new Promise((r) => { server = app.listen(0, () => { base = `http://127.0.0.1:${server.address().port}`; r(); }); }));
test.after(() => server.close());

test('catalogue: ICT levels first (CTE, DIT), then Cisco; tracks and levels set', async () => {
  const d = await (await fetch(base + '/api/public/programmes')).json();
  assert.deepEqual(d.map((p) => p.code), ['CTE', 'DIT', 'ITE', 'CCNA']);
  assert.deepEqual(d.map((p) => p.track), ['ICT', 'ICT', 'CISCO', 'CISCO']);
  assert.equal(d[0].levelLabel, 'Level 1'); assert.equal(d[1].levelLabel, 'Level 3');
});
test('catalogue: forming class shows group and places filled; no fee means null', async () => {
  const d = await (await fetch(base + '/api/public/programmes')).json();
  const dit = d.find((p) => p.code === 'DIT');
  assert.deepEqual(dit.nextClass, { group: 2, year: 2026, admitted: 8, needed: 20 });
  assert.equal(dit.fee.amount, 9500);
  assert.equal(d.find((p) => p.code === 'ITE').fee, null);
  assert.equal(d.find((p) => p.code === 'ITE').nextClass, null);
});

test('catalogue: Cisco programmes carry their course/module curriculum', async () => {
  const d = await (await fetch(base + '/api/public/programmes')).json();
  const ccna = d.find((p) => p.code === 'CCNA').curriculum;
  assert.deepEqual(ccna.map((c) => c.modules), [17, 16, 14]);
  const ite = d.find((p) => p.code === 'ITE').curriculum;
  assert.equal(ite.length, 1); assert.equal(ite[0].modules, 14); assert.equal(ite[0].topics.length, 14);
  assert.equal(d.find((p) => p.code === 'CTE').curriculum, null);
});
