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

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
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
    refreshToken: jwt.sign({ id: user.id }, process.env.JWT_REFRESH_SECRET, { expiresIn: '7d' }),
  };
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
    if (!ok) return res.status(401).json({ error: 'Email or password is incorrect.' });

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
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });

    res.json({
      accessToken,
      user: {
        id: user.id, email: user.email, fullName: user.fullName, role: user.role,
        mustChangePassword: !!user.mustChangePassword,
      },
    });
  } catch (err) { next(err); }
});

router.post('/refresh', async (req, res) => {
  try {
    const token = req.cookies?.refreshToken;
    if (!token) return res.status(401).json({ error: 'Sign in to continue.' });

    const { id } = jwt.verify(token, process.env.JWT_REFRESH_SECRET);
    const user = await prisma.user.findFirst({ where: { id, deletedAt: null, isActive: true } });
    if (!user) return res.status(401).json({ error: 'Sign in to continue.' });

    res.json({ accessToken: issueTokens(user).accessToken });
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
    const problem = passwordProblem(newPassword, currentPassword);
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
  res.clearCookie('refreshToken');
  res.json({ ok: true });
});

module.exports = router;
