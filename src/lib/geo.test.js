const test = require('node:test');
const assert = require('node:assert');
const { placesFor, isPublic, _cache } = require('./geo');

test('private addresses are labelled and never looked up', async () => {
  let calls = 0;
  const f = async () => { calls++; return { json: async () => ({}) }; };
  const r = await placesFor(['127.0.0.1', '192.168.1.5', '::1', '10.0.0.2'], f);
  assert.equal(calls, 0);
  assert.equal(r['192.168.1.5'], 'Private network');
  assert.equal(isPublic('8.8.8.8'), true);
});

test('public address gets a place once, then comes from the cache; failures give null', async () => {
  _cache.clear();
  let calls = 0;
  const f = async (url) => { calls++; if (url.includes('2.2.2.2')) throw new Error('down'); return { json: async () => ({ success: true, city: 'Serrekunda', country: 'The Gambia' }) }; };
  assert.equal((await placesFor(['41.1.1.1'], f))['41.1.1.1'], 'Serrekunda, The Gambia');
  await placesFor(['41.1.1.1'], f);
  assert.equal(calls, 1);
  assert.equal((await placesFor(['2.2.2.2'], f))['2.2.2.2'], null);
});
