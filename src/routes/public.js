const { fullName, properName } = require('../lib/names');
const { newAccessCode, codesMatch } = require('../lib/accessCode');
const express = require('express');
const { z } = require('zod');
const { dateOfBirthSchema } = require('../lib/validators');
const prisma = require('../lib/prisma');
const { CATALOG } = require('../lib/catalog');
const { parseGroup, WRAP_UP_DAYS } = require('../lib/cohorts');
const { orientationRequired, uniformRequired, PUBLIC_RULES, MIN_PAYMENT_PERCENT, BANK_ACCOUNTS, APPLICATION_FEE, entryFor, admissionFeeRequired, CONTACT } = require('../lib/policies');
const { minimumRequired, latestFee } = require('../lib/payments');
const { buildTracking, referenceOf } = require('../lib/tracking');
const rateLimit = require('express-rate-limit');

// Public look-ups are rate limited so reference codes can't be guessed.
const startLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 15, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many applications from this connection. Please wait a few minutes and try again.' } });
const codeLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 30, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many tries. Please wait a few minutes, then try again.' } });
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
        entryRequirements: (entryFor(p.code) && entryFor(p.code).text) || p.entryRequirements || null,
        entry: entryFor(p.code),
        admissionFee: admissionFeeRequired(p.code, undefined),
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

// Step 1: just enough to open an application. The fee slip (if a fee applies) is attached next.
const startSchema = z.object({
  firstName: z.string().trim().min(1).max(80).transform(properName),
  middleName: z.string().trim().max(80).transform(properName).optional(),
  lastName: z.string().trim().min(1).max(80).transform(properName),
  email: z.string().trim().email(),
  phone: z.string().trim().min(7, 'Enter a phone number we can reach you on.').max(40),
  whatsapp: z.string().trim().min(7, 'Enter a valid WhatsApp number.').max(40).optional(),
  priorInstitution: z.string().trim().min(3, 'Enter the full name of the institution.').max(150).optional(),
  priorStudy: z.enum(['GTMI', 'ELSEWHERE']).optional(),
  feeBank: z.string().trim().max(100).optional(),
  feeRef: z.string().trim().max(100).optional(),
  programmeCode: z.string().min(2),
});

// Step 2: the rest of the application, opened with the code GTMI issued.
const completeSchema = z.object({
  referenceId: z.string().uuid(),
  email: z.string().trim().email(),
  code: z.string().trim().min(6).max(40),
  occupation: z.string().trim().max(120).optional(),
  qualification: z.string().trim().max(600).optional(),
  sponsor: z.string().trim().max(600).optional(),
  // Emergency contact: required, as at any institution that is responsible for its students on site.
  nextOfKinName: z.string().trim().min(2, 'Enter the name of your next of kin or emergency contact.').max(120),
  nextOfKinRelationship: z.string().trim().min(2, 'Say how this person is related to you.').max(60),
  nextOfKinPhone: z.string().trim().min(7, 'Enter a phone number for your emergency contact.').max(40),
  employmentStatus: z.enum(['STUDENT', 'EMPLOYED_FORMAL', 'EMPLOYED_OTHER', 'SELF_EMPLOYED', 'UNEMPLOYED', 'OTHER']),
  healthNote: z.string().trim().max(300).optional(), // voluntary
  dateOfBirth: dateOfBirthSchema,
  gender: z.string().trim().max(20).optional(),
  address: z.string().trim().max(200).optional(),
  isEmployed: z.boolean().optional(), // formally employed (Government, Parastatal or recognised formal institution)
  // Tuition payment the applicant says they made at the bank. GTMI verifies it against its bank record.
  paymentBank: z.string().trim().max(100).optional(),
  paymentRef: z.string().trim().max(100).optional(),
  paymentAmount: z.number().positive().optional(),
  paymentDate: z.string().optional().refine((v) => v === undefined || !Number.isNaN(new Date(v).getTime()), 'The payment date is not valid.'),
});

/** GET /api/public/rules — the rules an applicant should know before paying and before orientation. */
router.get('/rules', (req, res) => res.json({ ...PUBLIC_RULES, bankAccounts: BANK_ACCOUNTS, applicationFee: APPLICATION_FEE, contact: CONTACT }));

/** POST /api/public/start — step 1, no login. Opens an application. Where an application fee applies the
 *  applicant attaches the bank slip and GTMI verifies it before issuing the code; otherwise the code is issued now. */
router.post('/start', startLimiter, async (req, res, next) => {
  try {
    const parsed = startSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Check the form.', details: parsed.error.flatten() });
    const { programmeCode, ...rest } = parsed.data;
    const programme = await prisma.programme.findFirst({ where: { code: programmeCode, deletedAt: null } });
    if (!programme) return res.status(404).json({ error: 'That programme was not found.' });
    const needsPrev = Boolean(entryFor(programme.code) && entryFor(programme.code).requires);
    if (needsPrev && !rest.priorStudy) return res.status(400).json({ error: `Say where you completed ${entryFor(programme.code).requires}.` });
    if (!needsPrev) delete rest.priorStudy;
    if (rest.priorStudy === 'ELSEWHERE' && !rest.priorInstitution) return res.status(400).json({ error: `Enter the name of the institution where you completed ${entryFor(programme.code).requires}.` });
    if (rest.priorStudy !== 'ELSEWHERE') delete rest.priorInstitution;

    // One open application per person and programme: starting again would mean paying the fee twice.
    const open = await prisma.applicant.findFirst({ where: { email: rest.email, programmeId: programme.id, status: 'PENDING' }, select: { id: true } });
    if (open) {
      return res.status(409).json({ error: `You already have an open application for ${programme.name} (reference ${referenceOf(open.id)}). Use "Track my application" with that reference, or "Continue my application" with your code. If you lost your code, contact the admissions office.` });
    }
    const feeRequired = admissionFeeRequired(programme.code, rest.priorStudy);
    const code = feeRequired ? null : newAccessCode();
    const applicant = await prisma.applicant.create({
      data: { ...rest, programmeId: programme.id, stage: feeRequired ? 'FEE_PENDING' : 'CODE_ISSUED', accessCode: code, feeVerifiedAt: feeRequired ? null : new Date() },
    });
    res.status(201).json({
      message: `Application opened for ${programme.name}.`,
      referenceId: applicant.id, reference: referenceOf(applicant.id),
      feeRequired, fee: feeRequired ? APPLICATION_FEE : 0, code,
    });
  } catch (err) { next(err); }
});

/** POST /api/public/continue — the applicant enters email + code; returns what step 2 needs. */
router.post('/continue', codeLimiter, async (req, res, next) => {
  try {
    const parsed = z.object({ email: z.string().trim().email(), code: z.string().trim().min(6).max(40) }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Enter your email address and your application code.' });
    const rows = await prisma.applicant.findMany({
      where: { email: parsed.data.email, status: 'PENDING', accessCode: { not: null } },
      include: { programme: { select: { code: true, name: true } } },
    });
    // The same person may have more than one open application: the code picks the right one.
    const a = rows.find((x) => codesMatch(x.accessCode, parsed.data.code) && x.email.toLowerCase() === parsed.data.email.toLowerCase());
    if (!a) {
      return res.status(404).json({ error: 'That email and code do not match. Check them, or contact admissions.' });
    }
    if (a.stage !== 'CODE_ISSUED') return res.status(409).json({ error: 'You have already completed this application. Use Track my application to follow it.' });
    res.json({
      referenceId: a.id, reference: referenceOf(a.id), firstName: a.firstName, middleName: a.middleName, lastName: a.lastName,
      programme: { code: a.programme.code, name: a.programme.name, uniform: uniformRequired(a.programme.code), entry: entryFor(a.programme.code) },
      priorStudy: a.priorStudy || null,
    });
  } catch (err) { next(err); }
});

/** POST /api/public/complete — step 2: the full application, with the code. */
router.post('/complete', codeLimiter, async (req, res, next) => {
  try {
    const parsed = completeSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Check the form.', details: parsed.error.flatten() });
    const { referenceId, email, code, dateOfBirth, paymentDate, ...rest } = parsed.data;
    const a = await prisma.applicant.findFirst({ where: { id: referenceId, status: 'PENDING' }, include: { programme: { select: { code: true, name: true } } } });
    if (!a || a.email.toLowerCase() !== email.toLowerCase() || !codesMatch(a.accessCode, code)) {
      return res.status(404).json({ error: 'That email and code do not match.' });
    }
    if (a.stage === 'FEE_PENDING') return res.status(409).json({ error: 'GTMI has not verified your application fee yet.' });
    if (a.stage !== 'CODE_ISSUED') return res.status(409).json({ error: 'This application was already submitted. Use Track my application to follow it.' });

    // The documents and the tuition slip must already be on file, so nothing incomplete reaches the office.
    const have = ((await prisma.applicantDocument.findMany({ where: { applicantId: a.id }, select: { kind: true } })) || []).map((d) => d.kind);
    const entry = entryFor(a.programme.code);
    const need = [['PHOTO', 'your passport-size photo']];
    if (entry && !entry.requires) need.push(['QUALIFICATION', 'your entry qualification']);
    if (entry && entry.requires && a.priorStudy === 'ELSEWHERE') need.push(['TRANSCRIPT', 'your transcript'], ['CERTIFICATE', 'your certificate']);
    const missing = need.filter(([k]) => !have.includes(k)).map(([, label]) => label);
    if (missing.length) return res.status(400).json({ error: `Upload ${missing.join(' and ')} first.` });
    const proof = await prisma.paymentProof.findUnique({ where: { applicantId: a.id }, select: { id: true } });
    if (!rest.paymentRef && !proof) return res.status(400).json({ error: 'Attach your tuition bank slip, or enter its reference.' });

    // Only one submission can win, even if the button is pressed twice.
    const done = await prisma.applicant.updateMany({
      where: { id: a.id, stage: 'CODE_ISSUED' },
      data: { ...rest, dateOfBirth: dateOfBirth ? new Date(dateOfBirth) : null, paymentDate: paymentDate ? new Date(paymentDate) : null, stage: 'SUBMITTED' },
    });
    if (done.count !== 1) return res.status(409).json({ error: 'This application was already submitted.' });
    const updated = a;
    res.json({ message: `Application submitted for ${a.programme.name}.`, referenceId: updated.id, reference: referenceOf(updated.id) });
  } catch (err) { next(err); }
});

/** The first bytes must really be the claimed file type (a photo or PDF), not something renamed. */
function looksLike(buf, mime) {
  const h = (n) => buf.subarray(0, n);
  if (mime === 'application/pdf') return h(5).toString('latin1') === '%PDF-';
  if (mime === 'image/jpeg') return h(3).equals(Buffer.from([0xff, 0xd8, 0xff]));
  if (mime === 'image/png') return h(4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47]));
  if (mime === 'image/webp') return h(4).toString('latin1') === 'RIFF' && buf.subarray(8, 12).toString('latin1') === 'WEBP';
  return false;
}
const RECEIPT_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
const MAX_RECEIPT_BYTES = 1_500_000;
const receiptLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 60, keyGenerator: (req) => `${req.ip}|${(req.body && req.body.referenceId) || ''}`, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many uploads. Please wait a few minutes and try again.' } });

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

    const applicant = await prisma.applicant.findFirst({ where: { id: referenceId, status: 'PENDING' }, select: { id: true, email: true, stage: true } });
    if (!applicant || applicant.email.toLowerCase() !== email.toLowerCase()) {
      return res.status(404).json({ error: 'We could not match that application.' });
    }
    if (applicant.stage !== 'CODE_ISSUED') return res.status(409).json({ error: 'The tuition slip can only be attached while you are completing Step 2.' });
    const buf = Buffer.from(data, 'base64');
    if (buf.length === 0 || buf.length > MAX_RECEIPT_BYTES) {
      return res.status(413).json({ error: 'The file is too large. Please use a smaller photo (under 1.5 MB).' });
    }
    if (!looksLike(buf, mimeType)) return res.status(400).json({ error: 'That file is not a valid photo or PDF.' });
    await prisma.paymentProof.upsert({
      where: { applicantId: applicant.id },
      create: { applicantId: applicant.id, mimeType, sizeBytes: buf.length, data: buf },
      update: { mimeType, sizeBytes: buf.length, data: buf, uploadedAt: new Date() },
    });
    res.status(201).json({ ok: true });
  } catch (err) { next(err); }
});

const DOC_KINDS = ['FEE_RECEIPT', 'QUALIFICATION', 'TRANSCRIPT', 'CERTIFICATE', 'ID', 'PHOTO'];
/** POST /api/public/document — the applicant uploads entry proof, ID or passport photo after applying. */
router.post('/document', receiptLimiter, async (req, res, next) => {
  try {
    const parsed = z.object({
      referenceId: z.string().uuid(),
      email: z.string().trim().email(),
      kind: z.enum(DOC_KINDS),
      mimeType: z.enum(RECEIPT_TYPES),
      data: z.string().min(20),
    }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Attach a photo or PDF.' });
    const { referenceId, email, kind, mimeType, data } = parsed.data;
    const applicant = await prisma.applicant.findFirst({ where: { id: referenceId, status: 'PENDING' }, select: { id: true, email: true, stage: true } });
    if (!applicant || applicant.email.toLowerCase() !== email.toLowerCase()) {
      return res.status(404).json({ error: 'We could not match that application.' });
    }
    // The fee slip belongs to Step 1; every other document belongs to Step 2. Nothing changes after submission.
    // Transcript and certificate (studied elsewhere) may also be attached in Step 1, with the fee slip.
    const allowed = kind === 'FEE_RECEIPT' ? ['FEE_PENDING'] : (kind === 'TRANSCRIPT' || kind === 'CERTIFICATE') ? ['FEE_PENDING', 'CODE_ISSUED'] : ['CODE_ISSUED'];
    if (!allowed.includes(applicant.stage)) return res.status(409).json({ error: 'This document cannot be attached at this stage of your application.' });
    const buf = Buffer.from(data, 'base64');
    if (buf.length === 0 || buf.length > MAX_RECEIPT_BYTES) {
      return res.status(413).json({ error: 'The file is too large. Please use a smaller photo (under 1.5 MB).' });
    }
    if (!looksLike(buf, mimeType)) return res.status(400).json({ error: 'That file is not a valid photo or PDF.' });
    await prisma.applicantDocument.upsert({
      where: { applicantId_kind: { applicantId: applicant.id, kind } },
      create: { applicantId: applicant.id, kind, mimeType, sizeBytes: buf.length, data: buf },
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
      where: { email: parsed.data.email, id: { startsWith: ref.slice(0, 8) } },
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
