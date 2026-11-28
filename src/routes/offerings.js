const express = require('express');
const { z } = require('zod');
const prisma = require('../lib/prisma');
const { requireAuth, requireRole } = require('../middleware/auth');
const { writeAudit } = require('../lib/audit');
const { registerForCohortOfferings } = require('../lib/cohorts');

const router = express.Router();
router.use(requireAuth);

const componentSchema = z.object({
  name: z.string().min(1),
  weight: z.number().min(0).max(100),
  maxScore: z.number().min(1),
  isExam: z.boolean().default(false),
  sortOrder: z.number().int().default(0),
});

const createSchema = z.object({
  courseId: z.string().uuid(),
  cohortId: z.string().uuid(),
  lecturerId: z.string().uuid().optional(),
  gradingSchemeId: z.string().uuid().optional(), // defaults to the GTMI scale
  // Defaults to GTMI's real split: Assessment (60) + Exam (40). Pass your
  // own components to override for a course that doesn't follow it.
  components: z.array(componentSchema).default([
    { name: 'Assessment', weight: 60, maxScore: 60, isExam: false, sortOrder: 1 },
    { name: 'Exam', weight: 40, maxScore: 40, isExam: true, sortOrder: 2 },
  ]),
});

/** Component weights must sum to 100 — the whole grading engine assumes it. */
function validateWeights(components) {
  const total = components.reduce((sum, c) => sum + c.weight, 0);
  return Math.abs(total - 100) < 0.01;
}

router.get('/', async (req, res, next) => {
  try {
    const { cohortId, lecturerId } = req.query;
    const offerings = await prisma.courseOffering.findMany({
      where: {
        deletedAt: null,
        ...(cohortId && { cohortId }),
        ...(lecturerId && { lecturerId }),
        // A lecturer only ever sees their own offerings, even if they guess
        // another lecturer's id in the query string.
        ...(req.user.role === 'LECTURER' && {
          lecturer: { userId: req.user.id },
        }),
      },
      include: {
        course: {
          select: {
            code: true, title: true, level: true,
            programme: { select: { code: true, name: true } },
          },
        },
        cohort: { select: { code: true, status: true } },
        lecturer: { select: { title: true, firstName: true, lastName: true } },
        _count: { select: { registrations: true } },
      },
      orderBy: [
        { course: { programme: { code: 'asc' } } },
        { course: { code: 'asc' } }, // "CIT-M1".."CIT-M6" — text sort gives correct module order
      ],
    });

    // Shaped for display: the raw courseId/cohortId/lecturerId/
    // gradingSchemeId foreign keys are dropped here rather than shown as
    // meaningless UUID columns. `programme` is surfaced at the top level so
    // the dashboard's CTE/CIT/DIT filter chips (which read row.programme.code)
    // work on this table the same way they already do on Students.
    res.json(offerings.map((o) => ({
      id: o.id,
      programme: o.course.programme,
      courseCode: o.course.code,
      moduleName: o.course.title,
      cohort: o.cohort.code,
      cohortStatus: o.cohort.status,
      cohortClosed: o.cohort.status === 'COMPLETED',
      lecturer: o.lecturer
        ? [o.lecturer.title, o.lecturer.firstName, o.lecturer.lastName].filter(Boolean).join(' ')
        : '—',
      registered: o._count.registrations,
    })));
  } catch (err) { next(err); }
});

router.get('/:id', async (req, res, next) => {
  try {
    const offering = await prisma.courseOffering.findFirst({
      where: { id: req.params.id, deletedAt: null },
      include: {
        course: true, cohort: true, lecturer: true, gradingScheme: { include: { bands: true } },
        components: { where: { deletedAt: null }, orderBy: { sortOrder: 'asc' } },
      },
    });
    if (!offering) return res.status(404).json({ error: 'That course offering was not found.' });
    res.json(offering);
  } catch (err) { next(err); }
});

router.post('/', requireRole('ADMIN'), async (req, res, next) => {
  try {
    const parsed = createSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Check the form.', details: parsed.error.flatten() });

    if (!validateWeights(parsed.data.components)) {
      return res.status(400).json({ error: 'Assessment component weights must add up to 100.' });
    }

    // A module can only be taught to a class of its own programme.
    const [course, cohort] = await Promise.all([
      prisma.course.findFirst({ where: { id: parsed.data.courseId, deletedAt: null } }),
      prisma.cohort.findFirst({ where: { id: parsed.data.cohortId, deletedAt: null } }),
    ]);
    if (!course) return res.status(400).json({ error: 'That module was not found.' });
    if (!cohort) return res.status(400).json({ error: 'That cohort was not found.' });
    if (course.programmeId !== cohort.programmeId) {
      return res.status(400).json({ error: 'That module belongs to a different programme from the cohort.' });
    }

    // The GTMI Standard Award Scale (A+/B+/B/F, pass mark 80) unless another is chosen.
    let gradingSchemeId = parsed.data.gradingSchemeId;
    if (!gradingSchemeId) {
      const scheme = (await prisma.gradingScheme.findFirst({ where: { name: 'GTMI Standard Award Scale' } }))
        || (await prisma.gradingScheme.findFirst({ where: { effectiveTo: null }, orderBy: { effectiveFrom: 'desc' } }));
      if (!scheme) return res.status(409).json({ error: 'No grading scale exists yet.' });
      gradingSchemeId = scheme.id;
    }

    const offering = await prisma.$transaction(async (tx) => {
      const created = await tx.courseOffering.create({
        data: {
          courseId: parsed.data.courseId,
          cohortId: parsed.data.cohortId,
          lecturerId: parsed.data.lecturerId,
          gradingSchemeId,
          components: { create: parsed.data.components },
        },
        include: { components: true },
      });
      await writeAudit(tx, {
        actorId: req.user.id, entityType: 'CourseOffering', entityId: created.id,
        action: 'CREATE', after: created, ip: req.ip,
      });
      // Students already placed in a running class are registered at once.
      if (cohort.status === 'ACTIVE') {
        const members = await tx.student.findMany({ where: { cohortId: cohort.id, deletedAt: null }, select: { id: true } });
        for (const m of members) await registerForCohortOfferings(tx, m.id, cohort.id);
      }
      return created;
    });

    res.status(201).json(offering);
  } catch (err) {
    if (err.code === 'P2002') {
      return res.status(409).json({ error: 'That module is already offered to that cohort.' });
    }
    next(err);
  }
});

const updateSchema = z.object({
  lecturerId: z.string().uuid().nullable().optional(), // null = unassign
  cohortId: z.string().uuid().optional(),
  gradingSchemeId: z.string().uuid().optional(),
});

/** PATCH /api/offerings/:id — reassign the lecturer at any time. The cohort
 *  and grading scheme can only change while nobody is registered yet, because
 *  they decide how every registered student's result is computed. */
router.patch('/:id', requireRole('ADMIN'), async (req, res, next) => {
  try {
    const parsed = updateSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Check the form.', details: parsed.error.flatten() });

    const before = await prisma.courseOffering.findFirst({
      where: { id: req.params.id, deletedAt: null },
      include: { _count: { select: { registrations: { where: { deletedAt: null } } } } },
    });
    if (!before) return res.status(404).json({ error: 'That course offering was not found.' });

    const { lecturerId, cohortId, gradingSchemeId } = parsed.data;
    if ((cohortId || gradingSchemeId) && before._count.registrations > 0) {
      return res.status(409).json({
        error: 'Students are already registered, so the cohort and grading scheme can no longer change. You can still reassign the lecturer.',
      });
    }
    if (cohortId) {
      const [course, cohort] = await Promise.all([
        prisma.course.findFirst({ where: { id: before.courseId } }),
        prisma.cohort.findFirst({ where: { id: cohortId, deletedAt: null } }),
      ]);
      if (!cohort) return res.status(400).json({ error: 'That cohort was not found.' });
      if (course && course.programmeId !== cohort.programmeId) {
        return res.status(400).json({ error: 'That module belongs to a different programme from the cohort.' });
      }
    }
    if (lecturerId) {
      const exists = await prisma.lecturer.findFirst({ where: { id: lecturerId, deletedAt: null } });
      if (!exists) return res.status(400).json({ error: 'That instructor was not found.' });
    }

    const { _count, ...beforeRow } = before;
    const updated = await prisma.$transaction(async (tx) => {
      const row = await tx.courseOffering.update({ where: { id: before.id }, data: parsed.data });
      await writeAudit(tx, {
        actorId: req.user.id, entityType: 'CourseOffering', entityId: row.id,
        action: 'UPDATE', before: beforeRow, after: row, ip: req.ip,
      });
      return row;
    });
    res.json(updated);
  } catch (err) {
    if (err.code === 'P2002') return res.status(409).json({ error: 'That module is already offered to that cohort.' });
    next(err);
  }
});

/** DELETE /api/offerings/:id — soft delete, only while nobody is registered.
 *  Once students are registered, scores/attendance hang off it and it stays. */
router.delete('/:id', requireRole('ADMIN'), async (req, res, next) => {
  try {
    const before = await prisma.courseOffering.findFirst({ where: { id: req.params.id, deletedAt: null } });
    if (!before) return res.status(404).json({ error: 'That course offering was not found.' });

    const registered = await prisma.registration.count({ where: { offeringId: before.id, deletedAt: null } });
    if (registered > 0) {
      return res.status(409).json({
        error: `${registered} student${registered === 1 ? ' is' : 's are'} registered on this offering, so it cannot be deleted. Reassign the lecturer instead if that is what you need.`,
      });
    }

    await prisma.$transaction(async (tx) => {
      const row = await tx.courseOffering.update({ where: { id: before.id }, data: { deletedAt: new Date() } });
      await writeAudit(tx, {
        actorId: req.user.id, entityType: 'CourseOffering', entityId: row.id,
        action: 'DELETE', before, after: row, ip: req.ip,
      });
    });
    res.json({ ok: true });
  } catch (err) { next(err); }
});

/** A student registers themselves; an admin can register on behalf of anyone. */
router.post('/:id/register', requireRole('ADMIN', 'STUDENT'), async (req, res, next) => {
  try {
    let studentId = req.body.studentId;

    if (req.user.role === 'STUDENT') {
      const own = await prisma.student.findFirst({ where: { userId: req.user.id, deletedAt: null } });
      if (!own) return res.status(403).json({ error: 'No student record is linked to your account.' });
      studentId = own.id; // a student can only ever register themselves
    }
    if (!studentId) return res.status(400).json({ error: 'A student must be specified.' });

    const offering = await prisma.courseOffering.findFirst({
      where: { id: req.params.id, deletedAt: null },
      include: { cohort: true },
    });
    if (!offering) return res.status(404).json({ error: 'That course offering was not found.' });
    if (offering.cohort.status === 'COMPLETED') {
      return res.status(409).json({ error: 'Registration is closed — this class has been completed.' });
    }

    const registration = await prisma.$transaction(async (tx) => {
      const created = await tx.registration.create({
        data: { studentId, offeringId: req.params.id },
      });
      await writeAudit(tx, {
        actorId: req.user.id, entityType: 'Registration', entityId: created.id,
        action: 'CREATE', after: created, ip: req.ip,
      });
      return created;
    });

    res.status(201).json(registration);
  } catch (err) {
    if (err.code === 'P2002') {
      return res.status(409).json({ error: 'That student is already registered for this course.' });
    }
    next(err);
  }
});

router.get('/:id/registrations', requireRole('ADMIN', 'LECTURER'), async (req, res, next) => {
  try {
    if (req.user.role === 'LECTURER') {
      const own = await prisma.courseOffering.findFirst({
        where: { id: req.params.id, deletedAt: null, lecturer: { userId: req.user.id } },
        select: { id: true },
      });
      if (!own) return res.status(403).json({ error: 'You can only view the class list of courses assigned to you.' });
    }
    const registrations = await prisma.registration.findMany({
      where: { offeringId: req.params.id, deletedAt: null },
      include: {
        student: { select: { id: true, matricNumber: true, firstName: true, lastName: true } },
        scores: { include: { component: true } },
      },
      orderBy: [{ student: { lastName: 'asc' } }],
    });
    res.json(registrations);
  } catch (err) { next(err); }
});

module.exports = router;