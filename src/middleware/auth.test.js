const test = require('node:test');
const assert = require('node:assert');
const jwt = require('jsonwebtoken');
process.env.JWT_ACCESS_SECRET = 'test-secret';
const { requireAuth } = require('./auth');
const { passwordProblem } = require('../lib/accounts');

function run(req) {
  let out = { next: false };
  const res = { status(c) { out.status = c; return this; }, json(b) { out.body = b; return this; } };
  requireAuth({ originalUrl: '/api/x', query: {}, headers: {}, ...req }, res, () => { out.next = true; });
  return out;
}
const sign = (p, o = {}) => jwt.sign(p, 'test-secret', { expiresIn: '60s', ...o });

test('real token in the URL is refused', () => {
  assert.equal(run({ query: { token: sign({ id: 1, role: 'ADMIN' }) } }).status, 401);
});
test('print token works in the URL but not as a Bearer token', () => {
  const t = sign({ id: 1, role: 'ADMIN', scp: 'print' });
  assert.equal(run({ query: { token: t } }).next, true);
  assert.equal(run({ headers: { authorization: 'Bearer ' + t } }).status, 401);
});
test('normal Bearer token works', () => {
  assert.equal(run({ headers: { authorization: 'Bearer ' + sign({ id: 1, role: 'ADMIN' }) } }).next, true);
});
test('weak passwords are rejected, strong accepted', () => {
  assert.ok(passwordProblem('short1'));
  assert.ok(passwordProblem('password123'));
  assert.ok(passwordProblem('aaaaaaaaaaaa'));
  assert.ok(!passwordProblem('Blue-River-2291', 'kawsu@gtmi.gm'));
});
