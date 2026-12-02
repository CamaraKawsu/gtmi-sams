/**
 * Adds a demo lecturer, a demo student and a small demo class with modules, marks and attendance,
 * so the system can be shown with real-looking data. Switched OFF unless SEED_DEMO=true.
 *
 *   SEED_DEMO=true DEMO_PASSWORD='a-long-password' npm run seed:demo
 *
 * Safe to run again (it only adds what is missing). Everything is labelled: matric "DEMO/CTE/001",
 * class "CTE-DEMO". Demo students are left out of the finance report. Delete them when the demo is over.
 * Accounts: demo.student@gtmi.demo, demo.lecturer@gtmi.demo and demo.admin@gtmi.demo (password from DEMO_PASSWORD).
 */
require('dotenv').config();
const argon2 = require('argon2');
const prisma = require('../src/lib/prisma');
const { ensureGtmiProgrammes } = require('../src/lib/catalog');

const DAY = 86400000;

async function seedDemo(db, password) {
  await ensureGtmiProgrammes(db);
  const programme = await db.programme.findFirst({ where: { code: 'CTE' } });
  if (!programme) throw new Error('CTE programme is missing.');
  const scheme = await db.gradingScheme.findFirst({ where: { name: 'GTMI Standard Award Scale' }, include: { bands: true } });
  const hash = await argon2.hash(password);
  const now = Date.now();

  const upsertUser = async (email, fullName, role) => {
    const u = await db.user.findUnique({ where: { email } });
    if (u) return u;
    return db.user.create({ data: { email, fullName, role, passwordHash: hash, isActive: true, mustChangePassword: false } });
  };
  const lecUser = await upsertUser('demo.lecturer@gtmi.demo', 'Demo Lecturer', 'LECTURER');
  const stuUser = await upsertUser('demo.student@gtmi.demo', 'Demo Student', 'STUDENT');
  const admUser = await upsertUser('demo.admin@gtmi.demo', 'Demo Administrator', 'ADMIN');

  let lecturer = await db.lecturer.findFirst({ where: { staffNumber: 'DEMO-L01' } });
  if (!lecturer) lecturer = await db.lecturer.create({ data: { staffNumber: 'DEMO-L01', title: 'Mr.', firstName: 'Demo', lastName: 'Lecturer', userId: lecUser.id, email: lecUser.email } });

  let cohort = await db.cohort.findFirst({ where: { code: 'CTE-DEMO' } });
  if (!cohort) cohort = await db.cohort.create({ data: { code: 'CTE-DEMO', programmeId: programme.id, status: 'ACTIVE', startDate: new Date(now - 56 * DAY), endDate: new Date(now + 40 * DAY) } });

  let student = await db.student.findFirst({ where: { matricNumber: 'DEMO/CTE/001' } });
  if (!student) {
    student = await db.student.create({ data: {
      matricNumber: 'DEMO/CTE/001', firstName: 'Demo', lastName: 'Student', gender: 'Female', phone: '+2200000000', entryYear: new Date().getFullYear(),
      programmeId: programme.id, cohortId: cohort.id, userId: stuUser.id, status: 'ACTIVE', orientationAt: new Date(now - 56 * DAY),
    } });
  }

  const courses = (await db.course.findMany({ where: { programmeId: programme.id, deletedAt: null } })).sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true }));
  const marks = [[52, 34], [51, 33], [55, 36], [54, 37]]; // published; remaining modules in progress or not started
  for (let i = 0; i < courses.length; i += 1) {
    const course = courses[i];
    let off = await db.courseOffering.findFirst({ where: { courseId: course.id, cohortId: cohort.id } });
    if (!off) {
      off = await db.courseOffering.create({ data: { courseId: course.id, cohortId: cohort.id, lecturerId: lecturer.id, gradingSchemeId: scheme.id,
        components: { create: [{ name: 'Assessment', weight: 60, maxScore: 60, isExam: false, sortOrder: 1 }, { name: 'Exam', weight: 40, maxScore: 40, isExam: true, sortOrder: 2 }] } } });
    }
    const comps = await db.assessmentComponent.findMany({ where: { offeringId: off.id } });
    let reg = await db.registration.findFirst({ where: { studentId: student.id, offeringId: off.id } });
    if (!reg) reg = await db.registration.create({ data: { studentId: student.id, offeringId: off.id } });
    const a = comps.find((c) => !c.isExam), e = comps.find((c) => c.isExam);
    const put = async (comp, v) => {
      if (v == null) return;
      const ex = await db.score.findFirst({ where: { registrationId: reg.id, componentId: comp.id } });
      if (!ex) await db.score.create({ data: { registrationId: reg.id, componentId: comp.id, rawScore: v, enteredBy: lecUser.id } });
      else if (Number(ex.rawScore) !== v) await db.score.update({ where: { id: ex.id }, data: { rawScore: v } });
    };
    if (i < marks.length) {
      await put(a, marks[i][0]); await put(e, marks[i][1]);
      const total = marks[i][0] + marks[i][1];
      const band = scheme.bands.find((b) => total >= Number(b.minScore) && total <= Number(b.maxScore));
      const have = await db.result.findFirst({ where: { registrationId: reg.id } });
      const data = { totalScore: total, letterGrade: band.letter, gradePoint: band.gradePoint };
      if (!have) await db.result.create({ data: { registrationId: reg.id, gradingSchemeId: scheme.id, creditHours: course.creditHours, publishedAt: new Date(), publishedBy: lecUser.id, ...data } });
      else if (Number(have.totalScore) !== total) await db.result.update({ where: { id: have.id }, data });
    } else if (i === marks.length) await put(a, 50); // in progress: assessment only

    // Attendance: twelve weekly sessions for the modules taught so far; one absence, one late arrival (about 92%).
    if (i <= marks.length) {
      const have = await db.attendanceSession.count({ where: { offeringId: off.id } });
      for (let w = have; w < 12; w += 1) {
        const s = await db.attendanceSession.create({ data: { offeringId: off.id, date: new Date(now - (77 - w * 7) * DAY), topic: `Week ${w + 1}`, createdBy: lecUser.id } });
        await db.attendanceRecord.create({ data: { sessionId: s.id, registrationId: reg.id, status: w === 3 ? 'ABSENT' : w === 5 ? 'LATE' : 'PRESENT', markedBy: lecUser.id } });
      }
      // Earlier versions of this script used 8 sessions with an absence; make sure the demo reads as a good student.
      const bad = await db.attendanceRecord.findMany({ where: { registrationId: reg.id, status: 'ABSENT' } });
      for (const r of bad.slice(1)) await db.attendanceRecord.update({ where: { id: r.id }, data: { status: 'PRESENT' } });
    }
  }
  return { student: stuUser.email, lecturer: lecUser.email, admin: admUser.email, cohort: cohort.code };
}

module.exports = { seedDemo };

if (require.main === module) {
  if (process.env.SEED_DEMO !== 'true') { console.log('Demo data is switched off (SEED_DEMO is not "true"): nothing to do.'); process.exit(0); }
  const pw = process.env.DEMO_PASSWORD || '';
  if (pw.length < 10) { console.error('Set DEMO_PASSWORD to at least 10 characters.'); process.exit(1); }
  seedDemo(prisma, pw).then((r) => console.log('Demo data ready:', r)).catch((e) => { console.error(e); process.exit(1); }).finally(() => prisma.$disconnect());
}
