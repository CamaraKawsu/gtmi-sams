process.env.JWT_ACCESS_SECRET = 'x'; process.env.JWT_REFRESH_SECRET = 'y';
const root = require('path').resolve(__dirname, '../..');
const apps = [];
const docs = [];
const proofs = [];
const programmes = { CTE: { id: 'p1', code: 'CTE', name: 'Computing and Technology Essentials' }, CIT: { id: 'p2', code: 'CIT', name: 'Certificate in IT' } };
const withProg = (x) => (x ? { ...x, programme: Object.values(programmes).find((p) => p.id === x.programmeId) } : null);
const fake = {
  programme: { findFirst: async (a) => programmes[a.where.code] || null },
  applicant: {
    create: async ({ data }) => { const a = { id: '3f2b8c1e-5d4a-4b6f-9a7c-1d2e3f4a5b6' + apps.length, status: 'PENDING', ...data }; apps.push(a); return a; },
    findFirst: async (a) => withProg(apps.find((x) => (!a.where.id || x.id === a.where.id) && (!a.where.email || x.email === a.where.email) && x.status === 'PENDING' && (!a.where.accessCode || x.accessCode))),
    findMany: async (a) => apps.filter((x) => (!a.where.email || x.email === a.where.email) && x.status === 'PENDING' && x.accessCode).map(withProg),
    update: async ({ where, data }) => Object.assign(apps.find((x) => x.id === where.id), data),
    updateMany: async ({ where, data }) => { const x = apps.find((y) => y.id === where.id && y.stage === where.stage); if (!x) return { count: 0 }; Object.assign(x, data); return { count: 1 }; },
  },
  applicantDocument: {
    findMany: async ({ where }) => docs.filter((d) => d.applicantId === where.applicantId),
    upsert: async ({ create }) => { docs.push(create); return create; },
  },
  paymentProof: { findUnique: async ({ where }) => proofs.find((p) => p.applicantId === where.applicantId) || null, upsert: async ({ create }) => { proofs.push(create); return create; } },
};
require.cache[require.resolve(root + '/src/lib/prisma')] = { id: 'p', filename: 'p', loaded: true, exports: fake };
const express = require(root + '/node_modules/express');
const app = express(); app.use(express.json()); app.use('/api/public', require(root + '/src/routes/public'));
const test = require('node:test'), assert = require('node:assert'); let s, b;
test.before(() => new Promise((r) => { s = app.listen(0, () => { b = 'http://127.0.0.1:' + s.address().port; r(); }); })); test.after(() => s.close());
const post = (path, body) => fetch(b + '/api/public' + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

test('CTE needs the application fee: no code until GTMI verifies it', async () => {
  const r = await post('/start', { firstName: 'Awa', lastName: 'Jallow', email: 'awa@example.com', phone: '7001122', programmeCode: 'CTE', feeRef: 'SLIP-1' });
  assert.equal(r.status, 201);
  const d = await r.json();
  assert.equal(d.feeRequired, true); assert.equal(d.fee, 200); assert.equal(d.code, null);
  assert.equal(apps[0].stage, 'FEE_PENDING');
  const c = await post('/continue', { email: 'awa@example.com', code: 'GTMI-AAAA-AAAA', nextOfKinName: 'X Y', nextOfKinRelationship: 'Aunt', nextOfKinPhone: '7001122', employmentStatus: 'STUDENT' });
  assert.equal(c.status, 404);
});
test('CIT from GTMI pays no fee and gets the code at once; the code opens step 2', async () => {
  const r = await post('/start', { firstName: 'Bai', lastName: 'Ceesay', email: 'bai@example.com', phone: '7002233', programmeCode: 'CIT', priorStudy: 'GTMI' });
  const d = await r.json();
  assert.equal(d.feeRequired, false); assert.match(d.code, /^GTMI-/);
  const wrong = await post('/continue', { email: 'bai@example.com', code: 'GTMI-ZZZZ-ZZZZ' });
  assert.equal(wrong.status, 404);
  const ok = await post('/continue', { email: 'BAI@example.com'.toLowerCase(), code: d.code.toLowerCase() });
  assert.equal(ok.status, 200);
  const early = await post('/complete', { referenceId: d.referenceId, email: 'bai@example.com', code: d.code, address: 'Serrekunda', paymentRef: 'T-9', nextOfKinName: 'Ebrima Ceesay', nextOfKinRelationship: 'Brother', nextOfKinPhone: '7001122', employmentStatus: 'STUDENT' });
  assert.equal(early.status, 400); assert.match((await early.json()).error, /passport-size photo/);
  assert.equal((await post('/document', { referenceId: d.referenceId, email: 'bai@example.com', kind: 'PHOTO', mimeType: 'image/png', data: PNG })).status, 201);
  const done = await post('/complete', { referenceId: d.referenceId, email: 'bai@example.com', code: d.code, address: 'Serrekunda', paymentRef: 'T-9', nextOfKinName: 'Ebrima Ceesay', nextOfKinRelationship: 'Brother', nextOfKinPhone: '7001122', employmentStatus: 'STUDENT' });
  assert.equal(done.status, 200);
  assert.equal(apps.find((x) => x.id === d.referenceId).stage, 'SUBMITTED');
  assert.equal((await post('/continue', { email: 'bai@example.com', code: d.code })).status, 409);
});
test('CIT from another school pays the fee and must say where they studied', async () => {
  assert.equal((await post('/start', { firstName: 'C', lastName: 'D', email: 'c@example.com', phone: '7002244', programmeCode: 'CIT' })).status, 400);
  const d = await (await post('/start', { firstName: 'C', lastName: 'D', email: 'c@example.com', phone: '7002244', programmeCode: 'CIT', priorStudy: 'ELSEWHERE', priorInstitution: 'Example Technical Institute' })).json();
  assert.equal(d.feeRequired, true);
  assert.equal(apps.find((x) => x.id === d.referenceId).priorInstitution, 'Example Technical Institute');
  const early = await post('/complete', { referenceId: d.referenceId, email: 'c@example.com', code: 'GTMI-AAAA-AAAA', nextOfKinName: 'X Y', nextOfKinRelationship: 'Aunt', nextOfKinPhone: '7001122', employmentStatus: 'STUDENT' });
  assert.equal(early.status, 404);
});

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47]), Buffer.alloc(40)]).toString('base64');
test('the same person cannot open a second application for the same programme', async () => {
  const body = { firstName: 'Dup', lastName: 'Licate', email: 'dup@example.com', phone: '7003344', programmeCode: 'CIT', priorStudy: 'GTMI' };
  assert.equal((await post('/start', body)).status, 201);
  const again = await post('/start', body);
  assert.equal(again.status, 409);
  assert.match((await again.json()).error, /already have an open application/);
});
test('phone number is required in step 1', async () => {
  assert.equal((await post('/start', { firstName: 'N', lastName: 'P', email: 'np@example.com', programmeCode: 'CIT', priorStudy: 'GTMI' })).status, 400);
});
test('step 2 is accepted once, and CTE needs its Grade 9 proof and a tuition slip or reference first', async () => {
  const d = apps.find((x) => x.email === 'awa@example.com');
  d.stage = 'CODE_ISSUED'; d.accessCode = 'GTMI-CCCC-DDDD';
  const base = { referenceId: d.id, email: 'awa@example.com', code: 'GTMI-CCCC-DDDD', address: 'Brusubi', nextOfKinName: 'Ebrima Ceesay', nextOfKinRelationship: 'Brother', nextOfKinPhone: '7001122', employmentStatus: 'STUDENT' };
  const noPhoto = await post('/complete', { ...base, paymentRef: 'T-1' });
  assert.equal(noPhoto.status, 400); assert.match((await noPhoto.json()).error, /passport-size photo/);
  assert.equal((await post('/document', { referenceId: d.id, email: 'awa@example.com', kind: 'PHOTO', mimeType: 'image/png', data: PNG })).status, 201);
  const noDoc = await post('/complete', { ...base, paymentRef: 'T-1' });
  assert.equal(noDoc.status, 400); assert.match((await noDoc.json()).error, /entry qualification/);
  const up = await post('/document', { referenceId: d.id, email: 'awa@example.com', kind: 'QUALIFICATION', mimeType: 'image/png', data: PNG });
  assert.equal(up.status, 201);
  const noPay = await post('/complete', base);
  assert.equal(noPay.status, 400); assert.match((await noPay.json()).error, /tuition bank slip/);
  assert.equal((await post('/complete', { ...base, paymentRef: 'T-1' })).status, 200);
  const twice = await post('/complete', { ...base, paymentRef: 'CHANGED' });
  assert.equal(twice.status, 409);
  assert.equal(d.paymentRef, 'T-1');
});
test('uploads must be real files and only at the right stage', async () => {
  const d = apps.find((x) => x.email === 'c@example.com');
  assert.equal(d.stage, 'FEE_PENDING');
  const fake = Buffer.from('<script>alert(1)</script>').toString('base64').padEnd(40, 'A');
  const bad = await post('/document', { referenceId: d.id, email: 'c@example.com', kind: 'FEE_RECEIPT', mimeType: 'image/png', data: fake });
  assert.equal(bad.status, 400);
  const wrongStage = await post('/document', { referenceId: d.id, email: 'c@example.com', kind: 'PHOTO', mimeType: 'image/png', data: PNG });
  assert.equal(wrongStage.status, 409);
  const ok = await post('/document', { referenceId: d.id, email: 'c@example.com', kind: 'FEE_RECEIPT', mimeType: 'image/png', data: PNG });
  assert.equal(ok.status, 201);
});

test('step 2 needs an emergency contact and employment status; WhatsApp is kept apart from the phone', async () => {
  const r = await post('/start', { firstName: 'Fanta', lastName: 'Jallow', email: 'fanta@example.com', phone: '7003344', whatsapp: '3005566', programmeCode: 'CIT', priorStudy: 'GTMI' });
  const d = await r.json();
  assert.equal(r.status, 201);
  assert.equal(apps.find((x) => x.id === d.referenceId).whatsapp, '3005566');
  const base = { referenceId: d.referenceId, email: 'fanta@example.com', code: d.code, address: 'Bakau', paymentRef: 'T-5' };
  await post('/document', { referenceId: d.referenceId, email: 'fanta@example.com', kind: 'PHOTO', mimeType: 'image/png', data: PNG });
  const noKin = await post('/complete', { ...base, employmentStatus: 'STUDENT' });
  assert.equal(noKin.status, 400);
  const noStatus = await post('/complete', { ...base, nextOfKinName: 'Awa Jallow', nextOfKinRelationship: 'Mother', nextOfKinPhone: '7009900' });
  assert.equal(noStatus.status, 400);
  const ok = await post('/complete', { ...base, employmentStatus: 'SELF_EMPLOYED', nextOfKinName: 'Awa Jallow', nextOfKinRelationship: 'Mother', nextOfKinPhone: '7009900', healthNote: 'Asthma' });
  assert.equal(ok.status, 200);
  const a = apps.find((x) => x.id === d.referenceId);
  assert.equal(a.healthNote, 'Asthma'); assert.equal(a.nextOfKinRelationship, 'Mother');
});

test('studied elsewhere: the institution is required, and transcript and certificate can be attached in Step 1', async () => {
  const noName = await post('/start', { firstName: 'Ous', lastName: 'Sowe', email: 'ous@example.com', phone: '7005566', programmeCode: 'CIT', priorStudy: 'ELSEWHERE' });
  assert.equal(noName.status, 400); assert.match((await noName.json()).error, /name of the institution/);
  const r = await post('/start', { firstName: 'Ous', lastName: 'Sowe', email: 'ous@example.com', phone: '7005566', programmeCode: 'CIT', priorStudy: 'ELSEWHERE', priorInstitution: 'Example Technical Institute' });
  const d = await r.json(); assert.equal(r.status, 201);
  for (const kind of ['TRANSCRIPT', 'CERTIFICATE']) {
    assert.equal((await post('/document', { referenceId: d.referenceId, email: 'ous@example.com', kind, mimeType: 'image/png', data: PNG })).status, 201);
  }
  // The photo still belongs to Step 2.
  assert.equal((await post('/document', { referenceId: d.referenceId, email: 'ous@example.com', kind: 'PHOTO', mimeType: 'image/png', data: PNG })).status, 409);
});
