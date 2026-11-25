/** Adds the Cisco Networking Academy programmes (IT Essentials, CCNA) to an
 *  existing database. Safe to run again. Usage: npm run add:cisco */
require('dotenv').config();
const prisma = require('../src/lib/prisma');
const { ensureCiscoProgrammes } = require('../src/lib/catalog');

ensureCiscoProgrammes(prisma)
  .then((made) => console.log(made.length ? `Added: ${made.join(', ')}` : 'Already present — nothing to add.'))
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(() => prisma.$disconnect());
