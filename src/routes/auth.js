const express = require('express');
const argon2 = require('argon2');
const jwt = require('jsonwebtoken');
const rateLimit = require('express-rate-limit');
const { z } = require('zod');
const prisma = require('../lib/prisma');
const { writeAudit } = require('../lib/audit');
const { passwordProblem } = require('../lib/accounts');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();

// How long one sign-in lasts before the person must sign in again (a working day by default).
const SESSION_HOURS = Math.min(Math.max(Number(process.env.SESSION_HOURS) || 8, 1), 72);

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  // Counted per address AND per email, so one person guessing at one account is stopped
  // without locking a whole office that shares a network.
  keyGenerator: (req) => `${req.ip}|${String(req.body?.email || '').toLowerCase().slice(0, 120)}`,
  validate: { keyGeneratorIpFallback: false },
  // Only FAILED attempts count: a developer or a busy front desk signing in
  // successfully many times must never be locked out, while guessing still is.
  skipSuccessfulRequests: true,
  message: { error: 'Too many sign-in attempts. Wait 15 minutes and try again.' },
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

function issueTokens(user) {
  const payload = { id: user.id, role: user.role, email: user.email, mcp: !!user.mustChangePassword };
  return {
    accessToken: jwt.sign(payload, process.env.JWT_ACCESS_SECRET, { expiresIn: '15m' }),
    refreshToken: jwt.sign({ id: user.id }, process.env.JWT_REFRESH_SECRET, { expiresIn: `${SESSION_HOURS}h` }),
  };
}

function publicUser(user) {
  return { id: user.id, email: user.email, fullName: user.fullName, role: user.role, mustChangePassword: !!user.mustChangePassword };
}

router.post('/login', loginLimiter, async (req, res, next) => {
  try {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Enter your email and password.' });

    const user = await prisma.user.findFirst({
      where: { email: parsed.data.email, deletedAt: null, isActive: true },
    });

    // The same message whether the account exists or not, so the endpoint
    // cannot be used to discover which email addresses are registered.
    const ok = user && (await argon2.verify(user.passwordHash, parsed.data.password));
    if (!ok) {
      // Failed sign-ins are recorded (never the password) so repeated guessing is visible to the administrator.
      try {
        await writeAudit(null, {
          actorId: user ? user.id : null, entityType: 'User', entityId: user ? user.id : 'unknown',
          action: 'LOGIN_FAILED', after: { email: parsed.data.email.toLowerCase().slice(0, 120) }, ip: req.ip,
        });
      } catch { /* a logging problem must not change the answer */ }
      return res.status(401).json({ error: 'Email or password is incorrect.' });
    }

    await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
    await writeAudit(null, {
      actorId: user.id, entityType: 'User', entityId: user.id,
      action: 'LOGIN', ip: req.ip,
    });

    const { accessToken, refreshToken } = issueTokens(user);
    res.cookie('refreshToken', refreshToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'strict',
      maxAge: SESSION_HOURS * 60 * 60 * 1000,
    });

    res.json({ accessToken, user: publicUser(user) });
  } catch (err) { next(err); }
});

router.post('/refresh', async (req, res) => {
  try {
    const token = req.cookies?.refreshToken;
    if (!token) return res.status(401).json({ error: 'Sign in to continue.' });

    const { id } = jwt.verify(token, process.env.JWT_REFRESH_SECRET);
    const user = await prisma.user.findFirst({ where: { id, deletedAt: null, isActive: true } });
    if (!user) return res.status(401).json({ error: 'Sign in to continue.' });

    // The screen keeps the access token only in memory, so after a reload it asks for a fresh one
    // (and who the person is) here, using the secure cookie.
    res.json({ accessToken: issueTokens(user).accessToken, user: publicUser(user) });
  } catch {
    res.status(401).json({ error: 'Your session has expired. Sign in again.' });
  }
});

const changeSchema = z.object({ currentPassword: z.string().min(1), newPassword: z.string().min(1) });

/** POST /api/auth/change-password — any signed-in user, including one who must. */
router.post('/change-password', requireAuth, async (req, res, next) => {
  try {
    const parsed = changeSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Enter your current and new password.' });
    const { currentPassword, newPassword } = parsed.data;

    const user = await prisma.user.findFirst({ where: { id: req.user.id, deletedAt: null, isActive: true } });
    if (!user || !(await argon2.verify(user.passwordHash, currentPassword))) {
      return res.status(400).json({ error: 'Your current password is not correct.' });
    }
    const problem = passwordProblem(newPassword, currentPassword, user.email);
    if (problem) return res.status(400).json({ error: problem });

    const updated = await prisma.user.update({
      where: { id: user.id },
      data: { passwordHash: await argon2.hash(newPassword), mustChangePassword: false },
    });
    await writeAudit(null, {
      actorId: user.id, entityType: 'User', entityId: user.id, action: 'PASSWORD_CHANGE', ip: req.ip,
    });
    res.json({ accessToken: issueTokens(updated).accessToken, ok: true });
  } catch (err) { next(err); }
});

router.post('/logout', (req, res) => {
  res.clearCookie('refreshToken', { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'strict' });
  res.json({ ok: true });
});

/** POST /api/auth/print-token — a 60-second pass for opening a printable page in a new tab.
 *  A normal sign-in token never travels in a web address; only this one-use-style pass does. */
router.post('/print-token', requireAuth, (req, res) => {
  const token = jwt.sign({ id: req.user.id, role: req.user.role, email: req.user.email, scp: 'print' }, process.env.JWT_ACCESS_SECRET, { expiresIn: '60s' });
  res.json({ token });
});

module.exports = router;
