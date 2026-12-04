const { fullName } = require('./names');
const prisma = require('./prisma');
const { computeAggregateAward, computeModuleTotal, assignGrade } = require('./grading');
const { remedialFor } = require('./policies');

/**
 * One registration -> one module row. Published modules come from the frozen
 * Result and are never recomputed; an unpublished module with both marks gets
 * a live preview, flagged `published: false`.
 */
function buildModuleRow(reg, programme) {
  const assessmentComp = reg.offering.components.find((c) => !c.isExam);
  const examComp = reg.offering.components.find((c) => c.isExam);
  const assessmentScore = reg.scores.find((s) => s.componentId === assessmentComp?.id);
  const examScore = reg.scores.find((s) => s.componentId === examComp?.id);
  const assessmentMark = assessmentScore?.rawScore != null ? Number(assessmentScore.rawScore) : null;
  const examMark = examScore?.rawScore != null ? Number(examScore.rawScore) : null;

  let totalMark = null, letterGrade = null, status = null;
  const published = Boolean(reg.result);

  if (published) {
    // Frozen — the real, official figure. Never recomputed.
    totalMark = Number(reg.result.totalScore);
    letterGrade = reg.result.letterGrade;
    const band = reg.offering.gradingScheme.bands.find((b) => b.letter === letterGrade);
    status = band?.award || (band?.isPass ? 'PASS' : 'FAIL');
  } else if (assessmentMark !== null && examMark !== null) {
    // Not yet published — a live preview only, clearly flagged as such
    // via `published: false` on the returned row.
    const t = computeModuleTotal(assessmentMark, examMark);
    const graded = assignGrade(t, reg.offering.gradingScheme);
    const band = reg.offering.gradingScheme.bands.find((b) => b.letter === graded.letterGrade);
    totalMark = t; letterGrade = graded.letterGrade;
    status = band?.award || (band?.isPass ? 'PASS' : 'FAIL');
  }

  // A resit or repeat is only decided on official (published) marks, never on a draft preview.
  const remedial = published && status === 'FAIL' && programme ? remedialFor(totalMark, programme.code, programme.fee) : null;

  return {
    courseCode: reg.offering.course.code,
    moduleName: reg.offering.course.title,
    assessmentMark, examMark, totalMark, letterGrade, status, published, remedial, registrationId: reg.id,
  };
}

/**
 * Every active student with ALL their programme's modules, M1..Mn in order —
 * including modules they are not registered for yet — plus the aggregate.
 * One bulk query, not one per student, so it stays fast with a full cohort.
 * The aggregate is GTMI's plain mean of module totals (no GPA); it is only
 * `final` when every module of the programme is published.
 */
async function buildResultsByStudent({ programmeCode, q } = {}) {
  const students = await prisma.student.findMany({
    where: {
      deletedAt: null,
      ...(programmeCode && { programme: { code: programmeCode } }),
      ...(q && { OR: [
        { firstName: { contains: q } }, { lastName: { contains: q } }, { matricNumber: { contains: q } },
      ] }),
    },
    orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
    take: 500,
    include: {
      programme: { select: { id: true, code: true, name: true, feeStructures: { orderBy: { effectiveFrom: 'desc' }, take: 1, select: { amount: true } } } },
      registrations: {
        where: { deletedAt: null },
        include: {
          offering: { include: { course: true, components: true, gradingScheme: { include: { bands: true } } } },
          scores: { include: { component: true } },
          result: true,
        },
      },
    },
  });

  const programmeIds = [...new Set(students.map((s) => s.programme.id))];
  const courses = await prisma.course.findMany({
    where: { deletedAt: null, programmeId: { in: programmeIds } },
    select: { code: true, title: true, programmeId: true },
  });
  const byCode = (a, b) => a.code.localeCompare(b.code, undefined, { numeric: true });

  return students.map((st) => {
    const programmeCourses = courses.filter((c) => c.programmeId === st.programme.id).sort(byCode);
    const feeRow = (st.programme.feeStructures || [])[0];
    const prog = { code: st.programme.code, fee: feeRow ? Number(feeRow.amount) : null };
    const rowsByCode = new Map(st.registrations.map((r) => [r.offering.course.code, buildModuleRow(r, prog)]));

    const modules = programmeCourses.map((c) => {
      const row = rowsByCode.get(c.code);
      return row
        ? { ...row, registered: true }
        : { courseCode: c.code, moduleName: c.title, assessmentMark: null, examMark: null, totalMark: null, letterGrade: null, status: null, published: false, registered: false };
    });
    // A registration for a course that is no longer in the programme list
    // (e.g. archived) is still shown rather than silently dropped.
    rowsByCode.forEach((row, code) => {
      if (!modules.some((m) => m.courseCode === code)) modules.push({ ...row, registered: true });
    });

    const graded = modules.filter((m) => m.totalMark !== null).map((m) => m.totalMark);
    const agg = computeAggregateAward(graded);
    const published = modules.filter((m) => m.published).length;
    return {
      id: st.id,
      matricNumber: st.matricNumber,
      student: fullName(st),
      programme: { code: st.programme.code, name: st.programme.name },
      modulesTotal: modules.length,
      modulesGraded: graded.length,
      modulesPublished: published,
      aggregate: graded.length ? agg.aggregate : null,
      overallAward: graded.length ? agg.award : null,
      aggregateLetter: graded.length ? agg.letterGrade : null,
      modulesPassed: agg.modulesPassed,
      final: modules.length > 0 && published === modules.length,
      modules,
    };
  });
}

/**
 * Gather a student's modules and turn them into the shape a transcript
 * needs: one row per module plus the aggregate/award. Shared by two very
 * different callers with two different needs, controlled by
 * `includeUnpublished`:
 *
 *  - The admin print view (transcripts.js) wants ONLY officially published
 *    results — that's what "official transcript" means, and it's what Week
 *    9's accuracy validation diffs against historical figures.
 *  - The student's own portal (students.js GET /:id/transcript) wants to
 *    show progress in real time, including modules still in progress, each
 *    clearly marked `published: false` so the frontend can show a
 *    "provisional" tag rather than pretend an unfinished module doesn't
 *    exist.
 *
 * Either way, a published module's figures come from the frozen Result row
 * and are never recomputed; only an unpublished module gets a live preview
 * total, computed the same way scores.js computes its own live preview.
 */
async function buildTranscriptData(studentId, opts = {}) {
  const includeUnpublished = opts.includeUnpublished ?? false;

  const student = await prisma.student.findFirst({
    where: { id: studentId, deletedAt: null },
    include: { programme: { include: { feeStructures: { orderBy: { effectiveFrom: 'desc' }, take: 1 } } } },
  });
  if (!student) return null;
  const feeRow = (student.programme.feeStructures || [])[0];
  const prog = { code: student.programme.code, fee: feeRow ? Number(feeRow.amount) : null };

  const registrations = await prisma.registration.findMany({
    where: {
      studentId, deletedAt: null,
      ...(includeUnpublished ? {} : { result: { isNot: null } }),
    },
    include: {
      offering: {
        include: {
          course: true,
          cohort: true,
          components: true,
          gradingScheme: { include: { bands: true } },
        },
      },
      scores: { include: { component: true } },
      result: true,
    },
    orderBy: { offering: { course: { code: 'asc' } } },
  });

  const modules = registrations.map((r) => buildModuleRow(r, prog));

  const gradedTotals = modules.filter((m) => m.totalMark !== null).map((m) => m.totalMark);
  const aggregateResult = computeAggregateAward(gradedTotals);
  const allPublished = modules.length > 0 && modules.every((m) => m.published);

  return {
    student,
    modules,
    aggregate: aggregateResult.aggregate,
    aggregateLetter: aggregateResult.letterGrade,
    overallAward: aggregateResult.award,
    modulesPassed: aggregateResult.modulesPassed,
    modulesTotal: aggregateResult.modulesTotal,
    allPublished,
  };
}

/**
 * What the student has to do and pay after their published fails, and what has been paid already.
 * Repeating the whole course (CTE) is one fee and covers every module; otherwise the module fees add up.
 * @param {Array} modules rows from buildModuleRow
 * @param {Array<{kind:string, registrationId?:string|null}>} paid resit/repeat fees already recorded for the student
 */
function remedialSummary(modules, paid = []) {
  const isPaid = (kind, regId) => paid.some((p) => p.kind === kind && (kind === 'REPEAT_COURSE' || p.registrationId === regId));
  let items = modules.filter((m) => m.remedial).map((m) => ({
    module: m.moduleName, registrationId: m.registrationId || null, ...m.remedial, paid: isPaid(m.remedial.kind, m.registrationId),
  }));
  if (!items.length) return null;
  const course = items.find((i) => i.kind === 'REPEAT_COURSE');
  if (course) {
    // One fee for the whole course; the module list is kept so the student sees which modules led to it.
    const coursePaid = isPaid('REPEAT_COURSE', null);
    items = items.map((i) => ({ ...i, paid: coursePaid }));
    return { items, wholeCourse: true, totalFee: course.fee, dueFee: coursePaid ? 0 : course.fee, allPaid: coursePaid };
  }
  const total = items.reduce((t, i) => t + i.fee, 0);
  const due = items.filter((i) => !i.paid).reduce((t, i) => t + i.fee, 0);
  return { items, wholeCourse: false, totalFee: total, dueFee: due, allPaid: due === 0 };
}

module.exports = { buildTranscriptData, buildResultsByStudent, remedialSummary };
