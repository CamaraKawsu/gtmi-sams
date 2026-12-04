/**
 * Finance reports for audit and administration.
 *
 * The student ledger follows GTMI's own class fee sheets (one row per student: contact, 1st and later payments with
 * receipt and bank slip numbers, balance, SETTLED / NOT SETTLED). On top of that: the D200 application-fee ledger,
 * a chronological tuition journal, KPIs, payment milestones and breakdowns by programme, class, month and bank.
 * Everything is computed from recorded rows, never from stored totals.
 *
 * Two different questions are answered, and the report keeps them apart:
 *   - Income in the period (date range): money received between "from" and "to".
 *   - Position today: what each student owes, over all payments to date (a class ledger is always cumulative).
 */
const { computeFeeRow } = require('./fee');
const { admissionFeeRequired, APPLICATION_FEE } = require('./policies');
const { referenceOf } = require('./tracking');
const { fullName, properName } = require('./names');

const money = (n) => Math.round(Number(n || 0) * 100) / 100;
const pct = (a, b) => (b > 0 ? Math.round((a / b) * 1000) / 10 : 0);
const sumBy = (rows, f) => money(rows.reduce((t, r) => t + (Number(f(r)) || 0), 0));
const day = (d) => (d ? new Date(d).toISOString().slice(0, 10) : '');

/** Parse ?from=YYYY-MM-DD&to=YYYY-MM-DD (inclusive, UTC = Gambia time). Defaults to the whole of this year. */
function parseRange(from, to, now = new Date()) {
  const ok = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || '')) && !Number.isNaN(new Date(`${s}T00:00:00Z`).getTime());
  const start = ok(from) ? new Date(`${from}T00:00:00.000Z`) : new Date(Date.UTC(now.getUTCFullYear(), 0, 1));
  const end = ok(to) ? new Date(`${to}T23:59:59.999Z`) : new Date(Date.UTC(now.getUTCFullYear(), 11, 31, 23, 59, 59, 999));
  return { start, end, from: start.toISOString().slice(0, 10), to: end.toISOString().slice(0, 10) };
}

const sexOf = (g) => { const c = String(g || '').trim().charAt(0).toUpperCase(); return c === 'M' || c === 'F' ? c : ''; };

async function loadFinance(prisma, { from, to, programme } = {}) {
  const range = parseRange(from, to);
  const want = programme ? String(programme).toUpperCase() : '';
  const [applicants, payments, remedialRows, students] = await Promise.all([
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
    prisma.remedialFee.findMany({
      where: { deletedAt: null, paidAt: { gte: range.start, lte: range.end }, student: { NOT: { matricNumber: { startsWith: 'DEMO/' } } } },
      include: {
        student: { include: { programme: { select: { code: true } }, cohort: { select: { code: true } } } },
        registration: { include: { offering: { include: { course: { select: { title: true } } } } } },
      },
      orderBy: { paidAt: 'asc' },
    }),
    prisma.student.findMany({
      where: { deletedAt: null, NOT: { matricNumber: { startsWith: 'DEMO/' } } }, // demo accounts are never counted as income or debt
      include: {
        payments: { where: { deletedAt: null }, orderBy: { paidAt: 'asc' } },
        scholarships: { where: { deletedAt: null, status: 'ACTIVE' } },
        programme: { include: { feeStructures: { orderBy: { effectiveFrom: 'desc' }, take: 1 } } },
        cohort: { select: { code: true } },
      },
      orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
    }),
  ]);

  // ---- Application fee ledger (D200): only applicants for whom the fee applies; no-fee codes are not income.
  const inProg = (code) => !want || code === want;
  const feeApplicants = applicants.filter((a) => admissionFeeRequired(a.programme.code, a.priorStudy) && inProg(a.programme.code));
  const noFeeApplicants = applicants.filter((a) => !admissionFeeRequired(a.programme.code, a.priorStudy) && inProg(a.programme.code));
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

  // ---- Tuition journal (chronological, in the period).
  const recorders = [...new Set([...payments, ...remedialRows].map((p) => p.recordedBy).filter(Boolean))];
  const users = recorders.length ? await prisma.user.findMany({ where: { id: { in: recorders } }, select: { id: true, fullName: true, email: true } }) : [];
  const userName = Object.fromEntries(users.map((u) => [u.id, u.fullName || u.email]));
  const tuition = payments.filter((p) => inProg(p.student.programme.code)).map((p) => ({
    date: p.paidAt, matric: p.student.matricNumber, name: fullName(p.student), programme: p.student.programme.code,
    class: p.student.cohort ? p.student.cohort.code : '', receiptNo: p.receiptNo || '', bank: p.branch || '', bankRef: p.bankRec || '',
    amount: money(p.amount), recordedBy: userName[p.recordedBy] || '',
  }));

  // ---- Resit and repeat fees (Rules and Regulations sections 12 and 13), kept apart from tuition.
  const KIND_LABEL = { RESIT: 'Resit', REPEAT_MODULE: 'Repeat module', REPEAT_COURSE: 'Repeat course' };
  const remedial = remedialRows.filter((p) => inProg(p.student.programme.code)).map((p) => ({
    date: p.paidAt, matric: p.student.matricNumber, name: fullName(p.student), programme: p.student.programme.code,
    class: p.student.cohort ? p.student.cohort.code : '', kind: KIND_LABEL[p.kind] || p.kind,
    module: p.registration && p.registration.offering && p.registration.offering.course ? p.registration.offering.course.title : 'Whole course',
    receiptNo: p.receiptNo || '', bank: p.branch || '', bankRef: p.bankRec || '', amount: money(p.amount), recordedBy: userName[p.recordedBy] || '',
  }));

  // ---- Student ledger: GTMI's class fee sheet, one row per student, cumulative over all payments to date.
  const ledger = students.filter((s) => inProg(s.programme.code)).map((s) => {
    const fs = s.programme.feeStructures[0];
    const pays = (s.payments || []).map((p) => ({
      amount: money(p.amount), receiptNo: p.receiptNo || '', bank: p.branch || '', bankRef: p.bankRec || '', date: p.paidAt || null,
    }));
    const sponsored = (s.scholarships || []).length > 0;
    const base = {
      programme: s.programme.code, programmeName: s.programme.name || s.programme.code, class: s.cohort ? s.cohort.code : '(no class yet)',
      matric: s.matricNumber, surname: properName(s.lastName), givenNames: [s.firstName, s.middleName].map(properName).filter(Boolean).join(' '),
      name: fullName(s), sex: sexOf(s.gender), dob: s.dateOfBirth || null,
      contact: [...new Set([s.phone, s.whatsapp].map((x) => String(x || '').trim()).filter(Boolean))].join('/'),
      studentStatus: s.status || 'ACTIVE', sponsored, payments: pays,
    };
    if (!fs) return { ...base, fee: null, paid: money(pays.reduce((t, p) => t + p.amount, 0)), balance: null, status: 'NO FEE SET', percent: 0 };
    const row = computeFeeRow(s.payments || [], fs.amount, sponsored);
    return { ...base, fee: money(fs.amount), paid: row.totalPaid, balance: row.balance, status: row.status, percent: pct(row.totalPaid, Number(fs.amount)) };
  });
  const feed = ledger.filter((r) => r.fee != null && r.studentStatus !== 'WITHDRAWN'); // students who owe a fee

  // ---- Breakdown helpers.
  const position = (rows) => {
    const expected = sumBy(rows, (r) => r.fee), collected = sumBy(rows, (r) => Math.min(r.paid, r.fee));
    const owing = rows.filter((r) => r.status === 'NOT SETTLED');
    return {
      students: rows.length, expected, collected, collectionRate: pct(collected, expected),
      outstanding: sumBy(owing, (r) => r.balance), sponsoredBalance: sumBy(rows.filter((r) => r.status === 'SPONSORED'), (r) => r.balance),
      settled: rows.filter((r) => r.status === 'SETTLED').length, sponsored: rows.filter((r) => r.status === 'SPONSORED').length,
      notSettled: owing.length,
      notStarted: rows.filter((r) => r.paid <= 0).length,
      below50: rows.filter((r) => r.paid > 0 && r.percent < 50).length,
      from50: rows.filter((r) => r.percent >= 50 && r.status !== 'SETTLED').length,
      reached50: rows.filter((r) => r.percent >= 50).length,
    };
  };
  const incomeIn = (code) => {
    const t = tuition.filter((r) => r.programme === code), a = applicationFees.filter((r) => r.programme === code);
    const rem = remedial.filter((r) => r.programme === code);
    return { tuition: sumBy(t, (r) => r.amount), applicationFees: sumBy(a, (r) => r.amount), remedial: sumBy(rem, (r) => r.amount), payments: t.length, applications: a.length };
  };
  const codes = [...new Set([...feed.map((r) => r.programme), ...tuition.map((r) => r.programme), ...remedial.map((r) => r.programme), ...applicationFees.map((r) => r.programme), ...ledger.map((r) => r.programme)])].sort();
  const names = {}; for (const r of ledger) names[r.programme] = r.programmeName;
  for (const a of applicants) names[a.programme.code] = names[a.programme.code] || a.programme.name || a.programme.code;

  const byProgramme = codes.map((code) => {
    const rows = feed.filter((r) => r.programme === code), inc = incomeIn(code), pos = position(rows);
    return { code, name: names[code] || code, ...pos, tuitionIncome: inc.tuition, applicationFeeIncome: inc.applicationFees, remedialIncome: inc.remedial, income: money(inc.tuition + inc.applicationFees + inc.remedial), payments: inc.payments, applications: inc.applications };
  });
  const classKeys = [...new Set(feed.map((r) => `${r.programme}|${r.class}`))].sort();
  const byClass = classKeys.map((k) => {
    const [code, cls] = k.split('|'); const rows = feed.filter((r) => r.programme === code && r.class === cls);
    return { programme: code, class: cls, ...position(rows) };
  });

  const byMonthMap = {};
  const bump = (m, key, amt) => { byMonthMap[m] = byMonthMap[m] || { month: m, applicationFees: 0, tuition: 0, remedial: 0 }; byMonthMap[m][key] = money(byMonthMap[m][key] + amt); };
  for (const r of tuition) bump(new Date(r.date).toISOString().slice(0, 7), 'tuition', r.amount);
  for (const r of applicationFees) bump(new Date(r.date).toISOString().slice(0, 7), 'applicationFees', r.amount);
  for (const r of remedial) bump(new Date(r.date).toISOString().slice(0, 7), 'remedial', r.amount);
  const byMonth = Object.values(byMonthMap).sort((a, b) => a.month.localeCompare(b.month)).map((m) => ({ ...m, total: money(m.applicationFees + m.tuition + m.remedial) }));

  const bankMap = {};
  const bank = (raw, key, amt) => {
    const label = String(raw || '').trim() || 'Not recorded'; const k = label.toUpperCase();
    bankMap[k] = bankMap[k] || { bank: label, applicationFees: 0, tuition: 0, remedial: 0, count: 0 };
    bankMap[k][key] = money(bankMap[k][key] + amt); bankMap[k].count += 1;
  };
  for (const r of tuition) bank(r.bank, 'tuition', r.amount);
  for (const r of applicationFees) bank(r.bank, 'applicationFees', r.amount);
  for (const r of remedial) bank(r.bank, 'remedial', r.amount);
  const byBank = Object.values(bankMap).map((b) => ({ ...b, total: money(b.applicationFees + b.tuition + b.remedial) })).sort((a, b) => b.total - a.total);

  // ---- KPIs and milestones.
  const all = position(feed);
  const appTotal = sumBy(applicationFees, (r) => r.amount), tuiTotal = sumBy(tuition, (r) => r.amount), remTotal = sumBy(remedial, (r) => r.amount);
  const admitted = applicationFees.filter((r) => r.outcome === 'Admitted').length;
  const debtors = feed.filter((r) => r.status === 'NOT SETTLED').sort((a, b) => b.balance - a.balance);
  const top = [...byProgramme].sort((a, b) => b.income - a.income)[0];
  const dates = tuition.map((r) => new Date(r.date).getTime()).filter(Boolean);
  const kpis = {
    totalIncome: money(appTotal + tuiTotal + remTotal), remedialTotal: remTotal, remedialCount: remedial.length, applicationFeeTotal: appTotal, applicationFeeCount: applicationFees.length, tuitionTotal: tuiTotal, tuitionCount: tuition.length,
    averagePayment: tuition.length ? money(tuiTotal / tuition.length) : 0, largestPayment: tuition.length ? Math.max(...tuition.map((r) => r.amount)) : 0,
    ...all,
    averagePaidPerStudent: all.students ? money(all.collected / all.students) : 0,
    averageBalancePerDebtor: debtors.length ? money(all.outstanding / debtors.length) : 0,
    largestBalance: debtors[0] ? { name: debtors[0].name, matric: debtors[0].matric, balance: debtors[0].balance } : null,
    paidInTwoOrMoreInstalments: feed.filter((r) => r.payments.length >= 2).length,
    feeVerified: applicationFees.length, admitted, admissionRate: pct(admitted, applicationFees.length), noFeeAdmissions: noFeeApplicants.length,
    topProgramme: top && top.income > 0 ? { code: top.code, income: top.income, share: pct(top.income, money(appTotal + tuiTotal + remTotal)) } : null,
    firstPayment: dates.length ? day(Math.min(...dates)) : '', lastPayment: dates.length ? day(Math.max(...dates)) : '',
  };
  const levels = [25, 50, 75, 100];
  const milestone = (rows) => {
    const p = position(rows);
    return {
      students: p.students, collectionRate: p.collectionRate,
      collection: levels.map((l) => ({ level: l, reached: p.collectionRate >= l })),
      studentSteps: { notStarted: p.notStarted, below50: p.below50, from50: p.from50, settled: p.settled + p.sponsored },
    };
  };
  const milestones = { overall: milestone(feed), byProgramme: Object.fromEntries(codes.map((c) => [c, milestone(feed.filter((r) => r.programme === c))])) };

  // Kept for the first version of the screen and the old tests.
  const summary = {
    applicationFeeCount: kpis.applicationFeeCount, applicationFeeTotal: appTotal, tuitionCount: kpis.tuitionCount, tuitionTotal: tuiTotal,
    outstanding: all.outstanding, studentsNotSettled: all.notSettled,
    byProgramme: Object.fromEntries(byProgramme.filter((p) => p.tuitionIncome > 0).map((p) => [p.code, p.tuitionIncome])),
    byMonth: Object.fromEntries(byMonth.filter((m) => m.tuition > 0).map((m) => [m.month, m.tuition])),
  };

  return {
    range: { from: range.from, to: range.to }, programme: want, programmes: codes.map((c) => ({ code: c, name: names[c] || c })),
    summary, kpis, byProgramme, byClass, byMonth, byBank, milestones,
    applicationFees, tuition, remedial, ledger, balances: ledger,
  };
}

module.exports = { loadFinance, parseRange };
