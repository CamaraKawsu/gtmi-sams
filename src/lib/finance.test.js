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
  user: { findMany: async () => [{ id: 'u1', fullName: 'Office Admin', email: 'o@x.com' }] },
  student: { findMany: async () => [
    { matricNumber: 'CTE/03/26/001/P', firstName: 'Awa', lastName: 'Jallow', payments: [{ amount: 1750 }, { amount: 1750 }], scholarships: [], cohort: { code: 'CTE Group 1' }, programme: { code: 'CTE', feeStructures: [{ amount: 3500 }] } },
    { matricNumber: 'CTE/03/26/002/P', firstName: 'Bai', lastName: 'Ceesay', payments: [{ amount: 1750 }], scholarships: [], cohort: { code: 'CTE Group 1' }, programme: { code: 'CTE', feeStructures: [{ amount: 3500 }] } },
  ] },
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
  assert.equal(d.summary.applicationFeeTotal, 200);
  assert.equal(d.summary.tuitionTotal, 3500);
  assert.deepEqual(d.summary.byMonth, { '2026-03': 1750, '2026-04': 1750 });
  assert.equal(d.summary.studentsNotSettled, 1);
  assert.equal(d.summary.outstanding, 1750);
  assert.equal(d.balances[0].status, 'SETTLED');
});

test('the workbook has the four sheets, real totals formulas and prints cleanly', async () => {
  const d = await loadFinance(prisma, { from: '2026-01-01', to: '2026-12-31' });
  const wb = await buildFinanceWorkbook(d, { generatedBy: 'o@x.com' });
  const buf = await wb.xlsx.writeBuffer();
  const back = new ExcelJS.Workbook(); await back.xlsx.load(buf);
  assert.deepEqual(back.worksheets.map((w) => w.name), ['Summary', 'Application fees', 'Tuition payments', 'Student balances']);
  const t = back.getWorksheet('Tuition payments');
  assert.equal(t.getCell('A5').value instanceof Date, true);
  const total = t.getRow(7);
  assert.equal(total.getCell(1).value, 'TOTAL');
  assert.match(String(total.getCell(9).value.formula), /^SUM\(I5:I6\)$/);
  assert.equal(t.pageSetup.orientation, 'landscape');
});
