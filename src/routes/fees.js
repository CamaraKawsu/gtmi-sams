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
const { buildResultsByStudent, buildTranscriptData, remedialSummary } = require('../lib/transcript');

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
      prisma.feeStructure.findFirst({ where: { id: parsed.data.feeStructureId }, select: { programmeId: true } }),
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
      where: { programmeId },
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

/**
 * GET /api/fees/remedial?programmeId=... : students with a published fail that leads to a resit or repeat,
 * what each owes (Rules and Regulations sections 12 and 13) and whether it has been paid.
 */
router.get('/remedial', requireRole('ADMIN'), async (req, res, next) => {
  try {
    const { programmeId } = req.query;
    if (!programmeId) return res.status(400).json({ error: 'A programme must be specified.' });
    const programme = await prisma.programme.findFirst({ where: { id: String(programmeId) }, select: { code: true } });
    if (!programme) return res.status(404).json({ error: 'That programme was not found.' });

    const results = (await buildResultsByStudent({ programmeCode: programme.code })).filter((r) => r.modules.some((m) => m.remedial));
    const paid = results.length
      ? await prisma.remedialFee.findMany({ where: { studentId: { in: results.map((r) => r.id) }, deletedAt: null } })
      : [];
    const rows = results.map((r) => {
      const mine = paid.filter((p) => p.studentId === r.id);
      const summary = remedialSummary(r.modules, mine);
      return {
        studentId: r.id, matricNumber: r.matricNumber, name: r.student,
        ...summary,
        items: summary.items.map((i) => {
          const hit = mine.find((p) => p.kind === i.kind && (i.kind === 'REPEAT_COURSE' || p.registrationId === i.registrationId));
          return { ...i, receiptNo: hit ? hit.receiptNo : null, paidAt: hit ? hit.paidAt : null };
        }),
      };
    });
    res.json({ programme: programme.code, students: rows });
  } catch (err) { next(err); }
});

const remedialPaymentSchema = z.object({
  studentId: z.string().uuid(),
  kind: z.enum(['RESIT', 'REPEAT_MODULE', 'REPEAT_COURSE']),
  registrationId: z.string().uuid().nullable().optional(),
  amount: z.number().positive(),
  branch: z.string().min(1).max(100),
  paidAt: z.string().datetime(),
  receiptNo: z.string().max(60).optional(),
  bankRec: z.string().max(80).optional(),
});

/** Record a resit or repeat fee paid at the bank. It must match a published fail, be the exact fee, and not be paid twice. */
router.post('/remedial-payments', requireRole('ADMIN'), async (req, res, next) => {
  try {
    const parsed = remedialPaymentSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Check the payment details.', details: parsed.error.flatten() });
    const d = parsed.data;
    if (d.kind !== 'REPEAT_COURSE' && !d.registrationId) return res.status(400).json({ error: 'Choose the module this fee is for.' });

    const data = await buildTranscriptData(d.studentId);
    if (!data) return res.status(404).json({ error: 'That student was not found.' });
    const existing = await prisma.remedialFee.findMany({ where: { studentId: d.studentId, deletedAt: null }, select: { kind: true, registrationId: true } });
    const summary = remedialSummary(data.modules, existing);
    const item = summary && summary.items.find((i) => i.kind === d.kind && (d.kind === 'REPEAT_COURSE' || i.registrationId === d.registrationId));
    if (!item) return res.status(400).json({ error: 'That student has no published result that needs this resit or repeat fee.' });
    if (item.paid) return res.status(409).json({ error: 'This fee has already been recorded as paid.' });
    if (Math.round(d.amount * 100) !== Math.round(item.fee * 100)) {
      return res.status(400).json({ error: `The fee is D ${item.fee.toLocaleString('en-GB')}. It must be paid in full.` });
    }

    const created = await prisma.$transaction(async (tx) => {
      const row = await tx.remedialFee.create({
        data: {
          studentId: d.studentId, kind: d.kind, registrationId: d.kind === 'REPEAT_COURSE' ? null : d.registrationId,
          amount: d.amount, branch: d.branch, paidAt: new Date(d.paidAt), receiptNo: d.receiptNo || null, bankRec: d.bankRec || null, recordedBy: req.user.id,
        },
      });
      await writeAudit(tx, { actorId: req.user.id, entityType: 'RemedialFee', entityId: row.id, action: 'CREATE', after: { kind: d.kind, amount: d.amount, studentId: d.studentId }, ip: req.ip });
      return row;
    });
    res.status(201).json(created);
  } catch (err) { next(err); }
});

module.exports = router;
