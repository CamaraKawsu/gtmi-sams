/**
 * BONUS — NOT REQUIRED FOR SUBMISSION.
 * See src/lib/fee.js for why this exists and why it stays out of the
 * marked deliverable. Left wired into the server so it still works if you
 * choose to demo it, but it should not be built on further before every
 * Core item in Section 5 of the proposal is done.
 */
const express = require('express');
const { z } = require('zod');
const prisma = require('../lib/prisma');
const { requireAuth, requireRole } = require('../middleware/auth');
const { writeAudit } = require('../lib/audit');
const { computeFeeRow, computeDashboardSummary } = require('../lib/fee');
const { fullName } = require('../lib/names');

const router = express.Router();
router.use(requireAuth);

const paymentSchema = z.object({
  studentId: z.string().uuid(),
  feeStructureId: z.string().uuid(),
  amount: z.number().positive(),
  receiptNo: z.string().optional(),
  branch: z.string().optional(),
  paidAt: z.string().datetime(),
  bankRec: z.string().optional(),
});

/** Record one payment. GTMI's sheet hardcodes two payment slots per
 *  student — here a student can have any number, and the total is always
 *  computed from the full list rather than trusted from a stored column. */
router.post('/payments', requireRole('ADMIN'), async (req, res, next) => {
  try {
    const parsed = paymentSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Check the payment details.', details: parsed.error.flatten() });

    const [stu, fs] = await Promise.all([
      prisma.student.findFirst({ where: { id: parsed.data.studentId, deletedAt: null }, select: { programmeId: true } }),
      prisma.feeStructure.findFirst({ where: { id: parsed.data.feeStructureId, deletedAt: null }, select: { programmeId: true } }),
    ]);
    if (!stu) return res.status(404).json({ error: 'That student was not found.' });
    if (!fs || fs.programmeId !== stu.programmeId) return res.status(400).json({ error: 'That fee does not belong to the student\'s programme.' });

    const payment = await prisma.$transaction(async (tx) => {
      const created = await tx.payment.create({
        data: { ...parsed.data, paidAt: new Date(parsed.data.paidAt), recordedBy: req.user.id },
      });
      await writeAudit(tx, {
        actorId: req.user.id, entityType: 'Payment', entityId: created.id,
        action: 'CREATE', after: created, ip: req.ip,
      });
      return created;
    });

    res.status(201).json(payment);
  } catch (err) { next(err); }
});

/** One student's fee position — payments, balance, status. Mirrors one row
 *  of the real Fee Sheet, computed fresh rather than read from a column. */
router.get('/students/:studentId', requireRole('ADMIN'), async (req, res, next) => {
  try {
    const student = await prisma.student.findFirst({
      where: { id: req.params.studentId, deletedAt: null },
      include: {
        payments: { where: { deletedAt: null } },
        scholarships: { where: { deletedAt: null, status: 'ACTIVE' } },
        programme: { include: { feeStructures: { orderBy: { effectiveFrom: 'desc' }, take: 1 } } },
      },
    });
    if (!student) return res.status(404).json({ error: 'That student was not found.' });

    const feeStructure = student.programme.feeStructures[0];
    if (!feeStructure) return res.status(409).json({ error: 'No fee has been set for this programme yet.' });

    const row = computeFeeRow(student.payments, feeStructure.amount, student.scholarships.length > 0);
    res.json({
      studentId: student.id,
      matricNumber: student.matricNumber,
      feeAmount: Number(feeStructure.amount),
      payments: student.payments,
      ...row,
    });
  } catch (err) { next(err); }
});

/** The Payment Dashboard, reproduced: KPIs plus a per-student table, all
 *  computed live from payments rather than cached. Read-only by design —
 *  matches the real sheet's own "READ-ONLY" instruction to Finance staff. */
router.get('/dashboard', requireRole('ADMIN'), async (req, res, next) => {
  try {
    const { programmeId } = req.query;
    if (!programmeId) return res.status(400).json({ error: 'A programme must be specified.' });

    const students = await prisma.student.findMany({
      where: { programmeId, deletedAt: null },
      include: {
        payments: { where: { deletedAt: null } },
        scholarships: { where: { deletedAt: null, status: 'ACTIVE' } },
        cohort: { select: { code: true } },
      },
      orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
    });
    const feeStructure = await prisma.feeStructure.findFirst({
      where: { programmeId, deletedAt: null },
      orderBy: { effectiveFrom: 'desc' },
    });
    if (!feeStructure) return res.status(409).json({ error: 'No fee has been set for this programme yet.' });

    const rows = students.map((s) => ({
      studentId: s.id,
      matricNumber: s.matricNumber,
      name: fullName(s), cohort: s.cohort ? s.cohort.code : null,
      ...computeFeeRow(s.payments, feeStructure.amount, s.scholarships.length > 0),
    }));

    res.json({
      feeAmount: Number(feeStructure.amount),
      feeStructureId: feeStructure.id,
      summary: computeDashboardSummary(rows, feeStructure.amount),
      students: rows,
    });
  } catch (err) { next(err); }
});

module.exports = router;
