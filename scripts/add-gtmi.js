/** Adds GTMI's CTE, CIT and DIT programmes (modules, fee, open class) and the grading scale
 *  to a database. Safe to run again. Usage: npm run add:gtmi */
require('dotenv').config();
const prisma = require('../src/lib/prisma');
const { ensureGtmiProgrammes } = require('../src/lib/catalog');

ensureGtmiProgrammes(prisma)
  .then((made) => console.log(made.length ? `Added: ${made.join(', ')}` : 'GTMI programmes already present: nothing to add.'))
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(() => prisma.$disconnect());
