const test = require('node:test');
const assert = require('node:assert');
const { summariseMarks, attendanceStanding, computeAttendancePercentage, MIN_PERCENT } = require('./attendance');

test('late counts as attended, absent does not', () => {
  const s = summariseMarks(['PRESENT', 'LATE', 'ABSENT', 'PRESENT']);
  assert.deepStrictEqual([s.attended, s.counted, s.percentage], [3, 4, 75]);
});
test('excused classes are removed from the calculation, not counted against the student', () => {
  // 4 present, 1 absent, 2 excused -> 4 / 5 = 80%, NOT 4 / 7 = 57.1%
  const s = summariseMarks(['PRESENT', 'PRESENT', 'PRESENT', 'PRESENT', 'ABSENT', 'EXCUSED', 'EXCUSED']);
  assert.strictEqual(s.percentage, 80);
  assert.strictEqual(s.excused, 2);
  assert.strictEqual(s.sessionsMarked, 7);
  assert.strictEqual(s.counted, 5);
});
test('a student who was only ever excused has no countable data, not 0%', () => {
  const s = summariseMarks(['EXCUSED', 'EXCUSED']);
  assert.strictEqual(s.counted, 0);
  assert.strictEqual(attendanceStanding(s.percentage, s.counted), 'NO_DATA');
});
test('legacy computeAttendancePercentage follows the same rule', () => {
  assert.deepStrictEqual(computeAttendancePercentage(['PRESENT', 'EXCUSED', 'ABSENT']),
    { attended: 1, totalWeeks: 2, percentage: 50 });
});
test('no register yet is NO_DATA, not 0%', () => {
  assert.strictEqual(attendanceStanding(0, 0), 'NO_DATA');
  assert.strictEqual(summariseMarks([]).percentage, 0);
});
test('NAQAA minimum is 85%; standing bands around it', () => {
  assert.strictEqual(MIN_PERCENT, 85);
  assert.strictEqual(attendanceStanding(84.9, 10), 'BELOW_MINIMUM');
  assert.strictEqual(attendanceStanding(85, 10), 'AT_RISK');
  assert.strictEqual(attendanceStanding(89.9, 10), 'AT_RISK');
  assert.strictEqual(attendanceStanding(90, 10), 'SATISFACTORY');
  assert.strictEqual(attendanceStanding(100, 10), 'SATISFACTORY');
});
test('thirds round to one decimal', () => {
  assert.strictEqual(summariseMarks(['PRESENT', 'ABSENT', 'ABSENT']).percentage, 33.3);
});

const { teachingLoad, weekStart } = require('./attendance');
test('weeks start on Monday (UTC)', () => {
  assert.strictEqual(weekStart(new Date('2026-10-11T10:00:00Z')).toISOString(), '2026-10-05T00:00:00.000Z'); // Sunday -> Monday 5 Oct
  assert.strictEqual(weekStart(new Date('2026-10-12T00:00:00Z')).toISOString(), '2026-10-12T00:00:00.000Z'); // Monday itself
});
test('teaching load: 2 h per session, this week, and average over teaching weeks', () => {
  // 3 sessions in the week of 5 Oct, 1 in the week of 12 Oct, none in between
  const dates = ['2026-10-05', '2026-10-07', '2026-10-09', '2026-10-13'];
  const l = teachingLoad(dates, new Date('2026-10-13T12:00:00Z'), 2);
  assert.deepStrictEqual(l, { sessionsTaught: 4, classHours: 8, weeksTaught: 2, hoursThisWeek: 2, avgHoursPerWeek: 4 });
  assert.strictEqual(teachingLoad([], new Date(), 2).avgHoursPerWeek, 0);
});
