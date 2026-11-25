const test = require('node:test');
const assert = require('node:assert');
const { nextCohortCode, parseGroup, plannedEnd, academicYear } = require('./cohorts');

const txWith = (codes) => ({ cohort: { findMany: async ({ where }) => codes.filter((c) => c.startsWith(where.code.startsWith)).map((code) => ({ code })) } });

test('groups number 1, 2, 3 through the year per programme', async () => {
  const tx = txWith(['CTE-2026-01', 'CTE-2026-02', 'CIT-2026-01']);
  assert.equal(await nextCohortCode(tx, { code: 'CTE' }, 2026), 'CTE-2026-03');
  assert.equal(await nextCohortCode(tx, { code: 'CIT' }, 2026), 'CIT-2026-02');
  assert.equal(await nextCohortCode(tx, { code: 'DIT' }, 2026), 'DIT-2026-01');
});
test('a new year starts again at Group 1', async () => {
  const tx = txWith(['CTE-2026-01', 'CTE-2026-07']);
  assert.equal(await nextCohortCode(tx, { code: 'CTE' }, 2027), 'CTE-2027-01');
});
test('parseGroup reads programme, year and group', () => {
  assert.deepEqual(parseGroup('DIT-2026-02'), { programme: 'DIT', year: 2026, group: 2 });
  assert.equal(parseGroup('weird'), null);
});

test('wrap-up end = official end (start + programme months) + 2 weeks', () => {
  const iso = (d) => d.toISOString().slice(0, 10);
  assert.equal(iso(plannedEnd(new Date('2026-09-21T00:00:00Z'), 3)), '2027-01-04'); // CTE/CIT: 3 months + 14 days
  assert.equal(iso(plannedEnd(new Date('2026-03-02T00:00:00Z'), 6)), '2026-09-16'); // DIT: 6 months + 14 days
  assert.equal(iso(plannedEnd(new Date('2026-03-02T00:00:00Z'), 6, 0)), '2026-09-02'); // wrap-up configurable
});

test('academic year comes from the class code, falling back to the start date', () => {
  assert.equal(academicYear('CTE-2026-03', null), 2026);
  assert.equal(academicYear('CTE-2027-01', '2026-12-30'), 2027);
  assert.equal(academicYear('odd', '2025-02-01T00:00:00Z'), 2025);
});
