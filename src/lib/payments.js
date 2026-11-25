/**
 * Entry payment rule (GTMI Rule 6.1): a student may join a class only after
 * paying at least 50% of the tuition fee. GTMI takes no cash: the fee is paid
 * into an official GTMI bank account, and the proof is the BANK DEPOSIT SLIP OR
 * TRANSFER REFERENCE, which the admissions office checks against the bank record.
 */
const { MIN_PAYMENT_PERCENT } = require('./policies');
const { round } = require('./grading');

const fmt = (n) => Number(n).toLocaleString('en-GB', { maximumFractionDigits: 2 });
const bad = (message, status = 409) => Object.assign(new Error(message), { status });

/** Smallest payment that secures a place. */
const minimumRequired = (feeAmount, percent = MIN_PAYMENT_PERCENT) => round(Number(feeAmount) * percent / 100, 2);

/**
 * Pure check. `payment` is the new payment being recorded (or undefined when
 * only earlier payments count). Returns { required, paidAfter }; throws an
 * error with a plain-language message otherwise.
 */
function checkEntryPayment({ feeAmount, currency = 'GMD', alreadyPaid = 0, payment, now = new Date() }) {
  if (!feeAmount) throw bad('No fee has been set for this programme yet. Set the fee on the Programmes screen first.');
  const required = minimumRequired(feeAmount);
  const need = `at least ${fmt(required)} ${currency} (${MIN_PAYMENT_PERCENT}% of ${fmt(feeAmount)} ${currency})`;

  let paid = Number(alreadyPaid);
  if (payment) {
    const amount = Number(payment.amount);
    if (!Number.isFinite(amount) || amount <= 0) throw bad(`Enter the amount paid. A student needs ${need} paid before joining a class.`, 400);
    if (!String(payment.receiptNo || '').trim()) {
      throw bad('Enter the bank deposit slip or transfer reference. It is the proof of payment, checked against the bank record.');
    }
    const when = payment.paidAt ? new Date(payment.paidAt) : now;
    if (Number.isNaN(when.getTime())) throw bad('The payment date is not valid.', 400);
    if (when.getTime() > now.getTime() + 24 * 3600 * 1000) throw bad('The payment date cannot be in the future.', 400);
    paid += amount;
  }
  if (paid < required) {
    throw bad(`${fmt(paid)} of ${fmt(feeAmount)} ${currency} has been paid. A student needs ${need} paid, with its bank slip reference, before joining a class.`);
  }
  return { required, paidAfter: round(paid, 2) };
}

async function latestFee(db, programmeId) {
  return db.feeStructure.findFirst({ where: { programmeId }, orderBy: { effectiveFrom: 'desc' } });
}

async function totalPaid(db, studentId) {
  const rows = await db.payment.findMany({ where: { studentId, deletedAt: null }, select: { amount: true } });
  return round(rows.reduce((n, p) => n + Number(p.amount), 0), 2);
}

/** Check and record the entry payment for a student who is being placed in a class. */
async function recordEntryPayment(db, { studentId, programmeId, payment, userId }) {
  const fee = await latestFee(db, programmeId);
  const result = checkEntryPayment({ feeAmount: fee && Number(fee.amount), currency: fee?.currency, payment });
  await db.payment.create({
    data: {
      studentId, feeStructureId: fee.id, amount: Number(payment.amount),
      receiptNo: String(payment.receiptNo).trim(), branch: payment.branch || null,
      bankRec: payment.bankRec || null, paidAt: payment.paidAt ? new Date(payment.paidAt) : new Date(), recordedBy: userId,
    },
  });
  return { ...result, fee: { amount: Number(fee.amount), currency: fee.currency } };
}

/** Same rule for a student who already has payments on record (moving into a class). */
async function assertAlreadyPaidEnough(db, { studentId, programmeId }) {
  const fee = await latestFee(db, programmeId);
  return checkEntryPayment({ feeAmount: fee && Number(fee.amount), currency: fee?.currency, alreadyPaid: await totalPaid(db, studentId) });
}

module.exports = { minimumRequired, checkEntryPayment, latestFee, totalPaid, recordEntryPayment, assertAlreadyPaidEnough };
