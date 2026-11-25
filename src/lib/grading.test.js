const test = require('node:test');
const assert = require('node:assert');
const {
  round, computeTotal, assignGrade, computeGpa, computeCgpa,
  GTMI_SCALE, computeModuleTotal, computeAggregateAward,
} = require('./grading');

// ───────────────────────────── GTMI award-based model
// Validated directly against the official transcript samples in
// GTMI_Transcripts_All_Levels.xlsx. If these ever fail after an edit to
// grading.js, the engine no longer matches a real issued transcript — treat
// that as a hard stop, not a test to adjust.

test('module total is assessment plus exam, matching the printed transcript', () => {
  // DIT transcript, module 1: Computer Systems & Networks — 55 + 36 = 91
  assert.strictEqual(computeModuleTotal(55, 36), 91);
  // CTE transcript, module 3: Word Processing — 60 + 40 = 100
  assert.strictEqual(computeModuleTotal(60, 40), 100);
});

test('strict mode rejects a mark outside its printed maximum', () => {
  assert.throws(() => computeModuleTotal(61, 30, { strict: true }), RangeError); // assessment max is 60
  assert.throws(() => computeModuleTotal(50, 45, { strict: true }), RangeError); // exam max is 40
});

test('default mode allows an out-of-range mark through (matches real GTMI data)', () => {
  // CTE transcript, module 2: printed as 50 + 41 = 91, even though the exam
  // maximum is documented as 40. The engine reproduces the printed total
  // rather than masking a real data-entry error.
  assert.strictEqual(computeModuleTotal(50, 41), 91);
});

test('every band on the real transcripts maps to the documented letter and award', () => {
  const cases = [
    [96, 'A+', 'DISTINCTION'], [100, 'A+', 'DISTINCTION'],
    [90, 'B+', 'CREDIT'], [95, 'B+', 'CREDIT'],
    [80, 'B', 'PASS'], [89, 'B', 'PASS'],
    [0, 'F', 'FAIL'], [79, 'F', 'FAIL'],
  ];
  for (const [mark, letter] of cases) {
    assert.strictEqual(assignGrade(mark, { ...GTMI_SCALE, roundBeforeGrade: false }).letterGrade, letter, `mark ${mark}`);
  }
});

test('DIT transcript sample: five module totals reproduce the printed aggregate and award', () => {
  // Straight from the DIT / CIT sample transcript.
  const totals = [
    computeModuleTotal(55, 36), // 91
    computeModuleTotal(59, 39), // 98
    computeModuleTotal(60, 39), // 99
    computeModuleTotal(58, 39), // 97
    computeModuleTotal(50, 32), // 82
  ];
  const result = computeAggregateAward(totals);
  assert.strictEqual(result.aggregate, 93);  // 93.4 rounded: whole numbers on the 2026 transcripts
  assert.strictEqual(result.letterGrade, 'B+');       // printed: A
  assert.strictEqual(result.award, 'CREDIT');        // printed: CREDIT
  assert.strictEqual(result.modulesPassed, 5);       // printed: 5 / 5 MODULES PASSED
  assert.strictEqual(result.modulesTotal, 5);
});

test('CTE transcript sample: seven module totals reproduce the printed aggregate and award', () => {
  const totals = [
    computeModuleTotal(58, 38), // 96
    computeModuleTotal(50, 41), // 91
    computeModuleTotal(60, 40), // 100
    computeModuleTotal(50, 42), // 92
    computeModuleTotal(45, 44), // 89
    computeModuleTotal(60, 40), // 100
    computeModuleTotal(50, 46), // 96
  ];
  const result = computeAggregateAward(totals);
  assert.strictEqual(result.aggregate, 95); // 94.9 rounded
  assert.strictEqual(result.letterGrade, 'B+'); // printed: A
  assert.strictEqual(result.award, 'CREDIT');  // printed: CREDIT
  assert.strictEqual(result.modulesPassed, 7); // printed: 7 / 7 MODULES PASSED
});

test('a student with a failing module still gets a correct aggregate', () => {
  const totals = [computeModuleTotal(10, 10), computeModuleTotal(55, 40)]; // 20, 95
  const result = computeAggregateAward(totals);
  assert.strictEqual(result.aggregate, 58); // 57.5 rounds up
  assert.strictEqual(result.award, 'FAIL'); // aggregate itself falls in 0-79
  assert.strictEqual(result.modulesPassed, 1);
  assert.strictEqual(result.modulesTotal, 2);
});

test('an empty module list does not crash', () => {
  const result = computeAggregateAward([]);
  assert.strictEqual(result.aggregate, 0);
  assert.strictEqual(result.award, null);
});

// ───────────────────────────── generic engine (kept for possible
// university-style partner programmes; DIT/CIT/CTE do not use GPA/CGPA)

// A placeholder scale. REPLACE with GTMI's real scale once the registry
// returns the questionnaire, then re-run these tests.
const scheme = {
  roundBeforeGrade: true,
  decimalPlaces: 0,
  bands: [
    { minScore: 70, maxScore: 100, letter: 'A', gradePoint: 5, isPass: true },
    { minScore: 60, maxScore: 69, letter: 'B', gradePoint: 4, isPass: true },
    { minScore: 50, maxScore: 59, letter: 'C', gradePoint: 3, isPass: true },
    { minScore: 45, maxScore: 49, letter: 'D', gradePoint: 2, isPass: true },
    { minScore: 40, maxScore: 44, letter: 'E', gradePoint: 1, isPass: true },
    { minScore: 0, maxScore: 39, letter: 'F', gradePoint: 0, isPass: false },
  ],
};

const components = [
  { componentId: 'q1', weight: 10, maxScore: 20 },
  { componentId: 'as', weight: 20, maxScore: 100 },
  { componentId: 'ex', weight: 70, maxScore: 100 },
];

test('rounds half away from zero', () => {
  assert.strictEqual(round(69.5), 70);
  assert.strictEqual(round(0.5), 1);
  assert.strictEqual(round(2.675, 2), 2.68); // the classic float trap
});

test('weights components by their own max score', () => {
  const { total } = computeTotal(components, [
    { componentId: 'q1', rawScore: 15 },  // 15/20 -> 7.5
    { componentId: 'as', rawScore: 80 },  // 80/100 -> 16
    { componentId: 'ex', rawScore: 60 },  // 60/100 -> 42
  ]);
  assert.strictEqual(round(total, 2), 65.5);
});

test('a full mark in every component gives exactly 100', () => {
  const { total } = computeTotal(components, [
    { componentId: 'q1', rawScore: 20 },
    { componentId: 'as', rawScore: 100 },
    { componentId: 'ex', rawScore: 100 },
  ]);
  assert.strictEqual(round(total, 2), 100);
});

test('a missing score is not the same as zero', () => {
  const zeroed = computeTotal(components, [
    { componentId: 'q1', rawScore: 20 },
    { componentId: 'as', rawScore: null },
    { componentId: 'ex', rawScore: 100 },
  ], { missingPolicy: 'ZERO' });

  const reweighted = computeTotal(components, [
    { componentId: 'q1', rawScore: 20 },
    { componentId: 'as', rawScore: null },
    { componentId: 'ex', rawScore: 100 },
  ], { missingPolicy: 'REWEIGHT' });

  assert.strictEqual(round(zeroed.total, 2), 80);
  assert.strictEqual(round(reweighted.total, 2), 100);
  assert.ok(zeroed.hasMissing);
});

test('rejects a score above the component maximum', () => {
  assert.throws(
    () => computeTotal(components, [{ componentId: 'q1', rawScore: 25 }]),
    RangeError
  );
});

test('the boundary case that decides real grades: 69.5', () => {
  const rounded = assignGrade(69.5, scheme);
  assert.strictEqual(rounded.letterGrade, 'A');

  const unrounded = assignGrade(69.5, { ...scheme, roundBeforeGrade: false });
  assert.strictEqual(unrounded.letterGrade, 'B');
});

test('every band boundary maps to the expected letter', () => {
  const cases = [[100,'A'],[70,'A'],[69,'B'],[60,'B'],[59,'C'],[50,'C'],[49,'D'],[45,'D'],[44,'E'],[40,'E'],[39,'F'],[0,'F']];
  for (const [mark, letter] of cases) {
    assert.strictEqual(assignGrade(mark, scheme).letterGrade, letter, `mark ${mark}`);
  }
});

test('GPA is weighted by credit hours, not a plain average', () => {
  const { gpa } = computeGpa([
    { gradePoint: 5, creditHours: 4 }, // 20
    { gradePoint: 2, creditHours: 1 }, // 2
  ]);
  assert.strictEqual(gpa, 4.4); // 22/5, not 3.5
});

test('audited courses stay out of the GPA denominator', () => {
  const { gpa, totalCredits } = computeGpa([
    { gradePoint: 5, creditHours: 3 },
    { gradePoint: 0, creditHours: 3, countsToGpa: false },
  ]);
  assert.strictEqual(gpa, 5);
  assert.strictEqual(totalCredits, 3);
});

test('a student with no counted courses gets 0, not a crash', () => {
  assert.strictEqual(computeGpa([]).gpa, 0);
});

test('a resit replaces the failed attempt under the LATEST policy', () => {
  const results = [
    { courseId: 'c1', gradePoint: 0, creditHours: 3, cohortStart: '2025-09-01' },
    { courseId: 'c1', gradePoint: 4, creditHours: 3, cohortStart: '2026-02-01' },
  ];
  assert.strictEqual(computeCgpa(results, { repeatPolicy: 'LATEST' }).gpa, 4);
  assert.strictEqual(computeCgpa(results, { repeatPolicy: 'BEST' }).gpa, 4);
  assert.strictEqual(computeCgpa(results, { repeatPolicy: 'ALL' }).gpa, 2);
});

test('a lower resit grade still replaces under LATEST but not under BEST', () => {
  const results = [
    { courseId: 'c1', gradePoint: 5, creditHours: 3, cohortStart: '2025-09-01' },
    { courseId: 'c1', gradePoint: 3, creditHours: 3, cohortStart: '2026-02-01' },
  ];
  assert.strictEqual(computeCgpa(results, { repeatPolicy: 'LATEST' }).gpa, 3);
  assert.strictEqual(computeCgpa(results, { repeatPolicy: 'BEST' }).gpa, 5);
});

test('rounding rule: a decimal of .5 or above rounds up before grading', () => {
  const { computeModuleTotal, assignGrade, GTMI_SCALE } = require('./grading');
  assert.strictEqual(computeModuleTotal(50, 39.5), 90);   // 89.5 -> 90 (Credit, not Pass)
  assert.strictEqual(computeModuleTotal(50, 39.4), 89);   // 89.4 -> 89
  assert.strictEqual(assignGrade(computeModuleTotal(55.5, 40), GTMI_SCALE).letterGrade, 'A+'); // 95.5 -> 96 = Distinction
});
