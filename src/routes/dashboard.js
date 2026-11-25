const express = require('express');
const prisma = require('../lib/prisma');
const { requireAuth, requireRole } = require('../middleware/auth');
const { buildAttendanceRows, summarise } = require('../lib/attendanceReport');

const router = express.Router();
router.use(requireAuth);

/**
 * GET /api/dashboard — headline figures for the home screen.
 * Admin sees the whole institute. A lecturer sees only their own classes'
 * attendance (same scoping as the attendance screen) and no admissions data.
 */
router.get('/', requireRole('ADMIN', 'LECTURER'), async (req, res, next) => {
  try {
    const isAdmin = req.user.role === 'ADMIN';
    const attWhere = isAdmin ? {} : { offering: { lecturer: { userId: req.user.id } } };
    const rows = await buildAttendanceRows(attWhere);
    const att = summarise(rows);
    const attention = rows
      .filter((r) => r.standing === 'BELOW_MINIMUM' || r.standing === 'AT_RISK')
      .sort((a, b) => a.attendance - b.attendance)
      .slice(0, 15)
      .map((r) => ({
        student: r.student, matricNumber: r.matricNumber, programme: r.programme.code,
        module: `${r.courseCode} — ${r.moduleName}`, attendance: r.attendance, standing: r.standing,
      }));

    const out = { attendance: att, attention };

    if (isAdmin) {
      const [programmes, activeClasses, formingClasses, pendingApplications, published, registrations, certReady, certAwaiting] = await Promise.all([
        prisma.programme.findMany({
          where: { deletedAt: null },
          select: { code: true, name: true, _count: { select: { students: { where: { deletedAt: null, status: 'ACTIVE' } } } } },
          orderBy: { code: 'asc' },
        }),
        prisma.cohort.count({ where: { status: 'ACTIVE' } }),
        prisma.cohort.count({ where: { status: 'FORMING' } }),
        prisma.applicant.count({ where: { status: 'PENDING' } }),
        prisma.result.count(),
        prisma.registration.count({ where: { deletedAt: null } }),
        prisma.certificate.count({ where: { status: 'RECEIVED' } }),
        prisma.certificate.count({ where: { status: 'AWAITING' } }),
      ]);
      out.students = programmes.map((p) => ({ code: p.code, name: p.name, count: p._count.students }));
      out.totalStudents = out.students.reduce((n, p) => n + p.count, 0);
      out.activeClasses = activeClasses;
      out.formingClasses = formingClasses;
      out.pendingApplications = pendingApplications;
      out.results = { published, registrations };
      out.certificates = { readyForCollection: certReady, awaitingFromCisco: certAwaiting };
    }
    res.json(out);
  } catch (err) { next(err); }
});

module.exports = router;
