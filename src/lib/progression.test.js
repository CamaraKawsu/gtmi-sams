const test = require('node:test');
const assert = require('node:assert');
process.env.JWT_ACCESS_SECRET = 'x';
const path = require('path');
const prismaPath = path.resolve(__dirname, 'prisma.js');
require.cache[prismaPath] = { id: prismaPath, filename: prismaPath, loaded: true, exports: {} };
const { assess } = require('./progression');
const base = { matricNumber: 'CTE/01/26/001/P', student: 'A B', programme: { code: 'CTE' }, final: true, aggregate: 85 };
test('meets pass mark only when every module is graded and passed', () => {
  assert.equal(assess({ ...base, modulesTotal: 7, modulesGraded: 7, modulesPassed: 7 }).meetsPassMark, true);
  assert.equal(assess({ ...base, modulesTotal: 7, modulesGraded: 7, modulesPassed: 6 }).meetsPassMark, false);
  const partial = assess({ ...base, modulesTotal: 7, modulesGraded: 5, modulesPassed: 5 });
  assert.equal(partial.meetsPassMark, false); assert.equal(partial.complete, false);
});
