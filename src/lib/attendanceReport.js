const prisma = require('./prisma');
const { summariseMarks, attendanceStanding, MIN_PERCENT, AT_RISK_MARGIN } = require('./attendance');

/**
 * One row per registration (student x course offering), shaped for display.
 * `where` narrows the registrations — by offering, programme, or one student —
 * and is where role scoping is applied, so callers decide who may see what.
 */
async function buildAttendanceRows(where) {
  const regs = await prisma.registration.findMany({
    where: { deletedAt: null, ...where },
    orderBy: [
      { student: { lastName: 'asc' } },
      { student: { firstName: 'asc' } },
      { offering: { course: { code: 'asc' } } },
    ],
    take: 1000,
    include: {
      student: { select: { matricNumber: true, firstName: true, lastName: true } },
      offering: {
        select: {
          course: { select: { code: true, title: true, programme: { select: { code: true, name: true } } } },
        },
      },
      attendanceRecords: { where: { session: { deletedAt: null } }, select: { status: true } },
    },
  });

  return regs.map((r) => {
    const s = summariseMarks(r.attendanceRecords.map((a) => a.status));
    return {
      id: r.id,
      studentId: r.studentId,
      programme: r.offering.course.programme,
      matricNumber: r.student.matricNumber,
      student: `${r.student.firstName} ${r.student.lastName}`,
      courseCode: r.offering.course.code,
      moduleName: r.offering.course.title,
      sessionsMarked: s.sessionsMarked,
      present: s.present, late: s.late, absent: s.absent, excused: s.excused,
      // null (not 0) when nothing countable yet, so the UI can show "—"
      attendance: s.counted ? s.percentage : null,
      standing: attendanceStanding(s.percentage, s.counted),
    };
  });
}

/** Cohort-level figures for the header strip. Students with no register yet
 *  are left out of the average rather than dragging it to zero. */
function summarise(rows) {
  const measured = rows.filter((r) => r.attendance !== null);
  return {
    registrations: rows.length,
    belowMinimum: rows.filter((r) => r.standing === 'BELOW_MINIMUM').length,
    atRisk: rows.filter((r) => r.standing === 'AT_RISK').length,
    averagePercentage: measured.length
      ? Math.round((measured.reduce((n, r) => n + r.attendance, 0) / measured.length) * 10) / 10
      : null,
    minimumPercent: MIN_PERCENT,
    atRiskMargin: AT_RISK_MARGIN,
  };
}

module.exports = { buildAttendanceRows, summarise };
