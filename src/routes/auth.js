const express = require('express');
const argon2 = require('argon2');
const jwt = require('jsonwebtoken');
const rateLimit = require('express-rate-limit');
const { z } = require('zod');
const prisma = require('../lib/prisma');
const { writeAudit } = require('../lib/audit');
const { passwordProblem } = require('../lib/accounts');
const { requireAuth } = require('../middleware/auth');
const crypto = require('crypto');
const mailer = require('../lib/mailer');
const { CONTACT } = require('../lib/policies');

const { deviceLabel } = require('../lib/device');
const router = express.Router();

// How long one sign-in lasts before the person must sign in again (a working day by default).
const SESSION_HOURS = Math.min(Math.max(Number(process.env.SESSION_HOURS) || 8, 1), 72);

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  // Counted per address AND per email, so one person guessing at one account is stopped
  // without locking a whole office that shares a network.
  keyGenerator: (req) => `${req.ip}|${String(req.body?.email || '').toLowerCase().slice(0, 120)}`,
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
          action: 'LOGIN_FAILED', after: { email: parsed.data.email.toLowerCase().slice(0, 120), device: deviceLabel(req.get('user-agent')) }, ip: req.ip,
        });
      } catch { /* a logging problem must not change the answer */ }
      return res.status(401).json({ error: 'Email or password is incorrect.' });
    }

    await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
    await writeAudit(null, {
      actorId: user.id, entityType: 'User', entityId: user.id,
      action: 'LOGIN', after: { device: deviceLabel(req.get('user-agent')) }, ip: req.ip,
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

    const { id, iat } = jwt.verify(token, process.env.JWT_REFRESH_SECRET);
    const user = await prisma.user.findFirst({ where: { id, deletedAt: null, isActive: true } });
    if (!user) return res.status(401).json({ error: 'Sign in to continue.' });
    // A password change or reset ends every older sign-in.
    if (user.passwordChangedAt && iat * 1000 < new Date(user.passwordChangedAt).getTime() - 1000) return res.status(401).json({ error: 'Your password was changed. Sign in again.' });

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
      data: { passwordHash: await argon2.hash(newPassword), mustChangePassword: false, passwordChangedAt: new Date() },
    });
    await writeAudit(null, {
      actorId: user.id, entityType: 'User', entityId: user.id, action: 'PASSWORD_CHANGE', ip: req.ip,
    });
    // This sign-in continues; every older one ends, because the password changed.
    const fresh = issueTokens(updated);
    res.cookie('refreshToken', fresh.refreshToken, { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'strict', maxAge: SESSION_HOURS * 60 * 60 * 1000 });
    res.json({ accessToken: fresh.accessToken, ok: true });
  } catch (err) { next(err); }
});

// ---- Forgotten password: a single-use, 30-minute link sent to the account's email ----
const RESET_MINUTES = 30;
const sha = (t) => crypto.createHash('sha256').update(t).digest('hex');
const forgotLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, max: 5,
  keyGenerator: (req) => `${req.ip}|${String(req.body?.email || '').toLowerCase().slice(0, 120)}`,
  message: { error: 'Too many requests. Please wait an hour, or call the office.' },
});
const resetLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 20, message: { error: 'Too many attempts. Please wait 15 minutes.' } });

/** POST /api/auth/forgot — always answers the same, so it cannot be used to find out who has an account. */
router.post('/forgot', forgotLimiter, async (req, res) => {
  const parsed = z.object({ email: z.string().trim().email() }).safeParse(req.body);
  const phone = CONTACT.landline;
  // Be honest when email is not switched on. This is the same for every address, so it does not reveal which accounts exist.
  if (!mailer.configured()) {
    res.json({ ok: true, emailOn: false, message: `Reset by email is not switched on yet. Please contact GTMI administration (${CONTACT.email}, or call ${phone}) and we will reset your password for you after we confirm who you are.` });
  } else {
    res.json({ ok: true, emailOn: true, message: `If that email belongs to a GTMI account, a reset link has been sent. It works once and expires in ${RESET_MINUTES} minutes. If nothing arrives, check your spam folder or call ${phone}.` });
  }
  if (!parsed.success) return;
  try {
    const user = await prisma.user.findFirst({ where: { email: parsed.data.email, deletedAt: null, isActive: true } });
    if (!user) return;
    const emailOn = mailer.configured();
    await writeAudit(null, { actorId: user.id, entityType: 'User', entityId: user.id, action: 'PASSWORD_RESET_REQUEST', after: { emailConfigured: emailOn }, ip: req.ip });
    if (!emailOn) return; // the office sees the request in the audit log and resets the password by hand
    const token = crypto.randomBytes(32).toString('base64url');
    await prisma.passwordReset.updateMany({ where: { userId: user.id, usedAt: null }, data: { usedAt: new Date() } });
    await prisma.passwordReset.create({ data: { userId: user.id, tokenHash: sha(token), expiresAt: new Date(Date.now() + RESET_MINUTES * 60 * 1000) } });
    const base = process.env.APP_URL || `${req.protocol}://${req.get('host')}`;
    await mailer.sendMail({
      to: user.email, subject: 'Reset your GTMI SAMS password',
      text: `Hello ${user.fullName},\n\nSomeone asked to reset the password for your GTMI SAMS account. To choose a new password, open this link within ${RESET_MINUTES} minutes (it works only once):\n\n${base}/index.html#reset=${token}\n\nIf you did not ask for this, ignore this email: your password stays the same.\n\nGTMI Student Administration`,
    });
  } catch (err) { console.error('forgot-password failed', err.message); }
});

/** POST /api/auth/reset — the link's token plus a new password. */
router.post('/reset', resetLimiter, async (req, res, next) => {
  try {
    const parsed = z.object({ token: z.string().min(20).max(200), password: z.string().min(1) }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Open the link from your email again, then enter a new password.' });
    const row = await prisma.passwordReset.findUnique({ where: { tokenHash: sha(parsed.data.token) }, include: { user: true } });
    if (!row || row.usedAt || new Date(row.expiresAt) < new Date() || !row.user || row.user.deletedAt || !row.user.isActive) {
      return res.status(400).json({ error: 'This link has expired or was already used. Ask for a new one.' });
    }
    const problem = passwordProblem(parsed.data.password, '', row.user.email);
    if (problem) return res.status(400).json({ error: problem });
    const hash = await argon2.hash(parsed.data.password);
    // The link can be used once, even if two requests arrive together.
    const claimed = await prisma.passwordReset.updateMany({ where: { id: row.id, usedAt: null }, data: { usedAt: new Date() } });
    if (claimed.count !== 1) return res.status(400).json({ error: 'This link has expired or was already used. Ask for a new one.' });
    await prisma.user.update({ where: { id: row.userId }, data: { passwordHash: hash, mustChangePassword: false, passwordChangedAt: new Date() } });
    await writeAudit(null, { actorId: row.userId, entityType: 'User', entityId: row.userId, action: 'PASSWORD_RESET', ip: req.ip });
    res.clearCookie('refreshToken', { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'strict' });
    res.json({ ok: true });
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
