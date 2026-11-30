process.env.JWT_ACCESS_SECRET = 'x'; process.env.JWT_REFRESH_SECRET = 'y';
const root = require('path').resolve(__dirname, '../..');
const saved = [];
const fake = {
  applicant: { findFirst: async (a) => (a.where.id === '3f2b8c1e-5d4a-4b6f-9a7c-1d2e3f4a5b6c' ? { id: a.where.id, email: 'Awa@Example.com', stage: 'CODE_ISSUED' } : null) },
  paymentProof: { upsert: async (a) => { saved.push(a); return a; } },
};
require.cache[require.resolve(root + '/src/lib/prisma')] = { id: 'p', filename: 'p', loaded: true, exports: fake };
const express = require(root + '/node_modules/express');
const app = express(); app.use('/api/public/receipt', express.json({ limit: '3mb' })); app.use(express.json({ limit: '1mb' })); app.use('/api/public', require(root + '/src/routes/public'));
const test = require('node:test'), assert = require('node:assert'); let s, b;
test.before(() => new Promise((r) => { s = app.listen(0, () => { b = 'http://127.0.0.1:' + s.address().port; r(); }); })); test.after(() => s.close());
const post = (body) => fetch(b + '/api/public/receipt', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
const ID = '3f2b8c1e-5d4a-4b6f-9a7c-1d2e3f4a5b6c';
const small = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(497, 1)]).toString('base64'); // a JPEG header

test('a receipt is stored only when reference and email match', async () => {
  assert.equal((await post({ referenceId: ID, email: 'awa@example.com', mimeType: 'image/jpeg', data: small })).status, 201);
  assert.equal(saved[0].create.sizeBytes, 500);
  assert.equal((await post({ referenceId: ID, email: 'someone@else.com', mimeType: 'image/jpeg', data: small })).status, 404);
});
test('wrong file types and oversized files are refused', async () => {
  assert.equal((await post({ referenceId: ID, email: 'awa@example.com', mimeType: 'application/zip', data: small })).status, 400);
  const big = Buffer.concat([Buffer.from('%PDF-'), Buffer.alloc(1_600_000, 1)]).toString('base64');
  assert.equal((await post({ referenceId: ID, email: 'awa@example.com', mimeType: 'application/pdf', data: big })).status, 413);
});

test('a file that is not really a photo or PDF is refused', async () => {
  const fake = Buffer.from('<html>not an image</html>'.padEnd(60, ' ')).toString('base64');
  assert.equal((await post({ referenceId: ID, email: 'awa@example.com', mimeType: 'image/jpeg', data: fake })).status, 400);
});
