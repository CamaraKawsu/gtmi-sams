const test = require('node:test');
const assert = require('node:assert');

test('resit and repeat: bands, fees, and the CTE whole-course rule', () => {
  const { remedialFor } = require('./policies');
  assert.equal(remedialFor(80, 'CIT'), null);
  assert.deepEqual([remedialFor(79, 'CIT').kind, remedialFor(79, 'CIT').fee], ['RESIT', 500]);
  assert.equal(remedialFor(66, 'DIT').kind, 'RESIT');
  assert.deepEqual([remedialFor(65, 'CIT').kind, remedialFor(65, 'CIT').fee], ['REPEAT_MODULE', 1000]);
  assert.equal(remedialFor(64.6, 'DIT').kind, 'REPEAT_MODULE'); // rounds to 65, a repeat
  assert.equal(remedialFor(0, 'DIT').fee, 1000);
  assert.deepEqual([remedialFor(40, 'CTE', 3500).kind, remedialFor(40, 'CTE', 3500).fee], ['REPEAT_COURSE', 3500]);
  assert.deepEqual(['VED','GRD','MMD','CYS'].map((c) => remedialFor(40, c, 6000).kind), Array(4).fill('REPEAT_COURSE'));
  assert.equal(remedialFor(40, 'CTE').fee, 3500);
  assert.equal(remedialFor(70, 'CTE').kind, 'RESIT');
  assert.equal(remedialFor(40, 'CCNA'), null);
});

test('remedial summary: one fee for a whole-course repeat, module fees add up otherwise', () => {
  const pp = require.resolve('./prisma'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: {} };
  const { remedialSummary } = require('./transcript');
  const { remedialFor } = require('./policies');
  const m = (name, score, prog) => ({ moduleName: name, remedial: remedialFor(score, prog, 3500) });
  assert.equal(remedialSummary([m('A', 90, 'CIT')]), null);
  const cit = remedialSummary([m('A', 70, 'CIT'), m('B', 50, 'CIT'), m('C', 95, 'CIT')]);
  assert.equal(cit.totalFee, 1500); assert.equal(cit.wholeCourse, false); assert.equal(cit.items.length, 2);
  const cte = remedialSummary([m('A', 70, 'CTE'), m('B', 50, 'CTE')]);
  assert.equal(cte.totalFee, 3500); assert.equal(cte.wholeCourse, true);
});

test('remedial summary shows what is paid and what is still due', () => {
  const pp = require.resolve('./prisma'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: {} };
  const { remedialSummary } = require('./transcript');
  const { remedialFor } = require('./policies');
  const m = (id, name, score, prog) => ({ registrationId: id, moduleName: name, remedial: remedialFor(score, prog, 3500) });
  const mods = [m('r1', 'A', 70, 'CIT'), m('r2', 'B', 50, 'CIT')];
  const half = remedialSummary(mods, [{ kind: 'RESIT', registrationId: 'r1' }]);
  assert.equal(half.items[0].paid, true); assert.equal(half.items[1].paid, false); assert.equal(half.dueFee, 1000); assert.equal(half.totalFee, 1500); assert.equal(half.allPaid, false);
  assert.equal(remedialSummary(mods, [{ kind: 'RESIT', registrationId: 'r1' }, { kind: 'REPEAT_MODULE', registrationId: 'r2' }]).allPaid, true);
  const cte = remedialSummary([m('r1', 'A', 70, 'CTE'), m('r2', 'B', 50, 'CTE')], [{ kind: 'REPEAT_COURSE', registrationId: null }]);
  assert.equal(cte.dueFee, 0); assert.equal(cte.allPaid, true);
});
