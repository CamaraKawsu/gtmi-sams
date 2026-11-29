/** Full name with the middle name or initials when there is one: "Fatou B. Camara". */
function fullName(p) {
  if (!p) return '';
  return [p.firstName, p.middleName, p.lastName].map((x) => (x || '').trim()).filter(Boolean).join(' ');
}
module.exports = { fullName };
