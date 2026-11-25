/**
 * Creates the first real administrator on a new (live) database.
 *
 *   ADMIN_EMAIL=registrar@gtmi.gm ADMIN_PASSWORD='a-long-password' ADMIN_NAME='Full Name' npm run create:admin
 *
 * Safe to run again: if the email exists, it only resets that account to an
 * active ADMIN with the new password. The live site is NOT seeded with demo
 * accounts, so there is no known default password on the public internet.
 */
require('dotenv').config();
const argon2 = require('argon2');
const prisma = require('../src/lib/prisma');

(async () => {
  const email = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD || '';
  const fullName = (process.env.ADMIN_NAME || 'System Administrator').trim();
  if (!email || !email.includes('@')) { console.error('Set ADMIN_EMAIL to a valid email address.'); process.exit(1); }
  if (password.length < 10) { console.error('Set ADMIN_PASSWORD to at least 10 characters.'); process.exit(1); }
  const passwordHash = await argon2.hash(password);
  const existing = await prisma.user.findFirst({ where: { email } });
  if (existing) {
    await prisma.user.update({ where: { id: existing.id }, data: { passwordHash, role: 'ADMIN', isActive: true, deletedAt: null, fullName } });
    console.log(`Updated existing account ${email} as an active ADMIN with the new password.`);
  } else {
    await prisma.user.create({ data: { email, passwordHash, fullName, role: 'ADMIN' } });
    console.log(`Created ADMIN account ${email}.`);
  }
})().catch((e) => { console.error(e); process.exit(1); }).finally(() => prisma.$disconnect());
