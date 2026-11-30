const express = require('express');
const { z } = require('zod');
const prisma = require('../lib/prisma');
const { requireAuth, requireRole } = require('../middleware/auth');
const { writeAudit } = require('../lib/audit');
const {
  parseGroup, DEFAULT_MIN_STUDENTS, WRAP_UP_DAYS, plannedEnd, addMonths, academicYear, nextCohortCode, registerForCohortOfferings, readiness,
} = require('../lib/cohorts');

const { orientationRequired } = require('../lib/policies');
const { KINDS, defaultMessage, whatsappLink, phoneDigits } = require('../lib/notices');
const mailer = require('../lib/mailer');

const router = express.Router();
router.use(requireAuth);

const STATUSES = ['FORMING', 'ACTIVE', 'COMPLETED'];

const shape = (c) => ({
  id: c.id,
  code: c.code,
  group: parseGroup(c.code)?.group ?? null,
  year: academicYear(c.code, c.startDate),
  wrapUpDays: WRAP_UP_DAYS,
  // Official end = programme duration. Make-up days for public holidays run after it.
  wrapUpEnd: c.endDate ? new Date(new Date(c.endDate).getTime() + WRAP_UP_DAYS * 86400000) : null,
  status: c.status,
  programme: c.programme,
  programmeId: c.programmeId,
  startDate: c.startDate,
  endDate: c.endDate,
  modules: c._count?.offerings ?? 0,
  // Everyone teaching modules of this class (usually one person for the whole class).
  instructors: [...new Set((c.offerings || []).map((o) => o.lecturer && `${o.lecturer.firstName} ${o.lecturer.lastName}`).filter(Boolean))],
  unassignedModules: (c.offerings || []).filter((o) => !o.lecturerId).length,
  // Rule 1.4: compulsory orientation before the course starts (CTE, CCNA, ITE).
  orientation: orientationRequired(c.programme?.code)
    ? { required: true, attended: (c.students || []).filter((s) => s.orientationAt).length, total: (c.students || []).length }
    : { required: false },
  ...readiness(c, c._count?.students ?? 0),
});

/** GET /api/cohorts — newest first. ?programmeId= and ?status= narrow it. */
router.get('/', requireRole('ADMIN', 'LECTURER'), async (req, res, next) => {
  try {
    const { programmeId, status } = req.query;
    const rows = await prisma.cohort.findMany({
      where: {
        deletedAt: null,
        ...(programmeId && { programmeId }),
        ...(status && { status }),
      },
      orderBy: [{ createdAt: 'desc' }],
      include: {
        programme: { select: { code: true, name: true, durationMonths: true } },
        _count: { select: { students: { where: { deletedAt: null } }, offerings: { where: { deletedAt: null } } } },
        students: { where: { deletedAt: null }, select: { orientationAt: true } },
        offerings: { where: { deletedAt: null }, select: { lecturerId: true, lecturer: { select: { firstName: true, lastName: true } } } },
      },
    });
    res.json(rows.map(shape));
  } catch (err) { next(err); }
});

/** GET /api/cohorts/:id — the raw record (used to pre-fill the edit form). */
router.get('/:id', requireRole('ADMIN', 'LECTURER'), async (req, res, next) => {
  try {
    const c = await prisma.cohort.findFirst({ where: { id: req.params.id, deletedAt: null } });
    if (!c) return res.status(404).json({ error: 'That cohort was not found.' });
    res.json(c);
  } catch (err) { next(err); }
});

const createSchema = z.object({
  programmeId: z.string().uuid(),
  minStudents: z.number().int().min(1).max(200).optional(),
});

/** POST /api/cohorts — open a new FORMING class for a programme. */
router.post('/', requireRole('ADMIN'), async (req, res, next) => {
  try {
    const parsed = createSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Choose a programme.', details: parsed.error.flatten() });
    const programme = await prisma.programme.findFirst({ where: { id: parsed.data.programmeId, deletedAt: null } });
    if (!programme) return res.status(404).json({ error: 'That programme was not found.' });

    const cohort = await prisma.$transaction(async (tx) => {
      const created = await tx.cohort.create({
        data: {
          code: await nextCohortCode(tx, programme),
          programmeId: programme.id,
          status: 'FORMING',
          minStudents: parsed.data.minStudents ?? DEFAULT_MIN_STUDENTS,
        },
      });
      await writeAudit(tx, {
        actorId: req.user.id, entityType: 'Cohort', entityId: created.id,
        action: 'CREATE', after: created, ip: req.ip,
      });
      return created;
    });
    res.status(201).json(cohort);
  } catch (err) { next(err); }
});

const updateSchema = z.object({
  minStudents: z.number().int().min(1).max(200).optional(),
  startDate: z.string().nullable().optional(),
  endDate: z.string().nullable().optional(),
});

/** PATCH /api/cohorts/:id — adjust the minimum class size or the dates. */
router.patch('/:id', requireRole('ADMIN'), async (req, res, next) => {
  try {
    const parsed = updateSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Check the form.', details: parsed.error.flatten() });
    const before = await prisma.cohort.findFirst({ where: { id: req.params.id, deletedAt: null } });
    if (!before) return res.status(404).json({ error: 'That cohort was not found.' });

    const data = {};
    if (parsed.data.minStudents !== undefined) data.minStudents = parsed.data.minStudents;
    for (const k of ['startDate', 'endDate']) {
      if (parsed.data[k] === undefined) continue;
      const d = parsed.data[k] === null ? null : new Date(parsed.data[k]);
      if (d && Number.isNaN(d.getTime())) return res.status(400).json({ error: `${k} is not a valid date.` });
      data[k] = d;
    }
    const s = data.startDate !== undefined ? data.startDate : before.startDate;
    const e = data.endDate !== undefined ? data.endDate : before.endDate;
    if (s && e && e < s) return res.status(400).json({ error: 'The end date cannot be before the start date.' });

    const after = await prisma.$transaction(async (tx) => {
      const row = await tx.cohort.update({ where: { id: before.id }, data });
      await writeAudit(tx, {
        actorId: req.user.id, entityType: 'Cohort', entityId: row.id,
        action: 'UPDATE', before, after: row, ip: req.ip,
      });
      return row;
    });
    res.json(after);
  } catch (err) { next(err); }
});

/**
 * POST /api/cohorts/:id/start — the class begins.
 *
 * Needs minStudents admitted unless the admin passes { force: true } (a
 * smaller class is a management decision, so it is allowed but deliberate).
 * Sets the start date (default today) and the end date from the programme's
 * duration, creates one offering per programme module that has none yet, and
 * registers every student in the cohort for every module.
 */
router.post('/:id/start', requireRole('ADMIN'), async (req, res, next) => {
  try {
    const cohort = await prisma.cohort.findFirst({
      where: { id: req.params.id, deletedAt: null },
      include: { programme: true, students: { where: { deletedAt: null }, select: { orientationAt: true } }, _count: { select: { students: { where: { deletedAt: null } } } } },
    });
    if (!cohort) return res.status(404).json({ error: 'That cohort was not found.' });
    if (cohort.status !== 'FORMING') return res.status(409).json({ error: 'This class has already started.' });

    const count = cohort._count.students;
    if (count === 0) return res.status(409).json({ error: 'No students have been admitted to this class yet.' });
    if (count < cohort.minStudents && !req.body?.force) {
      return res.status(409).json({
        error: `Only ${count} of the ${cohort.minStudents} students needed have been admitted. Start anyway to run a smaller class.`,
        needsForce: true,
      });
    }

    // Rule 1.4: students who have not attended orientation may not begin the course.
    if (orientationRequired(cohort.programme.code)) {
      const missing = (cohort.students || []).filter((st) => !st.orientationAt).length;
      if (missing > 0) {
        return res.status(409).json({
          error: `Orientation is compulsory for ${cohort.programme.code}. ${missing} of ${count} admitted student${count === 1 ? ' has' : 's have'} not attended yet. Record orientation attendance first.`,
        });
      }
    }

    // Optional: one instructor takes every module of the class.
    const lecturerId = req.body?.lecturerId || null;
    if (lecturerId && !(await prisma.lecturer.findFirst({ where: { id: lecturerId, deletedAt: null }, select: { id: true } }))) {
      return res.status(400).json({ error: 'That instructor was not found.' });
    }

    const start = req.body?.startDate ? new Date(req.body.startDate) : new Date();
    if (Number.isNaN(start.getTime())) return res.status(400).json({ error: 'The start date is not valid.' });
    const end = cohort.programme.durationMonths ? addMonths(start, cohort.programme.durationMonths) : null;

    const out = await prisma.$transaction(async (tx) => {
      const scheme = await tx.gradingScheme.findFirst({ where: { effectiveTo: null }, orderBy: { effectiveFrom: 'desc' } });
      if (!scheme) throw Object.assign(new Error('No grading scheme exists yet.'), { status: 409 });
      const courses = await tx.course.findMany({
        where: { programmeId: cohort.programmeId, deletedAt: null }, orderBy: { code: 'asc' },
      });
      const have = await tx.courseOffering.findMany({
        where: { cohortId: cohort.id, deletedAt: null }, select: { courseId: true },
      });
      const haveIds = new Set(have.map((o) => o.courseId));
      let created = 0;
      for (const c of courses) {
        if (haveIds.has(c.id)) continue;
        await tx.courseOffering.create({
          data: {
            courseId: c.id, cohortId: cohort.id, gradingSchemeId: scheme.id,
            ...(lecturerId && { lecturerId }),
            components: {
              create: [
                { name: 'Assessment', weight: 60, maxScore: 60, sortOrder: 1 },
                { name: 'Exam', weight: 40, maxScore: 40, sortOrder: 2, isExam: true },
              ],
            },
          },
        });
        created += 1;
      }
      const students = await tx.student.findMany({ where: { cohortId: cohort.id, deletedAt: null }, select: { id: true } });
      for (const s of students) await registerForCohortOfferings(tx, s.id, cohort.id);

      const row = await tx.cohort.update({
        where: { id: cohort.id }, data: { status: 'ACTIVE', startDate: start, endDate: end },
      });
      await writeAudit(tx, {
        actorId: req.user.id, entityType: 'Cohort', entityId: row.id,
        action: 'START', before: cohort, after: row, ip: req.ip,
      });
      return { cohort: row, modulesCreated: created, students: students.length };
    });
    res.json(out);
  } catch (err) {
    if (err.status) return res.status(err.status).json({ error: err.message });
    next(err);
  }
});


/** GET /api/cohorts/:id/orientation — who has attended the compulsory orientation. */
router.get('/:id/orientation', requireRole('ADMIN', 'LECTURER'), async (req, res, next) => {
  try {
    const c = await prisma.cohort.findFirst({
      where: { id: req.params.id, deletedAt: null },
      include: { programme: { select: { code: true } }, students: { where: { deletedAt: null }, orderBy: { lastName: 'asc' }, select: { id: true, firstName: true, lastName: true, matricNumber: true, orientationAt: true } } },
    });
    if (!c) return res.status(404).json({ error: 'That class was not found.' });
    res.json({
      required: orientationRequired(c.programme.code),
      class: c.code,
      students: c.students.map((s) => ({ id: s.id, name: `${s.firstName} ${s.lastName}`, matricNumber: s.matricNumber, attendedAt: s.orientationAt })),
    });
  } catch (err) { next(err); }
});

const orientationSchema = z.object({
  attendedIds: z.array(z.string().uuid()),
  date: z.string().optional().refine((v) => v === undefined || !Number.isNaN(new Date(v).getTime()), 'The date is not valid.'),
});

/** PUT /api/cohorts/:id/orientation — set exactly who attended. Students already
 *  marked keep their original date; anyone left out is marked as not attended. */
router.put('/:id/orientation', requireRole('ADMIN'), async (req, res, next) => {
  try {
    const parsed = orientationSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });
    const c = await prisma.cohort.findFirst({
      where: { id: req.params.id, deletedAt: null },
      include: { programme: { select: { code: true } }, students: { where: { deletedAt: null }, select: { id: true, orientationAt: true } } },
    });
    if (!c) return res.status(404).json({ error: 'That class was not found.' });
    if (!orientationRequired(c.programme.code)) return res.status(409).json({ error: `Orientation is not required for ${c.programme.code}.` });
    if (c.status === 'COMPLETED') return res.status(409).json({ error: 'This class has finished.' });
    const when = parsed.data.date ? new Date(parsed.data.date) : new Date();
    const ids = new Set(parsed.data.attendedIds);
    let marked = 0; let cleared = 0;
    await prisma.$transaction(async (tx) => {
      for (const st of c.students) {
        const should = ids.has(st.id);
        if (should && !st.orientationAt) {
          await tx.student.update({ where: { id: st.id }, data: { orientationAt: when } }); marked += 1;
          await writeAudit(tx, { actorId: req.user.id, entityType: 'Student', entityId: st.id, action: 'ORIENTATION', after: { orientationAt: when }, ip: req.ip });
        } else if (!should && st.orientationAt) {
          await tx.student.update({ where: { id: st.id }, data: { orientationAt: null } }); cleared += 1;
          await writeAudit(tx, { actorId: req.user.id, entityType: 'Student', entityId: st.id, action: 'ORIENTATION_CLEARED', before: { orientationAt: st.orientationAt }, ip: req.ip });
        }
      }
    });
    res.json({ marked, cleared, attended: c.students.filter((st) => ids.has(st.id)).length, total: c.students.length });
  } catch (err) { next(err); }
});

/** PUT /api/cohorts/:id/instructor — one instructor takes every module of the class
 *  (send lecturerId: null to clear). Marks are still entered module by module. */
router.put('/:id/instructor', requireRole('ADMIN'), async (req, res, next) => {
  try {
    const parsed = z.object({ lecturerId: z.string().uuid().nullable() }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Choose an instructor.' });
    const cohort = await prisma.cohort.findFirst({ where: { id: req.params.id, deletedAt: null }, select: { id: true, code: true, status: true } });
    if (!cohort) return res.status(404).json({ error: 'That class was not found.' });
    if (cohort.status === 'COMPLETED') return res.status(409).json({ error: 'This class has finished.' });
    const { lecturerId } = parsed.data;
    if (lecturerId && !(await prisma.lecturer.findFirst({ where: { id: lecturerId, deletedAt: null }, select: { id: true } }))) {
      return res.status(400).json({ error: 'That instructor was not found.' });
    }
    const out = await prisma.$transaction(async (tx) => {
      const r = await tx.courseOffering.updateMany({ where: { cohortId: cohort.id, deletedAt: null }, data: { lecturerId } });
      await writeAudit(tx, { actorId: req.user.id, entityType: 'Cohort', entityId: cohort.id, action: 'ASSIGN_INSTRUCTOR', after: { lecturerId, modules: r.count }, ip: req.ip });
      return r;
    });
    res.json({ modules: out.count, lecturerId });
  } catch (err) { next(err); }
});

const noticeSchema = z.object({
  kind: z.enum(KINDS),
  subject: z.string().trim().min(3).max(150),
  body: z.string().trim().min(10).max(3000),
  eventDate: z.string().optional().refine((v) => v === undefined || v === '' || !Number.isNaN(new Date(v).getTime()), 'The date is not valid.'),
  eventTime: z.string().trim().max(20).optional(),
  venue: z.string().trim().max(150).optional(),
  sendEmail: z.boolean().default(true),
});

/** GET /api/cohorts/:id/notice-defaults?kind=&date=&time=&venue= — suggested wording and who will be told. */
router.get('/:id/notice-defaults', requireRole('ADMIN'), async (req, res, next) => {
  try {
    const c = await prisma.cohort.findFirst({
      where: { id: req.params.id, deletedAt: null },
      include: { programme: { select: { name: true } }, students: { where: { deletedAt: null }, select: { phone: true, whatsapp: true, user: { select: { email: true } } } } },
    });
    if (!c) return res.status(404).json({ error: 'That class was not found.' });
    const kind = KINDS.includes(req.query.kind) ? req.query.kind : 'ORIENTATION';
    const msg = defaultMessage(kind, { classCode: c.code, programmeName: c.programme.name, date: req.query.date, time: req.query.time, venue: req.query.venue });
    res.json({
      ...msg,
      students: c.students.length,
      withEmail: c.students.filter((s) => s.user?.email).length,
      withPhone: c.students.filter((s) => phoneDigits(s.whatsapp || s.phone)).length,
      emailConfigured: mailer.configured(),
    });
  } catch (err) { next(err); }
});

/** POST /api/cohorts/:id/notices — record the notice (students see it in their portal),
 *  email every student who has an address, and return WhatsApp links for the rest. */
router.post('/:id/notices', requireRole('ADMIN'), async (req, res, next) => {
  try {
    const parsed = noticeSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });
    const d = parsed.data;
    const c = await prisma.cohort.findFirst({
      where: { id: req.params.id, deletedAt: null },
      include: { students: { where: { deletedAt: null }, orderBy: { lastName: 'asc' }, select: { firstName: true, lastName: true, phone: true, whatsapp: true, user: { select: { email: true } } } } },
    });
    if (!c) return res.status(404).json({ error: 'That class was not found.' });
    if (c.students.length === 0) return res.status(409).json({ error: 'No students have been admitted to this class yet.' });

    const notice = await prisma.notice.create({
      data: {
        cohortId: c.id, kind: d.kind, subject: d.subject, body: d.body,
        eventAt: d.eventDate ? new Date(d.eventDate) : null, venue: d.venue || null, sentBy: req.user.id,
      },
    });

    let sent = 0; let failed = 0;
    const people = [];
    for (const st of c.students) {
      const email = st.user?.email || null;
      let emailed = false;
      if (d.sendEmail && email && mailer.configured()) {
        try { emailed = await mailer.sendMail({ to: email, subject: d.subject, text: d.body }); } catch { emailed = false; }
        if (emailed) sent += 1; else failed += 1;
      }
      people.push({
        name: `${st.firstName} ${st.lastName}`, email, phone: st.whatsapp || st.phone || null, emailed,
        whatsapp: whatsappLink(st.whatsapp || st.phone, d.body),
      });
    }
    await prisma.notice.update({ where: { id: notice.id }, data: { emailsSent: sent, emailsFailed: failed } });
    await writeAudit(prisma, { actorId: req.user.id, entityType: 'Cohort', entityId: c.id, action: 'NOTICE', after: { kind: d.kind, sent, failed }, ip: req.ip });
    res.status(201).json({ id: notice.id, emailConfigured: mailer.configured(), sent, failed, total: c.students.length, people });
  } catch (err) { next(err); }
});

/** GET /api/cohorts/:id/notices — what has already been sent to this class. */
router.get('/:id/notices', requireRole('ADMIN'), async (req, res, next) => {
  try {
    const rows = await prisma.notice.findMany({ where: { cohortId: req.params.id }, orderBy: { createdAt: 'desc' }, take: 20 });
    res.json(rows);
  } catch (err) { next(err); }
});

/** POST /api/cohorts/:id/complete — the class has finished; registration closes. */
router.post('/:id/complete', requireRole('ADMIN'), async (req, res, next) => {
  try {
    const before = await prisma.cohort.findFirst({ where: { id: req.params.id, deletedAt: null } });
    if (!before) return res.status(404).json({ error: 'That cohort was not found.' });
    if (before.status !== 'ACTIVE') return res.status(409).json({ error: 'Only a class that is running can be completed.' });
    const row = await prisma.$transaction(async (tx) => {
      const r = await tx.cohort.update({
        where: { id: before.id },
        data: { status: 'COMPLETED', endDate: before.endDate && before.endDate < new Date() ? before.endDate : new Date() },
      });
      await writeAudit(tx, {
        actorId: req.user.id, entityType: 'Cohort', entityId: r.id,
        action: 'COMPLETE', before, after: r, ip: req.ip,
      });
      return r;
    });
    res.json(row);
  } catch (err) { next(err); }
});

/** DELETE /api/cohorts/:id — only an empty cohort (no students, no modules). */
router.delete('/:id', requireRole('ADMIN'), async (req, res, next) => {
  try {
    const before = await prisma.cohort.findFirst({
      where: { id: req.params.id, deletedAt: null },
      include: { _count: { select: { students: { where: { deletedAt: null } }, offerings: { where: { deletedAt: null } } } } },
    });
    if (!before) return res.status(404).json({ error: 'That cohort was not found.' });
    if (before._count.students > 0 || before._count.offerings > 0) {
      return res.status(409).json({ error: 'This cohort has students or modules, so it cannot be deleted.' });
    }
    await prisma.$transaction(async (tx) => {
      const row = await tx.cohort.update({ where: { id: before.id }, data: { deletedAt: new Date() } });
      await writeAudit(tx, {
        actorId: req.user.id, entityType: 'Cohort', entityId: row.id,
        action: 'DELETE', before, after: row, ip: req.ip,
      });
    });
    res.json({ ok: true });
  } catch (err) { next(err); }
});

module.exports = router;
module.exports.STATUSES = STATUSES;
