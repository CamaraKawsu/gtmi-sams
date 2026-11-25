/**
 * Grading engine — GTMI award-based model.
 *
 * Confirmed against GTMI's official transcript templates (CTE, CIT, DIT),
 * which are identical in structure across all three programmes:
 *
 *   - Each module is marked out of 100: Assessment (60) + Exam (40) = Total.
 *   - The total maps to a band: 0–79 FAIL, 80–89 PASS, 90–95 CREDIT,
 *     96–100 DISTINCTION, with letters F/B/B+/A+ shown on the transcript.
 *   - There is NO GPA or CGPA at GTMI. A student's overall result is the
 *     AGGREGATE score — the plain average of their module totals — banded
 *     through the same scale to produce one Overall Award.
 *   - GTMI programmes are short, standalone certificates/diplomas (12–28
 *     weeks), not multi-year degrees, so there is no credit-hour weighting
 *     and no cross-cohort CGPA to carry forward.
 *
 * This replaced an earlier university-style GPA/CGPA design once the real
 * transcript template was obtained — a good example of why Section 10 of
 * the proposal insists on validating against real institutional documents
 * before building, and it belongs in your report as a finding: the initial
 * design assumption (GPA) was wrong, and here is the document that corrected
 * it. `computeGpa`/`computeCgpa` at the bottom are kept only in case a
 * university-style partner programme is added later; DIT/CIT/CTE do not use
 * them.
 *
 * Still to confirm with the registry (Grading Rules Questionnaire):
 *   - The letter for a FAIL band (no failing example appears on any sample
 *     transcript). Placeholder below is "F".
 *   - Whether a module with a FAIL total is excluded from the aggregate
 *     average or included as its low score (affects the overall award).
 *   - Rounding: the sample aggregate 93.4 suggests one decimal place, kept
 *     unrounded until the final award band is applied — confirm.
 */

/** Round half away from zero: 69.5 -> 70, not 69 (JS Math.round is fine for
 *  positives but drifts on floats, so scale first). */
function round(value, places = 0) {
  const factor = 10 ** places;
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

/**
 * Weighted total for one registration.
 *
 * @param {Array<{componentId, weight, maxScore}>} components
 * @param {Array<{componentId, rawScore}>} scores  rawScore may be null/undefined
 * @param {Object} opts
 * @param {'ZERO'|'REWEIGHT'} opts.missingPolicy  how to treat an unentered score.
 *        ZERO     = missing counts as 0 (harsher).
 *        REWEIGHT = missing components are dropped and the rest re-scaled.
 *        TODO: confirm with registry (questionnaire B4).
 * @returns {{total:number, enteredWeight:number, hasMissing:boolean}}
 */
function computeTotal(components, scores, opts = {}) {
  const missingPolicy = opts.missingPolicy || 'ZERO';
  const byId = new Map(scores.map((s) => [s.componentId, s]));

  let earned = 0;
  let enteredWeight = 0;
  let hasMissing = false;

  for (const c of components) {
    const weight = Number(c.weight);
    const max = Number(c.maxScore) || 100;
    const s = byId.get(c.componentId);
    const raw = s && s.rawScore !== null && s.rawScore !== undefined ? Number(s.rawScore) : null;

    if (raw === null) {
      hasMissing = true;
      if (missingPolicy === 'ZERO') enteredWeight += weight;
      continue;
    }
    if (raw < 0 || raw > max) {
      throw new RangeError(`Score ${raw} out of range 0..${max} for component ${c.componentId}`);
    }
    earned += (raw / max) * weight;
    enteredWeight += weight;
  }

  let total;
  if (missingPolicy === 'REWEIGHT' && enteredWeight > 0) {
    total = (earned / enteredWeight) * 100;
  } else {
    total = earned; // weights are expected to sum to 100
  }

  return { total, enteredWeight, hasMissing };
}

/**
 * Map a total to a band in a grading scheme.
 * @param {number} total
 * @param {{roundBeforeGrade:boolean, decimalPlaces:number, bands:Array}} scheme
 */
function assignGrade(total, scheme) {
  // TODO: confirm with registry (questionnaire D1) — is the mark rounded
  // before the letter grade is assigned, or is the grade assigned to the
  // unrounded mark? This decides whether 69.5 is an A or a B.
  const marked = scheme.roundBeforeGrade ? round(total, scheme.decimalPlaces ?? 0) : total;

  // Bands are matched on their lower bound only, taking the highest band the
  // mark reaches. Matching min..max literally leaves gaps: a scale written as
  // 60-69 and 70-100 has no band for an unrounded 69.5, which silently throws
  // on a real student. maxScore is kept for display purposes only.
  const band = [...scheme.bands]
    .sort((a, b) => Number(b.minScore) - Number(a.minScore))
    .find((b) => marked >= Number(b.minScore));
  if (!band) throw new Error(`No grading band covers a mark of ${marked}`);

  return {
    totalScore: round(total, 2),
    displayScore: round(total, scheme.decimalPlaces ?? 0),
    letterGrade: band.letter,
    gradePoint: Number(band.gradePoint),
    isPass: band.isPass,
    countsToGpa: band.countsToGpa !== false,
  };
}

/**
 * Credit-weighted GPA: sum(gradePoint * creditHours) / sum(creditHours).
 * TODO: confirm with registry (questionnaire C1).
 *
 * @param {Array<{gradePoint, creditHours, countsToGpa}>} results
 */
function computeGpa(results, places = 2) {
  const counted = results.filter((r) => r.countsToGpa !== false);
  const credits = counted.reduce((n, r) => n + Number(r.creditHours), 0);
  if (credits === 0) return { gpa: 0, totalCredits: 0, countedCourses: 0 };

  const points = counted.reduce(
    (n, r) => n + Number(r.gradePoint) * Number(r.creditHours),
    0
  );
  return {
    gpa: round(points / credits, places),
    totalCredits: credits,
    countedCourses: counted.length,
  };
}

/**
 * CGPA across every cohort.
 *
 * Repeat and resit handling is the part most systems get wrong.
 * @param {Object} opts
 * @param {'BEST'|'LATEST'|'ALL'} opts.repeatPolicy
 *        TODO: confirm with registry (questionnaire E1 and E4).
 */
function computeCgpa(allResults, opts = {}) {
  const repeatPolicy = opts.repeatPolicy || 'LATEST';
  let considered = allResults.filter((r) => r.countsToGpa !== false);

  if (repeatPolicy !== 'ALL') {
    const byCourse = new Map();
    for (const r of considered) {
      const existing = byCourse.get(r.courseId);
      if (!existing) { byCourse.set(r.courseId, r); continue; }
      const take =
        repeatPolicy === 'BEST'
          ? Number(r.gradePoint) > Number(existing.gradePoint)
          : new Date(r.cohortStart) > new Date(existing.cohortStart);
      if (take) byCourse.set(r.courseId, r);
    }
    considered = [...byCourse.values()];
  }

  return computeGpa(considered);
}

/**
 * The GTMI award scale, transcribed directly from the CTE/CIT/DIT templates.
 * Identical across all three programmes. Use this as the seed data for the
 * GradingScheme/GradingBand rows rather than retyping it elsewhere.
 */
const GTMI_SCALE = {
  name: 'GTMI Standard Award Scale',
  roundBeforeGrade: true, // GTMI rule: a decimal of .5 or above is rounded up, then the grade is assigned
  decimalPlaces: 0,
  bands: [
    { minScore: 96, maxScore: 100, letter: 'A+', award: 'DISTINCTION', isPass: true },
    { minScore: 90, maxScore: 95, letter: 'B+', award: 'CREDIT', isPass: true },
    { minScore: 80, maxScore: 89, letter: 'B', award: 'PASS', isPass: true },
        { minScore: 0, maxScore: 79, letter: 'F', award: 'FAIL', isPass: false },
  ],
};

/**
 * One module's total, exactly as printed on the transcript:
 * Assessment (out of 60) + Exam (out of 40) = Total (out of 100).
 *
 * This is computeTotal() with components already set to
 * { weight: 60, maxScore: 60 } and { weight: 40, maxScore: 40 }, which makes
 * it reduce to a plain sum of the two raw marks — kept as a named wrapper
 * because "assessment plus exam" is how every GTMI staff member will describe
 * it, and the code should read the same way.
 */
function computeModuleTotal(assessmentMark, examMark, opts = {}) {
  // NOTE: at least one mark on a real issued GTMI transcript (CTE, module 2:
  // "Operating System Fundamentals", 50 + 41 = 91) exceeds the exam's stated
  // maximum of 40. This is evidence of exactly the manual-entry error the
  // project exists to catch — record it in your Week 9 accuracy validation
  // rather than silently correcting it here. Out-of-range marks are allowed
  // through with a warning by default; pass strict:true to enforce the caps.
  if (assessmentMark < 0 || assessmentMark > 60) {
    const msg = `Assessment mark ${assessmentMark} out of the documented range 0..60`;
    if (opts.strict) throw new RangeError(msg); else console.warn(msg);
  }
  if (examMark < 0 || examMark > 40) {
    const msg = `Exam mark ${examMark} out of the documented range 0..40`;
    if (opts.strict) throw new RangeError(msg); else console.warn(msg);
  }
  // GTMI rule: any decimal of .5 or above rounds up (89.5 becomes 90), so totals are whole numbers.
  return round(assessmentMark + examMark, 0);
}

/**
 * The AGGREGATE / AVERAGE SCORE row on the transcript: a plain (unweighted)
 * mean of module totals, then banded to give the Overall Award.
 *
 * @param {number[]} moduleTotals
 * @param {{bands:Array, decimalPlaces?:number}} scheme  e.g. GTMI_SCALE
 */
function computeAggregateAward(moduleTotals, scheme = GTMI_SCALE) {
  if (moduleTotals.length === 0) {
    return { aggregate: 0, letterGrade: null, award: null, modulesPassed: 0, modulesTotal: 0 };
  }
  const aggregate = round(
    moduleTotals.reduce((sum, m) => sum + m, 0) / moduleTotals.length,
    scheme.decimalPlaces ?? 0
  );
  const graded = assignGrade(aggregate, { ...scheme, roundBeforeGrade: false });
  const modulesPassed = moduleTotals.filter(
    (m) => assignGrade(m, { ...scheme, roundBeforeGrade: false }).isPass
  ).length;

  return {
    aggregate,
    letterGrade: graded.letterGrade,
    award: scheme.bands.find((b) => b.letter === graded.letterGrade)?.award,
    modulesPassed,
    modulesTotal: moduleTotals.length,
  };
}

module.exports = {
  round, computeTotal, assignGrade, computeGpa, computeCgpa,
  GTMI_SCALE, computeModuleTotal, computeAggregateAward,
};
