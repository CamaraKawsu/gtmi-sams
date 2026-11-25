/**
 * Seed synthetic data.
 *
 * Synthetic on purpose. Real student data must never sit on your development
 * machine — see the ethics section of your proposal. Everything here is
 * generated, so you can demo, screenshot and test freely.
 *
 * Run with: npm run seed
 */
const argon2 = require('argon2');
const { PrismaClient } = require('@prisma/client');
const { computeModuleTotal, assignGrade } = require('../src/lib/grading');
const prisma = new PrismaClient();

const FIRST = ['Fatou','Modou','Awa','Lamin','Isatou','Ousman','Binta','Sainey','Mariama','Alieu','Adama','Ebrima','Haddy','Momodou','Jainaba','Bakary'];
const LAST  = ['Jallow','Ceesay','Bah','Touray','Sanneh','Jobe','Camara','Darboe','Njie','Sowe','Barrow','Faal','Manneh','Drammeh'];
const pick = (a, i) => a[i % a.length];

// Registers `count` students for every offering in `offerings`, entering
// Assessment/Exam scores for most (a few left blank on purpose, same as the
// original DIT seed, to exercise the missing-vs-zero case).
async function enrolStudents({ programme, cohort, offerings, count, matricPrefix, startIndex, lecturerUser, seqStart = 1 }) {
  const students = [];
  for (let i = startIndex; i < startIndex + count; i++) {
    const seq = String(i - startIndex + seqStart).padStart(3, '0'); // numbering restarts at 001 for each programme
    const firstName = pick(FIRST, i);
    const lastName = pick(LAST, i * 3 + 1);
    const studentUser = await prisma.user.create({
      data: {
        email: `${matricPrefix.toLowerCase()}student${seq}@sams.local`,
        passwordHash: await argon2.hash('ChangeMe123!'),
        fullName: `${firstName} ${lastName}`,
        role: 'STUDENT',
      },
    });
    const student = await prisma.student.create({
      data: {
        matricNumber: `${matricPrefix}/09/26/${seq}/P`,
        firstName, lastName, entryYear: 2026,
        programmeId: programme.id, cohortId: cohort.id, userId: studentUser.id,
      },
    });
    students.push(student);

    for (const off of offerings) {
      const reg = await prisma.registration.create({
        data: { studentId: student.id, offeringId: off.id },
      });
      for (const comp of off.components) {
        if ((i + comp.sortOrder) % 7 === 0) continue; // some left unentered on purpose
        await prisma.score.create({
          data: {
            registrationId: reg.id,
            componentId: comp.id,
            rawScore: Math.round(Number(comp.maxScore) * (0.55 + Math.random() * 0.45) * 100) / 100,
            enteredBy: lecturerUser.id,
          },
        });
      }
    }
  }
  return students;
}

// Replicates the /api/scores/offerings/:id/publish route directly against
// Prisma, so the seed can pre-bake finished transcripts for one programme
// without needing the server running.
async function publishOffering(offeringId, actorId) {
  const offering = await prisma.courseOffering.findFirst({
    where: { id: offeringId },
    include: {
      components: { where: { deletedAt: null } },
      gradingScheme: { include: { bands: true } },
      registrations: { where: { deletedAt: null }, include: { scores: true, result: true } },
      course: true,
    },
  });
  for (const reg of offering.registrations) {
    if (reg.result) continue;
    const assessment = reg.scores.find((s) => offering.components.find((c) => c.id === s.componentId && !c.isExam));
    const exam = reg.scores.find((s) => offering.components.find((c) => c.id === s.componentId && c.isExam));
    const total = computeModuleTotal(Number(assessment?.rawScore ?? 0), Number(exam?.rawScore ?? 0));
    const graded = assignGrade(total, offering.gradingScheme);
    await prisma.result.create({
      data: {
        registrationId: reg.id,
        gradingSchemeId: offering.gradingScheme.id,
        totalScore: total,
        letterGrade: graded.letterGrade,
        gradePoint: graded.gradePoint,
        creditHours: offering.course.creditHours,
        countsToGpa: graded.countsToGpa,
        publishedAt: new Date(),
        publishedBy: actorId,
      },
    });
  }
}

async function main() {
  console.log('Seeding…');

  // Real GTMI award scale, transcribed from the official CTE/CIT/DIT
  // transcript templates and confirmed identical across all three
  // programmes. GTMI has no GPA/CGPA — a module total (Assessment out of 60
  // + Exam out of 40) is banded here, and a student's Overall Award is the
  // plain average of their module totals banded the same way.
  const scheme = await prisma.gradingScheme.create({
    data: {
      name: 'GTMI Standard Award Scale',
      version: 1,
      effectiveFrom: new Date('2020-01-01'),
      roundBeforeGrade: true,
      decimalPlaces: 0,
      passMark: 80,
      bands: {
        create: [
          { minScore: 96, maxScore: 100, letter: 'A+', gradePoint: 4, isPass: true },  // DISTINCTION
          { minScore: 90, maxScore: 95,  letter: 'B+', gradePoint: 3, isPass: true },  // CREDIT
          { minScore: 80, maxScore: 89,  letter: 'B',  gradePoint: 2, isPass: true },  // PASS
          { minScore: 0,  maxScore: 79,  letter: 'F',  gradePoint: 0, isPass: false }, // FAIL
        ],
      },
    },
  });

  // GTMI runs rolling enrolment: no semesters or academic years. Each
  // programme has classes (cohorts) that start when ~20 students are
  // admitted. Seeded here:
  //   DIT-2026-01  COMPLETED  results published — ready-made transcripts
  //   CTE-2026-01  ACTIVE     open for live scoring on demo day
  //   CIT-2026-01  ACTIVE     open for live scoring on demo day
  //   CTE-2026-02  FORMING    20/20 admitted — ready to start (demo the Start button)
  //   DIT-2026-02  FORMING     8/20 admitted — still filling
  const makeCohort = (programme, code, status, start, end) => prisma.cohort.create({
    data: { code, programmeId: programme.id, status, minStudents: 20, startDate: start, endDate: end },
  });

  const hash = await argon2.hash('ChangeMe123!');

  const adminUser = await prisma.user.create({
    data: { email: 'admin@sams.local', passwordHash: hash, fullName: 'System Administrator', role: 'ADMIN' },
  });

  const lecturerUser = await prisma.user.create({
    data: { email: 'lecturer@sams.local', passwordHash: hash, fullName: 'Aminata Sise', role: 'LECTURER' },
  });
  const lecturer = await prisma.lecturer.create({
    data: { staffNumber: 'STF001', firstName: 'Aminata', lastName: 'Sise', department: 'ICT', userId: lecturerUser.id },
  });

  // ── Helper: build one programme + its courses + offerings (Assessment 60
  // / Exam 40 every time, per the official GTMI transcript format). Every
  // module is taught 2 hours per class, and level reflects where this
  // programme sits in the CTE (1) → CIT (2) → DIT (3) progression. ────────
  async function buildProgramme({ code, name, feeAmount, cohort: cohortSpec, modules, level, durationMonths }) {
    // All three programmes are ICT courses (confirmed by the Registrar);
    // CTE and CIT run 3 months, DIT 6 months.
    const programme = await prisma.programme.create({
      data: { code, name, durationMonths, fieldOfEducation: 'Information and Communications Technology (ICT)' },
    });
    await prisma.feeStructure.create({
      data: { programmeId: programme.id, amount: feeAmount, currency: 'GMD', effectiveFrom: new Date('2026-08-01') },
    });
    const cohort = await makeCohort(programme, cohortSpec.code, cohortSpec.status, cohortSpec.start, cohortSpec.end);
    const courses = await Promise.all(
      modules.map((title, idx) =>
        prisma.course.create({
          data: { code: `${code}-M${idx + 1}`, title, creditHours: 2, level, programmeId: programme.id },
        })
      )
    );
    const offerings = await Promise.all(
      courses.map((c) =>
        prisma.courseOffering.create({
          data: {
            courseId: c.id, cohortId: cohort.id, lecturerId: lecturer.id, gradingSchemeId: scheme.id,
            components: {
              create: [
                { name: 'Assessment', weight: 60, maxScore: 60, sortOrder: 1 },
                { name: 'Exam', weight: 40, maxScore: 40, sortOrder: 2, isExam: true },
              ],
            },
          },
          include: { components: true },
        })
      )
    );
    return { programme, courses, offerings, cohort };
  }

  // ── DIT 303 — Diploma in Information Technology (real curriculum) ──────
  const dit = await buildProgramme({
    code: 'DIT', name: 'Diploma in Information Technology', feeAmount: 9500, cohort: { code: 'DIT-2026-01', status: 'COMPLETED', start: new Date('2026-03-02'), end: new Date('2026-09-02') }, level: 3, durationMonths: 6,
    modules: [
      'Computer Systems and Networks (Advanced)',
      'Advanced Spreadsheet Applications — Microsoft Excel',
      'Advanced Database Applications — Microsoft Access',
      'Advanced Word Processing Applications — Microsoft Word',
      'Web Development with HTML, CSS, and JavaScript',
    ],
  });

  // ── CTE 101 — Computing and Technology Essentials (real curriculum) ────
  const cte = await buildProgramme({
    code: 'CTE', name: 'Computing and Technology Essentials', feeAmount: 3500, cohort: { code: 'CTE-2026-01', status: 'ACTIVE', start: new Date('2026-09-21'), end: new Date('2026-12-21') }, level: 1, durationMonths: 3,
    modules: [
      'Computer Basics & Digital Foundations',
      'Operating System Fundamentals (Microsoft Windows)',
      'Word Processing Fundamentals — Microsoft Word',
      'Spreadsheet Fundamentals — Microsoft Excel',
      'Presentation Fundamentals — Microsoft PowerPoint',
      'Database Fundamentals — Microsoft Access',
      'Digital Workplace & Employability Skills',
    ],
  });

  // ── CIT 202 — Certificate in Information Technology (real curriculum) ──
  const cit = await buildProgramme({
    code: 'CIT', name: 'Certificate in Information Technology', feeAmount: 5500, cohort: { code: 'CIT-2026-01', status: 'ACTIVE', start: new Date('2026-09-28'), end: new Date('2026-12-28') }, level: 2, durationMonths: 3,
    modules: [
      'Computer Systems and Networks (Intermediate)',
      'Word Processing Application — Microsoft Word (Intermediate)',
      'Database Application — Microsoft Access (Intermediate)',
      'Customer Care (Beginner to Intermediate)',
      'Spreadsheet Applications — Microsoft Excel (Intermediate)',
      'Presentation Application — Microsoft PowerPoint (Intermediate to Advanced)',
    ],
  });

  // Cisco Networking Academy programmes (IT Essentials, CCNA) for the public catalogue.
  await require('../src/lib/catalog').ensureCiscoProgrammes(prisma);

  // ── Enrol synthetic students ─────────────────────────────────────────
  await enrolStudents({ programme: dit.programme, cohort: dit.cohort, offerings: dit.offerings, count: 15, matricPrefix: 'DIT', startIndex: 0, lecturerUser });
  await enrolStudents({ programme: cte.programme, cohort: cte.cohort, offerings: cte.offerings, count: 12, matricPrefix: 'CTE', startIndex: 15, lecturerUser });
  await enrolStudents({ programme: cit.programme, cohort: cit.cohort, offerings: cit.offerings, count: 12, matricPrefix: 'CIT', startIndex: 27, lecturerUser });

  // ── Publish DIT now, so its students have finished transcripts ready to
  // show immediately. CTE and CIT are left unpublished — enter scores and
  // publish those live during the demo. ──────────────────────────────────
  for (const off of dit.offerings) {
    await publishOffering(off.id, adminUser.id);
  }
  // Two classes still forming: one full and ready to start, one still filling.
  const cteNext = await makeCohort(cte.programme, 'CTE-2026-02', 'FORMING', null, null);
  await enrolStudents({ programme: cte.programme, cohort: cteNext, offerings: [], count: 20, matricPrefix: 'CTE', startIndex: 60, lecturerUser, seqStart: 13 });
  const ditNext = await makeCohort(dit.programme, 'DIT-2026-02', 'FORMING', null, null);
  await enrolStudents({ programme: dit.programme, cohort: ditNext, offerings: [], count: 8, matricPrefix: 'DIT', startIndex: 90, lecturerUser, seqStart: 16 });

  console.log('Done.');
  console.log('  admin@sams.local    / ChangeMe123!');
  console.log('  lecturer@sams.local / ChangeMe123!');
  console.log('  ditstudent001@sams.local / ChangeMe123!  (DIT — results already published)');
  console.log('  ctestudent001@sams.local / ChangeMe123!  (CTE — open for live scoring demo)');
  console.log('  citstudent001@sams.local / ChangeMe123!  (CIT — open for live scoring demo)');
  console.log('Change these before the system goes anywhere near real data.');
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(() => prisma.$disconnect());