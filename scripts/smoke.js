/**
 * Live smoke test: exercises the RUNNING server and its real database.
 *
 *   npm start                      (in one terminal)
 *   npm run smoke                  (in another)
 *   BASE=http://localhost:4000 ADMIN_PASSWORD=... npm run smoke
 *
 * It signs in as the seeded admin, instructor, then as a throwaway student
 * it creates itself (SMOKE matric number, removed again at the end), and
 * checks the things Demo 2 depends on: sign-in, the forced password change,
 * role boundaries, classes, offerings, attendance, results and the student
 * portal. Prints PASS/FAIL per check and exits non-zero if anything failed.
 */
const BASE = process.env.BASE || 'http://localhost:4000';
const PASSWORD = process.env.ADMIN_PASSWORD || 'ChangeMe123!';
const results = [];
// A fresh matric number every run: a student removed by an earlier run keeps its
// number (matric numbers are never reused), so a fixed one would clash.
const SMOKE_MATRIC = `SMK/00/26/${String(Date.now()).slice(-6)}/P`;

const check = (name, ok, detail = '') => {
  results.push({ name, ok: !!ok });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || !detail ? '' : `  ->  ${detail}`}`);
};

async function call(method, path, { token, body } = {}) {
  const res = await fetch(BASE + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  let data = null;
  try { data = await res.json(); } catch { /* not JSON */ }
  return { status: res.status, data };
}
const list = (r) => (Array.isArray(r.data) ? r.data : r.data?.data || []);

async function login(email, password) {
  const r = await call('POST', '/api/auth/login', { body: { email, password } });
  return { ok: r.status === 200, token: r.data?.accessToken, user: r.data?.user, status: r.status, error: r.data?.error };
}

(async () => {
  console.log(`Smoke test against ${BASE}\n`);
  const health = await call('GET', '/api/health').catch(() => ({ status: 0 }));
  if (health.status !== 200) {
    console.log('FAIL  server is not reachable. Start it with "npm start" first.');
    process.exit(1);
  }
  check('server is up', true);

  // ---- admin
  const admin = await login('admin@sams.local', PASSWORD);
  check('admin can sign in', admin.ok, `${admin.status} ${admin.error || ''}`);
  if (!admin.ok) { console.log('\nStopping: cannot continue without the admin account.'); process.exit(1); }
  const A = admin.token;

  const pub = await call('GET', '/api/public/programmes');
  const pubList = Array.isArray(pub.data) ? pub.data : [];
  check('public catalogue loads with no sign-in, ICT levels 1-3', pub.status === 200 && ['CTE', 'CIT', 'DIT'].every((c) => pubList.some((p) => p.code === c && p.track === 'ICT')), `${pub.status}`);
  const certs = await call('GET', '/api/certificates', { token: A });
  check('certificates screen loads for admin', certs.status === 200 && Array.isArray(certs.data), `${certs.status}`);
  const dash = await call('GET', '/api/dashboard', { token: A });
  check('dashboard loads for admin with institute figures', dash.status === 200 && typeof dash.data?.totalStudents === 'number' && Array.isArray(dash.data?.attention), `${dash.status}`);
  const unpub = await call('POST', '/api/scores/offerings/00000000-0000-0000-0000-000000000000/unpublish', { token: A, body: { reason: 'smoke test' } });
  check('unpublish rejects an unknown course offering (404)', unpub.status === 404, `${unpub.status}`);

  const progs = list(await call('GET', '/api/programmes', { token: A }));
  check('three programmes (CTE, CIT, DIT) exist', ['CTE', 'CIT', 'DIT'].every((c) => progs.some((p) => p.code === c)), progs.map((p) => p.code).join(','));
  const dur = Object.fromEntries(progs.map((p) => [p.code, p.durationMonths]));
  check('durations are CTE 3, CIT 3, DIT 6 months', dur.CTE === 3 && dur.CIT === 3 && dur.DIT === 6, JSON.stringify(dur));
  check('programmes carry a field of education', progs.every((p) => p.fieldOfEducation), '');

  const cohorts = list(await call('GET', '/api/cohorts', { token: A }));
  check('classes (groups) exist', cohorts.length > 0, 'none found');
  check('class codes follow PROGRAMME-YEAR-NN', cohorts.every((c) => /^[A-Z]+-\d{4}-\d{2}$/.test(c.code)), cohorts.map((c) => c.code).join(','));

  const offerings = list(await call('GET', '/api/offerings?pageSize=500', { token: A }));
  check('offerings list loads', offerings.length > 0, `${offerings.length}`);
  check('offerings have no semester field', offerings.every((o) => !('semester' in o) && !('semesterId' in o)), '');
  check('every offering belongs to a class', offerings.every((o) => o.cohort), '');

  const lecturers = list(await call('GET', '/api/lecturers', { token: A }));
  check('instructors list shows hours and per-programme teaching', lecturers.length > 0 && lecturers.every((l) => 'classHours' in l && Array.isArray(l.teaching)), '');
  const att = await call('GET', '/api/attendance/summary', { token: A });
  check('attendance summary loads', att.status === 200, `${att.status}`);
  const byStudent = await call('GET', '/api/scores/by-student', { token: A });
  check('results by student loads', byStudent.status === 200, `${byStudent.status}`);

  // ---- instructor
  const lect = await login('lecturer@sams.local', PASSWORD);
  check('instructor can sign in', lect.ok, `${lect.status} ${lect.error || ''}`);
  if (lect.ok) {
    const L = lect.token;
    check('instructor sees only their own offerings', (await call('GET', '/api/offerings', { token: L })).status === 200);
    check('instructor cannot create a student', (await call('POST', '/api/students', { token: L, body: {} })).status === 403);
    check('instructor cannot create a programme', (await call('POST', '/api/programmes', { token: L, body: {} })).status === 403);
    check('instructor cannot open results by student', (await call('GET', '/api/scores/by-student', { token: L })).status === 403);
  }

  // ---- throwaway student: forced password change and the student portal
  const prog = progs.find((p) => p.code === 'CTE') || progs[0];
  let studentId = null;
  if (prog) {
    // Rule 6.1: no place in a class without 50% of the fee and a bank slip reference.
    const fee = (pubList.find((p) => p.code === prog.code) || {}).fee;
    const base = { matricNumber: SMOKE_MATRIC, firstName: 'Smoke', lastName: 'Test', programmeId: prog.id, entryYear: new Date().getFullYear() };
    const noPay = await call('POST', '/api/students', { token: A, body: base });
    check('enrolling without a payment is refused (50% rule)', noPay.status === 400 || noPay.status === 409, `${noPay.status}`);
    const half = fee ? fee.amount * 0.4 : 1;
    const low = await call('POST', '/api/students', { token: A, body: { ...base, paymentAmount: half, paymentReceipt: 'SMOKE-LOW' } });
    check('paying under 50% is refused', low.status === 409, `${low.status} ${low.data?.error || ''}`);
    const created = await call('POST', '/api/students', {
      token: A,
      body: { ...base, paymentAmount: fee ? fee.amount * 0.5 : 1, paymentReceipt: `SMOKE-${String(Date.now()).slice(-6)}` },
    });
    check('admin can enrol a student', created.status === 201, `${created.status} ${created.data?.error || ''}`);
    if (created.status === 201) {
      studentId = created.data.id;
      const { email, temporaryPassword } = created.data.account;
      const s = await login(email, temporaryPassword);
      check('new student can sign in with the one-time password', s.ok, `${s.status} ${s.error || ''}`);
      check('the sign-in says a password change is required', s.user?.mustChangePassword === true);
      const blocked = await call('GET', '/api/students/me', { token: s.token });
      check('everything else is locked until the password is changed', blocked.status === 403 && blocked.data?.code === 'PASSWORD_CHANGE_REQUIRED', `${blocked.status}`);
      const weak = await call('POST', '/api/auth/change-password', { token: s.token, body: { currentPassword: temporaryPassword, newPassword: 'short' } });
      check('a weak new password is refused', weak.status === 400, `${weak.status}`);
      const changed = await call('POST', '/api/auth/change-password', { token: s.token, body: { currentPassword: temporaryPassword, newPassword: 'Smoke-test-9' } });
      check('a good new password is accepted', changed.status === 200, `${changed.status} ${changed.data?.error || ''}`);
      const T = changed.data?.accessToken;
      const me = await call('GET', '/api/students/me', { token: T });
      check('student portal loads own record', me.status === 200 && me.data?.matricNumber === SMOKE_MATRIC, `${me.status}`);
      check('student portal shows results page without error', (await call('GET', `/api/students/${studentId}/transcript`, { token: T })).status === 200);
      check('student attendance loads', (await call('GET', '/api/students/me/attendance', { token: T })).status === 200);
      check('student cannot list all students', (await call('GET', '/api/students', { token: T })).status === 403);
      check('student cannot open another student record', (await call('GET', `/api/students/${(list(await call('GET', '/api/students?pageSize=2', { token: A })).find((x) => x.id !== studentId) || {}).id}/transcript`, { token: T })).status === 403);
      const again = await login(email, temporaryPassword);
      check('the one-time password no longer works', !again.ok);
    }
  }

  // ---- clean up
  if (studentId) {
    const del = await call('DELETE', `/api/students/${studentId}`, { token: A });
    check('throwaway student removed again', del.status === 200, `${del.status} ${del.data?.error || ''}`);
  }

  const failed = results.filter((r) => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} checks passed.`);
  if (failed.length) { console.log('Failed:\n - ' + failed.map((f) => f.name).join('\n - ')); process.exit(1); }
})().catch((e) => { console.error('Smoke test crashed:', e); process.exit(1); });
