require('dotenv').config();

// Production safety: refuse to start with missing or placeholder secrets, so a
// public site can never run with the example JWT keys from .env.example.
if (process.env.NODE_ENV === 'production') {
  const weak = (v) => !v || v.length < 32 || /change-me/i.test(v);
  const problems = [];
  if (weak(process.env.JWT_ACCESS_SECRET)) problems.push('JWT_ACCESS_SECRET must be set to a random value of at least 32 characters');
  if (weak(process.env.JWT_REFRESH_SECRET)) problems.push('JWT_REFRESH_SECRET must be set to a different random value of at least 32 characters');
  if (process.env.JWT_ACCESS_SECRET && process.env.JWT_ACCESS_SECRET === process.env.JWT_REFRESH_SECRET) problems.push('The two JWT secrets must be different');
  if (!process.env.DATABASE_URL) problems.push('DATABASE_URL is not set');
  if (problems.length) {
    console.error('\nSAMS cannot start in production:\n - ' + problems.join('\n - ') + '\n');
    process.exit(1);
  }
}
const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const cookieParser = require('cookie-parser');

// Core — required for submission (proposal Section 5).
const authRoutes = require('./routes/auth');
const studentRoutes = require('./routes/students');
const programmeRoutes = require('./routes/programmes');
const courseRoutes = require('./routes/courses');
const offeringRoutes = require('./routes/offerings');
const cohortRoutes = require('./routes/cohorts');
const gradingSchemeRoutes = require('./routes/gradingschemes');
const scoreRoutes = require('./routes/scores');
const attendanceRoutes = require('./routes/attendance');
const admissionRoutes = require('./routes/admissions');
const lecturerRoutes = require('./routes/lecturers');       // built, was never mounted
const transcriptRoutes = require('./routes/transcripts');   // was missing entirely

// Bonus — NOT required for submission (fee/financial management is
// explicitly out of scope per proposal Section 5). Kept working because it
// was already built and validated against real data; do not spend further
// time on it before every Core item above is finished. See src/lib/fee.js.
const feeRoutes = require('./routes/fees');

const app = express();

// Same default policy as helmet, plus permission to show a Google Maps frame (loaded only when a visitor taps "Show map").
app.use(helmet({
  contentSecurityPolicy: {
    directives: { ...helmet.contentSecurityPolicy.getDefaultDirectives(), 'frame-src': ["'self'", 'https://www.google.com', 'https://maps.google.com'] },
  },
}));
app.use(cors({ origin: process.env.CLIENT_ORIGIN || 'http://localhost:5173', credentials: true }));
// Receipts are photos sent as base64, so that one route accepts a larger body.
app.use(['/api/public/receipt', '/api/public/document'], express.json({ limit: '3mb' }));
app.use(/^\/api\/admissions\/[^/]+\/receipt$/, express.json({ limit: '3mb' }));
app.use(express.json({ limit: '1mb' }));
app.use(cookieParser());
app.set('trust proxy', 1);
// Personal data must never be kept in a browser or proxy cache, and the site asks for no device permissions.
app.use('/api', (req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
  next();
});

const path = require('path');
// Always revalidate the screens: a browser that cached an older app.js would
// keep showing removed features (e.g. a Semester column) after an upgrade.
app.use(express.static(path.join(__dirname, '../frontend'), {
  etag: true,
  setHeaders: (res) => res.setHeader('Cache-Control', 'no-cache'),
}));

app.get('/api/health', async (req, res) => {
  // ?db=1 also checks the database, for uptime monitors and the deploy check.
  if (req.query.db) {
    try { await require('./lib/prisma').$queryRaw`SELECT 1`; return res.json({ ok: true, db: true, at: new Date().toISOString() }); }
    catch (e) { return res.status(503).json({ ok: false, db: false }); }
  }
  res.json({ ok: true, at: new Date().toISOString() });
});
app.use('/api/public', require('./routes/public'));

// Core
app.use('/api/auth', authRoutes);
app.use('/api/students', studentRoutes);
app.use('/api/programmes', programmeRoutes);
app.use('/api/courses', courseRoutes);
app.use('/api/offerings', offeringRoutes);
app.use('/api/cohorts', cohortRoutes);
app.use('/api/grading-schemes', gradingSchemeRoutes);
app.use('/api/scores', scoreRoutes);
app.use('/api/attendance', attendanceRoutes);
app.use('/api/admissions', admissionRoutes);
app.use('/api/lecturers', lecturerRoutes);
app.use('/api/dashboard', require('./routes/dashboard'));
app.use('/api/certificates', require('./routes/certificates'));
app.use('/api/transcripts', transcriptRoutes);
app.use('/api/audit', require('./routes/audit'));
app.use('/api/reports', require('./routes/reports'));


// Bonus — not required for submission
app.use('/api/fees', feeRoutes);

app.use((req, res) => res.status(404).json({ error: 'That endpoint does not exist.' }));

// Errors say what went wrong and never leak a stack trace to the client.
app.use((err, req, res, _next) => {
  console.error(err);
  res.status(err.status || 500).json({ error: 'Something went wrong on our side. Try again.' });
});

const port = process.env.PORT || 4000;

// Prisma's engine connects lazily on the first query, as a background
// promise nothing here was awaiting — so if MySQL isn't reachable yet (e.g.
// `docker compose up -d` hasn't finished, or DATABASE_URL is wrong), that
// promise rejected with nothing listening for it, and Node killed the
// entire process a second or two after boot: no route, not even
// /api/health, kept working, and the terminal showed a cryptic stack trace
// instead of a plain answer. Connecting explicitly here, before we start
// accepting requests, turns that into one clear message and a process that
// never claims to be ready when it isn't.
const prisma = require('./lib/prisma');

prisma.$connect()
  .then(() => {
    app.listen(port, () => console.log(`SAMS API listening on http://localhost:${port}`));
  })
  .catch((err) => {
    console.error('\nCould not connect to the database.');
    console.error('Is the database running? Try: docker compose up -d');
    console.error('Also check DATABASE_URL in .env matches docker-compose.yml.\n');
    console.error(err.message);
    process.exit(1);
  });
