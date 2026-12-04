const { fullName, properName } = require('../lib/names');
const express = require('express');
const argon2 = require('argon2');
const { z } = require('zod');
const { dateOfBirthSchema } = require('../lib/validators');
const prisma = require('../lib/prisma');
const { requireAuth, requireRole } = require('../middleware/auth');
const { writeAudit } = require('../lib/audit');
const { buildAttendanceRows, summarise } = require('../lib/attendanceReport');
const { buildTranscriptData, remedialSummary } = require('../lib/transcript');
const { deriveLoginEmail, generateTempPassword } = require('../lib/accounts');
const { findOrCreateOpenCohort, registerForCohortOfferings } = require('../lib/cohorts');

const { recordEntryPayment, assertAlreadyPaidEnough } = require('../lib/payments');
const { uniformRequired } = require('../lib/policies');

const router = express.Router();
router.use(requireAuth);

const studentSchema = z.object({
  matricNumber: z.string().min(3),
  firstName: z.string().min(1).transform(properName),
  middleName: z.string().trim().max(80).transform(properName).optional().nullable(),
  lastName: z.string().min(1).transform(properName),
  programmeId: z.string().uuid(),
  entryYear: z.number().int().min(2000).max(2100),
  dateOfBirth: dateOfBirthSchema,
  gender: z.string().optional(),
  phone: z.string().optional(),
  address: z.string().optional(),
  // Optional — most GTMI students won't have one. If omitted, a login
  // identifier is generated from the matric number instead (see below).
  email: z.string().email().optional(),
  // The class the student joins. Left blank, the programme's open (forming)
  // cohort is used — or created — so every admission lands in a class.
  cohortId: z.string().uuid().nullable().optional(),
  // Entry payment (Rules 6.1, 6.4). Used when enrolling a student; ignored when editing.
  paymentAmount: z.number().positive().optional(),
  paymentReceipt: z.string().trim().optional(), // bank slip / transfer reference
  paymentBank: z.string().trim().optional(),    // bank / branch
  paymentSlip: z.string().trim().optional(),    // bank deposit slip reference
  paymentDate: z.string().optional(),
  // 'Yes' when the official letter of employment has been handed in (Rule 5.2).
  employmentLetter: z.string().optional(),
});

// deriveLoginEmail and generateTempPassword now live in ../lib/accounts —
// shared with admissions.js so both account-creation paths (direct
// enrolment here, and admission approval) stay consistent rather than
// being two independently-maintained copies.

/** GET /api/students — paginated. Pagination is not optional here: loading
 *  2,000 students into one response is exactly the bandwidth problem the
 *  project exists to avoid. */
router.get('/', requireRole('ADMIN', 'LECTURER'), async (req, res, next) => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const pageSize = Math.min(100, Number(req.query.pageSize) || 25);
    const search = (req.query.search || '').trim();

    const where = {
      deletedAt: null,
      ...(search && {
        OR: [
          { firstName: { contains: search } },
          { lastName: { contains: search } },
          { matricNumber: { contains: search } },
        ],
      }),
      ...(req.query.cohortId && { cohortId: String(req.query.cohortId) }),
    };

    const [total, students] = await Promise.all([
      prisma.student.count({ where }),
      prisma.student.findMany({
        where,
        skip: (page - 1) * pageSize,
        take: pageSize,
        orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
        select: {
          id: true, matricNumber: true, firstName: true, middleName: true, lastName: true,
          entryYear: true, status: true,
          programme: { select: { code: true, name: true } },
          cohort: { select: { code: true, status: true } },
          user: { select: { email: true } },
        },
      }),
    ]);

    res.json({ data: students, page, pageSize, total, pages: Math.ceil(total / pageSize) });
  } catch (err) { next(err); }
});

/**
 * GET /api/students/me — the logged-in student's own record. Must be
 * registered before GET /:id, or Express would try to look up a student
 * whose id is literally the string "me".
 */
router.get('/me', async (req, res, next) => {
  try {
    if (req.user.role !== 'STUDENT') {
      return res.status(403).json({ error: 'This endpoint is for student accounts only.' });
    }
    const me = await prisma.student.findFirst({
      where: { userId: req.user.id, deletedAt: null },
      include: { programme: { select: { code: true, name: true } } },
    });
    if (!me) return res.status(404).json({ error: 'No student record is linked to this account.' });
    res.json(me);
  } catch (err) { next(err); }
});

/** GET /api/students/me/notices — notices the office sent to the student's class. */
router.get('/me/notices', async (req, res, next) => {
  try {
    if (req.user.role !== 'STUDENT') return res.status(403).json({ error: 'This endpoint is for student accounts only.' });
    const me = await prisma.student.findFirst({ where: { userId: req.user.id, deletedAt: null }, select: { cohortId: true } });
    if (!me || !me.cohortId) return res.json([]);
    const rows = await prisma.notice.findMany({
      where: { cohortId: me.cohortId }, orderBy: { createdAt: 'desc' }, take: 10,
      select: { id: true, kind: true, subject: true, body: true, eventAt: true, venue: true, createdAt: true },
    });
    res.json(rows);
  } catch (err) { next(err); }
});

/** GET /api/students/me/attendance — the logged-in student's own attendance
 *  percentage per module. Registered before GET /:id for the same reason as /me. */
router.get('/me/attendance', async (req, res, next) => {
  try {
    if (req.user.role !== 'STUDENT') {
      return res.status(403).json({ error: 'This endpoint is for student accounts only.' });
    }
    const me = await prisma.student.findFirst({ where: { userId: req.user.id, deletedAt: null }, select: { id: true } });
    if (!me) return res.status(404).json({ error: 'No student record is linked to this account.' });
    const rows = await buildAttendanceRows({ studentId: me.id });
    res.json({ data: rows, summary: summarise(rows) });
  } catch (err) { next(err); }
});

/** GET /api/students/:id — a student may only read their own record. */
router.get('/:id', async (req, res, next) => {
  try {
    if (req.user.role === 'STUDENT') {
      const own = await prisma.student.findFirst({
        where: { id: req.params.id, userId: req.user.id, deletedAt: null },
      });
      if (!own) return res.status(403).json({ error: 'You do not have access to this.' });
    }

    const student = await prisma.student.findFirst({
      where: { id: req.params.id, deletedAt: null },
      include: { programme: true },
    });
    if (!student) return res.status(404).json({ error: 'That student was not found.' });

    res.json(student);
  } catch (err) {
    if (err.status) return res.status(err.status).json({ error: err.message });
    next(err);
  }
});

/**
 * Creates the Student record AND a linked User account with role STUDENT in
 * one transaction — this is the "who creates the student's login" answer for
 * this system: the admin does, at the point of enrolment, right here.
 *
 * The proposal's online-admission workflow (student applies, admin approves,
 * account created on acceptance) is the more complete long-term answer, but
 * that form doesn't exist yet. This endpoint is what makes "a student can
 * log in and see their own transcript" true today rather than only on paper.
 */
/**
 * GET /api/students/:id/transcript — the student portal's "My Results"
 * view. Unlike the admin print endpoint (GET /api/transcripts/:id/print,
 * published results only), this INCLUDES modules still in progress, each
 * marked published:false, so a student sees where things stand rather than
 * nothing until a lecturer publishes.
 */
router.get('/:id/transcript', async (req, res, next) => {
  try {
    if (req.user.role === 'STUDENT') {
      const own = await prisma.student.findFirst({
        where: { id: req.params.id, userId: req.user.id, deletedAt: null },
      });
      if (!own) return res.status(403).json({ error: 'You do not have access to this.' });
    }

    const data = await buildTranscriptData(req.params.id, { includeUnpublished: true });
    if (!data) return res.status(404).json({ error: 'That student was not found.' });

    // For a student whose class has not started: what they will study and where the class stands.
    let plannedModules = [];
    let cohort = null;
    if (!data.modules.length) {
      const courses = await prisma.course.findMany({ where: { programmeId: data.student.programmeId, deletedAt: null }, orderBy: { code: 'asc' }, select: { code: true, title: true } });
      plannedModules = courses.sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true })).map((c) => c.title);
      if (data.student.cohortId) {
        const c = await prisma.cohort.findFirst({ where: { id: data.student.cohortId } });
        if (c) cohort = { code: c.code, status: c.status, startDate: c.startDate || null };
      }
    }

    const paidRemedial = data.modules.some((m) => m.remedial)
      ? await prisma.remedialFee.findMany({ where: { studentId: req.params.id, deletedAt: null }, select: { kind: true, registrationId: true } })
      : [];

    res.json({
      plannedModules, cohort,
      programme: { code: data.student.programme.code, name: data.student.programme.name },
      modules: data.modules.map((m) => ({
        title: m.moduleName,
        assessment: m.assessmentMark,
        exam: m.examMark,
        total: m.totalMark,
        grade: m.letterGrade,
        status: m.status,
        published: m.published,
        remedial: m.remedial || null,
      })),
      remedialSummary: remedialSummary(data.modules, paidRemedial),
      aggregate: data.aggregate,
      aggregateGrade: data.aggregateLetter,
      overallAward: data.overallAward,
      allPublished: data.allPublished,
    });
  } catch (err) { next(err); }
});

router.post('/', requireRole('ADMIN'), async (req, res, next) => {
  try {
    const parsed = studentSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Check the form.', details: parsed.error.flatten() });
    }

    const loginEmail = parsed.data.email || deriveLoginEmail(parsed.data.matricNumber);
    const tempPassword = generateTempPassword();
    const passwordHash = await argon2.hash(tempPassword);

    const { student, user, cohort } = await prisma.$transaction(async (tx) => {
      const programme = await tx.programme.findFirst({ where: { id: parsed.data.programmeId, deletedAt: null } });
      if (!programme) throw Object.assign(new Error('That programme was not found.'), { status: 400 });
      let cohort;
      if (parsed.data.cohortId) {
        cohort = await tx.cohort.findFirst({ where: { id: parsed.data.cohortId, deletedAt: null } });
        if (!cohort) throw Object.assign(new Error('That cohort was not found.'), { status: 400 });
        if (cohort.programmeId !== programme.id) {
          throw Object.assign(new Error('That cohort belongs to a different programme.'), { status: 400 });
        }
        if (cohort.status === 'COMPLETED') {
          throw Object.assign(new Error('That class has already finished — choose an open or running class.'), { status: 409 });
        }
      } else {
        cohort = await findOrCreateOpenCohort(tx, programme);
      }
      const createdUser = await tx.user.create({
        data: {
          email: loginEmail,
          passwordHash, mustChangePassword: true,
          fullName: fullName(parsed.data),
          role: 'STUDENT',
        },
      });

      const createdStudent = await tx.student.create({
        data: {
          matricNumber: parsed.data.matricNumber,
          firstName: parsed.data.firstName,
          middleName: parsed.data.middleName || null,
          lastName: parsed.data.lastName,
          programmeId: parsed.data.programmeId,
          cohortId: cohort.id,
          ...(parsed.data.employmentLetter === 'Yes' && uniformRequired(programme.code) && { employmentLetterAt: new Date() }),
          entryYear: parsed.data.entryYear,
          gender: parsed.data.gender,
          phone: parsed.data.phone,
          address: parsed.data.address,
          dateOfBirth: parsed.data.dateOfBirth ? new Date(parsed.data.dateOfBirth) : null,
          userId: createdUser.id,
        },
      });

      await writeAudit(tx, {
        actorId: req.user.id, entityType: 'User', entityId: createdUser.id,
        action: 'CREATE', after: { email: createdUser.email, role: createdUser.role }, ip: req.ip,
      });
      await writeAudit(tx, {
        actorId: req.user.id, entityType: 'Student', entityId: createdStudent.id,
        action: 'CREATE', after: createdStudent, ip: req.ip,
      });

      // Rules 6.1/6.4: no place in a class without at least 50% of the fee paid
      // and the bank slip / transfer reference. A failure rolls everything back.
      await recordEntryPayment(tx, {
        studentId: createdStudent.id, programmeId: programme.id, userId: req.user.id,
        payment: {
          amount: parsed.data.paymentAmount, receiptNo: parsed.data.paymentReceipt,
          branch: parsed.data.paymentBank, bankRec: parsed.data.paymentSlip, paidAt: parsed.data.paymentDate,
        },
      });

      // Joining a class that is already running registers the student for
      // its modules straight away.
      if (cohort.status === 'ACTIVE') await registerForCohortOfferings(tx, createdStudent.id, cohort.id);

      return { student: createdStudent, user: createdUser, cohort };
    });

    // tempPassword is returned exactly once, here, and never stored or
    // logged anywhere in plaintext — hand it to the student directly.
    res.status(201).json({
      ...student,
      cohort: { code: cohort.code, status: cohort.status },
      account: { email: user.email, temporaryPassword: tempPassword },
    });
  } catch (err) {
    if (err.status) return res.status(err.status).json({ error: err.message });
    if (err.code === 'P2002') {
      return res.status(409).json({ error: 'That matriculation number or email is already in use.' });
    }
    next(err);
  }
});

router.patch('/:id', requireRole('ADMIN'), async (req, res, next) => {
  try {
    const parsed = studentSchema.partial().safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Check the form.', details: parsed.error.flatten() });
    }

    const before = await prisma.student.findFirst({
      where: { id: req.params.id, deletedAt: null },
    });
    if (!before) return res.status(404).json({ error: 'That student was not found.' });

    const programmeId = parsed.data.programmeId ?? before.programmeId;
    const cohortId = parsed.data.cohortId === undefined ? before.cohortId : parsed.data.cohortId;
    let newCohort = null;
    if (cohortId) {
      newCohort = await prisma.cohort.findFirst({ where: { id: cohortId, deletedAt: null } });
      if (!newCohort) return res.status(400).json({ error: 'That cohort was not found.' });
      if (newCohort.programmeId !== programmeId) {
        return res.status(400).json({ error: 'That cohort belongs to a different programme.' });
      }
    }

    const { paymentAmount, paymentReceipt, paymentBank, paymentSlip, paymentDate, employmentLetter, ...editable } = parsed.data;
    const student = await prisma.$transaction(async (tx) => {
      // Rule 6.1: a student with no class yet can be placed in one only once 50% is paid.
      if (newCohort && !before.cohortId) await assertAlreadyPaidEnough(tx, { studentId: before.id, programmeId });
      const updated = await tx.student.update({
        where: { id: req.params.id },
        data: {
          ...editable,
          dateOfBirth: parsed.data.dateOfBirth ? new Date(parsed.data.dateOfBirth) : undefined,
        },
      });
      await writeAudit(tx, {
        actorId: req.user.id, entityType: 'Student', entityId: updated.id,
        action: 'UPDATE', before, after: updated, ip: req.ip,
      });
      if (newCohort && newCohort.id !== before.cohortId && newCohort.status === 'ACTIVE') {
        await registerForCohortOfferings(tx, updated.id, newCohort.id);
      }
      return updated;
    });

    res.json(student);
  } catch (err) { next(err); }
});

/** POST /api/students/:id/reset-password — a new one-time password for the
 *  student's login, shown once. For when the original was lost. */
router.post('/:id/reset-password', requireRole('ADMIN'), async (req, res, next) => {
  try {
    const st = await prisma.student.findFirst({
      where: { id: req.params.id, deletedAt: null }, include: { user: { select: { id: true, email: true } } },
    });
    if (!st || !st.user) return res.status(404).json({ error: 'That student has no login account.' });
    const temporaryPassword = generateTempPassword();
    const temporaryHash = await argon2.hash(temporaryPassword);
    await prisma.$transaction(async (tx) => {
      await tx.user.update({ where: { id: st.user.id }, data: { passwordHash: temporaryHash, mustChangePassword: true, isActive: true } });
      await writeAudit(tx, { actorId: req.user.id, entityType: 'User', entityId: st.user.id, action: 'PASSWORD_RESET', ip: req.ip });
    });
    res.json({ email: st.user.email, temporaryPassword });
  } catch (err) { next(err); }
});

/** Soft delete only. Academic records are never removed from the database. */
router.delete('/:id', requireRole('ADMIN'), async (req, res, next) => {
  try {
    const before = await prisma.student.findFirst({
      where: { id: req.params.id, deletedAt: null },
    });
    if (!before) return res.status(404).json({ error: 'That student was not found.' });

    await prisma.$transaction(async (tx) => {
      const updated = await tx.student.update({
        where: { id: req.params.id },
        data: { deletedAt: new Date() },
      });
      // Switch the login off too — a removed student must not stay signed in.
      if (before.userId) {
        await tx.user.update({ where: { id: before.userId }, data: { isActive: false } });
      }
      await writeAudit(tx, {
        actorId: req.user.id, entityType: 'Student', entityId: updated.id,
        action: 'DELETE', before, after: updated, ip: req.ip,
      });
    });

    res.json({ ok: true });
  } catch (err) { next(err); }
});

module.exports = router;