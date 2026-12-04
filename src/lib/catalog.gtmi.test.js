const test = require('node:test');
const assert = require('node:assert');
const { ensureGtmiProgrammes, GTMI_PROGRAMMES } = require('./catalog');

// Tiny in-memory stand-in for Prisma, enough for the ensure function.
function fakePrisma() {
  const t = { programme: [], feeStructure: [], course: [], cohort: [], gradingScheme: [] };
  let id = 0;
  const match = (row, where = {}) => Object.entries(where).every(([k, v]) => (v && typeof v === 'object' && 'startsWith' in v ? String(row[k]).startsWith(v.startsWith) : v === null ? row[k] == null : row[k] === v));
  const model = (name) => ({
    findFirst: async ({ where } = {}) => t[name].find((r) => match(r, where)) || null,
    create: async ({ data }) => { const r = { id: `id${++id}`, ...data }; delete r.bands; t[name].push(r); return r; },
    count: async ({ where } = {}) => t[name].filter((r) => match(r, where)).length,
  });
  return { t, programme: model('programme'), feeStructure: model('feeStructure'), course: model('course'), cohort: model('cohort'), gradingScheme: model('gradingScheme') };
}

test('creates CTE, CIT, DIT and Video Editing with modules, fee and an open class, once', async () => {
  const p = fakePrisma();
  const made = await ensureGtmiProgrammes(p, 2026);
  assert.deepStrictEqual(made, ['CTE', 'CIT', 'DIT', 'VED', 'GRD', 'MMD', 'FSW', 'CHM', 'CYS']);
  assert.strictEqual(p.t.course.length, 7 + 6 + 5 + 8 + 6 + 6 + 8 + 6 + 4);
  assert.deepStrictEqual(p.t.feeStructure.map((f) => f.amount), [3500, 5500, 9500, 6000, 6000, 10000, 15000, 10000, 15000]);
  assert.deepStrictEqual(p.t.cohort.map((c) => c.code), ['CTE-2026-01', 'CIT-2026-01', 'DIT-2026-01', 'VED-2026-01', 'GRD-2026-01', 'MMD-2026-01', 'FSW-2026-01', 'CHM-2026-01', 'CYS-2026-01']);
  assert.strictEqual(p.t.gradingScheme.length, 1);
  const again = await ensureGtmiProgrammes(p, 2026);
  assert.deepStrictEqual(again, []);
  assert.strictEqual(p.t.course.length, 56);
  assert.strictEqual(p.t.cohort.length, 9);
  assert.strictEqual(GTMI_PROGRAMMES.length, 9);
});

test('keeps a fee an admin already set', async () => {
  const p = fakePrisma();
  await ensureGtmiProgrammes(p, 2026);
  p.t.feeStructure[0].amount = 4000;
  await ensureGtmiProgrammes(p, 2026);
  assert.strictEqual(p.t.feeStructure.length, 9);
  assert.strictEqual(p.t.feeStructure[0].amount, 4000);
});
