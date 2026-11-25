const prisma = require('./prisma');

/**
 * Record a change to an academic record.
 *
 * Call this inside the same transaction as the write it describes, so an
 * audit entry can never exist for a change that was rolled back, and a change
 * can never happen without an entry.
 */
async function writeAudit(tx, { actorId, entityType, entityId, action, before, after, ip }) {
  return (tx || prisma).auditLog.create({
    data: {
      actorId: actorId || null,
      entityType,
      entityId,
      action,
      beforeJson: before ?? null,
      afterJson: after ?? null,
      ipAddress: ip || null,
    },
  });
}

module.exports = { writeAudit };
