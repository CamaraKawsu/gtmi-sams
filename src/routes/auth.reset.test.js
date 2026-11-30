process.env.JWT_ACCESS_SECRET = 'x'; process.env.JWT_REFRESH_SECRET = 'y'; process.env.SMTP_HOST = 'smtp.test'; process.env.SMTP_USER = 'u'; process.env.SMTP_PASS = 'p';
const root = require('path').resolve(__dirname, '../..');
const argon2 = require(root + '/node_modules/argon2');
const crypto = require('crypto');
let user; const resets = []; const audits = []; const sent = [];
const fake = {
  user: { findFirst: async (a) => (user && a.where.email === user.email ? user : null), update: async ({ data }) => { user = { ...user, ...data }; return user; } },
  passwordReset: {
    updateMany: async ({ where, data }) => { let n = 0; resets.forEach((r) => { if ((where.id ? r.id === where.id : r.userId === where.userId) && !r.usedAt) { Object.assign(r, data); n++; } }); return { count: n }; },
    create: async ({ data }) => { const r = { id: 'R' + (resets.length + 1), usedAt: null, ...data }; resets.push(r); return r; },
    findUnique: async ({ where }) => { const r = resets.find((x) => x.tokenHash === where.tokenHash); return r ? { ...r, user } : null; },
  },
  auditLog: { create: async (a) => { audits.push(JSON.stringify(a)); return a; } },
  $transaction: async (fn) => fn(fake),
};
require.cache[require.resolve(root + '/src/lib/prisma')] = { id: 'p', filename: 'p', loaded: true, exports: fake };
const mailer = require(root + '/src/lib/mailer');
mailer.sendMail = async (m) => { sent.push(m); return true; };
const express = require(root + '/node_modules/express'), cp = require(root + '/node_modules/cookie-parser');
const app = express(); app.use(express.json()); app.use(cp());
app.use('/api/auth', require(root + '/src/routes/auth'));
const test = require('node:test'), assert = require('node:assert'); let s, b;
test.before(() => new Promise((r) => { s = app.listen(0, () => { b = 'http://127.0.0.1:' + s.address().port; r(); }); })); test.after(() => s.close());
const post = (p, body) => fetch(b + p, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
const tokenFrom = () => /#reset=([\w-]+)/.exec(sent[sent.length - 1].text)[1];
const wait = () => new Promise((r) => setTimeout(r, 80));

test('forgot: same answer for known and unknown emails; only a hash is stored; link works once', async () => {
  user = { id: 'U1', email: 'awa@gtmi.gm', fullName: 'Awa', role: 'STUDENT', isActive: true, passwordHash: await argon2.hash('Old-pass-1234') };
  const a = await (await post('/api/auth/forgot', { email: 'awa@gtmi.gm' })).json();
  const c = await (await post('/api/auth/forgot', { email: 'nobody@gtmi.gm' })).json();
  assert.equal(a.message, c.message);
  await wait();
  assert.equal(sent.length, 1);
  assert.equal(sent[0].to, 'awa@gtmi.gm');
  const token = tokenFrom();
  assert.equal(resets.length, 1);
  assert.notEqual(resets[0].tokenHash, token);
  assert.equal(resets[0].tokenHash, crypto.createHash('sha256').update(token).digest('hex'));
  assert.ok(new Date(resets[0].expiresAt) - Date.now() <= 30 * 60 * 1000);

  assert.equal((await post('/api/auth/reset', { token, password: 'password123' })).status, 400); // weak
  assert.equal((await post('/api/auth/reset', { token: 'x'.repeat(43), password: 'Brand-new-9981' })).status, 400); // unknown
  const ok = await post('/api/auth/reset', { token, password: 'Brand-new-9981' });
  assert.equal(ok.status, 200);
  assert.ok(user.passwordChangedAt);
  assert.equal((await post('/api/auth/login', { email: 'awa@gtmi.gm', password: 'Brand-new-9981' })).status, 200);
  assert.equal((await post('/api/auth/reset', { token, password: 'Another-pass-77' })).status, 400); // used already
  assert.ok(audits.some((x) => x.includes('PASSWORD_RESET_REQUEST')) && audits.some((x) => x.includes('"PASSWORD_RESET"')));
});

test('an expired link is refused, and a new request cancels the older link', async () => {
  await post('/api/auth/forgot', { email: 'awa@gtmi.gm' }); await wait();
  const first = tokenFrom();
  await post('/api/auth/forgot', { email: 'awa@gtmi.gm' }); await wait();
  assert.equal((await post('/api/auth/reset', { token: first, password: 'Brand-new-1122' })).status, 400);
  const second = tokenFrom();
  resets.find((r) => r.tokenHash === crypto.createHash('sha256').update(second).digest('hex')).expiresAt = new Date(Date.now() - 1000);
  assert.equal((await post('/api/auth/reset', { token: second, password: 'Brand-new-1122' })).status, 400);
});

test('a sign-in from before the password change is no longer accepted', async () => {
  user = { ...user, passwordChangedAt: new Date(Date.now() + 5000) };
  const jwt = require(root + '/node_modules/jsonwebtoken');
  const old = jwt.sign({ id: 'U1' }, 'y', { expiresIn: '8h' });
  const r = await fetch(b + '/api/auth/refresh', { method: 'POST', headers: { Cookie: `refreshToken=${old}` } });
  assert.equal(r.status, 401);
});
