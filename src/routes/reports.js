const express = require('express');
const prisma = require('../lib/prisma');
const { requireAuth, requireRole } = require('../middleware/auth');
const { writeAudit } = require('../lib/audit');
const { loadFinance } = require('../lib/finance');
const { buildFinanceWorkbook } = require('../lib/financeXlsx');

const router = express.Router();
router.use(requireAuth, requireRole('ADMIN'));

/** GET /api/reports/finance?from=&to= — the same figures as the spreadsheet, for the screen and for printing. */
router.get('/finance', async (req, res, next) => {
  try { res.json(await loadFinance(prisma, { from: req.query.from, to: req.query.to, programme: req.query.programme })); } catch (err) { next(err); }
});

/** GET /api/reports/finance.xlsx?from=&to= — the full workbook. Each export is written to the audit log. */
router.get('/finance.xlsx', async (req, res, next) => {
  try {
    const data = await loadFinance(prisma, { from: req.query.from, to: req.query.to, programme: req.query.programme });
    const wb = await buildFinanceWorkbook(data, { generatedBy: req.user.email || '' });
    await writeAudit(null, { actorId: req.user.id, entityType: 'Report', entityId: 'finance', action: 'REPORT_EXPORT', after: data.range, ip: req.ip });
    res.set('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.set('Content-Disposition', `attachment; filename="GTMI-finance${data.programme ? '-' + String(data.programme).replace(/[^A-Za-z0-9]/g, '') : ''}-${data.range.from}_to_${data.range.to}.xlsx"`);
    res.set('Cache-Control', 'private, no-store');
    await wb.xlsx.write(res);
    res.end();
  } catch (err) { next(err); }
});

module.exports = router;
