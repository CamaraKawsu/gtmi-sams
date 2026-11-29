const test = require('node:test');
const assert = require('node:assert');
const { fullName } = require('./names');
test('full name includes middle name or initials when present', () => {
  assert.equal(fullName({ firstName: 'Fatou', middleName: 'B.', lastName: 'Camara' }), 'Fatou B. Camara');
  assert.equal(fullName({ firstName: 'Kawsu', lastName: 'Camara' }), 'Kawsu Camara');
  assert.equal(fullName({ firstName: 'Kawsu', middleName: '  ', lastName: 'Camara' }), 'Kawsu Camara');
});
