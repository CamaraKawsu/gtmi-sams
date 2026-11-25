/**
 * Rolling-enrolment helpers.
 *
 * GTMI admits students throughout the year. A class (Cohort) of a programme
 * starts once enough students are admitted (20 by default); it then runs for
 * the programme's duration plus a short wrap-up period. There are no semesters;
 * classes are grouped by calendar year (January to December) for reporting.
 */
const DEFAULT_MIN_STUDENTS = Number(process.env.COHORT_MIN_STUDENTS || 20);

/** Official durations are CTE 3 months, CIT 3 months, DIT 6 months. Public
 *  holidays and interruptions are made up afterwards, so classes are allowed
 *  this many extra days to wrap up (2 weeks by default). It never changes the
 *  official end date. */
const WRAP_UP_DAYS = Number(process.env.COHORT_WRAP_UP_DAYS ?? 14);

/** Last day of the wrap-up period: official end (start + months) + wrap-up days. */
function plannedEnd(start, months, wrapUpDays = WRAP_UP_DAYS) {
  const d = addMonths(start, months);
  d.setUTCDate(d.getUTCDate() + wrapUpDays);
  return d;
}

/** Academic (reporting) year of a class: the year in its code, which is the year
 *  the class was opened and the year its group numbering belongs to. */
function academicYear(code, startDate) {
  const g = parseGroup(code);
  if (g) return g.year;
  return startDate ? new Date(startDate).getUTCFullYear() : null;
}

/** Adds whole months to a date (end of class = start + programme duration). */
function addMonths(date, months) {
  const d = new Date(date);
  const day = d.getUTCDate();
  d.setUTCMonth(d.getUTCMonth() + months);
  if (d.getUTCDate() !== day) d.setUTCDate(0); // 31 Aug + 6 months -> last day of Feb
  return d;
}

/**
 * Group naming: "DIT-2026-02" is DIT Group 2 of 2026. Each programme numbers
 * its groups 1, 2, 3 ... through the calendar year and starts again at
 * Group 1 in January.
 */
function parseGroup(code) {
  const m = /^([A-Za-z]+)-(\d{4})-(\d+)$/.exec(String(code || ''));
  return m ? { programme: m[1], year: Number(m[2]), group: Number(m[3]) } : null;
}

/** "DIT-2026-02": programme, current year, running number for that year. */
async function nextCohortCode(tx, programme, year = new Date().getUTCFullYear()) {
  const prefix = `${programme.code}-${year}-`;
  const existing = await tx.cohort.findMany({
    where: { code: { startsWith: prefix } }, select: { code: true },
  });
  const used = existing.map((c) => Number(c.code.slice(prefix.length))).filter(Number.isFinite);
  return `${prefix}${String(Math.max(0, ...used) + 1).padStart(2, '0')}`;
}

/** The open (FORMING) cohort for a programme; created if there isn't one. */
async function findOrCreateOpenCohort(tx, programme) {
  const open = await tx.cohort.findFirst({
    where: { programmeId: programme.id, status: 'FORMING', deletedAt: null },
    orderBy: { createdAt: 'asc' },
  });
  if (open) return open;
  return tx.cohort.create({
    data: {
      code: await nextCohortCode(tx, programme),
      programmeId: programme.id,
      status: 'FORMING',
      minStudents: DEFAULT_MIN_STUDENTS,
    },
  });
}

/** Registers a student for every live offering of their cohort (idempotent). */
async function registerForCohortOfferings(tx, studentId, cohortId) {
  const offerings = await tx.courseOffering.findMany({
    where: { cohortId, deletedAt: null }, select: { id: true },
  });
  let added = 0;
  for (const o of offerings) {
    const exists = await tx.registration.findFirst({ where: { studentId, offeringId: o.id } });
    if (exists) continue;
    await tx.registration.create({ data: { studentId, offeringId: o.id } });
    added += 1;
  }
  return added;
}

/** Display facts about a cohort: how many students, and is it ready to start. */
function readiness(cohort, studentCount) {
  const min = cohort.minStudents ?? DEFAULT_MIN_STUDENTS;
  return {
    studentCount,
    minStudents: min,
    ready: cohort.status === 'FORMING' && studentCount >= min,
    shortBy: cohort.status === 'FORMING' ? Math.max(0, min - studentCount) : 0,
  };
}

module.exports = {
  parseGroup, DEFAULT_MIN_STUDENTS, WRAP_UP_DAYS, plannedEnd, academicYear, addMonths, nextCohortCode, findOrCreateOpenCohort,
  registerForCohortOfferings, readiness,
};
