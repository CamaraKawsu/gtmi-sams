const test = require('node:test');
const assert = require('node:assert');
const { phoneDigits, whatsappLink, defaultMessage } = require('./notices');

test('Gambian numbers get the 220 code and non-numbers are rejected', () => {
  assert.equal(phoneDigits('7123456'), '2207123456');
  assert.equal(phoneDigits('+220 712 3456'), '2207123456');
  assert.equal(phoneDigits('00220 7123456'), '2207123456');
  assert.equal(phoneDigits('abc'), null);
  assert.equal(phoneDigits(null), null);
  assert.equal(whatsappLink('7123456', 'Hi there'), 'https://wa.me/2207123456?text=Hi%20there');
  assert.equal(whatsappLink('12', 'x'), null);
});

test('default wording names the class, date and place', () => {
  const m = defaultMessage('ORIENTATION', { classCode: 'CTE-2026-02', programmeName: 'Computing and Technology Essentials', date: '2026-12-05', time: '10:00', venue: 'GTMI Kanifing' });
  assert.match(m.subject, /CTE-2026-02/);
  assert.match(m.body, /Saturday, 5 December 2026 at 10:00/);
  assert.match(m.body, /GTMI Kanifing/);
  assert.match(defaultMessage('CLASS_START', { classCode: 'C1', programmeName: 'P' }).body, /starts on a date to be confirmed/);
});

test('interview invitation names the Head of Academic Affairs, date, venue and what to bring', () => {
  const { interviewMessage } = require('./notices');
  const m = interviewMessage({ name: 'Awa Jallow', programmeName: 'Certificate in IT', programmeCode: 'CIT', date: '2026-12-02', time: '10:00', venue: 'GTMI Kanifing campus', phone: '+220 439 6789' });
  assert.match(m.subject, /Admissions Interview/);
  assert.match(m.body, /Head of Academic Affairs/);
  assert.match(m.body, /Wednesday, 2 December 2026 at 10:00/);
  assert.match(m.body, /original academic documents/); assert.doesNotMatch(m.body, /passport|national ID/i);
  assert.match(m.body, /\+220 439 6789/);
});
