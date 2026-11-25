const test = require('node:test');
const assert = require('node:assert');
const { CISCO_PROGRAMMES, CATALOG, ensureCiscoProgrammes } = require('./catalog');

test('Cisco programmes use GTMI durations and fees', () => {
  const by = Object.fromEntries(CISCO_PROGRAMMES.map((p) => [p.code, p]));
  assert.deepEqual([by.ITE.durationMonths, by.ITE.fee], [4, 10000]);
  assert.deepEqual([by.CCNA.durationMonths, by.CCNA.fee], [6, 15000]);
  assert.equal(by.ITE.courses.length, 1);
  assert.equal(by.CCNA.courses.length, 3);
});

test('catalog curriculum matches the courses that SAMS records', () => {
  for (const def of CISCO_PROGRAMMES) assert.equal(CATALOG[def.code].curriculum.length, def.courses.length);
});

test('ensureCiscoProgrammes creates programme, fee, courses and an open class once', async () => {
  const db = { programmes: [], fees: [], courses: [], cohorts: [] };
  const prisma = {
    programme: {
      findFirst: async ({ where }) => db.programmes.find((p) => p.code === where.code) || null,
      create: async ({ data }) => { const r = { id: 'p' + db.programmes.length, ...data }; db.programmes.push(r); return r; },
      update: async ({ where, data }) => Object.assign(db.programmes.find((p) => p.id === where.id), data),
    },
    feeStructure: {
      findFirst: async ({ where }) => db.fees.find((f) => f.programmeId === where.programmeId) || null,
      create: async ({ data }) => { db.fees.push(data); },
    },
    course: {
      findMany: async () => [],
      findFirst: async ({ where }) => db.courses.find((c) => c.code === where.code) || null,
      create: async ({ data }) => { db.courses.push(data); }, delete: async () => {},
    },
    cohort: {
      findFirst: async ({ where }) => db.cohorts.find((c) => c.programmeId === where.programmeId && c.status === 'FORMING') || null,
      count: async () => 0,
      create: async ({ data }) => { db.cohorts.push(data); },
    },
  };
  assert.deepEqual(await ensureCiscoProgrammes(prisma, 2026), ['ITE', 'CCNA']);
  assert.deepEqual(await ensureCiscoProgrammes(prisma, 2026), []);
  assert.equal(db.programmes.length, 2); assert.equal(db.fees.length, 2);
  assert.equal(db.courses.length, 4); assert.equal(db.cohorts.length, 2);
  assert.equal(db.fees.find((f) => f.amount === 15000).currency, 'GMD');
  assert.equal(db.cohorts[0].code, 'ITE-2026-01');
});
