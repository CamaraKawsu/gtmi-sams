/**
 * Builds the finance workbook: ready to file, print or hand to an auditor.
 *
 * Sheets: Dashboard · All programmes · one sheet per programme (in GTMI's own class fee sheet layout) ·
 * D200 application fees · Tuition journal · Outstanding · Milestones · About this report.
 * Totals, balances and statuses are live Excel formulas, so the sheets keep working if someone edits a payment.
 */
const ExcelJS = require('exceljs');

const NAVY = 'FF12203A';
const TEAL = 'FF1F7A63';
const PALE = 'FFEAF3F0';
const GREY = 'FF555555';
const MONEY = '#,##0.00';
const MONEY0 = '#,##0';
const DATE = 'dd/mm/yyyy';
const PCT = '0.0"%"';

const fmtDay = (d) => { const x = new Date(d); return `${String(x.getUTCDate()).padStart(2, '0')}/${String(x.getUTCMonth() + 1).padStart(2, '0')}/${x.getUTCFullYear()}`; };
/** A calendar day with no time of day, so Excel sorts and filters it as a plain date. */
const dayOnly = (d) => { if (!d) return ''; const x = new Date(d); return new Date(Date.UTC(x.getUTCFullYear(), x.getUTCMonth(), x.getUTCDate())); };
const safeName = (s) => String(s).replace(/[\\/?*[\]:]/g, '-').slice(0, 31);
const fill = (argb) => ({ type: 'pattern', pattern: 'solid', fgColor: { argb } });
const thin = { style: 'thin', color: { argb: 'FFBBBBBB' } };
const box = { top: thin, left: thin, bottom: thin, right: thin };

function page(ws, { landscape = true, repeat } = {}) {
  ws.pageSetup = { orientation: landscape ? 'landscape' : 'portrait', fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9, margins: { left: 0.4, right: 0.4, top: 0.7, bottom: 0.7, header: 0.3, footer: 0.3 } };
  ws.headerFooter.oddFooter = '&L&8GTMI SAMS, confidential&C&8Page &P of &N&R&8Printed &D';
  if (repeat) ws.pageSetup.printTitlesRow = repeat;
}

function banner(ws, lastCol, title, subtitle) {
  ws.mergeCells(1, 1, 1, lastCol);
  ws.getCell(1, 1).value = 'GAMBIA TELECOMMUNICATIONS AND MULTIMEDIA INSTITUTE (GTMI)';
  ws.getCell(1, 1).font = { bold: true, size: 14, color: { argb: NAVY } };
  ws.mergeCells(2, 1, 2, lastCol);
  ws.getCell(2, 1).value = title; ws.getCell(2, 1).font = { bold: true, size: 12 };
  ws.mergeCells(3, 1, 3, lastCol);
  ws.getCell(3, 1).value = subtitle; ws.getCell(3, 1).font = { size: 10, color: { argb: GREY } };
}

function headRow(ws, rowNo, headers, { money = [], height = 30 } = {}) {
  const r = ws.getRow(rowNo);
  headers.forEach((h, i) => {
    const c = r.getCell(i + 1);
    c.value = h; c.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 10 };
    c.fill = fill(NAVY); c.border = box;
    c.alignment = { vertical: 'middle', horizontal: money.includes(i + 1) ? 'right' : 'left', wrapText: true };
  });
  r.height = height;
}

/* ---------------------------------------------------------------- the class fee sheet layout */

const LEDGER_HEAD = ['No.', 'SURNAME', 'NAME', 'SEX', 'DOB', 'CONTACT NO', 'DEBIT NOTE', 'AM. PAID', 'REC.NO', 'DATE PAID', 'BANK PAID', 'BANK RECEIPT',
  'RECE. NO.', 'BANK PAID', 'DATE PAID', 'AM. PAID', 'BALANCE', 'STATUS', 'FEE (GMD)', 'MATRIC NO.', 'PROGRAMME', 'CLASS', 'SPONSORED', '2ND BANK RECEIPT'];
const LEDGER_WIDTH = [5, 16, 18, 6, 12, 22, 11, 11, 11, 12, 11, 20, 11, 11, 12, 11, 11, 14, 11, 18, 11, 14, 11, 18];
const MONEY_COLS = [8, 16, 17, 19];

function setLedgerWidths(ws) { LEDGER_WIDTH.forEach((w, i) => { ws.getColumn(i + 1).width = w; }); }

/** Writes one student into a class-sheet row. Returns the row. */
function ledgerRow(ws, rowNo, n, s) {
  const p = s.payments || [];
  const first = p[0], rest = p.slice(1);
  const joinU = (arr) => [...new Set(arr.filter(Boolean))].join('/');
  const row = ws.getRow(rowNo);
  const put = (col, v, fmt) => { const c = row.getCell(col); if (v !== undefined && v !== null && v !== '') c.value = v; if (fmt) c.numFmt = fmt; return c; };
  put(1, n); put(2, s.surname); put(3, s.givenNames); put(4, s.sex);
  if (s.dob) put(5, dayOnly(s.dob), DATE);
  put(6, s.contact);
  // G: DEBIT NOTE stays empty: the system does not issue debit notes; the office can type them in.
  if (first) { put(8, first.amount, MONEY0); put(9, first.receiptNo); put(10, dayOnly(first.date), DATE); put(11, first.bank); put(12, first.bankRef); }
  else put(8, 0, MONEY0);
  if (rest.length) {
    put(13, joinU(rest.map((x) => x.receiptNo))); put(14, joinU(rest.map((x) => x.bank)));
    if (rest.length === 1) put(15, dayOnly(rest[0].date), DATE); else put(15, rest.map((x) => (x.date ? fmtDay(x.date) : '')).join(' / '));
    put(16, rest.length === 1 ? rest[0].amount : { formula: rest.map((x) => x.amount).join('+'), result: rest.reduce((t, x) => t + x.amount, 0) }, MONEY0);
    put(24, joinU(rest.map((x) => x.bankRef)));
  } else put(16, 0, MONEY0);
  const H = first ? first.amount : 0, P = rest.reduce((t, x) => t + x.amount, 0);
  if (s.fee == null) { put(17, ''); put(18, 'NO FEE SET'); }
  else {
    put(19, s.fee, MONEY0);
    put(17, { formula: `S${rowNo}-(H${rowNo}+P${rowNo})`, result: s.fee - (H + P) }, MONEY0);
    put(18, { formula: `IF(Q${rowNo}<=0,"SETTLED",IF(W${rowNo}="Yes","SPONSORED","NOT SETTLED"))`, result: s.status });
  }
  put(20, s.matric); put(21, s.programme); put(22, s.class); put(23, s.sponsored ? 'Yes' : '');
  for (let c = 1; c <= LEDGER_WIDTH.length; c += 1) { const cell = row.getCell(c); cell.border = box; cell.font = { size: 10 }; if (MONEY_COLS.includes(c)) cell.alignment = { horizontal: 'right' }; }
  const st = row.getCell(18); st.font = { size: 10, bold: true, color: { argb: s.status === 'SETTLED' ? 'FF1B6B47' : s.status === 'SPONSORED' ? 'FF1F4E8C' : 'FF9A3B0A' } };
  return row;
}

/** A block of students with the totals and head-count footer used on GTMI's own sheets. */
function ledgerBlock(ws, startRow, title, rows) {
  let r = startRow;
  if (title) {
    ws.mergeCells(r, 1, r, 12);
    const t = ws.getCell(r, 1); t.value = title; t.font = { bold: true, size: 11, color: { argb: 'FFFFFFFF' } }; t.fill = fill(TEAL);
    ws.getRow(r).height = 20; r += 1;
  }
  headRow(ws, r, LEDGER_HEAD, { money: MONEY_COLS }); const headAt = r; r += 1;
  const first = r;
  rows.forEach((s, i) => { ledgerRow(ws, r, i + 1, s); r += 1; });
  const last = r - 1;
  const H = rows.reduce((t, s) => t + ((s.payments[0] || {}).amount || 0), 0);
  const P = rows.reduce((t, s) => t + s.payments.slice(1).reduce((u, x) => u + x.amount, 0), 0);
  const Q = rows.reduce((t, s) => t + (s.fee == null ? 0 : s.fee - ((s.payments[0] || {}).amount || 0) - s.payments.slice(1).reduce((u, x) => u + x.amount, 0)), 0);
  const tot = ws.getRow(r);
  tot.getCell(2).value = 'TOTAL';
  [[8, 'H', H], [16, 'P', P], [17, 'Q', Q]].forEach(([col, L, v]) => { tot.getCell(col).value = { formula: `SUM(${L}${first}:${L}${last})`, result: v }; tot.getCell(col).numFmt = MONEY0; });
  const sF = ws.getRow(r); sF.getCell(19).value = { formula: `SUM(S${first}:S${last})`, result: rows.reduce((t, s) => t + (s.fee || 0), 0) }; sF.getCell(19).numFmt = MONEY0;
  for (let c = 1; c <= LEDGER_WIDTH.length; c += 1) { const cell = tot.getCell(c); cell.font = { bold: true, size: 10 }; cell.fill = fill(PALE); cell.border = box; }
  r += 2;
  const lines = [
    ['TOTAL AMOUNT PAID', { formula: `SUM(H${r - 2}+P${r - 2})`, result: H + P }, MONEY0],
    ['TOTAL BALANCE', { formula: `Q${r - 2}`, result: Q }, MONEY0],
    ['MALE', { formula: `COUNTIF(D${first}:D${last},"M")`, result: rows.filter((s) => s.sex === 'M').length }],
    ['FEMALE', { formula: `COUNTIF(D${first}:D${last},"F")`, result: rows.filter((s) => s.sex === 'F').length }],
    ['ALL TOTAL', { formula: `COUNTA(B${first}:B${last})`, result: rows.length }],
  ];
  lines.forEach(([label, v, fmt]) => {
    ws.getCell(r, 2).value = label; ws.getCell(r, 2).font = { bold: true, size: 10 };
    const c = ws.getCell(r, 5); c.value = v; c.font = { bold: true, size: 10 }; if (fmt) c.numFmt = fmt; r += 1;
  });
  return { next: r + 1, headAt };
}

/* ---------------------------------------------------------------- generic table */

function table(ws, startRow, columns, rows, { totals = [], title } = {}) {
  let r = startRow;
  if (title) { ws.getCell(r, 1).value = title; ws.getCell(r, 1).font = { bold: true, size: 12, color: { argb: NAVY } }; r += 1; }
  headRow(ws, r, columns.map((c) => c.header), { money: columns.map((c, i) => (c.type === 'money' ? i + 1 : 0)).filter(Boolean) });
  const headAt = r; r += 1;
  const first = r;
  rows.forEach((row) => {
    const xr = ws.getRow(r);
    columns.forEach((c, i) => {
      const cell = xr.getCell(i + 1);
      let v = row[c.key];
      if (c.formula) v = { formula: c.formula(r), result: c.result ? c.result(row) : 0 };
      else if (c.type === 'date') v = dayOnly(v);
      else if (v == null) v = '';
      cell.value = v; cell.border = box; cell.font = { size: 10 };
      if (c.type === 'money') { cell.numFmt = MONEY; cell.alignment = { horizontal: 'right' }; }
      if (c.type === 'int') { cell.numFmt = '0'; cell.alignment = { horizontal: 'right' }; }
      if (c.type === 'pct') { cell.numFmt = PCT; cell.alignment = { horizontal: 'right' }; }
      if (c.type === 'date') cell.numFmt = DATE;
    });
    r += 1;
  });
  const last = r - 1;
  if (totals.length && rows.length) {
    const tr = ws.getRow(r);
    tr.getCell(1).value = 'TOTAL';
    totals.forEach((key) => {
      const idx = columns.findIndex((c) => c.key === key) + 1; if (!idx) return;
      const col = ws.getColumn(idx).letter;
      tr.getCell(idx).value = { formula: `SUM(${col}${first}:${col}${last})`, result: rows.reduce((t, x) => t + (Number(x[key]) || 0), 0) };
      tr.getCell(idx).numFmt = columns[idx - 1].type === 'money' ? MONEY : '0';
    });
    for (let c = 1; c <= columns.length; c += 1) { const cell = tr.getCell(c); cell.font = { bold: true, size: 10 }; cell.fill = fill(PALE); cell.border = box; }
    r += 1;
  }
  return { first, last, headAt, next: r + 1 };
}

function setWidths(ws, widths) { widths.forEach((w, i) => { ws.getColumn(i + 1).width = w; }); }

/* ---------------------------------------------------------------- the workbook */

async function buildFinanceWorkbook(data, { generatedBy = '', generatedAt = new Date() } = {}) {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'GTMI SAMS'; wb.created = generatedAt;
  const k = data.kpis || {};
  const scope = data.programme ? `Programme: ${data.programme}` : 'All programmes';
  const sub = `${scope}. Income period ${fmtDay(data.range.from)} to ${fmtDay(data.range.to)}. Generated ${generatedAt.toISOString().slice(0, 16).replace('T', ' ')} GMT${generatedBy ? ' by ' + generatedBy : ''}. Amounts in GMD.`;
  const ledger = data.ledger || data.balances || [];

  /* ---- Dashboard */
  const d = wb.addWorksheet('Dashboard', { views: [{ showGridLines: false }] });
  page(d, { landscape: true });
  setWidths(d, [34, 18, 16, 16, 16, 16, 14, 12, 14, 16, 16, 16]);
  banner(d, 12, `Finance dashboard: ${scope}`, sub);
  let r = 5;
  const kv = (rows, title) => {
    d.getCell(r, 1).value = title; d.getCell(r, 1).font = { bold: true, size: 12, color: { argb: NAVY } }; r += 1;
    rows.forEach(([label, value, fmt, note]) => {
      d.getCell(r, 1).value = label; d.getCell(r, 1).font = { size: 10 };
      const c = d.getCell(r, 2); c.value = value; c.font = { bold: true, size: 11 }; if (fmt) c.numFmt = fmt; c.alignment = { horizontal: 'right' };
      if (note) { d.getCell(r, 3).value = note; d.getCell(r, 3).font = { size: 9, italic: true, color: { argb: GREY } }; }
      for (let i = 1; i <= 2; i += 1) { d.getCell(r, i).border = box; d.getCell(r, i).fill = fill(i === 1 ? PALE : 'FFFFFFFF'); }
      r += 1;
    });
    r += 1;
  };
  kv([
    ['Total income received', k.totalIncome || 0, MONEY, 'application fees + tuition'],
    ['Application fees (D200)', k.applicationFeeTotal || 0, MONEY, `${k.applicationFeeCount || 0} verified`],
    ['Tuition received', k.tuitionTotal || 0, MONEY, `${k.tuitionCount || 0} payments`],
    ['Resit and repeat fees', k.remedialTotal || 0, MONEY, `${k.remedialCount || 0} payments`],
    ['Average tuition payment', k.averagePayment || 0, MONEY],
    ['Largest single payment', k.largestPayment || 0, MONEY],
    ['First / last payment in period', k.firstPayment ? `${k.firstPayment}  to  ${k.lastPayment}` : '-', null],
  ], 'INCOME IN THE PERIOD');
  kv([
    ['Students owing a fee', k.students || 0, '0'],
    ['Tuition expected (all fees)', k.expected || 0, MONEY],
    ['Tuition collected to date', k.collected || 0, MONEY],
    ['Collection rate', k.collectionRate || 0, PCT, 'collected / expected'],
    ['Outstanding (students to pay)', k.outstanding || 0, MONEY, `${k.notSettled || 0} students NOT SETTLED`],
    ['Sponsored balance (paid by a sponsor)', k.sponsoredBalance || 0, MONEY, `${k.sponsored || 0} sponsored students`],
    ['Settled in full', k.settled || 0, '0'],
    ['Average paid per student', k.averagePaidPerStudent || 0, MONEY],
    ['Average balance per student owing', k.averageBalancePerDebtor || 0, MONEY],
    ['Largest balance', k.largestBalance ? k.largestBalance.balance : 0, MONEY, k.largestBalance ? `${k.largestBalance.name} (${k.largestBalance.matric})` : ''],
    ['Paid in two or more instalments', k.paidInTwoOrMoreInstalments || 0, '0'],
  ], 'POSITION TO DATE (all payments, not only the period)');
  kv([
    ['D200 fees verified', k.feeVerified || 0, '0'],
    ['Admitted after paying the fee', k.admitted || 0, '0'],
    ['Fee to admission rate', k.admissionRate || 0, PCT],
    ['Admitted with no fee (CIT/DIT from GTMI)', k.noFeeAdmissions || 0, '0'],
    ['Top programme by income', k.topProgramme ? `${k.topProgramme.code}  (${k.topProgramme.share}%)` : '-', null],
  ], 'ADMISSIONS');

  const progCols = [
    { header: 'Programme', key: 'code' }, { header: 'Students', key: 'students', type: 'int' },
    { header: 'Expected (GMD)', key: 'expected', type: 'money' }, { header: 'Collected (GMD)', key: 'collected', type: 'money' },
    { header: 'Outstanding (GMD)', key: 'outstanding', type: 'money' },
    { header: 'Collection %', key: 'collectionRate', type: 'pct', formula: (rr) => `IF(C${rr}>0,ROUND(D${rr}/C${rr}*100,1),0)`, result: (x) => x.collectionRate },
    { header: 'Settled', key: 'settled', type: 'int' }, { header: 'Not settled', key: 'notSettled', type: 'int' },
    { header: 'Tuition in period', key: 'tuitionIncome', type: 'money' }, { header: 'D200 in period', key: 'applicationFeeIncome', type: 'money' },
    { header: 'Resit/repeat in period', key: 'remedialIncome', type: 'money' },
    { header: 'Total in period', key: 'income', type: 'money', formula: (rr) => `I${rr}+J${rr}+K${rr}`, result: (x) => x.income },
  ];
  const pt = table(d, r, progCols, data.byProgramme || [], { title: 'BY PROGRAMME', totals: ['students', 'expected', 'collected', 'outstanding', 'settled', 'notSettled', 'tuitionIncome', 'applicationFeeIncome', 'remedialIncome', 'income'] });
  if ((data.byProgramme || []).length) d.addConditionalFormatting({ ref: `F${pt.first}:F${pt.last}`, rules: [{ type: 'dataBar', cfvo: [{ type: 'num', value: 0 }, { type: 'num', value: 100 }], color: { argb: 'FF2FA37F' }, gradient: false }] });
  r = pt.next;

  const mt = table(d, r, [
    { header: 'Month', key: 'month' }, { header: 'D200 fees', key: 'applicationFees', type: 'money' }, { header: 'Tuition', key: 'tuition', type: 'money' },
    { header: 'Resit/repeat', key: 'remedial', type: 'money' },
    { header: 'Total', key: 'total', type: 'money', formula: (rr) => `B${rr}+C${rr}+D${rr}`, result: (x) => x.total },
  ], data.byMonth || [], { title: 'BY MONTH (income received)', totals: ['applicationFees', 'tuition', 'remedial', 'total'] });
  if ((data.byMonth || []).length) d.addConditionalFormatting({ ref: `E${mt.first}:E${mt.last}`, rules: [{ type: 'dataBar', cfvo: [{ type: 'min' }, { type: 'max' }], color: { argb: 'FF1F7A63' }, gradient: false }] });
  r = mt.next;

  const bt = table(d, r, [
    { header: 'Bank', key: 'bank' }, { header: 'Payments', key: 'count', type: 'int' }, { header: 'D200 fees', key: 'applicationFees', type: 'money' },
    { header: 'Tuition', key: 'tuition', type: 'money' }, { header: 'Resit/repeat', key: 'remedial', type: 'money' },
    { header: 'Total', key: 'total', type: 'money', formula: (rr) => `C${rr}+D${rr}+E${rr}`, result: (x) => x.total },
  ], data.byBank || [], { title: 'BY BANK (to reconcile with bank statements)', totals: ['count', 'applicationFees', 'tuition', 'remedial', 'total'] });
  r = bt.next + 1;
  d.getCell(r, 1).value = 'Prepared by: ____________________     Checked by: ____________________     Date: ______________';
  d.getCell(r, 1).font = { size: 10, color: { argb: GREY } };

  /* ---- All programmes (class fee sheet, every student) */
  const all = wb.addWorksheet('All programmes', { views: [{ state: 'frozen', ySplit: 5, xSplit: 3 }] });
  page(all, { repeat: '5:5' }); setLedgerWidths(all);
  banner(all, 12, `LIST OF ALL STUDENTS: FEE SHEET (${scope})`, `${sub} Payments are cumulative to date. Same layout as the class fee sheets; extra columns S to X come from the system.`);
  headRow(all, 5, LEDGER_HEAD, { money: MONEY_COLS });
  let ar = 6; const afirst = ar;
  ledger.forEach((s, i) => { ledgerRow(all, ar, i + 1, s); ar += 1; });
  const alast = ar - 1;
  if (ledger.length) {
    const sumOf = (f) => ledger.reduce((t, s) => t + f(s), 0);
    const tot = all.getRow(ar); tot.getCell(2).value = 'TOTAL';
    [[8, 'H', sumOf((s) => (s.payments[0] || {}).amount || 0)], [16, 'P', sumOf((s) => s.payments.slice(1).reduce((u, x) => u + x.amount, 0))], [17, 'Q', sumOf((s) => (s.fee == null ? 0 : s.balance))], [19, 'S', sumOf((s) => s.fee || 0)]]
      .forEach(([col, L, v]) => { tot.getCell(col).value = { formula: `SUM(${L}${afirst}:${L}${alast})`, result: v }; tot.getCell(col).numFmt = MONEY0; });
    for (let c = 1; c <= LEDGER_WIDTH.length; c += 1) { const cell = tot.getCell(c); cell.font = { bold: true, size: 10 }; cell.fill = fill(PALE); cell.border = box; }
    all.autoFilter = { from: { row: 5, column: 1 }, to: { row: alast, column: LEDGER_WIDTH.length } };
    all.getCell(ar + 2, 2).value = 'MALE'; all.getCell(ar + 2, 5).value = { formula: `COUNTIF(D${afirst}:D${alast},"M")`, result: ledger.filter((s) => s.sex === 'M').length };
    all.getCell(ar + 3, 2).value = 'FEMALE'; all.getCell(ar + 3, 5).value = { formula: `COUNTIF(D${afirst}:D${alast},"F")`, result: ledger.filter((s) => s.sex === 'F').length };
    all.getCell(ar + 4, 2).value = 'ALL TOTAL'; all.getCell(ar + 4, 5).value = { formula: `COUNTA(B${afirst}:B${alast})`, result: ledger.length };
    [2, 3, 4].forEach((o) => { all.getCell(ar + o, 2).font = { bold: true, size: 10 }; all.getCell(ar + o, 5).font = { bold: true, size: 10 }; });
  }

  /* ---- One sheet per programme, each class as its own block */
  const used = new Set(wb.worksheets.map((w) => w.name));
  for (const p of data.programmes || []) {
    const rows = ledger.filter((s) => s.programme === p.code);
    if (!rows.length) continue;
    let name = safeName(p.code); let n = 2; while (used.has(name)) { name = safeName(`${p.code} ${n}`); n += 1; }
    used.add(name);
    const ws = wb.addWorksheet(name);
    page(ws); setLedgerWidths(ws);
    banner(ws, 12, `LIST OF ${String(p.name).toUpperCase()} STUDENTS: FEE SHEET`, `${sub} Payments are cumulative to date.`);
    let row = 5;
    const classes = [...new Set(rows.map((s) => s.class))].sort();
    for (const cls of classes) {
      const block = ledgerBlock(ws, row, `${p.code} · ${cls}`, rows.filter((s) => s.class === cls));
      row = block.next;
    }
  }

  /* ---- D200 application fees */
  const af = wb.addWorksheet('D200 application fees', { views: [{ state: 'frozen', ySplit: 5 }] });
  page(af, { repeat: '5:5' }); setWidths(af, [6, 13, 14, 26, 11, 20, 20, 13, 14, 20]);
  banner(af, 10, 'APPLICATION FEE LEDGER (D200, non-refundable, paid at the bank)', sub);
  const afRows = (data.applicationFees || []).map((x, i) => ({ ...x, no: i + 1 }));
  table(af, 5, [
    { header: 'No.', key: 'no', type: 'int' }, { header: 'Date verified', key: 'date', type: 'date' }, { header: 'Reference', key: 'reference' }, { header: 'Applicant', key: 'name' },
    { header: 'Programme', key: 'programme' }, { header: 'Bank', key: 'bank' }, { header: 'Bank slip / reference', key: 'bankRef' }, { header: 'Amount (GMD)', key: 'amount', type: 'money' },
    { header: 'Outcome', key: 'outcome' }, { header: 'Verified by', key: 'verifiedBy' },
  ], afRows, { totals: ['amount'] });

  /* ---- Tuition journal */
  const tj = wb.addWorksheet('Tuition journal', { views: [{ state: 'frozen', ySplit: 5 }] });
  page(tj, { repeat: '5:5' }); setWidths(tj, [6, 13, 18, 24, 11, 14, 14, 11, 20, 13, 16, 20]);
  banner(tj, 12, 'TUITION PAYMENTS JOURNAL (in date order)', sub);
  const tjRows = (data.tuition || []).map((x, i) => ({ ...x, no: i + 1 }));
  table(tj, 5, [
    { header: 'No.', key: 'no', type: 'int' }, { header: 'Date paid', key: 'date', type: 'date' }, { header: 'Matric no.', key: 'matric' }, { header: 'Student', key: 'name' },
    { header: 'Programme', key: 'programme' }, { header: 'Class', key: 'class' }, { header: 'Receipt no.', key: 'receiptNo' }, { header: 'Bank', key: 'bank' },
    { header: 'Bank slip / reconciliation ref.', key: 'bankRef' }, { header: 'Amount (GMD)', key: 'amount', type: 'money' },
    { header: 'Running total', key: 'run', type: 'money', formula: (rr) => `SUM(J$6:J${rr})`, result: (x) => x.run }, { header: 'Recorded by', key: 'recordedBy' },
  ], (() => { let run = 0; return tjRows.map((x) => { run += x.amount; return { ...x, run: Math.round(run * 100) / 100 }; }); })(), { totals: ['amount'] });

  /* ---- Resit and repeat fees */
  const rf = wb.addWorksheet('Resit and repeat fees', { views: [{ state: 'frozen', ySplit: 5 }] });
  page(rf, { repeat: '5:5' }); setWidths(rf, [6, 13, 18, 24, 11, 14, 15, 30, 16, 20, 20, 13, 18]);
  banner(rf, 13, 'RESIT AND REPEAT FEES (Rules and Regulations sections 12 and 13, paid at the bank)', sub);
  table(rf, 5, [
    { header: 'No.', key: 'no', type: 'int' }, { header: 'Date paid', key: 'date', type: 'date' }, { header: 'Matric no.', key: 'matric' }, { header: 'Student', key: 'name' },
    { header: 'Programme', key: 'programme' }, { header: 'Class', key: 'class' }, { header: 'Fee type', key: 'kind' }, { header: 'Module', key: 'module' },
    { header: 'Receipt no.', key: 'receiptNo' }, { header: 'Bank', key: 'bank' }, { header: 'Bank slip / reference', key: 'bankRef' },
    { header: 'Amount (GMD)', key: 'amount', type: 'money' }, { header: 'Recorded by', key: 'recordedBy' },
  ], (data.remedial || []).map((x, i) => ({ ...x, no: i + 1 })), { totals: ['amount'] });

  /* ---- Outstanding */
  const os = wb.addWorksheet('Outstanding', { views: [{ state: 'frozen', ySplit: 5 }] });
  page(os, { repeat: '5:5' }); setWidths(os, [6, 18, 26, 11, 14, 22, 12, 12, 12, 10, 14]);
  banner(os, 11, 'OUTSTANDING BALANCES (students NOT SETTLED, largest first)', sub);
  const owing = ledger.filter((s) => s.status === 'NOT SETTLED').sort((a, b) => b.balance - a.balance).map((s, i) => {
    const last = s.payments.length ? s.payments[s.payments.length - 1].date : null;
    return { no: i + 1, matric: s.matric, name: s.name, programme: s.programme, class: s.class, contact: s.contact, fee: s.fee, paid: s.paid, balance: s.balance, percent: s.percent, last };
  });
  table(os, 5, [
    { header: 'No.', key: 'no', type: 'int' }, { header: 'Matric no.', key: 'matric' }, { header: 'Student', key: 'name' }, { header: 'Programme', key: 'programme' }, { header: 'Class', key: 'class' },
    { header: 'Contact', key: 'contact' }, { header: 'Fee (GMD)', key: 'fee', type: 'money' }, { header: 'Paid (GMD)', key: 'paid', type: 'money' },
    { header: 'Balance (GMD)', key: 'balance', type: 'money', formula: (rr) => `G${rr}-H${rr}`, result: (x) => x.balance },
    { header: 'Paid %', key: 'percent', type: 'pct' }, { header: 'Last payment', key: 'last', type: 'date' },
  ], owing, { totals: ['fee', 'paid', 'balance'] });

  if (!owing.length) { os.getCell(7, 1).value = 'No outstanding balances: every student owing a fee is settled or sponsored.'; os.getCell(7, 1).font = { italic: true, color: { argb: GREY } }; }

  /* ---- Milestones */
  const ms = wb.addWorksheet('Milestones', { views: [{ showGridLines: false }] });
  page(ms); setWidths(ms, [16, 10, 14, 12, 12, 12, 12, 16, 16, 16, 16]);
  banner(ms, 11, 'PAYMENT MILESTONES', `${sub} A place in a class is confirmed once 50% of the fee is paid. Counts are of students owing a fee.`);
  const mrows = [{ code: 'ALL', ...(data.milestones || {}).overall }, ...Object.entries((data.milestones || {}).byProgramme || {}).map(([code, m]) => ({ code, ...m }))].map((m) => ({
    code: m.code, students: m.students, rate: m.collectionRate,
    c25: m.collection[0].reached ? 'Reached' : '-', c50: m.collection[1].reached ? 'Reached' : '-', c75: m.collection[2].reached ? 'Reached' : '-', c100: m.collection[3].reached ? 'Reached' : '-',
    notStarted: m.studentSteps.notStarted, below50: m.studentSteps.below50, from50: m.studentSteps.from50, settled: m.studentSteps.settled,
  }));
  const mt2 = table(ms, 5, [
    { header: 'Programme', key: 'code' }, { header: 'Students', key: 'students', type: 'int' }, { header: 'Collected % of expected', key: 'rate', type: 'pct' },
    { header: '25% of fees in', key: 'c25' }, { header: '50% of fees in', key: 'c50' }, { header: '75% of fees in', key: 'c75' }, { header: '100% of fees in', key: 'c100' },
    { header: 'Students: not started (0%)', key: 'notStarted', type: 'int' }, { header: 'Students: under 50% (no place yet)', key: 'below50', type: 'int' },
    { header: 'Students: 50% to 99% (place confirmed)', key: 'from50', type: 'int' }, { header: 'Students: fully paid', key: 'settled', type: 'int' },
  ], mrows, { title: 'COLLECTION AND STUDENT MILESTONES' });
  ms.getRow(mt2.headAt).height = 44;
  for (let rr = mt2.first; rr <= mt2.last; rr += 1) for (let c = 4; c <= 7; c += 1) { const cell = ms.getCell(rr, c); cell.font = { size: 10, bold: cell.value === 'Reached', color: { argb: cell.value === 'Reached' ? 'FF1B6B47' : 'FF999999' } }; }
  const ctab = table(ms, mt2.next, [
    { header: 'Programme', key: 'programme' }, { header: 'Class', key: 'class' }, { header: 'Students', key: 'students', type: 'int' }, { header: 'Expected', key: 'expected', type: 'money' },
    { header: 'Collected', key: 'collected', type: 'money' }, { header: 'Outstanding', key: 'outstanding', type: 'money' }, { header: 'Collection %', key: 'collectionRate', type: 'pct' },
    { header: 'Settled', key: 'settled', type: 'int' }, { header: 'Not settled', key: 'notSettled', type: 'int' },
  ], data.byClass || [], { title: 'BY CLASS', totals: ['students', 'expected', 'collected', 'outstanding', 'settled', 'notSettled'] });
  if ((data.byClass || []).length) ms.addConditionalFormatting({ ref: `G${ctab.first}:G${ctab.last}`, rules: [{ type: 'dataBar', cfvo: [{ type: 'num', value: 0 }, { type: 'num', value: 100 }], color: { argb: 'FF2FA37F' }, gradient: false }] });

  /* ---- About this report */
  const ab = wb.addWorksheet('About this report', { views: [{ showGridLines: false }] });
  page(ab, { landscape: false }); ab.getColumn(1).width = 110;
  ['About this report', '',
    'Sheets: Dashboard (key figures), All programmes and one sheet per programme (GTMI class fee sheet layout), D200 application fees, Tuition journal, Resit and repeat fees, Outstanding, Milestones.',
    'Class fee sheets: columns A to R are the same as GTMI\'s own CTE, CIT and DIT sheets, so rows can be compared or pasted across. Columns S to X are extra (fee, matric number, programme, class, sponsor, second bank slip).',
    'Balance = fee - (first payment + later payments). Status: SETTLED when the balance is 0 or less; SPONSORED when a sponsor covers the balance; otherwise NOT SETTLED. These are live formulas.',
    'First payment fills AM. PAID, REC.NO, DATE PAID, BANK PAID and BANK RECEIPT. Later payments are added together in the second AM. PAID (shown as a sum) with their receipt numbers and banks joined by "/".',
    'DEBIT NOTE is left empty: the system does not issue debit notes. Type them in if the office still keeps them.',
    'Income in the period counts money received between the two dates. Position to date (expected, collected, outstanding, balances) always uses every payment up to today, as a class fee sheet does.',
    'Application fees (D200) are income only where the fee applies. CIT and DIT applicants continuing from GTMI pay no application fee and are not counted as income.',
    'Resit and repeat fees are separate income and never count toward a student\'s course fee balance.',
    'Withdrawn students are left out of expected and outstanding figures. Every download of this workbook is recorded in the audit log.',
  ].forEach((t, i) => { const c = ab.getCell(i + 1, 1); c.value = t; c.alignment = { wrapText: true, vertical: 'top' }; c.font = { size: i === 0 ? 14 : 10, bold: i === 0, color: { argb: i === 0 ? NAVY : 'FF222222' } }; });

  return wb;
}

module.exports = { buildFinanceWorkbook };
