const test = require('node:test');
const assert = require('node:assert');
const ExcelJS = require('exceljs');
const { loadFinance, parseRange } = require('./finance');
const { buildFinanceWorkbook } = require('./financeXlsx');

const prisma = {
  applicant: { findMany: async () => [
    { id: 'aaaaaaaa-0000-4000-8000-000000000001', firstName: 'Awa', lastName: 'Jallow', status: 'ACCEPTED', priorStudy: null, feeBank: 'GTB', feeRef: 'SLIP-1', feeVerifiedAt: new Date('2026-03-02T10:00:00Z'), programme: { code: 'CTE', name: 'CTE' } },
    { id: 'bbbbbbbb-0000-4000-8000-000000000002', firstName: 'Bai', lastName: 'Sowe', status: 'PENDING', priorStudy: 'GTMI', feeBank: null, feeRef: null, feeVerifiedAt: new Date('2026-03-03T10:00:00Z'), programme: { code: 'CIT', name: 'CIT' } }, // no fee applies: not income
  ] },
  auditLog: { findMany: async () => [{ entityId: 'aaaaaaaa-0000-4000-8000-000000000001', actor: { fullName: 'Office Admin', email: 'o@x.com' } }] },
  payment: { findMany: async () => [
    { paidAt: new Date('2026-03-05T00:00:00Z'), amount: 1750, receiptNo: 'R1', branch: 'GTB', bankRec: 'B1', recordedBy: 'u1', student: { matricNumber: 'CTE/03/26/001/P', firstName: 'Awa', lastName: 'Jallow', programme: { code: 'CTE' }, cohort: { code: 'CTE Group 1' } } },
    { paidAt: new Date('2026-04-05T00:00:00Z'), amount: 1750, receiptNo: 'R2', branch: 'GTB', bankRec: null, recordedBy: 'u1', student: { matricNumber: 'CTE/03/26/001/P', firstName: 'Awa', lastName: 'Jallow', programme: { code: 'CTE' }, cohort: { code: 'CTE Group 1' } } },
  ] },
  remedialFee: { findMany: async () => [
    { paidAt: new Date('2026-05-05T00:00:00Z'), amount: 500, kind: 'RESIT', receiptNo: 'RR1', branch: 'Ecobank', bankRec: 'S9', recordedBy: 'u1', student: { matricNumber: 'DIT/03/26/001/P', firstName: 'Lamin', lastName: 'Sanneh', programme: { code: 'DIT' }, cohort: null }, registration: { offering: { course: { title: 'Web Development' } } } },
  ] },
  user: { findMany: async () => [{ id: 'u1', fullName: 'Office Admin', email: 'o@x.com' }] },
  student: { findMany: async () => {
    const prog = (code, fee) => ({ code, name: code, feeStructures: [{ amount: fee }] });
    const pay = (a, r, d, b) => ({ amount: a, receiptNo: r, branch: b || 'GTB', bankRec: 'B' + r, paidAt: new Date(d) });
    return [
      { matricNumber: 'CTE/03/26/001/P', firstName: 'awa', lastName: 'JALLOW', gender: 'Female', phone: '7001', whatsapp: '7002', dateOfBirth: new Date('2000-01-02'), status: 'ACTIVE', payments: [pay(1750, 'R1', '2026-03-05'), pay(1750, 'R2', '2026-04-05')], scholarships: [], cohort: { code: 'CTE Group 1' }, programme: prog('CTE', 3500) },
      { matricNumber: 'CTE/03/26/002/P', firstName: 'Bai', lastName: 'Ceesay', gender: 'Male', phone: '7003', status: 'ACTIVE', payments: [pay(1750, 'R3', '2026-03-06')], scholarships: [], cohort: { code: 'CTE Group 1' }, programme: prog('CTE', 3500) },
      { matricNumber: 'DIT/03/26/001/P', firstName: 'Lamin', lastName: 'Sanneh', gender: 'Male', phone: '7004', status: 'ACTIVE', payments: [pay(4750, 'R4', '2026-03-07'), pay(2000, 'R5', '2026-04-07'), pay(1000, 'R6', '2026-05-07')], scholarships: [], cohort: null, programme: prog('DIT', 9500) },
    ];
  } },
};

test('date range is inclusive and defaults to the current year', () => {
  const r = parseRange('2026-03-01', '2026-03-31');
  assert.equal(r.from, '2026-03-01'); assert.equal(r.end.toISOString(), '2026-03-31T23:59:59.999Z');
  assert.equal(parseRange('bad', undefined, new Date('2026-06-01Z')).from, '2026-01-01');
});

test('ledger counts D200 only where the fee applies, and totals add up', async () => {
  const d = await loadFinance(prisma, { from: '2026-01-01', to: '2026-12-31' });
  assert.equal(d.applicationFees.length, 1);
  assert.equal(d.applicationFees[0].verifiedBy, 'Office Admin');
  assert.equal(d.kpis.applicationFeeTotal, 200);
  assert.equal(d.kpis.tuitionTotal, 3500);
  assert.equal(d.kpis.remedialTotal, 500); assert.equal(d.kpis.remedialCount, 1);
  assert.equal(d.remedial[0].kind, 'Resit'); assert.equal(d.remedial[0].module, 'Web Development');
  assert.equal(d.kpis.totalIncome, 4200, 'D200 + tuition + resit fee');
  assert.equal(d.ledger.length, 3);
  assert.equal(d.ledger[0].surname, 'Jallow'); // JALLOW is capitalised properly
  const awa = d.ledger.find((x) => x.matric.endsWith('001/P') && x.programme === 'CTE');
  assert.equal(awa.name, 'Awa Jallow'); assert.equal(awa.sex, 'F'); assert.equal(awa.contact, '7001/7002'); assert.equal(awa.status, 'SETTLED');
  assert.equal(d.kpis.outstanding, 1750 + 0 + 0 + (9500 - 7750));
  assert.deepEqual(d.byProgramme.map((x) => x.code).sort(), ['CTE', 'DIT']);
  const only = await loadFinance(prisma, { from: '2026-01-01', to: '2026-12-31', programme: 'dit' });
  assert.equal(only.ledger.length, 1); assert.equal(only.programme, 'DIT');
});

test('the workbook: dashboard, ledger layout, per-programme sheets, live formulas', async () => {
  const d = await loadFinance(prisma, { from: '2026-01-01', to: '2026-12-31' });
  const wb = await buildFinanceWorkbook(d, { generatedBy: 'o@x.com' });
  const buf = await wb.xlsx.writeBuffer();
  const back = new ExcelJS.Workbook(); await back.xlsx.load(buf);
  const names = back.worksheets.map((w) => w.name);
  for (const n of ['Dashboard', 'All programmes', 'CTE', 'DIT', 'D200 application fees', 'Tuition journal', 'Resit and repeat fees', 'Outstanding', 'Milestones', 'About this report']) assert.ok(names.includes(n), n);
  const all = back.getWorksheet('All programmes');
  assert.equal(all.getCell('B5').value, 'SURNAME'); assert.equal(all.getCell('Q5').value, 'BALANCE'); assert.equal(all.getCell('R5').value, 'STATUS');
  assert.match(String(all.getCell('Q6').value.formula), /^S6-\(H6\+P6\)$/);
  assert.match(String(all.getCell('R6').value.formula), /SETTLED/);
  const dit = back.getWorksheet('DIT');
  let found = null; dit.eachRow((row) => { if (row.getCell(2).value === 'Sanneh') found = row; });
  assert.ok(found); assert.equal(found.getCell(8).value, 4750); // first payment
  assert.match(String(found.getCell(16).value.formula), /2000\+1000/); // later payments summed
  assert.equal(found.getCell(13).value, 'R5/R6');
  let totals = null; dit.eachRow((row) => { if (row.getCell(2).value === 'ALL TOTAL') totals = row; });
  assert.equal(totals.getCell(5).value.result, 1);
  assert.equal(all.pageSetup.orientation, 'landscape');
});
