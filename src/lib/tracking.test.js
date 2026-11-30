const test = require('node:test');
const assert = require('node:assert');
const { buildTracking, referenceOf } = require('./tracking');

const programme = (code) => ({ code, name: code });
const base = { id: 'a1b2c3d4-0000-4000-8000-000000000000', firstName: 'Awa', status: 'PENDING', paymentRef: null };
const stateOf = (t, key) => t.stages.find((s) => s.key === key)?.state;

test('reference is the first 8 characters of the id, upper case', () => {
  assert.equal(referenceOf('a1b2c3d4-0000-4000-8000-000000000000'), 'A1B2C3D4');
});

test('pending with no payment: says how much to pay and where the slip goes', () => {
  const t = buildTracking({ applicant: base, programme: programme('CTE'), minimum: { amount: 1750, currency: 'GMD' } });
  assert.equal(stateOf(t, 'confirmed'), 'current');
  assert.match(t.detail, /1,750 GMD/); assert.match(t.detail, /info@gtmi\.edu\.gm/);
});

test('pending with a declared payment: says GTMI is checking the bank record', () => {
  const t = buildTracking({ applicant: { ...base, paymentRef: 'TRX-99', paymentAmount: 1750 }, programme: programme('CTE') });
  assert.match(t.detail, /TRX-99/); assert.match(t.detail, /bank record/);
});

test('forming class: says exactly how many are in and how many are still needed, and why', () => {
  const t = buildTracking({
    applicant: { ...base, status: 'ACCEPTED' }, programme: programme('DIT'), student: { orientationAt: null },
    cohort: { code: 'DIT-2026-02', status: 'FORMING', minStudents: 20 }, admitted: 8,
  });
  assert.match(t.detail, /8 of 20/); assert.match(t.detail, /12 more are needed/); assert.match(t.detail, /only thing/);
  assert.equal(stateOf(t, 'forming'), 'current'); assert.equal(stateOf(t, 'orientation'), undefined, 'DIT has no orientation');
});

test('orientation stage appears for CTE, CCNA and ITE and completes when attended', () => {
  const mk = (oriAt) => buildTracking({
    applicant: { ...base, status: 'ACCEPTED' }, programme: programme('CCNA'), student: { orientationAt: oriAt },
    cohort: { code: 'CCNA-2026-01', status: 'FORMING', minStudents: 20 }, admitted: 20,
  });
  assert.equal(stateOf(mk(null), 'orientation'), 'current');
  assert.equal(stateOf(mk(new Date()), 'orientation'), 'done');
  assert.match(mk(null).detail, /reached 20 students/);
});

test('running and rejected applications', () => {
  const run = buildTracking({
    applicant: { ...base, status: 'ACCEPTED' }, programme: programme('CIT'), student: {},
    cohort: { code: 'CIT-2026-01', status: 'ACTIVE', minStudents: 20, startDate: '2026-09-28T00:00:00Z', endDate: '2026-12-28T00:00:00Z' }, admitted: 20,
  });
  assert.equal(stateOf(run, 'started'), 'done'); assert.match(run.detail, /28 September 2026/);
  const rej = buildTracking({ applicant: { ...base, status: 'REJECTED' }, programme: programme('CIT') });
  assert.match(rej.headline, /not accepted/);
});

test('a scheduled admissions interview is shown to the applicant', () => {
  const t = buildTracking({ applicant: { ...base, interviewAt: new Date('2026-12-02T10:00:00Z'), interviewVenue: 'GTMI Kanifing campus' }, programme: programme('CIT'), student: null, cohort: null, admitted: 0, minimum: null });
  assert.match(t.headline, /Admissions Interview/);
  assert.match(t.detail, /2 December 2026 at 10:00/);
  assert.match(t.detail, /Head of Academic Affairs/);
  assert.equal(t.interview.venue, 'GTMI Kanifing campus');
});

test('step 2 applicants see their code, and outside applicants see the interview stage', () => {
  const t = buildTracking({ applicant: { ...base, stage: 'CODE_ISSUED', accessCode: 'GTMI-AAAA-BBBB' }, programme: programme('CTE'), student: null, cohort: null, admitted: 0, minimum: null });
  assert.match(t.detail, /GTMI-AAAA-BBBB/);
  assert.equal(stateOf(t, 'fee'), 'done'); assert.equal(stateOf(t, 'details'), 'current');
  const o = buildTracking({ applicant: { ...base, stage: 'SUBMITTED', priorStudy: 'ELSEWHERE' }, programme: programme('CIT'), student: null, cohort: null, admitted: 0, minimum: null });
  assert.equal(stateOf(o, 'interview'), 'current');
  assert.match(o.headline, /Admissions Interview/);
});
