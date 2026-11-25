const express = require('express');
const { z } = require('zod');
const prisma = require('../lib/prisma');
const { requireAuth, requireRole } = require('../middleware/auth');
const { writeAudit } = require('../lib/audit');
const { computeModuleTotal, assignGrade } = require('../lib/grading');
const { buildResultsByStudent } = require('../lib/transcript');

const { isExternallyAssessed } = require('../lib/catalog');

const CISCO_MSG = 'Marks for Cisco Networking Academy courses are kept in Cisco\'s system, so they are not entered here.';

const router = express.Router();
router.use(requireAuth);

const scoreSchema = z.object({
  registrationId: z.string().uuid(),
  componentId: z.string().uuid(),
  rawScore: z.number().min(0).nullable(), // null clears an entered score — not the same as 0
});

/** Bulk upsert — the grid submits every visible cell in one call, since one
 *  request per cell would be exactly the bandwidth problem this project
 *  exists to avoid on a slow connection. */
const bulkSchema = z.object({ scores: z.array(scoreSchema).min(1).max(200) });

/**
 * GET /api/scores?offeringId=...&programme=CIT — one row per student per
 * module, not one row per component. A registrar reads results this way:
 * "Binta Touray, CIT-M6, Assessment 54, Exam 25, Total 79" — not two
 * disconnected rows that happen to share a registrationId. Sorted by
 * student name, so every module for one student lands together — typing
 * that student's name into the dashboard's search box narrows to exactly
 * their full record across all modules.
 *
 * Total/grade shown here are a LIVE PREVIEW computed from whatever scores
 * exist right now — not the frozen official result. Once
 * POST /offerings/:id/publish runs, `published` flips to true and the
 * figures shown are the actual frozen Result, never recomputed from here.
 */
router.get('/', requireRole('ADMIN', 'LECTURER'), async (req, res, next) => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const pageSize = Math.min(200, Number(req.query.pageSize) || 50);
    // Conditions go in AND, not as spread keys: two spreads that both set
    // `offering` would silently overwrite each other, dropping the
    // programme filter for lecturers.
    const offeringConditions = [];
    if (req.query.programme) {
      offeringConditions.push({ course: { programme: { code: String(req.query.programme).toUpperCase() } } });
    }
    // A lecturer only sees their own offerings' scores.
    if (req.user.role === 'LECTURER') {
      offeringConditions.push({ lecturer: { userId: req.user.id } });
    }
    const where = {
      deletedAt: null,
      ...(req.query.offeringId && { offeringId: req.query.offeringId }),
      ...(offeringConditions.length && { offering: { AND: offeringConditions } }),
    };

    const [total, registrations] = await Promise.all([
      prisma.registration.count({ where }),
      prisma.registration.findMany({
        where,
        skip: (page - 1) * pageSize,
        take: pageSize,
        // Course codes are e.g. "CIT-M1".."CIT-M6" — ascending text sort
        // already gives correct module order for single-digit numbers.
        // Revisit with a numeric sort key if any programme reaches M10+.
        orderBy: [
          { student: { lastName: 'asc' } },
          { student: { firstName: 'asc' } },
          { offering: { course: { code: 'asc' } } },
        ],
        include: {
          student: { select: { matricNumber: true, firstName: true, lastName: true } },
          result: true,
          scores: { include: { component: { select: { isExam: true } } } },
          offering: {
            select: {
              course: {
                select: { code: true, title: true, programme: { select: { code: true, name: true } } },
              },
              gradingScheme: { include: { bands: true } },
            },
          },
        },
      }),
    ]);

    res.json({
      data: registrations.map((reg) => {
        const assessment = reg.scores.find((s) => !s.component.isExam)?.rawScore ?? null;
        const exam = reg.scores.find((s) => s.component.isExam)?.rawScore ?? null;

        let total = null, grade = null, award = null;
        if (reg.result) {
          // Published — the real, frozen figure. Never recomputed.
          total = reg.result.totalScore;
          grade = reg.result.letterGrade;
          const band = reg.offering.gradingScheme.bands.find((b) => b.letter === grade);
          award = band?.award || null;
        } else if (assessment !== null && exam !== null) {
          // Not yet published — a live preview only.
          const t = computeModuleTotal(Number(assessment), Number(exam));
          const graded = assignGrade(t, reg.offering.gradingScheme);
          const band = reg.offering.gradingScheme.bands.find((b) => b.letter === graded.letterGrade);
          total = t; grade = graded.letterGrade; award = band?.award || null;
        }

        return {
          programme: reg.offering.course.programme,
          matricNumber: reg.student.matricNumber,
          student: `${reg.student.firstName} ${reg.student.lastName}`,
          courseCode: reg.offering.course.code,
          moduleName: reg.offering.course.title,
          assessment, exam, total, grade, award,
          published: Boolean(reg.result),
          registrationId: reg.id,
        };
      }),
      page, pageSize, total, pages: Math.ceil(total / pageSize),
    });
  } catch (err) { next(err); }
});

/**
 * GET /api/scores/by-student?programme=CTE&q=bah — one row per STUDENT with
 * every module of their programme (M1..Mn), the plain-average aggregate and
 * the overall award. Admin only: the aggregate spans modules taught by
 * different lecturers, so it is a registrar's view, not a lecturer's.
 */
router.get('/by-student', requireRole('ADMIN'), async (req, res, next) => {
  try {
    const rows = await buildResultsByStudent({
      programmeCode: req.query.programme ? String(req.query.programme).toUpperCase() : undefined,
      q: req.query.q ? String(req.query.q).trim() : undefined,
    });
    res.json({ data: rows });
  } catch (err) { next(err); }
});

router.post('/', requireRole('ADMIN', 'LECTURER'), async (req, res, next) => {
  try {
    const parsed = bulkSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Check the scores.', details: parsed.error.flatten() });

    const results = await prisma.$transaction(async (tx) => {
      const written = [];
      for (const s of parsed.data.scores) {
        const [registration, component] = await Promise.all([
          tx.registration.findFirst({
            where: { id: s.registrationId, deletedAt: null },
            include: { offering: { include: { cohort: true, course: { include: { programme: { select: { code: true } } } }, lecturer: { select: { userId: true } } } } },
          }),
          tx.assessmentComponent.findFirst({ where: { id: s.componentId, deletedAt: null } }),
        ]);
        if (!registration) throw Object.assign(new Error('Registration not found.'), { status: 404 });
        if (!component) throw Object.assign(new Error('Assessment component not found.'), { status: 404 });
        if (isExternallyAssessed(registration.offering.course?.programme?.code)) {
          throw Object.assign(new Error(CISCO_MSG), { status: 409 });
        }

        // A lecturer may only enter marks for an offering assigned to them.
        // Hiding the screen in the UI is not access control; this is.
        if (req.user.role === 'LECTURER' && registration.offering.lecturer?.userId !== req.user.id) {
          throw Object.assign(new Error('You can only enter scores for courses assigned to you.'), { status: 403 });
        }

        // Locked per registration, not per cohort. A cohort-wide lock
        // would block entering scores for every OTHER module in the same
        // class the moment any one course published — a real bug caught
        // while wiring this up, fixed here rather than left for demo day.
        const existingResult = await tx.result.findUnique({ where: { registrationId: s.registrationId } });
        if (existingResult) {
          throw Object.assign(
            new Error('This result has already been published and is locked. Contact an admin to unpublish it first.'),
            { status: 409 }
          );
        }
        if (s.rawScore !== null && s.rawScore > Number(component.maxScore)) {
          throw Object.assign(
            new Error(`A score of ${s.rawScore} exceeds the maximum of ${component.maxScore} for ${component.name}.`),
            { status: 400 }
          );
        }

        const before = await tx.score.findUnique({
          where: { registrationId_componentId: { registrationId: s.registrationId, componentId: s.componentId } },
        });

        const after = await tx.score.upsert({
          where: { registrationId_componentId: { registrationId: s.registrationId, componentId: s.componentId } },
          create: { registrationId: s.registrationId, componentId: s.componentId, rawScore: s.rawScore, enteredBy: req.user.id },
          update: { rawScore: s.rawScore },
        });

        await writeAudit(tx, {
          actorId: req.user.id, entityType: 'Score', entityId: after.id,
          action: before ? 'UPDATE' : 'CREATE', before, after, ip: req.ip,
        });
        written.push(after);
      }
      return written;
    });

    res.json({ written: results.length });
  } catch (err) {
    if (err.status) return res.status(err.status).json({ error: err.message });
    next(err);
  }
});

/**
 * Publish results for an offering: freeze each registration's total and
 * grade into an immutable Result row, then lock that registration.
 *
 * This is deliberately irreversible from here. A published Result is never
 * recomputed from live scores — see the design notes at the bottom of
 * schema.prisma for why.
 */
router.post('/offerings/:offeringId/publish', requireRole('ADMIN'), async (req, res, next) => {
  try {
    const offering = await prisma.courseOffering.findFirst({
      where: { id: req.params.offeringId, deletedAt: null },
      include: {
        components: { where: { deletedAt: null } },
        gradingScheme: { include: { bands: true } },
        registrations: { where: { deletedAt: null }, include: { scores: true, result: true } },
        course: { include: { programme: { select: { code: true } } } },
      },
    });
    if (!offering) return res.status(404).json({ error: 'That course offering was not found.' });
    if (isExternallyAssessed(offering.course?.programme?.code)) return res.status(409).json({ error: CISCO_MSG });

    const published = await prisma.$transaction(async (tx) => {
      const rows = [];
      for (const reg of offering.registrations) {
        if (reg.result) continue; // already published — publishing is not repeatable per registration

        const assessment = reg.scores.find((s) => offering.components.find((c) => c.id === s.componentId && !c.isExam));
        const exam = reg.scores.find((s) => offering.components.find((c) => c.id === s.componentId && c.isExam));
        // Missing marks are treated as 0 for publication. TODO: confirm this
        // with the registry (Grading Rules Questionnaire, section D) before
        // relying on it for a real cohort.
        const total = computeModuleTotal(
          Number(assessment?.rawScore ?? 0),
          Number(exam?.rawScore ?? 0)
        );
        const graded = assignGrade(total, offering.gradingScheme);

        const result = await tx.result.create({
          data: {
            registrationId: reg.id,
            gradingSchemeId: offering.gradingScheme.id,
            totalScore: total,
            letterGrade: graded.letterGrade,
            gradePoint: graded.gradePoint,
            creditHours: offering.course.creditHours,
            countsToGpa: graded.countsToGpa,
            publishedAt: new Date(),
            publishedBy: req.user.id,
          },
        });
        await writeAudit(tx, {
          actorId: req.user.id, entityType: 'Result', entityId: result.id,
          action: 'PUBLISH', after: result, ip: req.ip,
        });
        rows.push(result);
      }

      return rows;
    });

    res.json({ published: published.length });
  } catch (err) { next(err); }
});

/**
 * Unpublish results for an offering (admin only). Corrects a mistake made
 * before publishing — e.g. a wrong mark. Requires a written reason, which is
 * stored in the audit log together with the figures that were removed, so the
 * change is always traceable. Blocked once the class is COMPLETED.
 */
router.post('/offerings/:offeringId/unpublish', requireRole('ADMIN'), async (req, res, next) => {
  try {
    const parsed = z.object({ reason: z.string().trim().min(5, 'Give a reason (at least 5 characters).').max(300) }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });

    const offering = await prisma.courseOffering.findFirst({
      where: { id: req.params.offeringId, deletedAt: null },
      include: { cohort: { select: { status: true } }, registrations: { where: { deletedAt: null }, include: { result: true } } },
    });
    if (!offering) return res.status(404).json({ error: 'That course offering was not found.' });
    if (offering.cohort?.status === 'COMPLETED') {
      return res.status(409).json({ error: 'This class is completed, so its results are locked.' });
    }
    const results = offering.registrations.map((r) => r.result).filter(Boolean);
    if (!results.length) return res.status(409).json({ error: 'No results are published for this course.' });

    await prisma.$transaction(async (tx) => {
      for (const r of results) {
        await tx.result.delete({ where: { id: r.id } });
        await writeAudit(tx, {
          actorId: req.user.id, entityType: 'Result', entityId: r.id,
          action: 'UNPUBLISH', before: { ...JSON.parse(JSON.stringify(r)), reason: parsed.data.reason }, ip: req.ip,
        });
      }
    });
    res.json({ unpublished: results.length });
  } catch (err) { next(err); }
});

module.exports = router;
