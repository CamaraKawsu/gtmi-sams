/**
 * Finance reports for audit and administration: the D200 application-fee ledger, the tuition-payments
 * ledger and each student's balance. Everything is computed from recorded rows, never stored totals.
 */
const { computeFeeRow } = require('./fee');
const { admissionFeeRequired, APPLICATION_FEE } = require('./policies');
const { referenceOf } = require('./tracking');
const { fullName } = require('./names');

const money = (n) => Math.round(Number(n || 0) * 100) / 100;

/** Parse ?from=YYYY-MM-DD&to=YYYY-MM-DD (inclusive, UTC = Gambia time). Defaults to the whole of this year. */
function parseRange(from, to, now = new Date()) {
  const ok = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || '')) && !Number.isNaN(new Date(`${s}T00:00:00Z`).getTime());
  const start = ok(from) ? new Date(`${from}T00:00:00.000Z`) : new Date(Date.UTC(now.getUTCFullYear(), 0, 1));
  const end = ok(to) ? new Date(`${to}T23:59:59.999Z`) : new Date(Date.UTC(now.getUTCFullYear(), 11, 31, 23, 59, 59, 999));
  return { start, end, from: start.toISOString().slice(0, 10), to: end.toISOString().slice(0, 10) };
}

async function loadFinance(prisma, { from, to } = {}) {
  const range = parseRange(from, to);
  const [applicants, payments, students] = await Promise.all([
    prisma.applicant.findMany({
      where: { feeVerifiedAt: { gte: range.start, lte: range.end } },
      include: { programme: { select: { code: true, name: true } } },
      orderBy: { feeVerifiedAt: 'asc' },
    }),
    prisma.payment.findMany({
      where: { deletedAt: null, paidAt: { gte: range.start, lte: range.end } },
      include: { student: { include: { programme: { select: { code: true } }, cohort: { select: { code: true } } } } },
      orderBy: { paidAt: 'asc' },
    }),
    prisma.student.findMany({
      where: { deletedAt: null },
      include: {
        payments: { where: { deletedAt: null } },
        scholarships: { where: { deletedAt: null, status: 'ACTIVE' } },
        programme: { include: { feeStructures: { orderBy: { effectiveFrom: 'desc' }, take: 1 } } },
        cohort: { select: { code: true } },
      },
      orderBy: { matricNumber: 'asc' },
    }),
  ]);

  // Application fee: only applicants for whom it applies (no-fee codes are issued automatically and are not income).
  const feeApplicants = applicants.filter((a) => admissionFeeRequired(a.programme.code, a.priorStudy));
  const ids = feeApplicants.map((a) => a.id);
  const verifiedBy = {};
  if (ids.length) {
    const audits = await prisma.auditLog.findMany({
      where: { action: 'FEE_VERIFIED', entityId: { in: ids } },
      include: { actor: { select: { fullName: true, email: true } } },
    });
    for (const x of audits) verifiedBy[x.entityId] = x.actor ? (x.actor.fullName || x.actor.email) : '';
  }
  const applicationFees = feeApplicants.map((a) => ({
    date: a.feeVerifiedAt, reference: referenceOf(a.id), name: fullName(a), programme: a.programme.code,
    bank: a.feeBank || '', bankRef: a.feeRef || '', amount: APPLICATION_FEE,
    outcome: a.status === 'ACCEPTED' ? 'Admitted' : a.status === 'REJECTED' ? 'Not admitted' : 'Pending',
    verifiedBy: verifiedBy[a.id] || '',
  }));

  const recorders = [...new Set(payments.map((p) => p.recordedBy).filter(Boolean))];
  const users = recorders.length ? await prisma.user.findMany({ where: { id: { in: recorders } }, select: { id: true, fullName: true, email: true } }) : [];
  const userName = Object.fromEntries(users.map((u) => [u.id, u.fullName || u.email]));
  const tuition = payments.map((p) => ({
    date: p.paidAt, matric: p.student.matricNumber, name: fullName(p.student), programme: p.student.programme.code,
    class: p.student.cohort ? p.student.cohort.code : '', receiptNo: p.receiptNo || '', bank: p.branch || '', bankRef: p.bankRec || '',
    amount: money(p.amount), recordedBy: userName[p.recordedBy] || '',
  }));

  const balances = students.map((s) => {
    const fs = s.programme.feeStructures[0];
    if (!fs) return { matric: s.matricNumber, name: fullName(s), programme: s.programme.code, class: s.cohort ? s.cohort.code : '', fee: null, paid: money(s.payments.reduce((t, p) => t + Number(p.amount), 0)), balance: null, status: 'NO FEE SET' };
    const row = computeFeeRow(s.payments, fs.amount, s.scholarships.length > 0);
    return { matric: s.matricNumber, name: fullName(s), programme: s.programme.code, class: s.cohort ? s.cohort.code : '', fee: money(fs.amount), paid: row.totalPaid, balance: row.balance, status: row.status };
  });

  const sum = (rows, k) => money(rows.reduce((t, r) => t + (Number(r[k]) || 0), 0));
  const byProgramme = {};
  for (const r of tuition) byProgramme[r.programme] = money((byProgramme[r.programme] || 0) + r.amount);
  const byMonth = {};
  for (const r of tuition) { const m = new Date(r.date).toISOString().slice(0, 7); byMonth[m] = money((byMonth[m] || 0) + r.amount); }
  const summary = {
    applicationFeeCount: applicationFees.length, applicationFeeTotal: sum(applicationFees, 'amount'),
    tuitionCount: tuition.length, tuitionTotal: sum(tuition, 'amount'),
    outstanding: money(balances.filter((b) => b.balance > 0 && b.status === 'NOT SETTLED').reduce((t, b) => t + b.balance, 0)),
    studentsNotSettled: balances.filter((b) => b.status === 'NOT SETTLED').length,
    byProgramme, byMonth,
  };
  return { range: { from: range.from, to: range.to }, summary, applicationFees, tuition, balances };
}

module.exports = { loadFinance, parseRange };
