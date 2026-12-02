const test = require('node:test');
const assert = require('node:assert');
const { fullName } = require('./names');
test('full name includes middle name or initials when present', () => {
  assert.equal(fullName({ firstName: 'Fatou', middleName: 'B.', lastName: 'Camara' }), 'Fatou B. Camara');
  assert.equal(fullName({ firstName: 'Kawsu', lastName: 'Camara' }), 'Kawsu Camara');
  assert.equal(fullName({ firstName: 'Kawsu', middleName: '  ', lastName: 'Camara' }), 'Kawsu Camara');
});
const { properName } = require('./names');
test('names are put in proper case without breaking initials or mixed-case names', () => {
  assert.equal(properName('kawsu'), 'Kawsu');
  assert.equal(properName('  CAMARA '), 'Camara');
  assert.equal(properName("o'brien"), "O'Brien");
  assert.equal(properName('jallow-ceesay'), 'Jallow-Ceesay');
  assert.equal(properName('B.'), 'B.');
  assert.equal(properName('McDonald'), 'McDonald');
  assert.equal(fullName({ firstName: 'kawsu', lastName: 'camara' }), 'Kawsu Camara');
});
