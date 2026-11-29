const { fullName } = require('../lib/names');
const express = require('express');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const prisma = require('../lib/prisma');
const { requireAuth, requireRole } = require('../middleware/auth');
const { writeAudit } = require('../lib/audit');
const { round } = require('../lib/grading');
const { buildTranscriptData } = require('../lib/transcript');
const { PROGRAMME_META, competenciesFor, titleCase, transcriptNumber } = require('../lib/transcript-meta');
const { isExternallyAssessed } = require('../lib/catalog');
const { SIGNATORIES } = require('../lib/policies');

const router = express.Router();
router.use(requireAuth);

// This route deliberately calls buildTranscriptData(id) with no second
// argument, so includeUnpublished defaults to false — an "official
// transcript" means published results only. The student portal
// (students.js GET /:id/transcript) calls the same function with
// { includeUnpublished: true } instead, to show in-progress modules too.

/** GET /api/transcripts/:studentId — JSON, for the frontend and for the
 *  Week 9 accuracy-validation script to diff against historical figures. */
router.get('/:studentId', async (req, res, next) => {
  try {
    if (req.user.role === 'STUDENT') {
      const own = await prisma.student.findFirst({
        where: { id: req.params.studentId, userId: req.user.id, deletedAt: null },
      });
      if (!own) return res.status(403).json({ error: 'You do not have access to this.' });
    }

    const data = await buildTranscriptData(req.params.studentId);
    if (!data) return res.status(404).json({ error: 'That student was not found.' });
    if (data.modules.length === 0) {
      return res.status(409).json({ error: 'This student has no published results yet.' });
    }

    res.json(data);
  } catch (err) { next(err); }
});

/**
 * GET /api/transcripts/:studentId/print — fills templates/transcript.html
 * with real data and returns it as a full HTML page. Open the URL directly
 * in a browser and Print → Save as PDF; Puppeteer will render the same
 * markup for batch generation later.
 *
 * Issuing a transcript also mints a serial number and records a
 * TranscriptIssue row — the audit trail for "who printed what, when" and
 * the basis for the QR verification page planned for Week 10.
 */
router.get('/:studentId/print', requireRole('ADMIN'), async (req, res, next) => {
  try {
    // GTMI prints transcripts only for CTE, CIT and DIT. Cisco (ITE, CCNA) students
    // get Cisco's own certificate, which GTMI downloads and prints.
    const st = await prisma.student.findFirst({
      where: { id: req.params.studentId, deletedAt: null },
      include: { programme: true },
    });
    if (st && isExternallyAssessed(st.programme.code)) {
      return res.status(409).json({ error: 'GTMI does not print transcripts for Cisco programmes. Download the student\'s certificate from Cisco Networking Academy and print it, then mark it as handed over on the Certificates screen.' });
    }
    const data = await buildTranscriptData(req.params.studentId);
    if (!data) return res.status(404).json({ error: 'That student was not found.' });
    if (data.modules.length === 0) {
      return res.status(409).json({ error: 'This student has no published results yet.' });
    }

    // Matric numbers are DIT/01/26/008/P: the sequence number is the second-to-last segment.
    const matricParts = data.student.matricNumber.split('/');
    const seqPart = (matricParts[matricParts.length - 2] || matricParts[matricParts.length - 1]).replace(/\D/g, '') || '000';
    const code = data.student.programme.code;
    const meta = PROGRAMME_META[code] || { awardNo: code, level: 'Certificate', short: data.student.programme.name, weeks: null, hours: null, hoursNote: '' };
    const cohort = data.student.cohortId ? await prisma.cohort.findFirst({ where: { id: data.student.cohortId } }) : null;
    const serial = transcriptNumber({ year: new Date().getFullYear(), programmeCode: code, cohortCode: cohort?.code, seq: seqPart });
    let verifyHash = crypto.randomBytes(16).toString('hex');
    let printedSerial = serial;

    // Printing the same student's transcript again must not create a second
    // issue: reuse the earlier one (same number and verification code) and
    // refresh its figures and date.
    await prisma.$transaction(async (tx) => {
      const earlier = await tx.transcriptIssue.findFirst({ where: { studentId: data.student.id }, orderBy: { issuedAt: 'asc' } });
      if (earlier) {
        verifyHash = earlier.verifyHash;
        printedSerial = earlier.serial;
        await tx.transcriptIssue.update({ where: { id: earlier.id }, data: { cgpa: data.aggregate, issuedAt: new Date(), issuedBy: req.user.id } });
        await writeAudit(tx, { actorId: req.user.id, entityType: 'TranscriptIssue', entityId: earlier.id, action: 'REPRINT', after: { serial: earlier.serial }, ip: req.ip });
        return;
      }
      const issue = await tx.transcriptIssue.create({
        data: {
          serial, verifyHash,
          cgpa: data.aggregate, // field name predates the GTMI-vs-GPA finding; holds the aggregate score here
          issuedBy: req.user.id,
          studentId: data.student.id,
        },
      });
      await writeAudit(tx, {
        actorId: req.user.id, entityType: 'TranscriptIssue', entityId: issue.id,
        action: 'CREATE', after: issue, ip: req.ip,
      });
    });

    let html = fs.readFileSync(path.join(__dirname, '..', '..', 'templates', 'transcript.html'), 'utf8');

    const rows = data.modules.map((m, i) => `<tr>
      <td class="n">${String(i + 1).padStart(2, '0')}</td>
      <td class="m"><b>${escapeHtml(m.moduleName)}</b><span>${escapeHtml(competenciesFor(m.moduleName))}</span></td>
      <td>${m.assessmentMark ?? '—'}</td>
      <td>${m.examMark ?? '—'}</td>
      <td>${m.totalMark == null ? '—' : Math.round(m.totalMark)}</td>
      <td>${escapeHtml(m.letterGrade ?? '—')}</td>
      <td class="${m.status === 'DISTINCTION' ? 'st-d' : ''}">${escapeHtml(titleCase(m.status || '—'))}</td>
    </tr>`).join('\n');
    const graded = data.modules.filter((m) => m.totalMark != null);
    const avg = (key) => (graded.length ? Math.round(graded.reduce((n, m) => n + (m[key] || 0), 0) / graded.length) : '—');
    const fmtDate = (d) => (d ? new Date(d).toLocaleDateString('en-GB', { day: '2-digit', month: 'long', year: 'numeric', timeZone: 'UTC' }) : '—');
    const months = data.student.programme.durationMonths;
    const sign = SIGNATORIES;

    const values = {
      tel: '4376133',
      firstName: data.student.firstName,
      lastName: data.student.lastName,
      studentName: fullName(data.student),
      enrolmentNo: data.student.matricNumber,
      programmeFull: `${data.student.programme.name} (${meta.awardNo})`,
      programmeShort: `${meta.short} (${meta.awardNo})`,
      level: meta.level,
      durationText: meta.weeks ? `${meta.weeks} Weeks (${months} Months)` : (months ? `${months} Months` : ''),
      startDate: fmtDate(cohort?.startDate),
      endDate: fmtDate(cohort?.endDate),
      issueDate: fmtDate(new Date()),
      MODULE_ROWS: rows,
      avgAssess: avg('assessmentMark'),
      avgExam: avg('examMark'),
      aggregateScore: round(data.aggregate, 0),
      aggregateLetter: data.aggregateLetter,
      modulesPassed: String(data.modulesPassed),
      modulesTotal: String(data.modulesTotal),
      overallAward: titleCase(data.overallAward),
      contactHours: meta.hours ?? '—',
      hoursNote: meta.hoursNote,
      signLeftName: sign.left.name, signLeftTitle: sign.left.title,
      signRightName: sign.right.name, signRightTitle: sign.right.title,
      transcriptSerial: printedSerial,
      verifyCode: verifyHash.slice(0, 12),
      verifyUrl: `${process.env.VERIFY_BASE_URL || 'http://localhost:4000'}/apply.html?verify=${verifyHash.slice(0, 12)}#verify`,
    };
    for (const [k, v] of Object.entries(values)) html = html.split(`{{${k}}}`).join(k === 'MODULE_ROWS' ? String(v) : escapeHtml(String(v)));

    res.set('Content-Type', 'text/html');
    res.send(html);
  } catch (err) { next(err); }
});

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}


module.exports = router;
