const express = require('express');
const { z } = require('zod');
const prisma = require('../lib/prisma');
const { requireAuth, requireRole } = require('../middleware/auth');
const { writeAudit } = require('../lib/audit');

const router = express.Router();
router.use(requireAuth);

const schema = z.object({
  code: z.string().min(2).max(20),
  name: z.string().min(2),
  durationMonths: z.number().int().min(1).max(120).optional(),
  fieldOfEducation: z.string().max(120).nullable().optional(),
  // Full course fee in GMD. Stored as a FeeStructure row, not on the programme itself.
  fee: z.number().positive().max(10000000).optional(),
});

/** Add a new fee row (kept history) when the amount differs from the latest one. */
async function saveFee(tx, programmeId, amount) {
  if (amount === undefined) return;
  const latest = await tx.feeStructure.findFirst({ where: { programmeId }, orderBy: { effectiveFrom: 'desc' } });
  if (latest && Number(latest.amount) === amount) return;
  await tx.feeStructure.create({ data: { programmeId, amount, currency: 'GMD', effectiveFrom: new Date() } });
}

function withFee(p) {
  const { feeStructures, ...rest } = p;
  const f = feeStructures && feeStructures[0];
  return { ...rest, fee: f ? Number(f.amount) : null, currency: f ? f.currency : 'GMD' };
}

router.get('/', async (req, res, next) => {
  try {
    const programmes = await prisma.programme.findMany({
      where: { deletedAt: null },
      orderBy: { code: 'asc' },
      include: { feeStructures: { orderBy: { effectiveFrom: 'desc' }, take: 1 } },
    });
    res.json(programmes.map(withFee));
  } catch (err) { next(err); }
});

router.get('/:id', async (req, res, next) => {
  try {
    const p = await prisma.programme.findFirst({ where: { id: req.params.id, deletedAt: null } });
    if (!p) return res.status(404).json({ error: 'That programme was not found.' });
    res.json(p);
  } catch (err) { next(err); }
});

router.post('/', requireRole('ADMIN'), async (req, res, next) => {
  try {
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Check the form.', details: parsed.error.flatten() });

    const { fee, ...data } = parsed.data;
    const programme = await prisma.$transaction(async (tx) => {
      const created = await tx.programme.create({ data });
      await saveFee(tx, created.id, fee);
      await writeAudit(tx, {
        actorId: req.user.id, entityType: 'Programme', entityId: created.id,
        action: 'CREATE', after: created, ip: req.ip,
      });
      return created;
    });
    res.status(201).json(programme);
  } catch (err) {
    if (err.code === 'P2002') return res.status(409).json({ error: 'That programme code is already in use.' });
    next(err);
  }
});

// The code is the programme's identity (matric numbers, class names such as
// CTE Group 1), so it is fixed once created; name, duration and field can change.
const updateSchema = schema.omit({ code: true }).partial();

router.patch('/:id', requireRole('ADMIN'), async (req, res, next) => {
  try {
    const parsed = updateSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Check the form.', details: parsed.error.flatten() });
    const before = await prisma.programme.findFirst({ where: { id: req.params.id, deletedAt: null } });
    if (!before) return res.status(404).json({ error: 'That programme was not found.' });

    const { fee, ...data } = parsed.data;
    const programme = await prisma.$transaction(async (tx) => {
      const updated = await tx.programme.update({ where: { id: before.id }, data });
      await saveFee(tx, updated.id, fee);
      await writeAudit(tx, {
        actorId: req.user.id, entityType: 'Programme', entityId: updated.id,
        action: 'UPDATE', before, after: updated, ip: req.ip,
      });
      return updated;
    });
    res.json(programme);
  } catch (err) { next(err); }
});

router.delete('/:id', requireRole('ADMIN'), async (req, res, next) => {
  try {
    const before = await prisma.programme.findFirst({ where: { id: req.params.id, deletedAt: null } });
    if (!before) return res.status(404).json({ error: 'That programme was not found.' });

    const [courses, students, cohorts] = await Promise.all([
      prisma.course.count({ where: { programmeId: before.id, deletedAt: null } }),
      prisma.student.count({ where: { programmeId: before.id, deletedAt: null } }),
      prisma.cohort.count({ where: { programmeId: before.id, deletedAt: null } }),
    ]);
    if (courses + students + cohorts > 0) {
      return res.status(409).json({
        error: `${before.code} still has ${courses} module${courses === 1 ? '' : 's'}, ${cohorts} class${cohorts === 1 ? '' : 'es'} and ${students} student${students === 1 ? '' : 's'}, so it cannot be deleted.`,
      });
    }
    await prisma.$transaction(async (tx) => {
      const updated = await tx.programme.update({ where: { id: before.id }, data: { deletedAt: new Date() } });
      await writeAudit(tx, {
        actorId: req.user.id, entityType: 'Programme', entityId: updated.id,
        action: 'DELETE', before, after: updated, ip: req.ip,
      });
    });
    res.json({ ok: true });
  } catch (err) { next(err); }
});

module.exports = router;
