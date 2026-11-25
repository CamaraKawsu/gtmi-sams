/**
 * Recovery tool: set a user's password from the command line.
 *
 *   node scripts/set-password.js lecturer@sams.local            -> ChangeMe123!
 *   node scripts/set-password.js lecturer@sams.local MyNewPass1 -> MyNewPass1
 *   node scripts/set-password.js --demo                         -> every @sams.local
 *                                                                  account -> ChangeMe123!
 *
 * Use it when an account was created with a one-time random password that
 * got lost, or to put the seeded demo accounts back to a known password.
 * (In the app, an Admin can also use "Reset password" on any instructor or
 * student row.) Also re-activates the account if it was switched off.
 */
require('dotenv').config();
const argon2 = require('argon2');
const prisma = require('../src/lib/prisma');

const DEMO_PASSWORD = 'ChangeMe123!';

(async () => {
  const [a, b] = process.argv.slice(2);
  if (!a) {
    console.error('Usage: node scripts/set-password.js <email> [newPassword]   |   --demo');
    process.exit(1);
  }
  if (a === '--demo') {
    const hash = await argon2.hash(DEMO_PASSWORD);
    const r = await prisma.user.updateMany({
      where: { email: { endsWith: '@sams.local' } },
      data: { passwordHash: hash, isActive: true, deletedAt: null },
    });
    console.log(`Reset ${r.count} demo account(s) (@sams.local) to ${DEMO_PASSWORD}`);
  } else {
    const password = b || DEMO_PASSWORD;
    if (password.length < 8) { console.error('Use at least 8 characters.'); process.exit(1); }
    const user = await prisma.user.findFirst({ where: { email: a } });
    if (!user) { console.error(`No account with email ${a}`); process.exit(1); }
    await prisma.user.update({
      where: { id: user.id },
      data: { passwordHash: await argon2.hash(password), isActive: true, deletedAt: null },
    });
    console.log(`Password for ${a} set to: ${password}  (role: ${user.role})`);
  }
  await prisma.$disconnect();
})().catch((e) => { console.error(e); process.exit(1); });
