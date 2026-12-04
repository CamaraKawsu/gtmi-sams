const express = require('express');
const prisma = require('../lib/prisma');
const { requireAuth, requireRole } = require('../middleware/auth');

const { placesFor } = require('../lib/geo');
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

/** GET /api/audit/access: who has signed in, from where, and when. Built from the sign-in entries only. */
router.get('/access', async (req, res, next) => {
  try {
    const rows = await prisma.auditLog.findMany({
      where: { action: { in: ['LOGIN', 'LOGIN_FAILED'] } }, orderBy: { createdAt: 'desc' }, take: 500,
      include: { actor: { select: { id: true, fullName: true, email: true, role: true } } },
    });
    const dev = (r) => (r.afterJson && typeof r.afterJson === 'object' && r.afterJson.device) || null;
    const events = rows.slice(0, 200).map((r) => ({
      when: r.createdAt, ok: r.action === 'LOGIN',
      who: r.actor ? r.actor.fullName || r.actor.email : (r.afterJson && r.afterJson.email) || 'Unknown account',
      role: r.actor ? r.actor.role : null, ip: r.ipAddress, device: dev(r),
    }));
    const byUser = new Map();
    for (const r of rows) {
      if (!r.actor) continue;
      const u = byUser.get(r.actor.id) || { who: r.actor.fullName || r.actor.email, email: r.actor.email, role: r.actor.role, lastSignIn: null, signIns: 0, failed: 0, lastIp: null, lastDevice: null };
      if (r.action === 'LOGIN') { u.signIns += 1; if (!u.lastSignIn) { u.lastSignIn = r.createdAt; u.lastIp = r.ipAddress; u.lastDevice = dev(r); } } else u.failed += 1;
      byUser.set(r.actor.id, u);
    }
    const users = [...byUser.values()].sort((a, b) => new Date(b.lastSignIn || 0) - new Date(a.lastSignIn || 0));
    const places = await placesFor([...events.map((e) => e.ip), ...users.map((u) => u.lastIp)]);
    for (const e of events) e.place = places[e.ip] || null;
    for (const u of users) u.lastPlace = places[u.lastIp] || null;
    const dayAgo = Date.now() - 86400000;
    res.json({
      summary: { signInsLast24h: rows.filter((r) => r.action === 'LOGIN' && r.createdAt.getTime() > dayAgo).length, failedLast24h: rows.filter((r) => r.action === 'LOGIN_FAILED' && r.createdAt.getTime() > dayAgo).length, people: users.length },
      users, events,
    });
  } catch (err) { next(err); }
});

module.exports = router;
