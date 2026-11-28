const express = require('express');
const prisma = require('../lib/prisma');
const { requireAuth, requireRole } = require('../middleware/auth');

const router = express.Router();
router.use(requireAuth, requireRole('ADMIN'));

// Never show secrets, even if one was ever stored in a record's before/after copy.
const HIDE = /password|hash|token|secret/i;
function summarise(json) {
  if (!json || typeof json !== 'object') return null;
  const out = [];
  for (const [k, v] of Object.entries(json)) {
    if (HIDE.test(k) || v === null || typeof v === 'object') continue;
    out.push(`${k}: ${String(v).slice(0, 40)}`);
    if (out.length >= 4) break;
  }
  return out.join(', ') || null;
}

/** GET /api/audit — the newest 300 entries, optionally filtered by ?action= and ?q= (record id). */
router.get('/', async (req, res, next) => {
  try {
    const where = {};
    if (req.query.action) where.action = String(req.query.action).toUpperCase().slice(0, 30);
    if (req.query.entityType) where.entityType = String(req.query.entityType).slice(0, 40);
    const rows = await prisma.auditLog.findMany({
      where, orderBy: { createdAt: 'desc' }, take: 300,
      include: { actor: { select: { fullName: true, email: true, role: true } } },
    });
    res.json(rows.map((r) => ({
      id: r.id, when: r.createdAt, action: r.action, entityType: r.entityType, entityId: r.entityId,
      who: r.actor ? r.actor.fullName || r.actor.email : null, role: r.actor ? r.actor.role : null,
      ip: r.ipAddress, detail: summarise(r.afterJson),
    })));
  } catch (err) { next(err); }
});

module.exports = router;
