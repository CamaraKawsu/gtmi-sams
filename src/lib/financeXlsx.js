/** Builds the finance workbook: ready to file, print or hand to an auditor. */
const ExcelJS = require('exceljs');

const NAVY = 'FF12203A';
const MONEY = '#,##0.00';
const DATE = 'dd mmm yyyy';

function sheet(wb, name, title, subtitle, columns, rows, { totals = [] } = {}) {
  const ws = wb.addWorksheet(name, { views: [{ state: 'frozen', ySplit: 4 }], pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9, margins: { left: 0.4, right: 0.4, top: 0.7, bottom: 0.7, header: 0.3, footer: 0.3 } } });
  ws.headerFooter.oddFooter = '&L&8GTMI Student Administration, confidential&C&8Page &P of &N&R&8Printed &D';
  ws.mergeCells(1, 1, 1, columns.length);
  ws.getCell(1, 1).value = title; ws.getCell(1, 1).font = { bold: true, size: 14, color: { argb: NAVY } };
  ws.mergeCells(2, 1, 2, columns.length);
  ws.getCell(2, 1).value = subtitle; ws.getCell(2, 1).font = { size: 10, color: { argb: 'FF555555' } };
  const head = ws.getRow(4);
  columns.forEach((c, i) => {
    const cell = head.getCell(i + 1);
    cell.value = c.header; cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: NAVY } };
    cell.alignment = { vertical: 'middle', wrapText: true, horizontal: c.type === 'money' ? 'right' : 'left' };
    ws.getColumn(i + 1).width = c.width || 16;
  });
  head.height = 22;
  rows.forEach((r) => {
    const row = ws.addRow(columns.map((c) => (c.type === 'date' && r[c.key] ? new Date(r[c.key]) : r[c.key] == null ? '' : r[c.key])));
    columns.forEach((c, i) => {
      const cell = row.getCell(i + 1);
      if (c.type === 'money') { cell.numFmt = MONEY; cell.alignment = { horizontal: 'right' }; }
      if (c.type === 'date') cell.numFmt = DATE;
    });
  });
  const first = 5; const last = 4 + rows.length;
  if (rows.length) ws.autoFilter = { from: { row: 4, column: 1 }, to: { row: last, column: columns.length } };
  if (totals.length && rows.length) {
    const tr = ws.addRow([]);
    tr.getCell(1).value = 'TOTAL'; tr.font = { bold: true };
    totals.forEach((key) => {
      const idx = columns.findIndex((c) => c.key === key) + 1;
      const col = ws.getColumn(idx).letter;
      tr.getCell(idx).value = { formula: `SUM(${col}${first}:${col}${last})`, result: rows.reduce((t, r) => t + (Number(r[key]) || 0), 0) };
      tr.getCell(idx).numFmt = MONEY;
    });
    tr.eachCell((c) => { c.border = { top: { style: 'thin' } }; });
  }
  ws.pageSetup.printTitlesRow = '4:4';
  return ws;
}

async function buildFinanceWorkbook(data, { generatedBy = '', generatedAt = new Date() } = {}) {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'GTMI SAMS'; wb.created = generatedAt;
  const sub = `Period ${data.range.from} to ${data.range.to}. Generated ${generatedAt.toISOString().slice(0, 16).replace('T', ' ')} GMT${generatedBy ? ' by ' + generatedBy : ''}. Amounts in GMD.`;

  // Summary
  const ws = wb.addWorksheet('Summary', { pageSetup: { orientation: 'portrait', fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 } });
  ws.getColumn(1).width = 44; ws.getColumn(2).width = 18; ws.getColumn(3).width = 18;
  ws.getCell('A1').value = 'Gambia Telecommunications & Multimedia Institute (GTMI)'; ws.getCell('A1').font = { bold: true, size: 14, color: { argb: NAVY } };
  ws.getCell('A2').value = 'Finance summary'; ws.getCell('A2').font = { bold: true, size: 12 };
  ws.getCell('A3').value = sub; ws.getCell('A3').font = { size: 10, color: { argb: 'FF555555' } };
  const s = data.summary;
  const lines = [
    ['Application fees verified (D200 each)', s.applicationFeeCount, s.applicationFeeTotal],
    ['Tuition payments recorded', s.tuitionCount, s.tuitionTotal],
    ['Total received in the period', null, s.applicationFeeTotal + s.tuitionTotal],
    ['Outstanding tuition (students not settled, all time)', s.studentsNotSettled, s.outstanding],
  ];
  ws.getRow(5).values = ['', 'Count', 'Amount (GMD)']; ws.getRow(5).font = { bold: true };
  lines.forEach((l, i) => { const r = ws.getRow(6 + i); r.values = l; r.getCell(3).numFmt = MONEY; if (i === 2) r.font = { bold: true }; });
  let r = 11;
  ws.getCell(`A${r}`).value = 'Tuition received by programme'; ws.getCell(`A${r}`).font = { bold: true }; r += 1;
  Object.entries(s.byProgramme).sort().forEach(([k, v]) => { ws.getCell(`A${r}`).value = k; ws.getCell(`C${r}`).value = v; ws.getCell(`C${r}`).numFmt = MONEY; r += 1; });
  r += 1; ws.getCell(`A${r}`).value = 'Tuition received by month'; ws.getCell(`A${r}`).font = { bold: true }; r += 1;
  Object.entries(s.byMonth).sort().forEach(([k, v]) => { ws.getCell(`A${r}`).value = k; ws.getCell(`C${r}`).value = v; ws.getCell(`C${r}`).numFmt = MONEY; r += 1; });
  r += 2; ws.getCell(`A${r}`).value = 'Prepared by: ____________________    Checked by: ____________________    Date: ____________'; ws.getCell(`A${r}`).font = { size: 10 };

  sheet(wb, 'Application fees', 'Application fee ledger (D200)', sub, [
    { header: 'Date verified', key: 'date', type: 'date', width: 14 }, { header: 'Reference', key: 'reference', width: 12 }, { header: 'Applicant', key: 'name', width: 28 },
    { header: 'Programme', key: 'programme', width: 11 }, { header: 'Bank', key: 'bank', width: 14 }, { header: 'Bank slip / reference', key: 'bankRef', width: 22 },
    { header: 'Amount (GMD)', key: 'amount', type: 'money', width: 14 }, { header: 'Outcome', key: 'outcome', width: 13 }, { header: 'Verified by', key: 'verifiedBy', width: 22 },
  ], data.applicationFees, { totals: ['amount'] });
  sheet(wb, 'Tuition payments', 'Tuition payments ledger', sub, [
    { header: 'Date paid', key: 'date', type: 'date', width: 14 }, { header: 'Matric no.', key: 'matric', width: 18 }, { header: 'Student', key: 'name', width: 28 },
    { header: 'Programme', key: 'programme', width: 11 }, { header: 'Class', key: 'class', width: 16 }, { header: 'Receipt / slip no.', key: 'receiptNo', width: 22 },
    { header: 'Bank', key: 'bank', width: 14 }, { header: 'Bank reconciliation ref.', key: 'bankRef', width: 22 }, { header: 'Amount (GMD)', key: 'amount', type: 'money', width: 14 }, { header: 'Recorded by', key: 'recordedBy', width: 22 },
  ], data.tuition, { totals: ['amount'] });
  sheet(wb, 'Student balances', 'Student fee balances (all students, current position)', sub, [
    { header: 'Matric no.', key: 'matric', width: 18 }, { header: 'Student', key: 'name', width: 28 }, { header: 'Programme', key: 'programme', width: 11 }, { header: 'Class', key: 'class', width: 16 },
    { header: 'Fee (GMD)', key: 'fee', type: 'money', width: 14 }, { header: 'Paid (GMD)', key: 'paid', type: 'money', width: 14 }, { header: 'Balance (GMD)', key: 'balance', type: 'money', width: 14 }, { header: 'Status', key: 'status', width: 14 },
  ], data.balances, { totals: ['fee', 'paid', 'balance'] });
  return wb;
}

module.exports = { buildFinanceWorkbook };
