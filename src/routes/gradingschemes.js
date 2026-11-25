const express = require('express');
const prisma = require('../lib/prisma');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();
router.use(requireAuth);

/**
 * GET /api/grading-schemes — every active grading scheme.
 *
 * Read-only. In practice GTMI has one real scheme (the award scale
 * transcribed from official transcripts in grading.js/seed.js); this list
 * exists so an Offering creation form can show it by name rather than
 * requiring a raw UUID to be pasted in, and so a future second scheme
 * (e.g. for a partner programme) has somewhere to be selected from.
 */
router.get('/', async (req, res, next) => {
  try {
    const schemes = await prisma.gradingScheme.findMany({
      where: { isActive: true },
      orderBy: [{ effectiveFrom: 'desc' }],
      select: { id: true, name: true, version: true },
    });
    res.json(schemes);
  } catch (err) { next(err); }
});

module.exports = router;
