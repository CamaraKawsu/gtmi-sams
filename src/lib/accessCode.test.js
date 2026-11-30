const test = require('node:test');
const assert = require('node:assert');
const { newAccessCode, codesMatch } = require('./accessCode');
const { admissionFeeRequired } = require('./policies');

test('codes look like GTMI-XXXX-XXXX and match ignoring case, spaces and dashes', () => {
  const c = newAccessCode();
  assert.match(c, /^GTMI-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
  assert.ok(codesMatch(c, c.toLowerCase().replace(/-/g, ' ')));
  assert.equal(codesMatch(c, 'GTMI-AAAA-AAAA'), c === 'GTMI-AAAA-AAAA');
  assert.equal(codesMatch(null, c), false);
});
test('the application fee applies to the programmes GTMI named and to students from another school', () => {
  for (const code of ['CTE', 'ITE', 'CCNA', 'GRD', 'CYS', 'VED', 'MMD']) assert.equal(admissionFeeRequired(code, undefined), true, code);
  assert.equal(admissionFeeRequired('CIT', 'GTMI'), false);
  assert.equal(admissionFeeRequired('DIT', 'GTMI'), false);
  assert.equal(admissionFeeRequired('CIT', 'ELSEWHERE'), true);
  assert.equal(admissionFeeRequired('DIT', 'ELSEWHERE'), true);
});
