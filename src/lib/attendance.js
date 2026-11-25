/**
 * Attendance rules — pure functions, no database access (same approach as
 * grading.js, so the rules can be unit-tested against real figures).
 *
 * Rules (confirmed by the Registrar / NAQAA standard):
 *   - Attendance is recorded per week (Wk1..Wk26).
 *   - LATE counts as attended; ABSENT does not.
 *   - EXCUSED (illness etc.) is left OUT of the calculation entirely: the
 *     class is neither attended nor held against the student, so it is
 *     removed from the denominator.
 *   - The minimum attendance is 85% (NAQAA standard).
 *
 *     percentage = (present + late) / (classes marked - excused) x 100
 *
 * The minimum is still read from ATTENDANCE_MIN_PERCENT so it can change if
 * the standard does, but it defaults to 85.
 */

const { round } = require('./grading');

const MIN_PERCENT = Number(process.env.ATTENDANCE_MIN_PERCENT) || 85;
// Width of the early-warning band just above the minimum (see attendanceStanding).
const AT_RISK_MARGIN = 5;

// Every GTMI class session is 2 hours (confirmed by the Registrar), so hours
// taught = registers taken x 2. Configurable in case that ever changes.
const SESSION_HOURS = Number(process.env.CLASS_SESSION_HOURS) || 2;

/** Monday 00:00 UTC of the week containing `date` (ISO weeks start Monday). */
function weekStart(date) {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d;
}

/**
 * Teaching load from the dates of the registers an instructor has taken:
 * total hours, hours in the current week, and the average over the weeks in
 * which they actually taught. Average-over-teaching-weeks (not over calendar
 * weeks) so a holiday or exam week does not drag the figure down.
 */
function teachingLoad(dates, now = new Date(), hoursPerSession = SESSION_HOURS) {
  const thisWeek = weekStart(now).getTime();
  const perWeek = new Map();
  dates.forEach((dt) => {
    const k = weekStart(new Date(dt)).getTime();
    perWeek.set(k, (perWeek.get(k) || 0) + 1);
  });
  const sessions = dates.length;
  const weeks = perWeek.size;
  return {
    sessionsTaught: sessions,
    classHours: sessions * hoursPerSession,
    weeksTaught: weeks,
    hoursThisWeek: (perWeek.get(thisWeek) || 0) * hoursPerSession,
    avgHoursPerWeek: weeks ? round((sessions * hoursPerSession) / weeks, 1) : 0,
  };
}

const attendedOf = (marks) => marks.filter((m) => m === 'PRESENT' || m === 'LATE').length;

/** Counts and percentage for one student's marks on one offering. */
function summariseMarks(marks) {
  const count = (st) => marks.filter((m) => m === st).length;
  const attended = attendedOf(marks);
  const excused = count('EXCUSED');
  // Excused classes are removed from the denominator (see header).
  const counted = marks.length - excused;
  return {
    sessionsMarked: marks.length, // registers taken, for display
    counted,                      // classes that count toward the percentage
    present: count('PRESENT'),
    late: count('LATE'),
    absent: count('ABSENT'),
    excused,
    attended,
    percentage: counted === 0 ? 0 : round((attended / counted) * 100, 1),
  };
}

/** Original API, kept for existing callers and tests. */
function computeAttendancePercentage(marks) {
  const s = summariseMarks(marks);
  return { attended: s.attended, totalWeeks: s.counted, percentage: s.percentage };
}

/**
 * NO_DATA        nothing countable yet (no register, or only excused classes) —
 *                shown as "—", never as a misleading 0%
 * BELOW_MINIMUM  under the minimum
 * AT_RISK        at or above the minimum, but within AT_RISK_MARGIN points of
 *                it — an early warning so a lecturer can step in before the
 *                student actually breaches the minimum
 * SATISFACTORY   comfortably above the minimum
 */
function attendanceStanding(percentage, counted, min = MIN_PERCENT) {
  if (!counted) return 'NO_DATA';
  if (percentage < min) return 'BELOW_MINIMUM';
  if (percentage < min + AT_RISK_MARGIN) return 'AT_RISK';
  return 'SATISFACTORY';
}

module.exports = {
  MIN_PERCENT, AT_RISK_MARGIN, SESSION_HOURS, weekStart, teachingLoad, summariseMarks, computeAttendancePercentage, attendanceStanding,
};
