const { fullName } = require('../lib/names');
const { findProgression } = require('../lib/progression');
const { interviewMessage, codeMessage, whatsappLink } = require('../lib/notices');
const { newAccessCode } = require('../lib/accessCode');
const mailer = require('../lib/mailer');
const express = require('express');
const { z } = require('zod');
const argon2 = require('argon2');
const prisma = require('../lib/prisma');
const { requireAuth, requireRole } = require('../middleware/auth');
const { findOrCreateOpenCohort, registerForCohortOfferings } = require('../lib/cohorts');
const { writeAudit } = require('../lib/audit');
const { generateTempPassword } = require('../lib/accounts');
const { recordEntryPayment, latestFee, minimumRequired } = require('../lib/payments');
const { uniformRequired, MIN_PAYMENT_PERCENT, entryFor, CONTACT, APPLICATION_FEE } = require('../lib/policies');

const router = express.Router();
router.use(requireAuth, requireRole('ADMIN'));

/** GET /api/admissions?status=PENDING — defaults to pending applications. */
router.get('/', async (req, res, next) => {
  try {
    const status = req.query.status || 'PENDING';
    const applicants = await prisma.applicant.findMany({
      where: { status },
      orderBy: { appliedAt: 'asc' },
      include: { programme: { select: { code: true, name: true } }, proof: { select: { id: true, mimeType: true } }, documents: { select: { kind: true } } },
    });
    // Show the amount needed to secure a place, so the approve dialog can say it.
    const fees = {};
    for (const a of applicants) {
      if (fees[a.programmeId] === undefined) {
        const f = await latestFee(prisma, a.programmeId);
        fees[a.programmeId] = f ? { amount: Number(f.amount), currency: f.currency, minimum: minimumRequired(f.amount), percent: MIN_PAYMENT_PERCENT } : null;
      }
    }
    const progressions = {};
    for (const a of applicants) {
      const e = entryFor(a.programme?.code);
      progressions[a.id] = e && e.requires && a.stage === 'SUBMITTED' && a.priorStudy !== 'ELSEWHERE' ? await findProgression(a, e.requires) : null;
    }
    res.json(applicants.map(({ proof, documents, ...a }) => ({ ...a, hasReceipt: Boolean(proof), documents: (documents || []).map((d) => d.kind), entry: entryFor(a.programme?.code), progression: progressions[a.id], fee: fees[a.programmeId], uniform: uniformRequired(a.programme?.code) })));
  } catch (err) { next(err); }
});

const publicUrl = () => `${(process.env.PUBLIC_URL || 'https://gtmi-sams.onrender.com').replace(/\/$/, '')}/apply.html#continue`;

/** POST /api/admissions/:id/fee/verify — the office has matched the application fee to the bank record.
 *  Issues the application code and sends it (email if set up; WhatsApp link for the officer). */
router.post('/:id/fee/verify', async (req, res, next) => {
  try {
    const parsed = z.object({ sendEmail: z.boolean().optional() }).safeParse(req.body || {});
    if (!parsed.success) return res.status(400).json({ error: 'Check the request.' });
    const a = await prisma.applicant.findFirst({
      where: { id: req.params.id, status: 'PENDING' },
      include: { programme: { select: { name: true } }, documents: { select: { kind: true } } },
    });
    if (!a) return res.status(404).json({ error: 'That application was not found or was already decided.' });
    if (a.stage !== 'FEE_PENDING') return res.status(409).json({ error: 'The application fee for this applicant is not waiting to be verified.' });
    if (!a.feeRef && !(a.documents || []).some((d) => d.kind === 'FEE_RECEIPT')) {
      return res.status(409).json({ error: 'No fee slip or bank reference was given. Ask the applicant to send it first.' });
    }
    const code = newAccessCode();
    await prisma.applicant.update({ where: { id: a.id }, data: { stage: 'CODE_ISSUED', accessCode: code, feeVerifiedAt: new Date() } });
    await writeAudit(null, { actorId: req.user.id, entityType: 'Applicant', entityId: a.id, action: 'FEE_VERIFIED', after: { fee: APPLICATION_FEE, feeRef: a.feeRef || null }, ip: req.ip });
    res.json(await deliverCode(a, code, parsed.data.sendEmail));
  } catch (err) { next(err); }
});

/** POST /api/admissions/:id/code/resend — send the same code again. */
router.post('/:id/code/resend', async (req, res, next) => {
  try {
    const parsed = z.object({ sendEmail: z.boolean().optional() }).safeParse(req.body || {});
    if (!parsed.success) return res.status(400).json({ error: 'Check the request.' });
    const a = await prisma.applicant.findFirst({ where: { id: req.params.id, status: 'PENDING', stage: 'CODE_ISSUED' }, include: { programme: { select: { name: true } } } });
    if (!a || !a.accessCode) return res.status(404).json({ error: 'There is no issued code to send for this application.' });
    res.json(await deliverCode(a, a.accessCode, parsed.data.sendEmail));
  } catch (err) { next(err); }
});

async function deliverCode(a, code, sendEmail) {
  const m = codeMessage({ name: fullName(a), programmeName: a.programme.name, code, url: publicUrl(), phone: CONTACT.landline });
  let emailed = false;
  if (sendEmail) { try { emailed = await mailer.sendMail({ to: a.email, subject: m.subject, text: m.body }); } catch (e) { console.error('code email failed', e.message); } }
  return { ok: true, code, emailed, emailConfigured: mailer.configured(), whatsapp: whatsappLink(a.whatsapp || a.phone, m.body), phone: a.phone || null };
}

/** GET /api/admissions/:id/interview-defaults?date=&time=&venue= — the suggested invitation. */
router.get('/:id/interview-defaults', async (req, res, next) => {
  try {
    const a = await prisma.applicant.findFirst({ where: { id: req.params.id, status: 'PENDING' }, include: { programme: { select: { code: true, name: true } } } });
    if (!a) return res.status(404).json({ error: 'That application was not found or was already decided.' });
    const m = interviewMessage({
      name: fullName(a), programmeName: a.programme.name, programmeCode: a.programme.code,
      date: req.query.date || null, time: req.query.time || '', venue: req.query.venue || '', phone: CONTACT.landline,
    });
    res.json({ ...m, emailConfigured: mailer.configured(), hasPhone: Boolean(a.phone) });
  } catch (err) { next(err); }
});

/** POST /api/admissions/:id/interview — schedule the Admissions Interview and notify the candidate. */
router.post('/:id/interview', async (req, res, next) => {
  try {
    const parsed = z.object({
      date: z.string().min(8), time: z.string().trim().min(3).max(20), venue: z.string().trim().min(2).max(190),
      subject: z.string().trim().min(3).max(190), body: z.string().trim().min(10).max(4000), sendEmail: z.boolean().optional(),
    }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Enter the date, time, venue and message.' });
    const { date, time, venue, subject, body, sendEmail } = parsed.data;
    const m = /^(\d{1,2})[:.](\d{2})/.exec(time);
    const at = new Date(`${date.slice(0, 10)}T${m ? String(m[1]).padStart(2, '0') + ':' + m[2] : '09:00'}:00.000Z`);
    if (Number.isNaN(at.getTime())) return res.status(400).json({ error: 'The date or time is not valid. Use a time like 10:00.' });
    const a = await prisma.applicant.findFirst({ where: { id: req.params.id, status: 'PENDING', priorStudy: 'ELSEWHERE' }, select: { id: true, email: true, phone: true, whatsapp: true } });
    if (!a) return res.status(404).json({ error: 'The Admissions Interview applies only to pending applicants who studied the previous programme elsewhere.' });
    let emailed = false;
    if (sendEmail) { try { emailed = await mailer.sendMail({ to: a.email, subject, text: body }); } catch (e) { console.error('interview email failed', e.message); } }
    await prisma.applicant.update({ where: { id: a.id }, data: { interviewAt: at, interviewVenue: venue, interviewNotifiedAt: new Date() } });
    await writeAudit(null, { actorId: req.user.id, entityType: 'Applicant', entityId: a.id, action: 'SCHEDULE_INTERVIEW', after: { at, venue, emailed }, ip: req.ip });
    res.json({ ok: true, emailed, emailConfigured: mailer.configured(), whatsapp: whatsappLink(a.whatsapp || a.phone, body), phone: a.phone || null, at });
  } catch (err) { next(err); }
});

/** GET /api/admissions/:id/document/:kind — an uploaded entry proof, ID or photo. Every opening is logged. */
router.get('/:id/document/:kind', async (req, res, next) => {
  try {
    const kind = String(req.params.kind).toUpperCase();
    const d = await prisma.applicantDocument.findUnique({ where: { applicantId_kind: { applicantId: req.params.id, kind } } });
    if (!d) return res.status(404).json({ error: 'That document was not uploaded.' });
    await writeAudit(null, { actorId: req.user.id, entityType: 'Applicant', entityId: req.params.id, action: 'VIEW_DOCUMENT', ip: req.ip });
    res.set('Content-Type', d.mimeType);
    res.set('Content-Disposition', 'inline');
    res.set('X-Content-Type-Options', 'nosniff');
    res.set('Content-Security-Policy', "sandbox; default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'");
    res.set('Cache-Control', 'private, no-store');
    res.send(Buffer.from(d.data));
  } catch (err) { next(err); }
});

/** GET /api/admissions/:id/receipt — the bank receipt the applicant uploaded. */
router.get('/:id/receipt', async (req, res, next) => {
  try {
    const p = await prisma.paymentProof.findUnique({ where: { applicantId: req.params.id } });
    if (!p) return res.status(404).json({ error: 'No bank receipt was uploaded for this application.' });
    // Opening someone's payment document is access to personal data: leave a trace.
    await writeAudit(null, { actorId: req.user.id, entityType: 'Applicant', entityId: req.params.id, action: 'VIEW_RECEIPT', ip: req.ip });
    res.set('Content-Type', p.mimeType);
    res.set('Content-Disposition', 'inline');
    res.set('X-Content-Type-Options', 'nosniff');
    res.set('Content-Security-Policy', "sandbox; default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'");
    res.set('Cache-Control', 'private, no-store');
    res.send(Buffer.from(p.data));
  } catch (err) { next(err); }
});

/** PUT /api/admissions/:id/receipt — the office attaches the bank receipt on the applicant's behalf
 *  (for example a photo they sent by WhatsApp or email). */
router.put('/:id/receipt', async (req, res, next) => {
  try {
    const parsed = z.object({
      mimeType: z.enum(['image/jpeg', 'image/png', 'image/webp', 'application/pdf']),
      data: z.string().min(20),
    }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Attach a photo or PDF of the bank receipt.' });
    const applicant = await prisma.applicant.findFirst({ where: { id: req.params.id, status: 'PENDING' }, select: { id: true } });
    if (!applicant) return res.status(404).json({ error: 'That application was not found, or it is already decided.' });
    const buf = Buffer.from(parsed.data.data, 'base64');
    if (buf.length === 0 || buf.length > 1_500_000) return res.status(413).json({ error: 'The file is too large. Please use a smaller photo (under 1.5 MB).' });
    await prisma.paymentProof.upsert({
      where: { applicantId: applicant.id },
      create: { applicantId: applicant.id, mimeType: parsed.data.mimeType, sizeBytes: buf.length, data: buf },
      update: { mimeType: parsed.data.mimeType, sizeBytes: buf.length, data: buf, uploadedAt: new Date() },
    });
    res.json({ ok: true });
  } catch (err) { next(err); }
});

/** POST /api/admissions/:id/approve — creates the login account + Student
 *  record, links them to the application, and returns everything needed
 *  to show/print an acceptance notice immediately. */
const approveSchema = z.object({
  payment: z.object({
    amount: z.number().positive('Enter the amount paid.'),
    receiptNo: z.string().trim().min(1, 'Enter the bank deposit slip or transfer reference.'),
    branch: z.string().trim().optional(),
    bankRec: z.string().trim().optional(),
    paidAt: z.string().optional(),
  }),
  employmentLetterReceived: z.boolean().optional(),
  // The office confirms it has checked the entry requirement (uploaded proof, or the original seen).
  entryChecked: z.boolean().optional(),
  // Needed when the applicant says they studied the previous programme at GTMI but no passing GTMI record is found.
  entryOverride: z.string().trim().min(5).max(300).optional(),
  // Face-to-face vetting by the Head of Academic Affairs (applicants who studied the previous programme elsewhere).
  vetting: z.object({ by: z.string().trim().min(1), date: z.string().optional(), note: z.string().trim().max(500).optional() }).optional(),
});

router.post('/:id/approve', async (req, res, next) => {
  try {
    // Either a slip reference or an attached bank receipt is proof of payment. When the office
    // has a receipt on file, the typed reference is optional.
    const body = req.body || {};
    if (body.payment && !String(body.payment.receiptNo || '').trim()) {
      const proof = await prisma.paymentProof.findUnique({ where: { applicantId: req.params.id }, select: { id: true } });
      if (proof) body.payment = { ...body.payment, receiptNo: 'SEE ATTACHED RECEIPT' };
    }
    const parsedBody = approveSchema.safeParse(body);
    if (!parsedBody.success) {
      return res.status(400).json({ error: parsedBody.error.issues[0]?.message || 'Record the payment: at least 50% of the fee, with the bank slip reference.' });
    }
    const applicant = await prisma.applicant.findFirst({
      where: { id: req.params.id, status: 'PENDING' },
      include: { programme: true },
    });
    if (!applicant) return res.status(404).json({ error: 'That application was not found or was already decided.' });
    if ((applicant.stage || 'SUBMITTED') !== 'SUBMITTED') {
      return res.status(409).json({ error: 'This applicant has not completed the application yet (the application fee or code step is still open).' });
    }
    const entry = entryFor(applicant.programme.code);
    if (entry && !parsedBody.data.entryChecked) {
      return res.status(409).json({ error: `Check the entry requirement first: ${entry.text} Tick the box to confirm.` });
    }

    if (entry && entry.requires && applicant.priorStudy === 'GTMI' && !parsedBody.data.entryOverride) {
      const prog = await findProgression(applicant, entry.requires);
      if (!prog || !prog.meetsPassMark) {
        return res.status(409).json({ error: `This applicant says they completed ${entry.requires} at GTMI, but GTMI has no passing record for them (80 or above in every module). Check the Students list, or give a reason for approving anyway.` });
      }
    }
    if (parsedBody.data.entryOverride) {
      await writeAudit(null, { actorId: req.user.id, entityType: 'Applicant', entityId: applicant.id, action: 'ENTRY_OVERRIDE', after: { reason: parsedBody.data.entryOverride }, ip: req.ip });
    }
    if (entry && entry.requires && applicant.priorStudy === 'ELSEWHERE' && !parsedBody.data.vetting) {
      return res.status(409).json({ error: `This applicant studied ${entry.requires} elsewhere. They must attend an Admissions Interview with the Head of Academic Affairs before approval: record who conducted it.` });
    }

    // Generated once per applicant, not a fixed shared default — a single
    // guessable password reused across every approved account would be a
    // real access-control weakness, not just a convenience shortcut.
    const tempPassword = generateTempPassword();
    // Hash before opening the transaction: hashing is deliberately slow and must not eat its time limit.
    const passwordHash = await argon2.hash(tempPassword);

    const result = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          email: applicant.email,
          passwordHash, mustChangePassword: true,
          fullName: fullName(applicant),
          role: 'STUDENT',
        },
      });
      const count = await tx.student.count({ where: { programmeId: applicant.programmeId } });
      // Matric format is PROGRAMME/MM/YY/NNN/P, from the month of admission
      // (rolling enrolment — there is no fixed intake month).
      const now = new Date();
      const mm = String(now.getUTCMonth() + 1).padStart(2, '0');
      const yy = String(now.getUTCFullYear()).slice(-2);
      // Skip any number that is already taken (for example after a student was removed).
      let seq = count + 1;
      let matricNumber = `${applicant.programme.code}/${mm}/${yy}/${String(seq).padStart(3, '0')}/P`;
      while (await tx.student.findFirst({ where: { matricNumber }, select: { id: true } })) {
        seq += 1;
        matricNumber = `${applicant.programme.code}/${mm}/${yy}/${String(seq).padStart(3, '0')}/P`;
      }
      // Every admission lands in the programme's open (forming) class.
      const cohort = await findOrCreateOpenCohort(tx, applicant.programme);

      const student = await tx.student.create({
        data: {
          ...(parsedBody.data.employmentLetterReceived && uniformRequired(applicant.programme.code) && { employmentLetterAt: new Date() }),
          matricNumber,
          firstName: applicant.firstName,
          middleName: applicant.middleName || null,
          lastName: applicant.lastName,
          dateOfBirth: applicant.dateOfBirth,
          gender: applicant.gender,
          phone: applicant.phone,
          whatsapp: applicant.whatsapp || applicant.phone,
          address: applicant.address,
          nextOfKinName: applicant.nextOfKinName,
          nextOfKinPhone: applicant.nextOfKinPhone,
          nextOfKinRelationship: applicant.nextOfKinRelationship,
          healthNote: applicant.healthNote,
          entryYear: new Date().getFullYear(),
          programmeId: applicant.programmeId,
          cohortId: cohort.id,
          userId: user.id,
        },
      });

      // Rule 6.1/6.4: a place is confirmed only after at least 50% of the fee is
      // paid and shown by the official receipt. Any failure here rolls back the
      // account and student created above.
      await recordEntryPayment(tx, { studentId: student.id, programmeId: applicant.programmeId, payment: parsedBody.data.payment, userId: req.user.id });

      const updatedApplicant = await tx.applicant.update({
        where: { id: applicant.id },
        data: { status: 'ACCEPTED', decidedAt: new Date(), decidedBy: req.user.id, studentId: student.id },
      });

      await writeAudit(tx, {
        actorId: req.user.id, entityType: 'Applicant', entityId: applicant.id,
        action: 'UPDATE', before: applicant, after: updatedApplicant, ip: req.ip,
      });

      if (parsedBody.data.vetting) {
        await writeAudit(tx, {
          actorId: req.user.id, entityType: 'Applicant', entityId: applicant.id,
          action: 'ENTRY_VETTED', after: parsedBody.data.vetting, ip: req.ip,
        });
      }

      if (cohort.status === 'ACTIVE') await registerForCohortOfferings(tx, student.id, cohort.id);
      const size = await tx.student.count({ where: { cohortId: cohort.id, deletedAt: null } });
      return { student, applicant: updatedApplicant, cohort: { code: cohort.code, status: cohort.status, size, minStudents: cohort.minStudents } };
    });

    res.json({
      message: 'Application accepted. Student account created.',
      student: result.student,
      defaultPassword: tempPassword,
      programme: applicant.programme,
      cohort: result.cohort,
    });
  } catch (err) {
    if (err.status) return res.status(err.status).json({ error: err.message });
    // A duplicate is the most common reason an approval fails: say so instead of a vague error.
    if (err.code === 'P2002') {
      const target = String(err.meta?.target || '');
      console.error('Approve failed (duplicate):', target);
      if (/email/i.test(target)) {
        return res.status(409).json({ error: 'A login with this email address already exists (for example from an earlier test, or it is a staff email). Reject this application and ask the applicant to apply again with a different email, or delete the old test account first.' });
      }
      return res.status(409).json({ error: 'Some of this applicant\'s details already exist in the system (' + (target || 'duplicate record') + '). Please check Students for an existing record.' });
    }
    console.error('Approve failed:', err);
    next(err);
  }
});

/** POST /api/admissions/:id/reject */
router.post('/:id/reject', async (req, res, next) => {
  try {
    const applicant = await prisma.applicant.findFirst({ where: { id: req.params.id, status: 'PENDING' } });
    if (!applicant) return res.status(404).json({ error: 'That application was not found or was already decided.' });

    const updated = await prisma.applicant.update({
      where: { id: applicant.id },
      data: { status: 'REJECTED', decidedAt: new Date(), decidedBy: req.user.id },
    });
    await writeAudit(prisma, {
      actorId: req.user.id, entityType: 'Applicant', entityId: applicant.id,
      action: 'UPDATE', before: applicant, after: updated, ip: req.ip,
    });

    res.json({ message: 'Application rejected.' });
  } catch (err) { next(err); }
});

module.exports = router;