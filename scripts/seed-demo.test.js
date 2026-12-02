const test = require('node:test');
const assert = require('node:assert');
const Module = require('module');
// Stand-in for the catalog and Prisma: a tiny in-memory store, enough to run the seeder twice.
const catalogPath = require.resolve('../src/lib/catalog');
const prismaPath = require.resolve('../src/lib/prisma');
require.cache[prismaPath] = { id: prismaPath, filename: prismaPath, loaded: true, exports: {} };
function store() {
  const t = {}; let n = 0;
  const match = (row, where = {}) => Object.entries(where).every(([k, v]) => (v && typeof v === 'object' && !(v instanceof Date) ? true : (v === null ? row[k] == null : row[k] === v)));
  const table = (name) => (t[name] = t[name] || []);
  const api = (name) => ({
    findFirst: async ({ where } = {}) => table(name).find((r) => match(r, where)) || null,
    findUnique: async ({ where } = {}) => table(name).find((r) => match(r, where)) || null,
    findMany: async ({ where } = {}) => table(name).filter((r) => match(r, where)),
    count: async ({ where } = {}) => table(name).filter((r) => match(r, where)).length,
    update: async ({ where, data }) => { const r = table(name).find((x) => x.id === where.id); Object.assign(r, data); return r; },
    create: async ({ data }) => { const { components, ...rest } = data; const row = { id: `${name}-${++n}`, ...rest }; table(name).push(row); if (components) components.create.forEach((c) => table('assessmentComponent').push({ id: `c-${++n}`, offeringId: row.id, ...c })); return row; },
  });
  const db = new Proxy({}, { get: (_, k) => (k === '_t' ? t : api(k)) });
  return db;
}
test('demo seeder adds a student with modules, marks and attendance, and is safe to run twice', async () => {
  const db = store();
  db.programme.create({ data: { code: 'CTE', name: 'CTE' } });
  const prog = await db.programme.findFirst({ where: { code: 'CTE' } });
  for (let i = 1; i <= 6; i += 1) await db.course.create({ data: { code: `CTE-M${i}`, title: `Module ${i}`, creditHours: 2, programmeId: prog.id } });
  await db.gradingScheme.create({ data: { name: 'GTMI Standard Award Scale' } });
  const sch = await db.gradingScheme.findFirst({ where: { name: 'GTMI Standard Award Scale' } });
  sch.bands = [{ minScore: 96, maxScore: 100, letter: 'A+', gradePoint: 4 }, { minScore: 90, maxScore: 95, letter: 'B+', gradePoint: 3 }, { minScore: 80, maxScore: 89, letter: 'B', gradePoint: 2 }, { minScore: 0, maxScore: 79, letter: 'F', gradePoint: 0 }];
  const real = require(catalogPath); real.ensureGtmiProgrammes = async () => []; // catalog is out of scope here
  const { seedDemo } = require('./seed-demo');
  const first = await seedDemo(db, 'a-long-demo-password');
  assert.equal(first.student, 'demo.student@gtmi.demo');
  const t = db._t;
  assert.equal(t.registration.length, 6);
  assert.equal(t.result.length, 4);
  assert.ok(t.attendanceRecord.length >= 50);
  const counts = Object.fromEntries(Object.entries(t).map(([k, v]) => [k, v.length]));
  await seedDemo(db, 'a-long-demo-password');
  assert.deepEqual(Object.fromEntries(Object.entries(db._t).map(([k, v]) => [k, v.length])), counts, 'second run adds nothing');
  assert.equal(t.student[0].matricNumber.startsWith('DEMO/'), true);
  // An older demo (failing marks) is corrected on the next run.
  t.result[1].totalScore = 79; t.result[1].letterGrade = 'F';
  await seedDemo(db, 'a-long-demo-password');
  assert.equal(t.result[1].totalScore, 84); assert.equal(t.result[1].letterGrade, 'B');
});
