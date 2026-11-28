const crypto = require('crypto');

/**
 * DIT/01/26/008/P -> dit-01-26-008-p@students.gtmi.local
 *
 * Many GTMI students have no email address at enrolment. Rather than block
 * account creation on a field that doesn't exist for them, the matric
 * number — already guaranteed unique — becomes the login identifier. An
 * admin can attach a real email later once the student has one; this is
 * not the student's inbox, just a unique handle the login system needs.
 *
 * Shared by both account-creation paths (direct enrolment in students.js,
 * and admission approval in admissions.js) so the two never drift into
 * inconsistent login-identifier formats.
 */
function deriveLoginEmail(matricNumber) {
  return `${matricNumber.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}@students.gtmi.local`;
}

/**
 * A short random temporary password, handed back to the admin ONCE in the
 * create/approve response and never stored or logged in plaintext.
 *
 * Deliberately random per account, not a fixed shared default — a single
 * guessable password reused across every approved applicant is a real
 * access-control weakness, not just a convenience shortcut. The account is
 * flagged mustChangePassword, so the person must replace it at first
 * sign-in.
 */
function generateTempPassword() {
  return crypto.randomBytes(6).toString('base64url'); // e.g. "K3f9pQ2x"
}

/**
 * Rules for a password a person chooses for themselves: at least 8
 * characters, at least one letter and one digit, and not the one they had.
 * Returns an error message, or null when the password is acceptable.
 */
// Passwords that are guessed first. Matching ignores case and ignores digits added at the end.
const COMMON_PASSWORDS = ['password', 'passw0rd', 'qwerty', 'qwertyuiop', 'letmein', 'welcome', 'admin', 'administrator', 'iloveyou', 'monkey', 'dragon', 'football', 'abc', 'abcdef', 'gambia', 'banjul', 'serrekunda', 'kanifing', 'gtmi', 'student', 'changeme', 'default', 'login', 'master'];

function passwordProblem(next, current, email) {
  if (typeof next !== 'string' || next.length < 10) return 'Use at least 10 characters.';
  if (!/[A-Za-z]/.test(next) || !/\d/.test(next)) return 'Include at least one letter and one number.';
  if (next === current) return 'Choose a password different from the one you were given.';
  const base = next.toLowerCase().replace(/[\d\W_]+$/g, '');
  if (COMMON_PASSWORDS.includes(base)) return 'That password is too common. Choose something harder to guess.';
  const local = String(email || '').split('@')[0].toLowerCase();
  if (local.length >= 4 && next.toLowerCase().includes(local)) return 'Do not use your email name inside your password.';
  if (/^(.)\1+$/.test(next)) return 'Do not repeat one character.';
  return null;
}

module.exports = { deriveLoginEmail, generateTempPassword, passwordProblem };
