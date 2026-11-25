const test = require('node:test');
const assert = require('node:assert');
const { checkEntryPayment, minimumRequired } = require('./payments');
const { orientationRequired, uniformRequired, finalPaymentDue } = require('./policies');

const ok = (payment, extra = {}) => checkEntryPayment({ feeAmount: 10000, payment, now: new Date('2026-11-10T12:00:00Z'), ...extra });

test('50% of the fee is the minimum', () => {
  assert.equal(minimumRequired(10000), 5000);
  assert.equal(minimumRequired(15000), 7500);
  assert.equal(minimumRequired(3333), 1666.5);
});

test('exactly 50% with a bank slip reference is enough', () => {
  const r = ok({ amount: 5000, receiptNo: 'GTMI-0412', paidAt: '2026-11-09' });
  assert.deepEqual([r.required, r.paidAfter], [5000, 5000]);
});

test('under 50% is refused with the amounts in the message', () => {
  assert.throws(() => ok({ amount: 4999, receiptNo: 'R1' }), (e) => e.status === 409 && /4,999 of 10,000 GMD/.test(e.message) && /5,000/.test(e.message));
});

test('no bank slip reference means no proof of payment', () => {
  assert.throws(() => ok({ amount: 6000, receiptNo: '  ' }), (e) => e.status === 409 && /bank deposit slip or transfer reference/.test(e.message));
});

test('missing amount, bad date and future date are refused', () => {
  assert.throws(() => ok({ receiptNo: 'R1' }), (e) => e.status === 400);
  assert.throws(() => ok({ amount: 6000, receiptNo: 'R1', paidAt: 'nonsense' }), (e) => e.status === 400);
  assert.throws(() => ok({ amount: 6000, receiptNo: 'R1', paidAt: '2026-12-25' }), (e) => e.status === 400);
});

test('earlier payments count towards the 50%', () => {
  assert.doesNotThrow(() => checkEntryPayment({ feeAmount: 10000, alreadyPaid: 5000 }));
  assert.throws(() => checkEntryPayment({ feeAmount: 10000, alreadyPaid: 3000 }), (e) => e.status === 409);
});

test('a programme with no fee set cannot take an entry payment', () => {
  assert.throws(() => checkEntryPayment({ feeAmount: null, payment: { amount: 100, receiptNo: 'R' } }), /No fee has been set/);
});

test('orientation: CTE, CCNA and ITE only. Uniform: CTE, CIT and DIT only', () => {
  assert.deepEqual(['CTE', 'CIT', 'DIT', 'CCNA', 'ITE'].map(orientationRequired), [true, false, false, true, true]);
  assert.deepEqual(['CTE', 'CIT', 'DIT', 'CCNA', 'ITE'].map(uniformRequired), [true, true, true, false, false]);
});

test('final payment is due one calendar month before the course ends', () => {
  assert.equal(finalPaymentDue('2026-12-21T00:00:00Z').toISOString().slice(0, 10), '2026-11-21');
  assert.equal(finalPaymentDue(null), null);
});
