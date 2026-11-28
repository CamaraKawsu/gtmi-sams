const express = require('express');
const { z } = require('zod');
const argon2 = require('argon2');
const prisma = require('../lib/prisma');
const { requireAuth, requireRole } = require('../middleware/auth');
const { writeAudit } = require('../lib/audit');
const { generateTempPassword } = require('../lib/accounts');
const { SESSION_HOURS, teachingLoad, weekStart } = require('../lib/attendance');

const router = express.Router();
router.use(requireAuth);

// Courtesy title shown before the instructor's name (Mr. Abdourahman Baldeh).
// Kept to a fixed list so records stay consistent in reports and transcripts.
const TITLES = ['Mr.', 'Mrs.', 'Ms.', 'Miss', 'Dr.', 'Prof.', 'Eng.', 'Alh.', 'Hon.'];

const lecturerSchema = z.object({
  title: z.enum(TITLES).optional(),
  staffNumber: z.string().min(2),
  firstName: z.string().min(1),
  lastName: z.string().min(1),
  email: z.string().email(),
  department: z.string().optional(),
  phone: z.string().optional(),
});

// Edits: every field optional, and the optional text fields may be cleared
// with null. staffNumber/names/email can be changed but never blanked.
const updateSchema = z.object({
  title: z.enum(TITLES).nullable().optional(),
  staffNumber: z.string().min(2).optional(),
  firstName: z.string().min(1).optional(),
  lastName: z.string().min(1).optional(),
  email: z.string().email().optional(),
  department: z.string().nullable().optional(),
  phone: z.string().nullable().optional(),
});

const displayName = (title, first, last) => [title, first, last].filter(Boolean).join(' ');

/** GET /api/lecturers — every active instructor. */
router.get('/', requireRole('ADMIN', 'LECTURER'), async (req, res, next) => {
  try {
    const lecturers = await prisma.lecturer.findMany({
      where: { deletedAt: null },
      orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
      select: {
        id: true, title: true, staffNumber: true, firstName: true, lastName: true,
        department: true, phone: true,
        user: { select: { email: true, isActive: true } },
        _count: { select: { offerings: { where: { deletedAt: null } } } },
      },
    });
    // Class hours actually delivered = registers taken x session length (2 h).
    // One query over the assigned offerings, summed per instructor, rather
    // than one query per instructor.
    const sessions = await prisma.attendanceSession.findMany({
      where: { deletedAt: null, offering: { deletedAt: null, lecturerId: { not: null } } },
      select: { date: true, offering: { select: { lecturerId: true, course: { select: { programme: { select: { code: true } } } } } } },
    });
    const offerings = await prisma.courseOffering.findMany({
      where: { deletedAt: null, lecturerId: { not: null } },
      select: { lecturerId: true, courseId: true, course: { select: { programme: { select: { code: true } } } } },
    });
    const datesBy = new Map();
    const sessBy = new Map();
    sessions.forEach((s) => {
      const k = s.offering.lecturerId;
      if (!datesBy.has(k)) datesBy.set(k, []);
      datesBy.get(k).push(s.date);
      const code = s.offering.course?.programme?.code;
      const key = k + '|' + code;
      sessBy.set(key, (sessBy.get(key) || 0) + 1);
    });
    // Per programme: distinct modules taught and class hours. CTE is normally
    // taught by one instructor as a whole course, so it is reported as a
    // course (no module count); CIT and DIT are assigned module by module.
    const modsBy = new Map();
    offerings.forEach((o) => {
      const code = o.course?.programme?.code;
      const k = o.lecturerId;
      if (!modsBy.has(k)) modsBy.set(k, new Map());
      if (!modsBy.get(k).has(code)) modsBy.get(k).set(code, new Set());
      modsBy.get(k).get(code).add(o.courseId);
    });
    const teachingFor = (id) => [...(modsBy.get(id) || [])].map(([code, set]) => ({
      programme: code,
      wholeCourse: code === 'CTE',
      modules: set.size,
      hours: (sessBy.get(id + '|' + code) || 0) * SESSION_HOURS,
    })).sort((a, b) => String(a.programme).localeCompare(String(b.programme)));

    // assignedCourses stays in the response: an admin needs to see who still
    // has offerings before trying to delete an instructor.
    res.json(lecturers.map(({ _count, ...l }) => ({
      ...l, assignedCourses: _count.offerings, teaching: teachingFor(l.id), ...teachingLoad(datesBy.get(l.id) || []),
    })));
  } catch (err) { next(err); }
});

/** GET /api/lecturers/titles — the allowed titles, for the form dropdown. */
router.get('/titles', requireRole('ADMIN'), (req, res) => res.json(TITLES));

/**
 * GET /api/lecturers/:id/workload — week-by-week teaching hours for one
 * instructor, newest first, with the modules taught each week. Hours are
 * registers taken x the 2-hour session length.
 */
router.get('/:id/workload', requireRole('ADMIN'), async (req, res, next) => {
  try {
    const l = await prisma.lecturer.findFirst({ where: { id: req.params.id, deletedAt: null } });
    if (!l) return res.status(404).json({ error: 'That instructor was not found.' });
    const sessions = await prisma.attendanceSession.findMany({
      where: { deletedAt: null, offering: { lecturerId: l.id, deletedAt: null } },
      orderBy: { date: 'desc' },
      select: { date: true, offering: { select: { course: { select: { code: true } } } } },
    });
    const weeks = new Map();
    sessions.forEach((s) => {
      const k = weekStart(s.date).toISOString().slice(0, 10);
      const w = weeks.get(k) || { weekStart: k, sessions: 0, modules: {} };
      w.sessions += 1;
      const code = s.offering.course.code;
      w.modules[code] = (w.modules[code] || 0) + 1;
      weeks.set(k, w);
    });
    res.json({
      sessionHours: SESSION_HOURS,
      ...teachingLoad(sessions.map((s) => s.date)),
      weeks: [...weeks.values()].map((w) => ({
        weekStart: w.weekStart, sessions: w.sessions, hours: w.sessions * SESSION_HOURS,
        modules: Object.entries(w.modules).map(([code, n]) => ({ code, sessions: n, hours: n * SESSION_HOURS })),
      })),
    });
  } catch (err) { next(err); }
});

/** POST /api/lecturers/:id/reset-password — a new one-time password, shown once. */
router.post('/:id/reset-password', requireRole('ADMIN'), async (req, res, next) => {
  try {
    const l = await prisma.lecturer.findFirst({
      where: { id: req.params.id, deletedAt: null }, include: { user: { select: { id: true, email: true } } },
    });
    if (!l || !l.user) return res.status(404).json({ error: 'That instructor has no login account.' });
    const temporaryPassword = generateTempPassword();
    const temporaryHash = await argon2.hash(temporaryPassword);
    await prisma.$transaction(async (tx) => {
      await tx.user.update({ where: { id: l.user.id }, data: { passwordHash: temporaryHash, mustChangePassword: true, isActive: true } });
      await writeAudit(tx, { actorId: req.user.id, entityType: 'User', entityId: l.user.id, action: 'PASSWORD_RESET', ip: req.ip });
    });
    res.json({ email: l.user.email, temporaryPassword });
  } catch (err) { next(err); }
});

/** GET /api/lecturers/:id — one instructor, flattened for the edit form. */
router.get('/:id', requireRole('ADMIN'), async (req, res, next) => {
  try {
    const l = await prisma.lecturer.findFirst({
      where: { id: req.params.id, deletedAt: null },
      include: { user: { select: { email: true } } },
    });
    if (!l) return res.status(404).json({ error: 'That instructor was not found.' });
    res.json({ ...l, email: l.user?.email ?? l.email });
  } catch (err) { next(err); }
});

/** POST /api/lecturers — creates the Lecturer record AND its linked login
 *  account in one transaction, so a new instructor can sign in immediately.
 *  The account gets a random temporary password, returned once. */
router.post('/', requireRole('ADMIN'), async (req, res, next) => {
  try {
    const parsed = lecturerSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Check the form.', details: parsed.error.flatten() });
    }
    const { title, staffNumber, firstName, lastName, email, department, phone } = parsed.data;
    const tempPassword = generateTempPassword();
    const tempPasswordHash = await argon2.hash(tempPassword); // before the transaction, so it can't use up its time

    const lecturer = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          email,
          passwordHash: tempPasswordHash, mustChangePassword: true,
          fullName: displayName(title, firstName, lastName),
          role: 'LECTURER',
        },
      });
      const created = await tx.lecturer.create({
        data: { title, staffNumber, firstName, lastName, department, phone, userId: user.id },
      });
      await writeAudit(tx, {
        actorId: req.user.id, entityType: 'Lecturer', entityId: created.id,
        action: 'CREATE', after: created, ip: req.ip,
      });
      return created;
    });

    res.status(201).json({ ...lecturer, defaultPassword: tempPassword });
  } catch (err) {
    if (err.code === 'P2002') {
      return res.status(409).json({ error: 'That staff number or email is already in use.' });
    }
    next(err);
  }
});

/** PATCH /api/lecturers/:id — edit details. The login email and display name
 *  on the linked User account are kept in step with the Lecturer record. */
router.patch('/:id', requireRole('ADMIN'), async (req, res, next) => {
  try {
    const parsed = updateSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Check the form.', details: parsed.error.flatten() });
    }
    const before = await prisma.lecturer.findFirst({ where: { id: req.params.id, deletedAt: null } });
    if (!before) return res.status(404).json({ error: 'That instructor was not found.' });

    const { email, ...fields } = parsed.data;
    const merged = { ...before, ...fields };

    const updated = await prisma.$transaction(async (tx) => {
      const lecturer = await tx.lecturer.update({ where: { id: before.id }, data: fields });
      if (before.userId) {
        await tx.user.update({
          where: { id: before.userId },
          data: {
            fullName: displayName(merged.title, merged.firstName, merged.lastName),
            ...(email && { email }),
          },
        });
      }
      await writeAudit(tx, {
        actorId: req.user.id, entityType: 'Lecturer', entityId: lecturer.id,
        action: 'UPDATE', before, after: lecturer, ip: req.ip,
      });
      return lecturer;
    });
    res.json(updated);
  } catch (err) {
    if (err.code === 'P2002') {
      return res.status(409).json({ error: 'That staff number or email is already in use.' });
    }
    next(err);
  }
});

/** DELETE /api/lecturers/:id — soft delete, and the login is switched off.
 *  Refused while the instructor is still assigned to a course offering, so
 *  scores and attendance are never left without an owner: reassign first. */
router.delete('/:id', requireRole('ADMIN'), async (req, res, next) => {
  try {
    const before = await prisma.lecturer.findFirst({ where: { id: req.params.id, deletedAt: null } });
    if (!before) return res.status(404).json({ error: 'That instructor was not found.' });

    const assigned = await prisma.courseOffering.count({
      where: { lecturerId: before.id, deletedAt: null },
    });
    if (assigned > 0) {
      return res.status(409).json({
        error: `This instructor is assigned to ${assigned} course offering${assigned === 1 ? '' : 's'}. Reassign ${assigned === 1 ? 'it' : 'them'} in Offerings first, then delete.`,
      });
    }

    await prisma.$transaction(async (tx) => {
      const updated = await tx.lecturer.update({ where: { id: before.id }, data: { deletedAt: new Date() } });
      if (before.userId) {
        await tx.user.update({ where: { id: before.userId }, data: { isActive: false } });
      }
      await writeAudit(tx, {
        actorId: req.user.id, entityType: 'Lecturer', entityId: updated.id,
        action: 'DELETE', before, after: updated, ip: req.ip,
      });
    });
    res.json({ ok: true });
  } catch (err) { next(err); }
});

module.exports = router;
