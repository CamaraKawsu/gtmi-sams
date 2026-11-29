const { fullName } = require('../lib/names');
const express = require('express');
const { z } = require('zod');
const prisma = require('../lib/prisma');
const { requireAuth, requireRole } = require('../middleware/auth');
const { writeAudit } = require('../lib/audit');
const { isExternallyAssessed } = require('../lib/catalog');
const { parseGroup } = require('../lib/cohorts');

/**
 * Certificates from an outside awarding body (Cisco Networking Academy).
 * Marks and exams stay in Cisco's system. Cisco sends each certificate to GTMI,
 * which prints it and hands it to the student. Three steps are tracked:
 *   AWAITING -> RECEIVED (arrived from Cisco) -> HANDED_OVER (collected)
 */
const router = express.Router();
router.use(requireAuth, requireRole('ADMIN'));

const shape = (c) => ({
  id: c.id,
  status: c.status,
  reference: c.reference,
  receivedAt: c.receivedAt,
  handedOverAt: c.handedOverAt,
  collectedBy: c.collectedBy,
  notes: c.notes,
  student: c.student ? { id: c.student.id, name: fullName(c.student), matricNumber: c.student.matricNumber } : null,
  programme: c.programme ? { code: c.programme.code, name: c.programme.name } : null,
  cohort: c.cohort ? { id: c.cohort.id, code: c.cohort.code, group: parseGroup(c.cohort.code)?.group ?? null, year: parseGroup(c.cohort.code)?.year ?? null } : null,
});
const include = {
  student: { select: { id: true, firstName: true, lastName: true, matricNumber: true } },
  programme: { select: { code: true, name: true } },
  cohort: { select: { id: true, code: true } },
};

/** GET /api/certificates?cohortId=&status= */
router.get('/', async (req, res, next) => {
  try {
    const { cohortId, status } = req.query;
    const rows = await prisma.certificate.findMany({
      where: { ...(cohortId && { cohortId }), ...(status && { status }) },
      include,
      orderBy: [{ createdAt: 'desc' }],
    });
    res.json(rows.map(shape));
  } catch (err) { next(err); }
});

/**
 * POST /api/certificates/generate { cohortId } — start tracking a Cisco class:
 * one AWAITING certificate per student who does not have one yet.
 */
router.post('/generate', async (req, res, next) => {
  try {
    const parsed = z.object({ cohortId: z.string().uuid() }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Choose a class.' });
    const cohort = await prisma.cohort.findFirst({
      where: { id: parsed.data.cohortId, deletedAt: null },
      include: { programme: { select: { id: true, code: true } } },
    });
    if (!cohort) return res.status(404).json({ error: 'That class was not found.' });
    if (!isExternallyAssessed(cohort.programme.code)) {
      return res.status(409).json({ error: 'Certificates are tracked here only for Cisco Networking Academy classes.' });
    }
    const students = await prisma.student.findMany({
      where: { cohortId: cohort.id, deletedAt: null }, select: { id: true },
    });
    let created = 0;
    await prisma.$transaction(async (tx) => {
      for (const st of students) {
        const have = await tx.certificate.findFirst({ where: { studentId: st.id, programmeId: cohort.programme.id } });
        if (have) continue;
        const row = await tx.certificate.create({
          data: { studentId: st.id, programmeId: cohort.programme.id, cohortId: cohort.id },
        });
        await writeAudit(tx, { actorId: req.user.id, entityType: 'Certificate', entityId: row.id, action: 'CREATE', after: row, ip: req.ip });
        created += 1;
      }
    });
    res.json({ created, alreadyTracked: students.length - created });
  } catch (err) { next(err); }
});

const dateField = z.string().optional().refine((v) => v === undefined || !Number.isNaN(new Date(v).getTime()), 'The date is not valid.');

/** PATCH /api/certificates/:id/received — the certificate has arrived from Cisco. */
router.patch('/:id/received', async (req, res, next) => {
  try {
    const parsed = z.object({ receivedAt: dateField, reference: z.string().trim().max(100).optional() }).safeParse(req.body || {});
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });
    const before = await prisma.certificate.findUnique({ where: { id: req.params.id } });
    if (!before) return res.status(404).json({ error: 'That certificate was not found.' });
    if (before.status !== 'AWAITING') return res.status(409).json({ error: 'This certificate is already marked as received.' });
    const row = await prisma.$transaction(async (tx) => {
      const r = await tx.certificate.update({
        where: { id: before.id },
        data: { status: 'RECEIVED', receivedAt: parsed.data.receivedAt ? new Date(parsed.data.receivedAt) : new Date(), ...(parsed.data.reference && { reference: parsed.data.reference }) },
      });
      await writeAudit(tx, { actorId: req.user.id, entityType: 'Certificate', entityId: r.id, action: 'RECEIVED', before, after: r, ip: req.ip });
      return r;
    });
    res.json(row);
  } catch (err) { next(err); }
});

/** PATCH /api/certificates/:id/handed-over — printed and given to the student (or a named representative). */
router.patch('/:id/handed-over', async (req, res, next) => {
  try {
    const parsed = z.object({
      collectedBy: z.string().trim().min(2, 'Write who collected the certificate.').max(120),
      handedOverAt: dateField,
      notes: z.string().trim().max(190).optional(),
    }).safeParse(req.body || {});
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });
    const before = await prisma.certificate.findUnique({ where: { id: req.params.id } });
    if (!before) return res.status(404).json({ error: 'That certificate was not found.' });
    if (before.status === 'AWAITING') return res.status(409).json({ error: 'Mark the certificate as received before handing it over.' });
    if (before.status === 'HANDED_OVER') return res.status(409).json({ error: 'This certificate has already been handed over.' });
    const row = await prisma.$transaction(async (tx) => {
      const r = await tx.certificate.update({
        where: { id: before.id },
        data: {
          status: 'HANDED_OVER', collectedBy: parsed.data.collectedBy,
          handedOverAt: parsed.data.handedOverAt ? new Date(parsed.data.handedOverAt) : new Date(),
          ...(parsed.data.notes && { notes: parsed.data.notes }),
        },
      });
      await writeAudit(tx, { actorId: req.user.id, entityType: 'Certificate', entityId: r.id, action: 'HANDED_OVER', before, after: r, ip: req.ip });
      return r;
    });
    res.json(row);
  } catch (err) { next(err); }
});

module.exports = router;
