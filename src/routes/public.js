const { fullName } = require('../lib/names');
const express = require('express');
const { z } = require('zod');
const { dateOfBirthSchema } = require('../lib/validators');
const prisma = require('../lib/prisma');
const { CATALOG } = require('../lib/catalog');
const { parseGroup, WRAP_UP_DAYS } = require('../lib/cohorts');
const { orientationRequired, uniformRequired, PUBLIC_RULES, MIN_PAYMENT_PERCENT, BANK_ACCOUNTS, APPLICATION_FEE, CONTACT } = require('../lib/policies');
const { minimumRequired, latestFee } = require('../lib/payments');
const { buildTracking, referenceOf } = require('../lib/tracking');
const rateLimit = require('express-rate-limit');

// Public look-ups are rate limited so reference codes can't be guessed.
const lookupLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 30, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many look-ups. Please wait a few minutes and try again.' } });

const router = express.Router();

/** GET /api/public/programmes — no login required. Powers the public
 *  course catalog page: every active programme, its fee, its modules, and
 *  the modules of each (instructors are assigned per class, so not listed). */
router.get('/programmes', async (req, res, next) => {
  try {
    const programmes = await prisma.programme.findMany({
      where: { deletedAt: null },
      orderBy: { code: 'asc' },
      include: {
        courses: {
          where: { deletedAt: null },
          orderBy: { code: 'asc' },
        },
        cohorts: {
          where: { status: 'FORMING', deletedAt: null },
          orderBy: { createdAt: 'asc' },
          take: 1,
          include: { _count: { select: { students: { where: { deletedAt: null } } } } },
        },
        feeStructures: { orderBy: { effectiveFrom: 'desc' }, take: 1, select: { amount: true, currency: true } },
      },
    });

    const shaped = programmes.map((p) => {
      const meta = CATALOG[p.code] || {};
      const open = p.cohorts[0];
      const g = open ? parseGroup(open.code) : null;
      return {
        code: p.code,
        name: p.name,
        track: meta.track || 'ICT',
        level: meta.level || null,
        levelLabel: meta.levelLabel || null,
        tagline: meta.tagline || null,
        outcomes: meta.outcomes || [],
        curriculum: meta.curriculum || null,
        field: p.fieldOfEducation || null,
        durationMonths: p.durationMonths || null,
        wrapUpDays: p.durationMonths ? WRAP_UP_DAYS : null,
        orientationRequired: orientationRequired(p.code),
        uniform: uniformRequired(p.code),
        minimumPayment: p.feeStructures[0] ? { amount: minimumRequired(p.feeStructures[0].amount), percent: MIN_PAYMENT_PERCENT, currency: p.feeStructures[0].currency } : null,
        entryRequirements: p.entryRequirements || null,
        fee: p.feeStructures[0] ? { amount: Number(p.feeStructures[0].amount), currency: p.feeStructures[0].currency } : null,
        // Rolling enrolment: a class starts once enough students are admitted.
        nextClass: open ? { group: g ? g.group : null, year: g ? g.year : null, admitted: open._count.students, needed: open.minStudents } : null,
        // Instructors are assigned when a class is about to start, so none is shown per module.
        modules: p.courses.map((c) => ({ title: c.title })),
      };
    }).sort((a, b) => (a.track === b.track ? (a.level || 9) - (b.level || 9) : a.track === 'ICT' ? -1 : 1));

    res.json(shaped);
  } catch (err) { next(err); }
});

const applySchema = z.object({
  firstName: z.string().trim().min(1).max(80),
  middleName: z.string().trim().max(80).optional(),
  lastName: z.string().trim().min(1).max(80),
  occupation: z.string().trim().max(120).optional(),
  qualification: z.string().trim().max(200).optional(),
  sponsor: z.string().trim().max(200).optional(),
  nextOfKinName: z.string().trim().max(120).optional(),
  nextOfKinPhone: z.string().trim().max(40).optional(),
  email: z.string().email(),
  phone: z.string().optional(),
  dateOfBirth: dateOfBirthSchema,
  gender: z.string().optional(),
  address: z.string().optional(),
  isEmployed: z.boolean().optional(),
  // Payment the applicant says they made at the bank. GTMI verifies it against its bank record.
  paymentBank: z.string().trim().max(100).optional(),
  paymentRef: z.string().trim().max(100).optional(),
  paymentAmount: z.number().positive().optional(),
  paymentDate: z.string().optional().refine((v) => v === undefined || !Number.isNaN(new Date(v).getTime()), 'The payment date is not valid.'), // formally employed (Government, Parastatal or recognised formal institution)
  programmeCode: z.string().min(2), // the public form sends a code, not an internal id
});

/** GET /api/public/rules — the rules an applicant should know before paying and before orientation. */
router.get('/rules', (req, res) => res.json({ ...PUBLIC_RULES, bankAccounts: BANK_ACCOUNTS, applicationFee: APPLICATION_FEE, contact: CONTACT }));

/** POST /api/public/apply — no login required. Creates a PENDING
 *  application; no account exists until an admin approves it. */
router.post('/apply', async (req, res, next) => {
  try {
    const parsed = applySchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Check the form.', details: parsed.error.flatten() });
    }
    const { programmeCode, dateOfBirth, paymentDate, ...rest } = parsed.data;

    const programme = await prisma.programme.findFirst({ where: { code: programmeCode, deletedAt: null } });
    if (!programme) return res.status(404).json({ error: 'That programme was not found.' });

    const applicant = await prisma.applicant.create({
      data: {
        ...rest,
        dateOfBirth: dateOfBirth ? new Date(dateOfBirth) : null,
        paymentDate: paymentDate ? new Date(paymentDate) : null,
        programmeId: programme.id,
      },
    });

    res.status(201).json({
      message: `Application received for ${programme.name}.`,
      referenceId: applicant.id,
      reference: referenceOf(applicant.id),
    });
  } catch (err) { next(err); }
});

const RECEIPT_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
const MAX_RECEIPT_BYTES = 1_500_000;
const receiptLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 20, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many uploads. Please wait a few minutes and try again.' } });

/** POST /api/public/receipt — the applicant attaches the bank receipt (photo or PDF) after applying.
 *  The reference and the email used on the form prove it is their application. */
router.post('/receipt', receiptLimiter, async (req, res, next) => {
  try {
    const parsed = z.object({
      referenceId: z.string().uuid(),
      email: z.string().trim().email(),
      mimeType: z.enum(RECEIPT_TYPES),
      data: z.string().min(20),
    }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Attach a photo or PDF of the bank receipt.' });
    const { referenceId, email, mimeType, data } = parsed.data;

    const applicant = await prisma.applicant.findFirst({ where: { id: referenceId, status: 'PENDING' }, select: { id: true, email: true } });
    if (!applicant || applicant.email.toLowerCase() !== email.toLowerCase()) {
      return res.status(404).json({ error: 'We could not match that application.' });
    }
    const buf = Buffer.from(data, 'base64');
    if (buf.length === 0 || buf.length > MAX_RECEIPT_BYTES) {
      return res.status(413).json({ error: 'The file is too large. Please use a smaller photo (under 1.5 MB).' });
    }
    await prisma.paymentProof.upsert({
      where: { applicantId: applicant.id },
      create: { applicantId: applicant.id, mimeType, sizeBytes: buf.length, data: buf },
      update: { mimeType, sizeBytes: buf.length, data: buf, uploadedAt: new Date() },
    });
    res.status(201).json({ ok: true });
  } catch (err) { next(err); }
});

/** GET /api/public/stats — real totals for the "why GTMI" strip (only counts, no personal data). */
router.get('/stats', async (req, res, next) => {
  try {
    const [students, graduates, classesCompleted, programmes] = await Promise.all([
      prisma.student.count({ where: { deletedAt: null } }),
      prisma.graduationRecord.count(),
      prisma.cohort.count({ where: { status: 'COMPLETED', deletedAt: null } }),
      prisma.programme.count({ where: { deletedAt: null } }),
    ]);
    res.json({ students, graduates, classesCompleted, programmes });
  } catch (err) { next(err); }
});

/** POST /api/public/track { reference, email } — where an application stands and why. */
router.post('/track', lookupLimiter, async (req, res, next) => {
  try {
    const parsed = z.object({ reference: z.string().trim().min(6).max(36), email: z.string().trim().email() }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Enter the reference you were given and the email you applied with.' });
    const ref = parsed.data.reference.replace(/-/g, '').toLowerCase();
    const found = await prisma.applicant.findFirst({
      where: { email: parsed.data.email, id: { startsWith: ref.length >= 32 ? ref : ref.slice(0, 8) } },
      include: { programme: true, student: { include: { cohort: { include: { _count: { select: { students: { where: { deletedAt: null } } } } } } } } },
    });
    // Same answer for "no such reference" and "wrong email", so references cannot be probed.
    if (!found || referenceOf(found.id) !== ref.slice(0, 8).toUpperCase()) {
      return res.status(404).json({ error: 'We could not find an application with that reference and email. Check both and try again.' });
    }
    const fee = await latestFee(prisma, found.programmeId);
    res.json(buildTracking({
      applicant: found, programme: found.programme, student: found.student, cohort: found.student?.cohort || null,
      admitted: found.student?.cohort?._count?.students ?? 0,
      minimum: fee ? { amount: minimumRequired(fee.amount), currency: fee.currency } : null,
    }));
  } catch (err) { next(err); }
});

/** GET /api/public/verify/:code — is this transcript genuine? Name, programme and date only; never marks. */
router.get('/verify/:code', lookupLimiter, async (req, res, next) => {
  try {
    const code = String(req.params.code || '').trim().toLowerCase();
    if (!/^[0-9a-f]{12,32}$/.test(code)) return res.status(404).json({ valid: false, error: 'No GTMI transcript matches that code.' });
    const issue = await prisma.transcriptIssue.findFirst({
      where: { verifyHash: { startsWith: code } },
      include: { student: { include: { programme: { select: { name: true } } } } },
    });
    if (!issue) return res.status(404).json({ valid: false, error: 'No GTMI transcript matches that code.' });
    res.json({
      valid: !issue.isRevoked,
      revoked: issue.isRevoked,
      serial: issue.serial,
      student: fullName(issue.student),
      programme: issue.student.programme.name,
      issuedAt: issue.issuedAt,
    });
  } catch (err) { next(err); }
});

module.exports = router;
