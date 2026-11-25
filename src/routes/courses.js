const express = require('express');
const { z } = require('zod');
const prisma = require('../lib/prisma');
const { requireAuth, requireRole } = require('../middleware/auth');
const { writeAudit } = require('../lib/audit');

const router = express.Router();
router.use(requireAuth);

const schema = z.object({
  code: z.string().min(2).max(20),
  title: z.string().min(2),
  level: z.number().int().min(1).max(10),
  programmeId: z.string().uuid(),
  // GTMI has no credit-hour weighting (see grading.js) — kept only for a
  // possible future partner programme that does use one. Defaults to 1.
  creditHours: z.number().int().min(1).max(20).default(1),
});

router.get('/', async (req, res, next) => {
  try {
    const { programmeId } = req.query;
    const courses = await prisma.course.findMany({
      where: { deletedAt: null, ...(programmeId && { programmeId }) },
      orderBy: { code: 'asc' },
      include: { programme: { select: { code: true, name: true } } },
    });
    res.json(courses);
  } catch (err) { next(err); }
});

router.get('/:id', async (req, res, next) => {
  try {
    const course = await prisma.course.findFirst({
      where: { id: req.params.id, deletedAt: null },
      include: { programme: true },
    });
    if (!course) return res.status(404).json({ error: 'That course was not found.' });
    res.json(course);
  } catch (err) { next(err); }
});

router.post('/', requireRole('ADMIN'), async (req, res, next) => {
  try {
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Check the form.', details: parsed.error.flatten() });

    const course = await prisma.$transaction(async (tx) => {
      const created = await tx.course.create({ data: parsed.data });
      await writeAudit(tx, {
        actorId: req.user.id, entityType: 'Course', entityId: created.id,
        action: 'CREATE', after: created, ip: req.ip,
      });
      return created;
    });
    res.status(201).json(course);
  } catch (err) {
    if (err.code === 'P2002') return res.status(409).json({ error: 'That course code is already in use.' });
    next(err);
  }
});

router.patch('/:id', requireRole('ADMIN'), async (req, res, next) => {
  try {
    const parsed = schema.partial().safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Check the form.', details: parsed.error.flatten() });

    const before = await prisma.course.findFirst({ where: { id: req.params.id, deletedAt: null } });
    if (!before) return res.status(404).json({ error: 'That course was not found.' });

    const course = await prisma.$transaction(async (tx) => {
      const updated = await tx.course.update({ where: { id: req.params.id }, data: parsed.data });
      await writeAudit(tx, {
        actorId: req.user.id, entityType: 'Course', entityId: updated.id,
        action: 'UPDATE', before, after: updated, ip: req.ip,
      });
      return updated;
    });
    res.json(course);
  } catch (err) { next(err); }
});

router.delete('/:id', requireRole('ADMIN'), async (req, res, next) => {
  try {
    const before = await prisma.course.findFirst({ where: { id: req.params.id, deletedAt: null } });
    if (!before) return res.status(404).json({ error: 'That course was not found.' });

    const offered = await prisma.courseOffering.count({ where: { courseId: before.id, deletedAt: null } });
    if (offered > 0) {
      return res.status(409).json({
        error: `This course has ${offered} offering${offered === 1 ? '' : 's'}. Delete ${offered === 1 ? 'it' : 'them'} first (only possible while nobody is registered).`,
      });
    }

    await prisma.$transaction(async (tx) => {
      const updated = await tx.course.update({ where: { id: req.params.id }, data: { deletedAt: new Date() } });
      await writeAudit(tx, {
        actorId: req.user.id, entityType: 'Course', entityId: updated.id,
        action: 'DELETE', before, after: updated, ip: req.ip,
      });
    });
    res.json({ ok: true });
  } catch (err) { next(err); }
});

module.exports = router;
