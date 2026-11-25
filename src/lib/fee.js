/**
 * Fee / payment logic — BONUS, NOT REQUIRED FOR SUBMISSION.
 *
 * Section 5 of the FYP proposal explicitly lists "fee and financial
 * management" as out of scope, to keep the core system deliverable within
 * the project timeline. This module is kept, tested, and working because it was
 * already built and validated against real data, but it is not part of the
 * marked deliverable and should not be demoed as a core feature or take time
 * away from the grading engine, attendance, results, or transcript work.
 * Treat it as something to show only if everything in Section 5's "Core"
 * list is finished early with time to spare.
 *
 * Rebuilt from GTMI's real Fee Sheet and Payment Dashboard workbook (DIT
 * Class Group 4). The spreadsheet hardcodes exactly two payment slots per
 * student — "Payment 1" and "Payment 2" — which is an Excel layout
 * limitation, not a business rule: this module works over an unlimited list
 * of payments instead, and reduces to the spreadsheet's own arithmetic when
 * there happen to be only one or two.
 *
 * Like grading.js, this is a pure function with no database access, so it
 * can be tested directly against real figures from the workbook.
 */

const { round } = require('./grading');

/** TOTAL PAID (col Q) = sum of every recorded payment. */
function computeTotalPaid(payments) {
  return round(payments.reduce((sum, p) => sum + Number(p.amount), 0), 2);
}

/** BALANCE (col R) = fee − total paid. Negative means the student has
 *  overpaid (the sheet calls this a credit balance). */
function computeBalance(totalPaid, feeAmount) {
  return round(Number(feeAmount) - totalPaid, 2);
}

/**
 * STATUS (col S), reproducing the sheet's own documented rule and its exact
 * precedence, confirmed against real rows in the workbook:
 *
 *   1. SETTLED   if totalPaid >= feeAmount
 *   2. SPONSORED if the student has an active scholarship/sponsorship —
 *      even if a balance remains (confirmed: a sponsored student on the real
 *      sheet shows SPONSORED with a balance of 500, not NOT SETTLED)
 *   3. NOT SETTLED otherwise
 *
 * On the real spreadsheet, "sponsored" is inferred from a "C/o <body>" note
 * typed into the contact-number cell — a workaround forced by the sheet
 * having no dedicated sponsorship field. This schema instead has a real
 * Scholarship record, so isSponsored should be computed from an active
 * Scholarship row rather than parsed out of free text.
 */
function computeFeeStatus(totalPaid, feeAmount, isSponsored) {
  if (totalPaid >= Number(feeAmount)) return 'SETTLED';
  if (isSponsored) return 'SPONSORED';
  return 'NOT SETTLED';
}

/** Convenience wrapper combining all three, exactly as the sheet's row does. */
function computeFeeRow(payments, feeAmount, isSponsored) {
  const totalPaid = computeTotalPaid(payments);
  const balance = computeBalance(totalPaid, feeAmount);
  const status = computeFeeStatus(totalPaid, feeAmount, isSponsored);
  return { totalPaid, balance, status };
}

/**
 * Dashboard KPIs, reproducing the Payment Dashboard sheet's summary block.
 * @param {Array<{totalPaid:number, status:string}>} rows  one per student, from computeFeeRow
 * @param {number} feeAmount
 */
function computeDashboardSummary(rows, feeAmount) {
  const enrolled = rows.length;
  const feeCollected = round(rows.reduce((sum, r) => sum + r.totalPaid, 0), 2);
  const feeExpected = round(enrolled * Number(feeAmount), 2);
  const outstanding = round(feeExpected - feeCollected, 2);
  // The sheet's own formula: collected / (enrolled * fee) — note this is
  // NOT collected / expected-from-non-sponsored-only, so a fully sponsored
  // cohort will show a low collection rate. That is how GTMI's own sheet
  // computes it; kept identical rather than "corrected".
  const collectionRate = enrolled > 0 ? round(feeCollected / feeExpected, 4) : 0;

  return {
    enrolled,
    feeCollected,
    outstanding,
    collectionRate,
    fullySettled: rows.filter((r) => r.status === 'SETTLED').length,
    notSettled: rows.filter((r) => r.status === 'NOT SETTLED').length,
    sponsored: rows.filter((r) => r.status === 'SPONSORED').length,
  };
}

// Attendance rules now live in ./attendance.js; re-exported so existing
// imports and tests keep working.
const { computeAttendancePercentage } = require('./attendance');

module.exports = {
  computeTotalPaid, computeBalance, computeFeeStatus, computeFeeRow,
  computeDashboardSummary, computeAttendancePercentage,
};
