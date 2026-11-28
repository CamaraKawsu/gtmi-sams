const jwt = require('jsonwebtoken');

/**
 * Verify the access token and attach { id, role, email } to req.user.
 * Accepts the token from the Authorization header (every fetch() call from
 * the dashboard) OR a ?token= query param — the fallback exists for a plain
 * <a href> link (e.g. "Print Transcript" opening a new tab), which cannot
 * attach a custom header the way fetch() can. Same signed, expiring JWT
 * either way; this only changes where the server looks for it.
 */
function requireAuth(req, res, next) {
  const header = req.headers.authorization || '';
  const bearer = header.startsWith('Bearer ') ? header.slice(7) : null;
  const token = bearer || req.query.token || null;
  if (!token) return res.status(401).json({ error: 'Sign in to continue.' });

  try {
    req.user = jwt.verify(token, process.env.JWT_ACCESS_SECRET);
    // A token in the web address (browser history, logs) is only accepted when it is the
    // 60-second print pass; a real sign-in token must come in the Authorization header.
    if (!bearer && req.user.scp !== 'print') {
      return res.status(401).json({ error: 'Your session has expired. Sign in again.' });
    }
    if (bearer && req.user.scp === 'print') {
      return res.status(401).json({ error: 'Sign in to continue.' });
    }
    // An account still on its one-time password may do exactly one thing:
    // choose a new password. Enforced here, on the server, so it cannot be
    // skipped by calling the API directly.
    if (req.user.mcp && !req.originalUrl.startsWith('/api/auth/change-password')) {
      return res.status(403).json({
        error: 'Choose a new password before you continue.', code: 'PASSWORD_CHANGE_REQUIRED',
      });
    }
    next();
  } catch {
    return res.status(401).json({ error: 'Your session has expired. Sign in again.' });
  }
}

/**
 * Restrict a route to specific roles.
 *
 * This runs on the server for every request. Hiding a menu item in the
 * frontend is not access control — a student with a valid token can call any
 * endpoint directly, and your negative tests in Week 11 will prove it.
 */
function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user) return res.status(401).json({ error: 'Sign in to continue.' });
    if (!roles.includes(req.user.role)) {
      return res.status(403).json({ error: 'You do not have access to this.' });
    }
    next();
  };
}

module.exports = { requireAuth, requireRole };
