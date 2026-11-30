const crypto = require('crypto');
// No 0/O, 1/I/L: easy to read out over the phone.
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

/** A code like GTMI-7K4Q-9M2X. */
function newAccessCode() {
  const pick = (n) => Array.from({ length: n }, () => ALPHABET[crypto.randomInt(ALPHABET.length)]).join('');
  return `GTMI-${pick(4)}-${pick(4)}`;
}

/** Compare codes ignoring case, spaces and dashes. */
const normaliseCode = (c) => String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
const codesMatch = (a, b) => Boolean(a) && Boolean(b) && normaliseCode(a) === normaliseCode(b);

module.exports = { newAccessCode, normaliseCode, codesMatch };
