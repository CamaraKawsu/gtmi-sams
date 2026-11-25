const express = require('express');
const { z } = require('zod');
const prisma = require('../lib/prisma');
const { requireAuth, requireRole } = require('../middleware/auth');
const { writeAudit } = require('../lib/audit');
const { computeAttendancePercentage } = require('../lib/attendance');
const { buildAttendanceRows, summarise } = require('../lib/attendanceReport');

const router = express.Router();
router.use(requireAuth);

/** A lecturer may only touch attendance for offerings assigned to them;
 *  an admin may touch any. Returns an error string to send, or null if OK. */
async function offeringAccessError(user, offeringId) {
  const offering = await prisma.courseOffering.findFirst({
    where: { id: offeringId, deletedAt: null },
    select: { lecturer: { select: { userId: true } } },
  });
  if (!offering) return { status: 404, error: 'That course offering was not found.' };
  if (user.role === 'LECTURER' && offering.lecturer?.userId !== user.id) {
    return { status: 403, error: 'You can only take attendance for courses assigned to you.' };
  }
  return null;
}

const sessionSchema = z.object({
  offeringId: z.string().uuid(),
  date: z.string().datetime(),
  topic: z.string().optional(),
  // Confirmed from the real attendance sheets: GTMI marks attendance per
  // week (Wk1..Wk26), not per arbitrary class date. weekNumber is optional
  // metadata for institutions that report this way; date remains the
  // primary key for the session itself.
  weekNumber: z.number().int().min(1).max(52).optional(),
});

/** GET /api/attendance?offeringId=... — recent sessions, newest first, with
 *  how many students were marked present out of how many registered. */
router.get('/', requireRole('ADMIN', 'LECTURER'), async (req, res, next) => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const pageSize = Math.min(200, Number(req.query.pageSize) || 50);
    const where = {
      deletedAt: null,
      ...(req.query.offeringId && { offeringId: req.query.offeringId }),
      // A lecturer only sees sessions for their own offerings.
      ...(req.user.role === 'LECTURER' && { offering: { lecturer: { userId: req.user.id } } }),
    };

    const [total, sessions] = await Promise.all([
      prisma.attendanceSession.count({ where }),
      prisma.attendanceSession.findMany({
        where,
        skip: (page - 1) * pageSize,
        take: pageSize,
        orderBy: { date: 'desc' },
        include: {
          offering: { select: { course: { select: { code: true, title: true } } } },
          records: { select: { status: true } },
        },
      }),
    ]);

    res.json({
      data: sessions.map((s) => ({
        id: s.id,
        course: s.offering.course.code,
        date: s.date,
        topic: s.topic,
        marked: s.records.length,
        present: s.records.filter((r) => r.status === 'PRESENT').length,
      })),
      page, pageSize, total, pages: Math.ceil(total / pageSize),
    });
  } catch (err) { next(err); }
});

/**
 * GET /api/attendance/summary?offeringId=&programme= — attendance percentage
 * per student per module, with a standing against the minimum. A lecturer is
 * scoped to their own offerings on the server, not just in the UI.
 */
router.get('/summary', requireRole('ADMIN', 'LECTURER'), async (req, res, next) => {
  try {
    const offeringWhere = [];
    if (req.query.programme) {
      offeringWhere.push({ course: { programme: { code: String(req.query.programme).toUpperCase() } } });
    }
    if (req.user.role === 'LECTURER') offeringWhere.push({ lecturer: { userId: req.user.id } });

    const rows = await buildAttendanceRows({
      ...(req.query.offeringId && { offeringId: String(req.query.offeringId) }),
      ...(offeringWhere.length && { offering: { AND: offeringWhere } }),
    });
    res.json({ data: rows, summary: summarise(rows) });
  } catch (err) { next(err); }
});

const registerSchema = z.object({
  offeringId: z.string().uuid(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use a date like 2026-10-12.'),
  weekNumber: z.number().int().min(1).max(52).optional(),
  topic: z.string().max(200).optional(),
  marks: z.array(z.object({
    registrationId: z.string().uuid(),
    status: z.enum(['PRESENT', 'ABSENT', 'LATE', 'EXCUSED']),
  })).min(1).max(300),
});

/**
 * POST /api/attendance/register — take a whole class register in ONE atomic
 * request: the session and every student's mark are saved together or not at
 * all (no half-recorded register if the connection drops).
 *
 * Guards that make the data trustworthy:
 *   - the register must cover every student registered on the offering;
 *   - no future-dated registers;
 *   - one register per offering per date (and per week number, if given),
 *     so a double submit cannot count a class twice and distort percentages.
 */
router.post('/register', requireRole('ADMIN', 'LECTURER'), async (req, res, next) => {
  try {
    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Check the register details.', details: parsed.error.flatten() });
    }
    const { offeringId, date, weekNumber, topic, marks } = parsed.data;
    const denied = await offeringAccessError(req.user, offeringId);
    if (denied) return res.status(denied.status).json({ error: denied.error });

    const day = new Date(`${date}T00:00:00.000Z`);
    if (Number.isNaN(day.getTime())) return res.status(400).json({ error: 'That date is not valid.' });
    if (day.getTime() > Date.now()) return res.status(400).json({ error: 'A register cannot be dated in the future.' });

    const roster = await prisma.registration.findMany({
      where: { offeringId, deletedAt: null }, select: { id: true },
    });
    const rosterIds = new Set(roster.map((r) => r.id));
    const markedIds = new Set(marks.map((m) => m.registrationId));
    if (!roster.length) return res.status(400).json({ error: 'No students are registered on this offering yet.' });
    if (markedIds.size !== marks.length) return res.status(400).json({ error: 'A student appears twice in this register.' });
    if ([...markedIds].some((id) => !rosterIds.has(id))) {
      return res.status(400).json({ error: 'The register includes someone who is not registered on this offering.' });
    }
    if (markedIds.size !== rosterIds.size) {
      return res.status(400).json({ error: 'The register must mark every registered student. Reload the list and try again.' });
    }

    const nextDay = new Date(day.getTime() + 24 * 60 * 60 * 1000);
    const sessionLabel = topic || (weekNumber ? `Week ${weekNumber}` : undefined);
    const clash = await prisma.attendanceSession.findFirst({
      where: {
        offeringId, deletedAt: null,
        OR: [
          { date: { gte: day, lt: nextDay } },
          ...(weekNumber ? [{ topic: `Week ${weekNumber}` }] : []),
        ],
      },
    });
    if (clash) {
      return res.status(409).json({ error: 'A register for this date or week has already been taken for this course.' });
    }

    const session = await prisma.$transaction(async (tx) => {
      const created = await tx.attendanceSession.create({
        data: { offeringId, date: day, topic: sessionLabel, createdBy: req.user.id },
      });
      await tx.attendanceRecord.createMany({
        data: marks.map((m) => ({
          sessionId: created.id, registrationId: m.registrationId, status: m.status, markedBy: req.user.id,
        })),
      });
      await writeAudit(tx, {
        actorId: req.user.id, entityType: 'AttendanceSession', entityId: created.id,
        action: 'CREATE', after: { ...created, marked: marks.length }, ip: req.ip,
      });
      return created;
    });

    res.status(201).json({ id: session.id, marked: marks.length });
  } catch (err) { next(err); }
});

router.post('/sessions', requireRole('ADMIN', 'LECTURER'), async (req, res, next) => {
  try {
    const parsed = sessionSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Check the session details.', details: parsed.error.flatten() });

    const denied = await offeringAccessError(req.user, parsed.data.offeringId);
    if (denied) return res.status(denied.status).json({ error: denied.error });

    const session = await prisma.$transaction(async (tx) => {
      const created = await tx.attendanceSession.create({
        data: {
          offeringId: parsed.data.offeringId,
          date: new Date(parsed.data.date),
          topic: parsed.data.topic || (parsed.data.weekNumber ? `Week ${parsed.data.weekNumber}` : undefined),
          createdBy: req.user.id,
        },
      });
      await writeAudit(tx, {
        actorId: req.user.id, entityType: 'AttendanceSession', entityId: created.id,
        action: 'CREATE', after: created, ip: req.ip,
      });
      return created;
    });

    res.status(201).json(session);
  } catch (err) { next(err); }
});

const markSchema = z.object({
  marks: z.array(z.object({
    registrationId: z.string().uuid(),
    status: z.enum(['PRESENT', 'ABSENT', 'LATE', 'EXCUSED']),
    // Set on the device when marked offline; sync is idempotent on it so a
    // retried upload after a dropped connection cannot create a duplicate.
    clientId: z.string().optional(),
  })).min(1).max(200),
});

/** Mark a full class register in one request — the highest-frequency screen
 *  in the system, and exactly the kind of bulk write the offline-sync layer
 *  (Section 6 of the proposal) is built to queue when there is no signal. */
router.post('/sessions/:sessionId/mark', requireRole('ADMIN', 'LECTURER'), async (req, res, next) => {
  try {
    const parsed = markSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Check the marks.', details: parsed.error.flatten() });

    const session = await prisma.attendanceSession.findFirst({
      where: { id: req.params.sessionId, deletedAt: null },
      select: { offeringId: true },
    });
    if (!session) return res.status(404).json({ error: 'That attendance session was not found.' });
    const denied = await offeringAccessError(req.user, session.offeringId);
    if (denied) return res.status(denied.status).json({ error: denied.error });

    const written = await prisma.$transaction(async (tx) => {
      const rows = [];
      for (const m of parsed.data.marks) {
        const record = await tx.attendanceRecord.upsert({
          where: { sessionId_registrationId: { sessionId: req.params.sessionId, registrationId: m.registrationId } },
          create: { sessionId: req.params.sessionId, registrationId: m.registrationId, status: m.status, markedBy: req.user.id, clientId: m.clientId },
          update: { status: m.status },
        });
        rows.push(record);
      }
      await writeAudit(tx, {
        actorId: req.user.id, entityType: 'AttendanceSession', entityId: req.params.sessionId,
        action: 'UPDATE', after: { marked: rows.length }, ip: req.ip,
      });
      return rows;
    });

    res.json({ marked: written.length });
  } catch (err) {
    if (err.code === 'P2002') return res.status(409).json({ error: 'One of those marks was already recorded (duplicate sync).' });
    next(err);
  }
});

/** One student's attendance percentage for one offering — Late counts as
 *  attended, confirmed from the real workbook guide. */
router.get('/offerings/:offeringId/students/:registrationId', requireRole('ADMIN', 'LECTURER'), async (req, res, next) => {
  try {
    const denied = await offeringAccessError(req.user, req.params.offeringId);
    if (denied) return res.status(denied.status).json({ error: denied.error });
    const records = await prisma.attendanceRecord.findMany({
      where: {
        registrationId: req.params.registrationId,
        session: { offeringId: req.params.offeringId },
      },
      include: { session: { select: { date: true } } },
      orderBy: { session: { date: 'asc' } },
    });
    const result = computeAttendancePercentage(records.map((r) => r.status));
    res.json({ ...result, records });
  } catch (err) { next(err); }
});

module.exports = router;