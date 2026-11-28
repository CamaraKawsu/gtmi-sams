const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient({
  log: process.env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
  // The free host and the remote database are slow, so a multi-step save can take
  // longer than Prisma's 5-second default. Allow it time instead of failing half way.
  transactionOptions: { maxWait: 15000, timeout: 30000 },
});

// The hosted database closes idle connections. The first query after a quiet spell can
// fail with P1017 ("server has closed the connection"); trying once more succeeds.
prisma.$use(async (params, next) => {
  try {
    return await next(params);
  } catch (err) {
    if (err && err.code === 'P1017') return next(params);
    throw err;
  }
});

module.exports = prisma;
