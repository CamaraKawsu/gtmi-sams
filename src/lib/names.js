/**
 * Names are saved and shown in proper case: "kawsu camara" and "KAWSU CAMARA" become "Kawsu Camara".
 * A word that already has mixed case ("McDonald", "DeSouza") and a one-letter initial ("B.") are left alone.
 */
function titleWord(w) {
  if (!w) return w;
  const hasLower = /[a-z]/.test(w), hasUpper = /[A-Z]/.test(w);
  const letters = w.replace(/[^A-Za-z]/g, '');
  if (hasLower && hasUpper) return w; // mixed case on purpose
  if (hasUpper && letters.length <= 2) return w; // initials such as "B." or "AB"
  return w.toLowerCase().replace(/(^|[-'’])([a-z])/g, (_m, p, c) => p + c.toUpperCase());
}

function properName(s) {
  return String(s == null ? '' : s).trim().replace(/\s+/g, ' ').split(' ').map(titleWord).join(' ');
}

/** Full name with the middle name or initials when there is one: "Fatou B. Camara". */
function fullName(p) {
  if (!p) return '';
  return [p.firstName, p.middleName, p.lastName].map((x) => properName(x)).filter(Boolean).join(' ');
}
module.exports = { fullName, properName };
