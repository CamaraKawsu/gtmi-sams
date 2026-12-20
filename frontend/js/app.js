// ===== SAMS dashboard app logic =====

// Adjust these paths/params if your actual route files use different ones.
// `fields`, when present, makes this section creatable: it describes the
// inputs shown in the "+ Add" modal and is submitted as-is (via POST) to
// `endpoint`. Sections without `fields` stay read-only, same as before.
const SECTIONS = {
  dashboard:  { title: 'Dashboard', custom: true },
  students:   {
    title: 'Students', endpoint: '/api/students', query: 'pageSize=100',
    addLabel: '+ Add Student',
    editable: true,
    // Email is the login identity and is set at enrolment; it is not edited here.
    editKeys: ['firstName', 'middleName', 'lastName', 'matricNumber', 'programmeId', 'cohortId', 'entryYear', 'phone', 'gender'],
    fields: [
      { key: 'firstName',     label: 'First Name',   required: true },
      { key: 'middleName',    label: 'Middle name or initials (optional)' },
      { key: 'lastName',      label: 'Surname',    required: true },
      { key: 'matricNumber',  label: 'Matric Number (e.g. DIT/01/26/041/P)', required: true },
      { key: 'programmeId',   label: 'Programme', required: true, type: 'select', optionsFrom: '/api/programmes', optionValue: 'id', optionLabel: (p) => `${p.code} — ${p.name}` },
      { key: 'cohortId',      label: 'Class (optional — blank places the student in the programme\'s open class)', type: 'select', optionsFrom: '/api/cohorts', optionFilter: (c) => c.status !== 'COMPLETED' && !/-DEMO$/.test(c.code), optionValue: 'id', optionLabel: (c) => `${groupName(c.code)} — ${COHORT_STATUS[c.status]?.label || c.status} (${c.studentCount} admitted)`, nullable: true },
      { key: 'entryYear',     label: 'Entry Year', type: 'number', required: true },
      { key: 'email',         label: 'Email (optional — generated from matric number if left blank)', type: 'email' },
      { key: 'phone',         label: 'Phone' },
      { key: 'gender',        label: 'Gender' },
      // Rule 6.1: a place in a class needs at least 50% of the fee, paid at the bank (no cash). Proof = bank slip / transfer reference.
      { key: 'paymentAmount',  label: 'Amount paid (GMD) — at least 50% of the fee', type: 'number', required: true },
      { key: 'paymentReceipt', label: 'Bank slip / transfer reference (proof of payment)', required: true },
      { key: 'paymentDate',    label: 'Payment date (blank = today)', type: 'date' },
      { key: 'employmentLetter', label: 'Official letter of employment handed in? (employed CTE, CIT and DIT students: uniform exemption)', type: 'select', options: ['Yes'] },
    ],
  },
  // Admin-only review queue for public applications submitted through the
  // public catalog page (apply.html). Not creatable via the generic
  // add-modal — approve/reject are specific actions, not a record form —
  // so this has no `fields`, only `custom: true` and its own renderer.
  // Rolling enrolment: a class (cohort) forms as students are admitted and
  // starts once enough have joined (20 by default). Replaces semesters.
  cohorts: {
    title: 'Classes', endpoint: '/api/cohorts', query: '',
    addLabel: '+ Open New Class',
    editable: true,
    editKeys: ['minStudents'],
    fields: [
      { key: 'programmeId', label: 'Programme', required: true, type: 'select', optionsFrom: '/api/programmes', optionValue: 'id', optionLabel: (p) => `${p.code} — ${p.name}` },
      { key: 'minStudents', label: 'Students needed to start (default 20)', type: 'number' },
    ],
  },
  applications: { title: 'Applications', endpoint: '/api/admissions', query: 'status=PENDING', custom: true },
  // Dedicated screen: percentage summary + take-register (see loadAttendanceSection).
  attendance: { title: 'Attendance', endpoint: '/api/attendance/summary', query: '', custom: true },
  courses:    {
    title: 'Modules', endpoint: '/api/courses', query: 'pageSize=100',
    addLabel: '+ Add Module',
    editable: true,
    hide: ['creditHours', 'createdAt', 'updatedAt'], // GTMI has no credit-hour weighting
    fields: [
      { key: 'code',        label: 'Module Code (e.g. CIT-M7)', required: true },
      { key: 'title',       label: 'Module Title', required: true },
      { key: 'programmeId', label: 'Programme', required: true, type: 'select', optionsFrom: '/api/programmes', optionValue: 'id', optionLabel: (p) => `${p.code} — ${p.name}` },
      { key: 'level',       label: 'Level (1–10)', type: 'number', required: true },
    ],
  },
  offerings:  {
    title: 'Offerings', endpoint: '/api/offerings', query: 'pageSize=100',
    addLabel: '+ Add Offering',
    editable: true,
    // Course is fixed once an offering exists; the rest can be corrected
    // (the server refuses cohort/scheme changes once students are registered).
    editKeys: ['cohortId', 'gradingSchemeId', 'lecturerId'],
    fields: [
      { key: 'courseId',        label: 'Module',       required: true, type: 'select', optionsFrom: '/api/courses',                     optionValue: 'id', optionLabel: (c) => `${groupName(c.code)} — ${c.title}` },
      { key: 'cohortId',        label: 'Class (cohort)', required: true, type: 'select', optionsFrom: '/api/cohorts', optionFilter: (c) => c.status !== 'COMPLETED', optionValue: 'id', optionLabel: (c) => `${groupName(c.code)} — ${COHORT_STATUS[c.status]?.label || c.status}` },
      { key: 'gradingSchemeId', label: 'Grading Scheme', required: true, type: 'select', optionsFrom: '/api/grading-schemes',            optionValue: 'id', optionLabel: (g) => g.name },
      { key: 'lecturerId',      label: 'Assign Lecturer (optional — can be set later)', type: 'select', optionsFrom: '/api/lecturers',   optionValue: 'id', optionLabel: (l) => lecturerName(l), nullable: true },
    ],
  },
  // 'scores' has no generic add-modal — it gets a dedicated screen below
  // (renderScoresSection) with an offering picker, editable cells, a bulk
  // save, and a publish action, instead of a read-only table.
  certificates: { title: 'Certificates', custom: true },
  audit: { title: 'Audit log', endpoint: '/api/audit', query: 'x=1' },
  finance: { title: 'Finance reports', custom: true },
  fees: { title: 'Fees and payments', custom: true },
  access: { title: 'Access history', custom: true },
  scores:     { title: 'Scores', endpoint: '/api/scores', query: 'pageSize=100', custom: true },
  programmes: {
    title: 'Programmes', endpoint: '/api/programmes', query: 'pageSize=100',
    addLabel: '+ Add Programme',
    editable: true,
    hide: ['nationalName', 'iscedLevel', 'entryRequirements', 'externalAwardingBody'],
    editKeys: ['name', 'durationMonths', 'fee', 'fieldOfEducation'], // the code is fixed once created
    fields: [
      { key: 'code',             label: 'Programme Code (e.g. DIT)', required: true },
      { key: 'name',             label: 'Programme Name', required: true },
      { key: 'durationMonths',   label: 'Duration (months)', type: 'number', required: true },
      { key: 'fee',              label: 'Full course fee (GMD)', type: 'number', required: true },
      { key: 'fieldOfEducation', label: 'Field of Education', nullable: true },
    ],
  },
  lecturers:  {
    title: 'Instructors', endpoint: '/api/lecturers', query: 'pageSize=100',
    addLabel: '+ Add Instructor',
    editable: true,
    fields: [
      { key: 'title',       label: 'Title', type: 'select', nullable: true, options: ['Mr.', 'Mrs.', 'Ms.', 'Miss', 'Dr.', 'Prof.', 'Eng.', 'Alh.', 'Hon.'] },
      { key: 'firstName',   label: 'First Name',           required: true },
      { key: 'lastName',    label: 'Last Name',            required: true },
      { key: 'staffNumber', label: 'Staff Number',         required: true },
      { key: 'email',       label: 'Email (used to log in)', type: 'email', required: true },
      { key: 'department',  label: 'Department', nullable: true },
      { key: 'phone',       label: 'Phone', nullable: true },
    ],
  },
};

// "Mr. Abdourahman Baldeh" — title is optional.
function lecturerName(l) {
  return [l.title, l.firstName, l.lastName].filter(Boolean).join(' ');
}

let currentRows = [];
let currentSection = 'dashboard';
let activeProgrammeFilter = 'ALL';
let currentUserRole = null;

// Hides any nav item this role cannot use at all (e.g. a Lecturer never
// sees "Applications" or "Fees" — those are entirely Admin-only, not just
// create-restricted). Section-level CREATE restrictions (e.g. a Lecturer
// can view Students but not add one) are handled separately in
// loadSection(), since that's a per-action restriction, not a per-page one.
function applyRoleVisibility(role) {
  document.querySelectorAll('.nav-item[data-roles]').forEach((btn) => {
    const allowed = btn.dataset.roles.split(',');
    btn.hidden = !allowed.includes(role);
  });
  // If the section the UI defaulted to isn't visible to this role, land
  // on the first one that is, instead of showing a blank/error screen.
  const activeBtn = document.querySelector('.nav-item.active');
  if (activeBtn && activeBtn.hidden) {
    const firstVisible = document.querySelector('.nav-item[data-roles]:not([hidden])');
    if (firstVisible) {
      activeBtn.classList.remove('active');
      firstVisible.classList.add('active');
      currentSection = firstVisible.dataset.section;
    }
  }
}

const el = (id) => document.getElementById(id);

function getProgrammeCode(row) {
  return row?.programme?.code || null;
}

// ---------- Login ----------
{ const y = document.getElementById('login-year'); if (y) y.textContent = new Date().getFullYear(); }
el('login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const email = el('email').value.trim();
  const password = el('password').value;
  const btn = el('login-btn');
  const errorEl = el('login-error');

  errorEl.hidden = true;
  btn.disabled = true;
  btn.textContent = 'Signing in…';

  try {
    const user = await Api.login(email, password);
    showApp(user);
  } catch (err) {
    errorEl.textContent = err.message || 'Sign-in failed.';
    errorEl.hidden = false;
  } finally {
    btn.disabled = false;
    btn.textContent = 'Sign in';
  }
});

el('logout-btn').addEventListener('click', async () => {
  await Api.logout();
  location.reload();
});

function showApp(user) {
  el('login-screen').hidden = true;

  // One-time password from an admin: nothing else is available until the
  // person has chosen their own (the server enforces this as well).
  if (user?.mustChangePassword) {
    openPasswordModal({ forced: true, onDone: () => showApp({ ...user, mustChangePassword: false }) });
    return;
  }

  if (user?.role === 'STUDENT') {
    el('app-shell').hidden = true;
    el('student-view').hidden = false;
    loadStudentPortal(user);
    return;
  }

  el('student-view').hidden = true;
  el('app-shell').hidden = false;
  el('user-name').textContent = user?.fullName || user?.email || 'Signed in';
  el('user-role').textContent = user?.role || '—';
  currentUserRole = user?.role || null;
  applyRoleVisibility(currentUserRole);
  loadSection(currentSection);
}

// ---------- Change password ----------
let pwOnDone = null;
let pwForced = false;

function openPasswordModal({ forced = false, onDone = null } = {}) {
  pwForced = forced; pwOnDone = onDone;
  el('pw-form').reset();
  el('pw-error').hidden = true;
  el('pw-intro').textContent = forced
    ? 'Welcome. Your account was set up with a one-time password. Choose your own password to continue.'
    : 'Choose a new password for your account.';
  el('pw-cancel-btn').hidden = forced;
  el('pw-modal').hidden = false;
  el('pw-current').focus();
}

el('pw-cancel-btn').addEventListener('click', () => { if (!pwForced) el('pw-modal').hidden = true; });
el('change-pw-btn').addEventListener('click', () => openPasswordModal());
el('student-change-pw-btn').addEventListener('click', () => openPasswordModal());

el('pw-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const errEl = el('pw-error');
  errEl.hidden = true;
  if (el('pw-new').value !== el('pw-confirm').value) {
    errEl.textContent = 'The two new passwords do not match.';
    errEl.hidden = false;
    return;
  }
  const btn = el('pw-save-btn');
  btn.disabled = true;
  try {
    const r = await Api.request('/api/auth/change-password', {
      method: 'POST',
      body: JSON.stringify({ currentPassword: el('pw-current').value, newPassword: el('pw-new').value }),
    });
    Api.applyPasswordChanged(r.accessToken);
    el('pw-modal').hidden = true;
    const done = pwOnDone; pwOnDone = null; pwForced = false;
    if (done) done(); else alert('Your password has been changed.');
  } catch (err) {
    errEl.textContent = err.message;
    errEl.hidden = false;
  } finally {
    btn.disabled = false;
  }
});

// ---------- Student portal (read-only, own record only) ----------
el('student-logout-btn').addEventListener('click', async () => {
  await Api.logout();
  location.reload();
});

async function loadStudentNotices() {
  const box = el('student-notices');
  if (!box) return;
  try {
    const rows = await Api.request('/api/students/me/notices');
    if (!rows.length) { box.hidden = true; return; }
    box.hidden = false;
    box.innerHTML = `<h2>Notices from GTMI</h2>${rows.map((n) => `<div class="notice-item"><strong>${escapeHtml(n.subject)}</strong>
      <span class="person-sub">${escapeHtml(new Date(n.createdAt).toLocaleDateString('en-GB'))}</span>
      <p style="white-space:pre-line;margin:6px 0 0">${escapeHtml(n.body)}</p></div>`).join('')}`;
  } catch { box.hidden = true; }
}

async function loadStudentPortal(user) {
  el('student-user-name').textContent = user?.fullName || user?.email || 'Signed in';
  const summaryEl = el('student-summary');
  const transcriptEl = el('student-transcript');

  try {
    const me = await Api.request('/api/students/me');
    summaryEl.innerHTML = `
      <h1>${escapeHtml(niceName([me.firstName, me.middleName, me.lastName].filter(Boolean).join(' ')))}</h1>
      <p class="student-meta"><strong>Matric Number:</strong> ${escapeHtml(me.matricNumber)}</p>
      <p class="student-meta"><strong>Programme:</strong> ${escapeHtml(me.programme?.code || '')} — ${escapeHtml(me.programme?.name || '')}</p>
      <p class="student-meta"><strong>Status:</strong> ${escapeHtml(me.status || '')}</p>
    `;

    const transcript = await Api.request(`/api/students/${me.id}/transcript`);
    renderStudentTranscript(transcriptEl, transcript);
    loadStudentNotices();
    loadStudentAttendance(); // separate card; a failure here must not hide the transcript
  } catch (err) {
    if (err.message === 'SESSION_EXPIRED') {
      el('student-view').hidden = true;
      el('login-screen').hidden = false;
      return;
    }
    summaryEl.innerHTML = `<div class="state-msg error">Could not load your record — ${escapeHtml(err.message)}.</div>`;
    transcriptEl.innerHTML = '';
  }
}

function renderStudentTranscript(container, t) {
  if (!t.modules.length) {
    const planned = (t.plannedModules || []).map((m, i) => `<li><span class="mod-n">M${i + 1}</span> ${escapeHtml(m)}</li>`).join('');
    const c = t.cohort;
    const when = c && c.startDate ? `Your class starts on <strong>${escapeHtml(fmtDate(c.startDate))}</strong>.` : 'Your class has not started yet. The office will message you on WhatsApp with the start date and orientation.';
    container.innerHTML = `
      <div class="not-started">
        <h2>Welcome to ${escapeHtml(t.programme.name)}</h2>
        <p>${when} Your marks, grades and attendance will appear here as soon as lessons begin and your instructors record them.</p>
        ${c ? `<p class="person-sub">Your class: ${escapeHtml(c.code)}</p>` : ''}
        ${planned ? `<h3>What you will study</h3><ol class="planned-modules">${planned}</ol>` : ''}
      </div>`;
    return;
  }

  const rows = t.modules
    .map(
      (m) => `
      <tr>
        <td>${escapeHtml(m.title)}</td>
        <td>${m.assessment ?? '—'}</td>
        <td>${m.exam ?? '—'}</td>
        <td><strong>${m.total ?? '—'}</strong></td>
        <td>${escapeHtml(m.grade || '—')}</td>
        <td><span class="status-badge status-${(m.status || '').toLowerCase()}">${escapeHtml(m.status || '—')}</span>${m.remedial ? ` <span class="remedial-tag remedial-${m.remedial.kind.toLowerCase()}">${escapeHtml(m.remedial.label)} · D ${Number(m.remedial.fee).toLocaleString('en-GB')}</span>` : ''}</td>
        <td>${m.published ? '' : '<span class="provisional-tag">provisional</span>'}</td>
      </tr>`
    )
    .join('');

  container.innerHTML = `
    <h2>My Results — ${escapeHtml(t.programme.name)}</h2>
    <table class="student-table">
      <thead>
        <tr>
          <th>Module</th><th>Assessment (60)</th><th>Exam (40)</th><th>Total</th>
          <th>Grade</th><th>Status</th><th></th>
        </tr>
      </thead>
      <tbody>${rows}</tbody>
    </table>
    <div class="student-aggregate">
      <div><span class="agg-label">Aggregate Average</span><span class="agg-value">${t.aggregate ?? '—'}</span></div>
      <div><span class="agg-label">Overall Grade</span><span class="agg-value">${escapeHtml(t.aggregateGrade || '—')}</span></div>
      <div><span class="agg-label">Overall Award</span><span class="agg-value">${escapeHtml(t.overallAward || '—')}</span></div>
    </div>
    ${!t.allPublished ? '<p class="provisional-note">Some results are not yet officially published — marks shown as "provisional" may still change.</p>' : ''}
  
    ${t.remedialSummary ? `<div class="remedial-box" role="note">
      <h3>${t.remedialSummary.allPaid ? 'Your resit or repeat fee is paid' : t.remedialSummary.wholeCourse ? 'You need to repeat the course' : 'What you need to do next'}</h3>
      <ul>${t.remedialSummary.items.map((r) => `<li><strong>${escapeHtml(r.module)}</strong>: ${escapeHtml(r.action)}${t.remedialSummary.wholeCourse ? '' : ` (D ${Number(r.fee).toLocaleString('en-GB')})`} <span class="remedial-tag ${r.paid ? 'remedial-paid' : 'remedial-resit'}">${r.paid ? 'Fee paid' : 'Fee not paid yet'}</span></li>`).join('')}</ul>
      ${t.remedialSummary.allPaid
        ? '<p>The office has recorded your payment. Ask the office or the Head of Academic Affairs for your resit date. Ask them when to re-register.</p>'
        : `<p><strong>Fee to pay: D ${Number(t.remedialSummary.dueFee).toLocaleString('en-GB')}.</strong> Pay it in full at the bank <em>before</em> the resit or before you re-register. Then show your bank slip at the office. Questions? Speak to the office or the Head of Academic Affairs.</p>`}
    </div>` : ''}`;
}

// ---------- Nav ----------
document.querySelectorAll('.nav-item').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.nav-item').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    currentSection = btn.dataset.section;
    el('search-box').value = '';
    activeProgrammeFilter = 'ALL';
    loadSection(currentSection);
  });
});

// ---------- Search + programme-category filter (combined) ----------
el('search-box').addEventListener('input', applyFilters);

// ---------- Academic year (Classes screen) ----------
// Classes are grouped by the calendar year they belong to (the year in their
// code; group numbers restart at 1 each January). The year bar is built from
// the data plus the current year, so a new year appears on its own.
let activeYear = new Date().getFullYear();
const rowYear = (r) => r.year ?? (r.startDate ? new Date(r.startDate).getFullYear() : null);

/** Rows for the current screen, narrowed to the selected year on Classes. */
function baseRows() {
  if (currentSection !== 'cohorts') return currentRows;
  const order = (c) => { const i = PROGRAMME_ORDER.indexOf(getProgrammeCode(c)); return i < 0 ? 99 : i; };
  return currentRows
    .filter((r) => rowYear(r) === activeYear)
    .sort((a, b) => order(a) - order(b) || (a.group ?? 0) - (b.group ?? 0));
}

function renderYearBar() {
  const bar = el('year-bar');
  if (currentSection !== 'cohorts') { bar.hidden = true; bar.innerHTML = ''; return; }
  const thisYear = new Date().getFullYear();
  const years = [...new Set([thisYear, ...currentRows.map(rowYear).filter(Boolean)])].sort((a, b) => b - a);
  if (!years.includes(activeYear)) activeYear = thisYear;
  const inYear = currentRows.filter((r) => rowYear(r) === activeYear);
  const n = (st) => inYear.filter((r) => r.status === st).length;
  const students = inYear.reduce((t, r) => t + (r.studentCount || 0), 0);
  bar.hidden = false;
  bar.innerHTML = `
    <div class="year-tabs" role="tablist" aria-label="Academic year">
      ${years.map((y) => `<button type="button" role="tab" class="year-tab ${y === activeYear ? 'active' : ''}" data-year="${y}" aria-selected="${y === activeYear}">
        ${y}${y === thisYear ? ' <span class="year-now">current</span>' : ''}</button>`).join('')}
    </div>
    <div class="year-summary"><strong>Academic year ${activeYear}</strong> (January to December) ·
      ${n('ACTIVE')} running · ${n('FORMING')} forming · ${n('COMPLETED')} completed · ${students} students admitted</div>`;
  bar.querySelectorAll('.year-tab').forEach((b) => b.addEventListener('click', () => {
    activeYear = Number(b.dataset.year);
    activeProgrammeFilter = 'ALL';
    renderYearBar(); renderChips(); applyFilters();
  }));
}

function applyFilters() {
  const q = el('search-box').value.trim().toLowerCase();
  let rows = baseRows();

  if (activeProgrammeFilter !== 'ALL') {
    rows = rows.filter((row) => getProgrammeCode(row) === activeProgrammeFilter);
  }
  if (q) {
    rows = rows.filter((row) => JSON.stringify(row).toLowerCase().includes(q));
  }
  renderTable(rows);
  const baseN = baseRows().length;
  el('record-count').textContent = `${rows.length} of ${baseN} record${baseN === 1 ? '' : 's'}`;
}

// Fixed display order (CTE → CIT → DIT, matching the level progression).
// Any programme code not listed here falls back to alphabetical, appended after.
const PROGRAMME_ORDER = ['CTE', 'CIT', 'DIT'];
const CISCO_CODES = ['ITE', 'CCNA'];

function renderChips() {
  const bar = el('chip-bar');
  const seen = [...new Set(baseRows().map(getProgrammeCode).filter(Boolean))];
  const known = PROGRAMME_ORDER.filter((c) => seen.includes(c));
  const unknown = seen.filter((c) => !PROGRAMME_ORDER.includes(c)).sort();
  const codes = [...known, ...unknown];

  if (!codes.length) {
    bar.hidden = true;
    bar.innerHTML = '';
    return;
  }

  bar.hidden = false;
  const counts = { ALL: baseRows().length };
  codes.forEach((c) => {
    counts[c] = baseRows().filter((r) => getProgrammeCode(r) === c).length;
  });

  const chipHtml = (key, label) => `
    <button class="chip ${activeProgrammeFilter === key ? 'active' : ''}" data-code="${key}">
      ${label} <span class="chip-count">${counts[key]}</span>
    </button>`;

  bar.innerHTML = chipHtml('ALL', 'All') + codes.map((c) => chipHtml(c, c)).join('');

  bar.querySelectorAll('.chip').forEach((btn) => {
    btn.addEventListener('click', () => {
      activeProgrammeFilter = btn.dataset.code;
      bar.querySelectorAll('.chip').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      applyFilters();
    });
  });
}

// ---------- Data loading ----------
let sectionToken = 0;
async function loadSection(key) {
  const section = SECTIONS[key];
  const token = ++sectionToken;
  el('section-title').textContent = section.title;
  el('table-wrap').innerHTML = '<div id="loading" class="state-msg">Loading…</div>';
  el('record-count').textContent = '';
  el('chip-bar').hidden = true;
  el('year-bar').hidden = true;
  activeYear = new Date().getFullYear();
  el('search-box').hidden = false;

  // Every create action currently in the system (Students, Instructors) is
  // Admin-only on the server — see requireRole('ADMIN') on each POST route.
  // Hiding the button for anyone else isn't just cosmetic: a Lecturer who
  // never sees "+ Add Student" never hits a confusing 403 from clicking it.
  const addBtn = el('add-btn');
  if (section.fields && currentUserRole === 'ADMIN') {
    addBtn.hidden = false;
    addBtn.textContent = section.addLabel || '+ Add';
  } else {
    addBtn.hidden = true;
  }

  if (section.custom === true && key === 'dashboard') {
    el('search-box').hidden = true;
    return loadDashboard();
  }
  if (section.custom === true && key === 'certificates') {
    el('search-box').hidden = true;
    return loadCertificates();
  }
  if (section.custom === true && key === 'scores') {
    el('search-box').hidden = true;
    return loadScoresSection();
  }
  if (section.custom === true && key === 'attendance') {
    el('search-box').hidden = true;
    return loadAttendanceSection();
  }
  if (section.custom === true && key === 'access') {
    el('search-box').hidden = true;
    return loadAccessSection();
  }
  if (section.custom === true && key === 'fees') {
    el('search-box').hidden = true;
    return loadFeesSection();
  }
  if (section.custom === true && key === 'finance') {
    el('search-box').hidden = true;
    return loadFinanceReport();
  }
  if (section.custom === true && key === 'applications') {
    el('search-box').hidden = true;
    return loadApplicationsSection();
  }

  try {
    const data = await Api.request(`${section.endpoint}?${section.query}`);
    if (token !== sectionToken) return; // the person has already moved to another screen
    currentRows = normalizeList(data);
    renderYearBar();
    renderChips();
    applyFilters();
  } catch (err) {
    el('chip-bar').hidden = true;
    if (err.message === 'SESSION_EXPIRED') {
      el('app-shell').hidden = true;
      el('login-screen').hidden = false;
      return;
    }
    el('table-wrap').innerHTML = `<div class="state-msg error">
      Could not load "${section.title}" — ${err.message}.<br>
      Check that <code>${section.endpoint}</code> is the correct route.
    </div>`;
  }
}

// Accepts either { data: [...] } or a bare array response shape.
function normalizeList(payload) {
  if (Array.isArray(payload)) return payload;
  if (Array.isArray(payload.data)) return payload.data;
  return [];
}

// ---------- Table rendering ----------
// Two-line identity cell: initials badge, name, and a muted second line
// (matric number / staff number). Reads far better than first name, last
// name and number in three separate columns.
// Same rule as the server (src/lib/names.js): "kawsu camara" shows as "Kawsu Camara".
function niceName(str) {
  return String(str == null ? '' : str).trim().replace(/\s+/g, ' ').split(' ').map((w) => {
    if (!w) return w;
    const lower = /[a-z]/.test(w), upper = /[A-Z]/.test(w), letters = w.replace(/[^A-Za-z]/g, '');
    if (lower && upper) return w;
    if (upper && letters.length <= 2) return w;
    return w.toLowerCase().replace(/(^|[-'’])([a-z])/g, (_m, p, c) => p + c.toUpperCase());
  }).join(' ');
}

function personCell(name, sub) {
  name = niceName(name);
  const initials = name.replace(/^(Mr|Mrs|Ms|Miss|Dr|Prof|Eng|Alh|Hon)\.?\s+/i, '')
    .split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('');
  return `<div class="person">
    <span class="avatar" aria-hidden="true">${escapeHtml(initials || '?')}</span>
    <span class="person-text"><span class="person-name">${escapeHtml(name)}</span><span class="person-sub">${escapeHtml(sub || '')}</span></span>
  </div>`;
}

// Code in bold with the module title underneath — the way a timetable or
// transcript lists a module.
function moduleCell(code, title) {
  return `<div class="module-cell"><span class="module-code">${escapeHtml(code || '—')}</span><span class="person-sub">${escapeHtml(title || '')}</span></div>`;
}

function programmeChip(p) {
  if (!p) return '—';
  return `<span class="prog-chip prog-${escapeHtml(p.code)}" title="${escapeHtml(p.name || '')}">${escapeHtml(p.code)}</span>`;
}

function statusPill(value) {
  const v = String(value || '').toLowerCase();
  const label = v ? v.charAt(0).toUpperCase() + v.slice(1) : '—';
  return `<span class="status-badge status-${v}">${escapeHtml(label)}</span>`;
}

const COHORT_STATUS = {
  FORMING:   { label: 'Forming',   cls: 'status-pending' },
  ACTIVE:    { label: 'Running',   cls: 'status-active' },
  COMPLETED: { label: 'Completed', cls: 'status-inactive' },
};
/** "CTE-2026-01" -> "CTE Group 1 · 2026". Groups are numbered per programme and
 *  restart at Group 1 every January (the code's year and number carry this). */
function groupName(code) {
  const m = /^([A-Za-z]+)-(\d{4})-(\d+)$/.exec(String(code ?? ''));
  return m ? `${m[1]} Group ${Number(m[3])} · ${m[2]}` : String(code ?? '');
}

function cohortStatusPill(status) {
  const m = COHORT_STATUS[status] || { label: status || '—', cls: '' };
  return `<span class="status-badge ${m.cls}">${escapeHtml(m.label)}</span>`;
}
const fmtDate = (d) => (d ? new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : null);

// Hand-designed columns for the two people tables. Every other section
// still derives its columns from the data (see renderTable).
const AUDIT_LABELS = { LOGIN: 'Signed in', LOGIN_FAILED: 'Failed sign-in', PASSWORD_CHANGE: 'Password changed', VIEW_RECEIPT: 'Viewed bank receipt', VIEW_DOCUMENT: 'Viewed applicant document', FEE_VERIFIED: 'Application fee verified', CREATE: 'Created', UPDATE: 'Changed', DELETE: 'Deleted', PUBLISH: 'Published', ASSIGN_INSTRUCTOR: 'Assigned instructor', ENTRY_VETTED: 'Admissions interview held', ENTRY_OVERRIDE: 'Entry requirement overridden', SCHEDULE_INTERVIEW: 'Interview scheduled', NOTICE: 'Sent notice', REPORT_EXPORT: 'Downloaded finance report', PASSWORD_RESET_REQUEST: 'Password reset requested', PASSWORD_RESET: 'Password reset by link' };
const COLUMNS = {
  audit: [
    { header: 'When',   cell: (r) => escapeHtml(new Date(r.when).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })) },
    { header: 'Who',    cell: (r) => r.who ? `${escapeHtml(r.who)}<span class="person-sub">${escapeHtml(r.role || '')}</span>` : '<span class="person-sub">not signed in</span>' },
    { header: 'Action', cell: (r) => `<span class="status-badge ${r.action === 'LOGIN_FAILED' ? 'status-unassigned' : ''}">${escapeHtml(AUDIT_LABELS[r.action] || r.action)}</span>` },
    { header: 'Record', cell: (r) => `${escapeHtml(r.entityType)}${r.detail ? `<span class="person-sub">${escapeHtml(r.detail)}</span>` : ''}` },
    { header: 'Address', cell: (r) => escapeHtml(r.ip || '—') },
  ],
  students: [
    { header: 'Student',   cell: (r) => personCell([r.firstName, r.middleName, r.lastName].filter(Boolean).join(' '), r.matricNumber) },
    { header: 'Programme', cell: (r) => `${programmeChip(r.programme)}<span class="cell-sub-inline">${escapeHtml(r.programme?.name || '')}</span>` },
    { header: 'Class',      cell: (r) => r.cohort ? `<span class="person-name">${escapeHtml(groupName(r.cohort.code))}</span>` : '<span class="person-sub">Not placed</span>' },
    { header: 'Entry year', cell: (r) => escapeHtml(String(r.entryYear ?? '—')) },
    { header: 'Login',     cell: (r) => `<span class="person-sub login-email">${escapeHtml(r.user?.email || '—')}</span>` },
    { header: 'Status',    cell: (r) => statusPill(r.status) },
  ],
  cohorts: [
    { header: 'Class',     cell: (r) => `<span class="person-name">${escapeHtml(groupName(r.code))}</span>` },
    { header: 'Programme', cell: (r) => `${programmeChip(r.programme)}<span class="cell-sub-inline">${escapeHtml(r.programme?.durationMonths ? r.programme.durationMonths + ' months' + '' : '')}</span>` },
    { header: 'Status',    cell: (r) => cohortStatusPill(r.status) },
    { header: 'Admitted',  cell: (r) => {
        const pct = Math.min(100, Math.round((r.studentCount / (r.minStudents || 20)) * 100));
        const note = r.status !== 'FORMING' ? '' : r.ready ? '<span class="person-sub cohort-ready">Ready to start</span>' : `<span class="person-sub">${r.shortBy} more needed</span>`;
        const ori = r.orientation?.required ? `<span class="person-sub ${r.orientation.total && r.orientation.attended === r.orientation.total ? 'cohort-ready' : ''}">Orientation ${r.orientation.attended} / ${r.orientation.total}</span>` : '';
        return `<div class="cohort-fill"><span><strong>${r.studentCount}</strong> / ${r.minStudents}</span><div class="fill-bar" aria-hidden="true"><span style="width:${pct}%"></span></div>${note}${ori}</div>`;
      } },
    { header: 'Dates',     cell: (r) => r.startDate ? `<div class="person"><span>${escapeHtml(fmtDate(r.startDate))}</span><span class="person-sub">to ${escapeHtml(fmtDate(r.endDate) || '—')}</span>${r.wrapUpEnd && r.status === 'ACTIVE' ? `<span class="person-sub">wrap-up until ${escapeHtml(fmtDate(r.wrapUpEnd))}</span>` : ''}</div>` : '<span class="person-sub">Not started yet</span>' },
    { header: 'Modules',   cell: (r) => `<span class="count-pill ${r.modules ? '' : 'count-zero'}">${r.modules}</span>` },
    { header: 'Instructor', cell: (r) => !r.modules ? '<span class="person-sub">Set when the class starts</span>'
        : r.instructors?.length ? `${escapeHtml(r.instructors.join(', '))}${r.unassignedModules ? `<span class="person-sub">${r.unassignedModules} module${r.unassignedModules === 1 ? '' : 's'} unassigned</span>` : ''}`
        : '<span class="status-badge status-unassigned">Unassigned</span>' },
  ],
  courses: [
    { header: 'Module',    cell: (r) => moduleCell(r.code, r.title) },
    { header: 'Programme', cell: (r) => `${programmeChip(r.programme)}<span class="cell-sub-inline">${escapeHtml(r.programme?.name || '')}</span>` },
    { header: 'Level',     cell: (r) => `<span class="count-pill">${escapeHtml(String(r.level ?? '—'))}</span>` },
  ],
  offerings: [
    { header: 'Module',     cell: (r) => moduleCell(r.courseCode, r.moduleName) },
    { header: 'Programme',  cell: (r) => programmeChip(r.programme) },
    { header: 'Class',      cell: (r) => `${escapeHtml(groupName(r.cohort) || '—')} ${r.cohortStatus ? cohortStatusPill(r.cohortStatus) : ''}` },
    { header: 'Instructor', cell: (r) => (r.lecturer && r.lecturer !== '—')
        ? escapeHtml(r.lecturer)
        : '<span class="status-badge status-unassigned">Unassigned</span>' },
    { header: 'Students',   cell: (r) => `<span class="count-pill ${r.registered ? '' : 'count-zero'}" title="Registered students">${r.registered ?? 0}</span>` },
  ],
  programmes: [
    { header: 'Programme', cell: (r) => `${programmeChip(r)}<span class="cell-sub-inline">${escapeHtml(r.name || '')}</span>` },
    { header: 'Field',     cell: (r) => escapeHtml(r.fieldOfEducation || '—') },
    { header: 'Duration',  cell: (r) => r.durationMonths ? `${r.durationMonths} months` : '—' },
    { header: 'Fee',       cell: (r) => r.fee ? `${Number(r.fee).toLocaleString('en-GB')} ${escapeHtml(r.currency || 'GMD')}` : '<span class="status-badge status-unassigned">Not set</span>' },
  ],
  lecturers: [
    { header: 'Instructor', cell: (r) => personCell(lecturerName(r), r.staffNumber) },
    { header: 'Department', cell: (r) => escapeHtml(r.department || '—') },
    { header: 'Contact',    cell: (r) => `<div class="contact">${escapeHtml(r.user?.email || '—')}${r.phone ? `<span class="person-sub">${escapeHtml(r.phone)}</span>` : ''}</div>` },
    { header: 'Class hours', cell: (r) => `<div class="hours-cell"><span class="count-pill ${r.classHours ? '' : 'count-zero'}" title="Total hours taught: registers taken x 2 hours">${r.classHours ?? 0} h total</span><span class="person-sub">This week ${r.hoursThisWeek ?? 0} h · avg ${r.avgHoursPerWeek ?? 0} h/week</span><span class="person-sub">${r.sessionsTaught ?? 0} session${r.sessionsTaught === 1 ? '' : 's'}</span>${(r.teaching || []).map((t) => `<span class="person-sub"><strong>${escapeHtml(t.programme)}</strong> · ${t.wholeCourse ? 'full course' : `${t.modules} module${t.modules === 1 ? '' : 's'} · ${t.hours} h`}</span>`).join('')}</div>` },
    { header: 'Account',    cell: (r) => statusPill(r.user?.isActive === false ? 'inactive' : 'active') },
  ],
};

function emptyStateHtml(section) {
  const q = el('search-box').value.trim();
  if (q || activeProgrammeFilter !== 'ALL') {
    return `<div class="state-msg"><strong>No matches.</strong><br>Nothing in ${escapeHtml(section.title)} fits the current search or filter.</div>`;
  }
  const hint = section.addLabel && currentUserRole === 'ADMIN' ? `<br>Use <strong>${escapeHtml(section.addLabel)}</strong> to create the first one.` : '';
  return `<div class="state-msg"><strong>No ${escapeHtml(section.title.toLowerCase())} yet.</strong>${hint}</div>`;
}

function renderTable(rows) {
  const wrap = el('table-wrap');
  const section = SECTIONS[currentSection];

  if (!rows.length) {
    wrap.innerHTML = emptyStateHtml(section);
    return;
  }

  // Columns: hand-designed when the section has them (COLUMNS), otherwise
  // derived from the data. Derived columns drop database plumbing a
  // registrar has no use for — the `id` primary key (kept in memory for
  // Edit/Delete/Print), foreign keys (programmeId, courseId…), the
  // deletedAt bookkeeping field, and anything a section lists in `hide`.
  const hide = section.hide || [];
  const defs = COLUMNS[currentSection] || Object.keys(rows[0])
    .filter((k) => k !== '__typename' && k !== 'id' && k !== 'deletedAt' && !/Id$/.test(k) && !hide.includes(k))
    .map((k) => ({ header: formatHeader(k), cell: (r) => formatCell(r[k], k) }));

  const isAdmin = currentUserRole === 'ADMIN';
  const showActions = Boolean(section.editable) && isAdmin;
  const showTranscript = currentSection === 'students' && isAdmin;

  const thead = `<thead><tr>${defs.map((d) => `<th>${d.header}</th>`).join('')}${showActions ? '<th class="th-actions">Actions</th>' : ''}</tr></thead>`;

  const tbody = `<tbody>${rows.map((row) => {
    const id = escapeHtml(String(row.id));
    const actions = showActions
      ? `<td class="row-actions">
           ${showTranscript ? `<button type="button" class="row-btn" data-action="transcript" data-id="${id}">Transcript</button>` : ''}
           ${currentSection === 'cohorts' && row.orientation?.required && row.status !== 'COMPLETED' && currentUserRole === 'ADMIN' ? `<button type="button" class="row-btn" data-action="orientation" data-id="${id}">Orientation</button>` : ''}
           ${currentSection === 'cohorts' && row.status !== 'COMPLETED' && currentUserRole === 'ADMIN' ? `<button type="button" class="row-btn" data-action="instructor" data-id="${id}">Instructor</button><button type="button" class="row-btn" data-action="notify" data-id="${id}">Notify students</button>` : ''}
           ${currentSection === 'cohorts' && row.status === 'FORMING' ? `<button type="button" class="row-btn row-btn-primary" data-action="start" data-id="${id}">Start class</button>` : ''}
           ${currentSection === 'cohorts' && row.status === 'ACTIVE' ? `<button type="button" class="row-btn" data-action="complete" data-id="${id}">Complete</button>` : ''}
           ${currentSection === 'lecturers' ? `<button type="button" class="row-btn" data-action="workload" data-id="${id}">Workload</button>` : ''}
           ${(currentSection === 'lecturers' || currentSection === 'students') ? `<button type="button" class="row-btn" data-action="reset" data-id="${id}">Reset password</button>` : ''}
           <button type="button" class="row-btn" data-action="edit" data-id="${id}">Edit</button>
           <button type="button" class="row-btn row-btn-danger" data-action="delete" data-id="${id}">Delete</button>
         </td>`
      : '';
    return `<tr>${defs.map((d) => `<td data-label="${escapeHtml(d.header)}">${d.cell(row)}</td>`).join('')}${actions}</tr>`;
  }).join('')}</tbody>`;

  wrap.innerHTML = `<table class="${COLUMNS[currentSection] ? 'table-rich' : ''}">${thead}${tbody}</table>`;
}

// One delegated listener for every Edit/Delete button in whichever table is showing.
el('table-wrap').addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-action]');
  if (!btn) return;
  const row = currentRows.find((r) => String(r.id) === btn.dataset.id);
  if (!row) return;
  if (btn.dataset.action === 'transcript') {
    // Open the tab now (so the browser allows it), then point it at the page with a 60-second pass.
    const w = window.open('', '_blank');
    Api.printUrl(`/api/transcripts/${encodeURIComponent(btn.dataset.id)}/print`)
      .then((u) => { if (w) w.location = u; })
      .catch((ex) => { if (w) w.close(); alert(ex.message === 'SESSION_EXPIRED' ? 'Please sign in again.' : (ex.message || 'Could not open the transcript.')); });
    return;
  }
  if (btn.dataset.action === 'edit') openEditModal(row);
  if (btn.dataset.action === 'delete') deleteRecord(row);
  if (btn.dataset.action === 'workload') showWorkload(row);
  if (btn.dataset.action === 'reset') resetPassword(row);
  if (btn.dataset.action === 'start') startCohort(row);
  if (btn.dataset.action === 'orientation') openOrientation(row);
  if (btn.dataset.action === 'instructor') openClassInstructor(row);
  if (btn.dataset.action === 'notify') openNotify(row);
  if (btn.dataset.action === 'complete') completeCohort(row);
});

// ----- Info modal (workload, password reset) -----
function openInfoModal(title, html) {
  el('info-modal-title').textContent = title;
  el('info-modal-body').innerHTML = html;
  el('info-modal').hidden = false;
}
el('info-close-btn').addEventListener('click', () => (el('info-modal').hidden = true));
el('info-modal').addEventListener('click', (e) => { if (e.target === el('info-modal')) el('info-modal').hidden = true; });

async function startCohort(row, force = false) {
  if (!force && !confirm(`Start class ${row.code}?\n\nThis sets today as the start date. It creates the programme's modules for the class. It registers all ${row.studentCount} admitted students in them.`)) return;
  try {
    const r = await Api.request(`/api/cohorts/${row.id}/start`, { method: 'POST', body: JSON.stringify({ force }) });
    await loadSection(currentSection);
    openInfoModal('Class started', `
      <p><strong>${escapeHtml(groupName(r.cohort.code))}</strong> is now running.</p>
      <p class="reset-line"><span class="person-sub">Students registered</span><br><strong>${r.students}</strong></p>
      <p class="reset-line"><span class="person-sub">Modules set up</span><br><strong>${r.modulesCreated}</strong> new — use the <em>Instructor</em> button on this class to put one instructor in charge of all of them.</p>
      <p class="reset-line"><span class="person-sub">Dates</span><br><strong>${escapeHtml(fmtDate(r.cohort.startDate))}</strong> to <strong>${escapeHtml(fmtDate(r.cohort.endDate) || '—')}</strong></p>`);
  } catch (err) {
    if (err.data?.needsForce || /Start anyway/.test(err.message || '')) {
      if (confirm(`${err.message}\n\nStart ${groupName(row.code)} with ${row.studentCount} students anyway?`)) return startCohort(row, true);
      return;
    }
    alert(err.message || 'Could not start the class.');
  }
}

// Rule 1.4: orientation is compulsory before the course starts (CTE, CCNA, ITE).
async function openOrientation(row) {
  try {
    const d = await Api.request(`/api/cohorts/${row.id}/orientation`);
    const today = new Date().toISOString().slice(0, 10);
    openInfoModal(`Orientation: ${groupName(row.code)}`, `
      <p>Orientation is compulsory. A class cannot start until every admitted student has attended. Tick the students who attended.</p>
      ${d.students.length ? `<form id="ori-form">
        <label class="ori-date">Date of orientation <input type="date" id="ori-date" value="${today}"></label>
        <label class="ori-all"><input type="checkbox" id="ori-all"> Select everyone</label>
        <div class="ori-list">${d.students.map((st) => `<label class="ori-row"><input type="checkbox" name="ori" value="${escapeHtml(st.id)}" ${st.attendedAt ? 'checked' : ''}> <span>${escapeHtml(st.name)} <span class="person-sub">${escapeHtml(st.matricNumber)}${st.attendedAt ? ' · ' + escapeHtml(fmtDate(st.attendedAt)) : ''}</span></span></label>`).join('')}</div>
        <p class="error-text" id="ori-err" hidden></p>
        <button class="btn-primary" type="submit">Save attendance</button>
      </form>` : '<p class="person-sub">No students have been admitted to this class yet.</p>'}`);
    const form = document.getElementById('ori-form');
    if (!form) return;
    document.getElementById('ori-all').addEventListener('change', (e) => form.querySelectorAll('input[name=ori]').forEach((c) => { c.checked = e.target.checked; }));
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await Api.request(`/api/cohorts/${row.id}/orientation`, { method: 'PUT', body: JSON.stringify({
          attendedIds: [...form.querySelectorAll('input[name=ori]:checked')].map((c) => c.value),
          date: new Date(document.getElementById('ori-date').value).toISOString(),
        }) });
        el('info-modal').hidden = true;
        await loadSection(currentSection);
      } catch (err) { const m = document.getElementById('ori-err'); m.textContent = err.message || 'Could not save.'; m.hidden = false; }
    });
  } catch (err) { alert(err.message || 'Could not load orientation.'); }
}

// One instructor takes every module of a class. Marks are still entered module by module.
async function openClassInstructor(row) {
  try {
    const list = normalizeList(await Api.request('/api/lecturers?pageSize=100'));
    openInfoModal(`Instructor: ${groupName(row.code)}`, `
      <p>The instructor you choose is put in charge of <strong>all ${row.modules || 'the'} modules</strong> of this class and will see them under Attendance and Scores. Each module is still scored separately.</p>
      ${row.modules ? '' : '<p class="person-sub">This class has no modules yet. They are created when the class starts. You can choose the instructor again afterwards.</p>'}
      <form id="ci-form" class="approve-form">
        <label>Instructor
          <select id="ci-select"><option value="">Select an instructor…</option>${list.map((l) => `<option value="${escapeHtml(String(l.id))}">${escapeHtml(lecturerName(l))}</option>`).join('')}</select>
        </label>
        <p class="error-text" id="ci-err" hidden></p>
        <button class="btn-primary" type="submit" ${row.modules ? '' : 'disabled'}>Assign to all modules</button>
      </form>`);
    document.getElementById('ci-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const id = document.getElementById('ci-select').value;
      const err = document.getElementById('ci-err');
      if (!id) { err.textContent = 'Choose an instructor.'; err.hidden = false; return; }
      try {
        await Api.request(`/api/cohorts/${row.id}/instructor`, { method: 'PUT', body: JSON.stringify({ lecturerId: id }) });
        el('info-modal').hidden = true;
        await loadSection(currentSection);
      } catch (ex) { err.textContent = ex.message || 'Could not assign.'; err.hidden = false; }
    });
  } catch (err) { alert(err.message || 'Could not load instructors.'); }
}

// Tell a class about orientation or the start date: email, a notice in the student portal, WhatsApp links.
async function openNotify(row) {
  const today = new Date().toISOString().slice(0, 10);
  openInfoModal(`Notify students: ${groupName(row.code)}`, `
    <form id="nt-form" class="approve-form">
      <label>What is it about?
        <select id="nt-kind"><option value="ORIENTATION">Orientation</option><option value="CLASS_START">Class is starting</option><option value="GENERAL">Other notice</option></select>
      </label>
      <label>Date <input type="date" id="nt-date" value="${today}"></label>
      <label>Time <input id="nt-time" placeholder="e.g. 10:00"></label>
      <label>Where <input id="nt-venue" placeholder="e.g. GTMI Kanifing campus"></label>
      <p class="person-sub" id="nt-who">Loading…</p>
      <label>Subject <input id="nt-subject"></label>
      <label>Message <textarea id="nt-body" rows="7" style="font:inherit;padding:8px 10px;border:1px solid var(--line-strong,#c9c3b2)"></textarea></label>
      <label class="ap-check"><input type="checkbox" id="nt-email" checked> Send by email</label>
      <p class="error-text" id="nt-err" hidden></p>
      <button class="btn-primary" type="submit" id="nt-send">Send notice</button>
    </form>
    <div id="nt-result"></div>`);
  const q = () => new URLSearchParams({ kind: document.getElementById('nt-kind').value, date: document.getElementById('nt-date').value, time: document.getElementById('nt-time').value.trim(), venue: document.getElementById('nt-venue').value.trim() });
  let cfg = { emailConfigured: false };
  const refill = async () => {
    try {
      const d = await Api.request(`/api/cohorts/${row.id}/notice-defaults?${q()}`);
      cfg = d;
      document.getElementById('nt-subject').value = d.subject;
      document.getElementById('nt-body').value = d.body;
      document.getElementById('nt-who').textContent = `${d.students} student${d.students === 1 ? '' : 's'} in this class: ${d.withEmail} with an email address, ${d.withPhone} with a phone number.${d.emailConfigured ? '' : ' Email sending is not set up yet, so only the portal notice and WhatsApp links will be available.'}`;
      document.getElementById('nt-email').disabled = !d.emailConfigured;
      if (!d.emailConfigured) document.getElementById('nt-email').checked = false;
    } catch (ex) { document.getElementById('nt-who').textContent = ex.message || 'Could not load the suggested message.'; }
  };
  await refill();
  ['nt-kind', 'nt-date', 'nt-time', 'nt-venue'].forEach((id) => document.getElementById(id).addEventListener('change', refill));
  document.getElementById('nt-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const err = document.getElementById('nt-err'); err.hidden = true;
    const btn = document.getElementById('nt-send'); btn.disabled = true; btn.textContent = 'Sending…';
    try {
      const r = await Api.request(`/api/cohorts/${row.id}/notices`, { method: 'POST', body: JSON.stringify({
        kind: document.getElementById('nt-kind').value,
        subject: document.getElementById('nt-subject').value.trim(),
        body: document.getElementById('nt-body').value.trim(),
        eventDate: document.getElementById('nt-date').value || undefined,
        eventTime: document.getElementById('nt-time').value.trim() || undefined,
        venue: document.getElementById('nt-venue').value.trim() || undefined,
        sendEmail: document.getElementById('nt-email').checked,
      }) });
      document.getElementById('nt-form').hidden = true;
      document.getElementById('nt-result').innerHTML = `
        <p><strong>Notice saved.</strong> Students see it when they sign in.</p>
        <p>${r.emailConfigured ? `Emails sent: <strong>${r.sent}</strong> of ${r.total}${r.failed ? ` (${r.failed} failed)` : ''}.` : 'Email is not set up, so no emails were sent.'}</p>
        <p class="person-sub">Anyone who still needs a message can be reached on WhatsApp or by phone:</p>
        <div class="ori-list">${r.people.map((p) => `<div class="ori-row"><span>${escapeHtml(p.name)} ${p.emailed ? '<span class="person-sub">emailed</span>' : ''}</span>
          ${p.whatsapp ? `<a class="row-btn" href="${escapeHtml(p.whatsapp)}" target="_blank" rel="noopener">WhatsApp</a>` : ''}
          ${p.phone ? `<a class="row-btn" href="tel:${escapeHtml(p.phone)}">Call ${escapeHtml(p.phone)}</a>` : '<span class="person-sub">no phone</span>'}</div>`).join('')}</div>`;
    } catch (ex) { err.textContent = ex.message || 'Could not send the notice.'; err.hidden = false; btn.disabled = false; btn.textContent = 'Send notice'; }
  });
}

async function completeCohort(row) {
  if (!confirm(`Mark ${row.code} as completed?\n\nNew registrations to this class will be closed.`)) return;
  try {
    await Api.request(`/api/cohorts/${row.id}/complete`, { method: 'POST' });
    await loadSection(currentSection);
  } catch (err) { alert(err.message || 'Could not complete the class.'); }
}

async function resetPassword(row) {
  const name = rowLabel(row);
  if (!confirm(`Reset the password for ${name}?\n\nA new one-time password is created and shown once. Their old password stops working.`)) return;
  try {
    const r = await Api.request(`${SECTIONS[currentSection].endpoint}/${row.id}/reset-password`, { method: 'POST' });
    openInfoModal('Password reset', `
      <p>New one-time password for <strong>${escapeHtml(name)}</strong>. Write it down now — it is not shown again. They will be asked to choose their own password the first time they sign in.</p>
      <p class="reset-line"><span class="person-sub">Sign in with</span><br><strong>${escapeHtml(r.email)}</strong></p>
      <p class="reset-line"><span class="person-sub">Temporary password</span><br><code class="temp-pw">${escapeHtml(r.temporaryPassword)}</code></p>`);
  } catch (err) {
    alert(err.message || 'Could not reset the password.');
  }
}

async function showWorkload(row) {
  const name = rowLabel(row);
  openInfoModal(`Workload — ${name}`, '<div class="state-msg">Loading…</div>');
  try {
    const w = await Api.request(`/api/lecturers/${row.id}/workload`);
    const fmt = (iso) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
    const weeks = w.weeks.length
      ? `<div class="table-wrap"><table class="att-detail-table">
          <thead><tr><th>Week of</th><th>Hours</th><th>Sessions</th><th>Modules</th></tr></thead>
          <tbody>${w.weeks.map((k) => `<tr>
            <td>${fmt(k.weekStart)}</td><td><strong>${k.hours} h</strong></td><td>${k.sessions}</td>
            <td>${k.modules.map((m) => `${escapeHtml(m.code)} (${m.hours} h)`).join(', ')}</td></tr>`).join('')}</tbody>
        </table></div>`
      : '<div class="state-msg">No registers taken yet, so no hours recorded.</div>';
    openInfoModal(`Workload — ${name}`, `
      <div class="att-kpis">
        <div class="att-kpi"><div class="att-kpi-n">${w.classHours} h</div><div class="att-kpi-l">Total taught</div></div>
        <div class="att-kpi"><div class="att-kpi-n">${w.hoursThisWeek} h</div><div class="att-kpi-l">This week</div></div>
        <div class="att-kpi"><div class="att-kpi-n">${w.avgHoursPerWeek} h</div><div class="att-kpi-l">Average per teaching week</div></div>
      </div>
      <p class="att-note">Each class session is ${w.sessionHours} hours. Hours are counted from registers taken; the average is over weeks in which classes were held.</p>
      ${weeks}`);
  } catch (err) {
    openInfoModal(`Workload — ${name}`, `<div class="state-msg error">${escapeHtml(err.message)}</div>`);
  }
}

function rowLabel(row) {
  return row.title && row.firstName ? lecturerName(row)
    : row.firstName ? `${row.firstName} ${row.lastName}`
    : row.courseCode ? `${row.courseCode} (${groupName(row.cohort)})`
    : row.code || 'this record';
}

async function deleteRecord(row) {
  const section = SECTIONS[currentSection];
  const label = rowLabel(row);
  if (!confirm(`Delete ${label}?\n\nThe record is archived, not erased, and the action is written to the audit log.`)) return;
  try {
    await Api.request(`${section.endpoint}/${row.id}`, { method: 'DELETE' });
    await loadSection(currentSection);
  } catch (err) {
    // The server explains why a delete is refused (e.g. instructor still
    // assigned to offerings) — show that message as it is.
    alert(err.message || 'Could not delete.');
  }
}

function formatHeader(key) {
  return key
    .replace(/([A-Z])/g, ' $1')
    .replace(/^./, (s) => s.toUpperCase())
    .trim();
}

function formatCell(value, key) {
  if (value === null || value === undefined) return '—';

  if (typeof key === 'string' && /status/i.test(key) && typeof value === 'string') {
    const cls = value.toLowerCase();
    return `<span class="status-badge status-${cls}">${escapeHtml(value)}</span>`;
  }

  if (Array.isArray(value)) {
    if (!value.length) return '—';
    if (typeof value[0] === 'object') return `${value.length} item${value.length === 1 ? '' : 's'}`;
    return escapeHtml(value.join(', '));
  }

  if (typeof value === 'object') {
    // Common shapes: { amount, currency } for fees, { code, name } / { code, title } for refs
    if ('amount' in value) return `${value.amount} ${value.currency || ''}`.trim();
    if ('code' in value && 'name' in value) return escapeHtml(`${value.code} — ${value.name}`);
    if ('code' in value && 'title' in value) return escapeHtml(`${value.code} — ${value.title}`);
    if ('email' in value) return escapeHtml(value.email);
    return escapeHtml(JSON.stringify(value));
  }

  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(value)) {
    return new Date(value).toLocaleDateString('en-GB');
  }

  return escapeHtml(String(value));
}

function escapeHtml(str) {
  // Null-safe: a module with no marks yet has a null grade/total, and one
  // missing value must not blank the whole student portal.
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

// ---------- Add-record modal (generic, driven by SECTIONS[key].fields) ----------
const modalOverlay = el('add-modal');
const modalForm = el('add-form');
const modalFieldsWrap = el('add-modal-fields');
const modalError = el('add-modal-error');
const modalSuccess = el('add-modal-success');

let editingId = null; // null = creating, otherwise the id of the record being edited

el('add-btn').addEventListener('click', () => openAddModal(SECTIONS[currentSection]));
el('add-cancel-btn').addEventListener('click', closeAddModal);
modalOverlay.addEventListener('click', (e) => {
  if (e.target === modalOverlay) closeAddModal();
});

async function openEditModal(row) {
  const section = SECTIONS[currentSection];
  let record;
  try {
    // Fetch the full record: table rows are display-shaped (e.g. a programme
    // object, not programmeId), the single-record endpoint has the raw values.
    record = await Api.request(`${section.endpoint}/${row.id}`);
  } catch (err) {
    alert(err.message || 'Could not load this record.');
    return;
  }
  return openAddModal(section, record);
}

async function openAddModal(section, record) {
  editingId = record ? record.id : null;
  const fieldList = record && section.editKeys
    ? section.fields.filter((f) => section.editKeys.includes(f.key))
    : section.fields;
  const verb = record ? 'Edit' : 'Add';
  el('add-modal-title').textContent = `${verb} ${(section.addLabel || '+ Add').replace(/^\+\s*Add\s*/, '')}`;
  el('add-save-btn').textContent = record ? 'Save changes' : 'Save';
  modalError.hidden = true;
  modalSuccess.hidden = true;

  // Plain fields render immediately; select fields render as a disabled
  // "Loading…" placeholder first, since their options come from a second
  // request (e.g. the live list of Programmes), then get filled in once
  // that request resolves.
  modalFieldsWrap.innerHTML = fieldList
    .map((f) => {
      const labelHtml = `<label for="field-${f.key}">${f.label}${f.required ? ' *' : ''}</label>`;
      if (f.type === 'select' && f.options) {
        // Fixed list (e.g. Title) — no request needed.
        return `${labelHtml}<select id="field-${f.key}" name="${f.key}" ${f.required ? 'required' : ''}>
          <option value="">—</option>${f.options.map((o) => `<option value="${escapeHtml(o)}">${escapeHtml(o)}</option>`).join('')}
        </select>`;
      }
      if (f.type === 'select') {
        return `${labelHtml}<select id="field-${f.key}" name="${f.key}" ${f.required ? 'required' : ''} disabled>
          <option value="">Loading…</option>
        </select>`;
      }
      return `${labelHtml}<input type="${f.type || 'text'}" ${f.type === 'number' ? 'step="any"' : ''} id="field-${f.key}" name="${f.key}" ${f.required ? 'required' : ''} />`;
    })
    .join('');
  modalForm.reset();
  modalOverlay.hidden = false;

  for (const f of fieldList) {
    if (f.type !== 'select' || !f.optionsFrom) continue;
    const selectEl = el(`field-${f.key}`);
    try {
      const data = await Api.request(f.optionsFrom);
      const rows = normalizeList(data);
      selectEl.innerHTML = '<option value="">Select…</option>' + rows
        .filter(f.optionFilter || (() => true))
        .map((row) => `<option value="${escapeHtml(String(row[f.optionValue]))}">${escapeHtml(f.optionLabel(row))}</option>`)
        .join('');
    } catch {
      selectEl.innerHTML = '<option value="">Could not load options</option>';
    } finally {
      selectEl.disabled = false;
    }
  }

  // Pre-fill when editing. Done after the selects are populated so the
  // current programme/cohort/lecturer is actually one of the options.
  if (record) {
    for (const f of fieldList) {
      const v = record[f.key];
      el(`field-${f.key}`).value = v === null || v === undefined ? '' : String(v);
    }
  }
}

function closeAddModal() {
  modalOverlay.hidden = true;
  editingId = null;
}

modalForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const section = SECTIONS[currentSection];
  const saveBtn = el('add-save-btn');

  const body = {};
  const fieldList = editingId && section.editKeys
    ? section.fields.filter((f) => section.editKeys.includes(f.key))
    : section.fields;
  fieldList.forEach((f) => {
    const val = el(`field-${f.key}`).value.trim();
    if (!val) {
      // When editing, clearing an optional field must actually clear it
      // (null), not silently keep the old value. Only fields the server
      // accepts null for are flagged `nullable`.
      if (editingId && f.nullable) body[f.key] = null;
      return;
    }
    // Backend schemas use strict z.number(), not z.coerce.number() — a raw
    // string like "2026" would be rejected, so number-type fields are
    // converted here, not left as whatever .value happens to return.
    body[f.key] = f.type === 'number' ? Number(val) : val;
  });

  modalError.hidden = true;
  modalSuccess.hidden = true;
  saveBtn.disabled = true;
  saveBtn.textContent = 'Saving…';

  try {
    const wasEditing = Boolean(editingId);
    const created = await Api.request(wasEditing ? `${section.endpoint}/${editingId}` : section.endpoint, {
      method: wasEditing ? 'PATCH' : 'POST',
      body: JSON.stringify(body),
    });
    const tempPassword = created.defaultPassword || created.account?.temporaryPassword;
    if (!wasEditing && tempPassword) {
      // The password is shown ONCE and cannot be recovered. A message that
      // disappears after two seconds is how accounts end up locked out, so
      // it goes in a dialog that stays until the admin closes it.
      closeAddModal();
      await loadSection(currentSection);
      openInfoModal('Account created', `
        <p>Give these sign-in details to the new user. The password is shown once and is not stored anywhere you can read it back; if it is lost, use <strong>Reset password</strong> on their row. They will be asked to choose their own password at first sign-in.</p>
        <p class="reset-line"><span class="person-sub">Sign in with</span><br><strong>${escapeHtml(created.account?.email || body.email || '')}</strong></p>
        <p class="reset-line"><span class="person-sub">Temporary password</span><br><code class="temp-pw">${escapeHtml(tempPassword)}</code></p>
        ${created.cohort ? `<p class="reset-line"><span class="person-sub">Class</span><br><strong>${escapeHtml(groupName(created.cohort.code))}</strong> (${escapeHtml((COHORT_STATUS[created.cohort.status] || {}).label || created.cohort.status)})</p>` : ''}`);
      return;
    }
    modalSuccess.textContent = wasEditing
      ? 'Changes saved.'
      : tempPassword
        ? `Added. Temporary password: ${tempPassword} — tell them to change it after first login.`
        : 'Added.';
    modalSuccess.hidden = false;
    await loadSection(currentSection);
    setTimeout(closeAddModal, wasEditing ? 900 : 1800);
  } catch (err) {
    modalError.textContent = err.message || 'Could not save.';
    modalError.hidden = false;
  } finally {
    saveBtn.disabled = false;
    saveBtn.textContent = editingId ? 'Save changes' : 'Save';
  }
});

// ---------- Applications: admin review queue for public applications ----------
// Backed by src/routes/admissions.js. Approving creates the Student + User
// account in one transaction server-side and returns a one-time default
// password; this screen's only job is to show that password once, clearly,
// since it is never retrievable again after this response.

// ---------- Finance reports: application-fee ledger, tuition payments, balances; Excel and print ----------
let financeTab = 'programmes';
async function loadFinanceReport(range) {
  const year = new Date().getFullYear();
  const from = (range && range.from) || `${year}-01-01`;
  const to = (range && range.to) || `${year}-12-31`;
  const programme = (range && range.programme) || '';
  const wrap = el('table-wrap');
  wrap.innerHTML = '<div class="state-msg">Loading…</div>';
  let d;
  try { d = await Api.request(`/api/reports/finance?from=${from}&to=${to}${programme ? `&programme=${encodeURIComponent(programme)}` : ''}`); }
  catch (err) { wrap.innerHTML = `<div class="state-msg error">Could not load the finance report: ${escapeHtml(err.message)}</div>`; return; }
  const gmd = (n) => (n === null || n === undefined ? '—' : Number(n).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
  const k = d.kpis;
  const kpi = (n, l, cls) => `<div class="att-kpi ${cls || ''}"><div class="att-kpi-n">${escapeHtml(n)}</div><div class="att-kpi-l">${escapeHtml(l)}</div></div>`;
  const bar = (p) => `<span class="fin-bar" role="img" aria-label="${p}%"><span style="width:${Math.max(0, Math.min(100, p))}%"></span></span> ${p}%`;
  const scope = d.programme ? d.programme : 'all programmes';
  const tables = {
    programmes: ['Programme', 'Students', 'Expected', 'Collected', 'Outstanding', 'Collected %', 'Settled', 'Not settled', 'Received in period'],
    classes: ['Programme', 'Class', 'Students', 'Expected', 'Collected', 'Outstanding', 'Collected %'],
    ledger: ['Matric no.', 'Student', 'Class', 'Fee', 'Paid', 'Balance', 'Paid %', 'Status'],
    months: ['Month', 'D200 fees', 'Tuition', 'Resit/repeat', 'Total'],
    banks: ['Bank', 'Payments', 'D200 fees', 'Tuition', 'Resit/repeat', 'Total'],
    fees: ['Date verified', 'Reference', 'Applicant', 'Programme', 'Bank', 'Bank slip / ref.', 'Amount', 'Outcome', 'Verified by'],
    tuition: ['Date paid', 'Matric no.', 'Student', 'Programme', 'Class', 'Receipt / slip', 'Bank', 'Amount', 'Recorded by'],
    remedial: ['Date paid', 'Matric no.', 'Student', 'Fee type', 'Module', 'Receipt / slip', 'Bank', 'Amount'],
  };
  const rowsFor = {
    programmes: (d.byProgramme || []).map((r) => [r.code, r.students, gmd(r.expected), gmd(r.collected), gmd(r.outstanding), { html: bar(r.collectionRate) }, r.settled, r.notSettled, gmd(r.income)]),
    classes: (d.byClass || []).map((r) => [r.programme, r.class, r.students, gmd(r.expected), gmd(r.collected), gmd(r.outstanding), { html: bar(r.collectionRate) }]),
    ledger: (d.ledger || []).map((r) => [r.matric, r.name, r.class, gmd(r.fee), gmd(r.paid), gmd(r.balance), `${r.percent}%`, r.status]),
    months: (d.byMonth || []).map((r) => [r.month, gmd(r.applicationFees), gmd(r.tuition), gmd(r.remedial), gmd(r.total)]),
    banks: (d.byBank || []).map((r) => [r.bank, r.count, gmd(r.applicationFees), gmd(r.tuition), gmd(r.remedial), gmd(r.total)]),
    fees: d.applicationFees.map((r) => [fmtDate(r.date), r.reference, r.name, r.programme, r.bank, r.bankRef, gmd(r.amount), r.outcome, r.verifiedBy]),
    tuition: d.tuition.map((r) => [fmtDate(r.date), r.matric, r.name, r.programme, r.class, r.receiptNo, r.bank, gmd(r.amount), r.recordedBy]),
    remedial: (d.remedial || []).map((r) => [fmtDate(r.date), r.matric, r.name, r.kind, r.module, r.receiptNo || r.bankRef, r.bank, gmd(r.amount)]),
  };
  const money = { programmes: [2, 3, 4, 8], classes: [3, 4, 5], ledger: [3, 4, 5], months: [1, 2, 3, 4], banks: [2, 3, 4, 5], fees: [6], tuition: [7], remedial: [7] };
  const labels = { programmes: 'By programme', classes: 'By class', ledger: 'Student fee sheet', months: 'By month', banks: 'By bank', fees: 'Application fees (D200)', tuition: 'Tuition journal', remedial: 'Resit and repeat fees' };
  if (!tables[financeTab] || financeTab === 'balances') financeTab = 'programmes';
  const draw = () => {
    const head = tables[financeTab], mon = money[financeTab];
    const cell = (c) => (c && typeof c === 'object' && c.html ? c.html : escapeHtml(c ?? ''));
    const body = rowsFor[financeTab].map((r) => `<tr>${r.map((c, i) => `<td${mon.includes(i) ? ' class="num"' : ''} data-label="${escapeHtml(head[i])}">${cell(c)}</td>`).join('')}</tr>`).join('');
    el('fin-table').innerHTML = `<table class="fin-table"><thead><tr>${head.map((h, i) => `<th${mon.includes(i) ? ' class="num"' : ''}>${escapeHtml(h)}</th>`).join('')}</tr></thead><tbody>${body || `<tr><td colspan="${head.length}">Nothing recorded for this selection.</td></tr>`}</tbody></table>`;
    document.querySelectorAll('.fin-tab').forEach((b) => b.classList.toggle('active', b.dataset.tab === financeTab));
  };
  const m = (d.milestones && d.milestones.overall) || null;
  const step = (n, l) => `<li><b>${n}</b> ${escapeHtml(l)}</li>`;
  wrap.innerHTML = `
    <div class="fin-head print-only"><h2>Gambia Telecommunications &amp; Multimedia Institute</h2><p>Finance report (${escapeHtml(scope)}), ${escapeHtml(d.range.from)} to ${escapeHtml(d.range.to)}</p></div>
    <form class="fin-controls no-print" id="fin-form">
      <label>Programme <select id="fin-prog"><option value="">All programmes</option>${(d.programmes || []).map((p) => `<option value="${escapeHtml(p.code)}"${p.code === d.programme ? ' selected' : ''}>${escapeHtml(p.code)}</option>`).join('')}</select></label>
      <label>From <input type="date" id="fin-from" value="${escapeHtml(d.range.from)}"></label>
      <label>To <input type="date" id="fin-to" value="${escapeHtml(d.range.to)}"></label>
      <button class="btn-secondary" type="submit">Show</button>
      <button class="btn-secondary" type="button" id="fin-month">This month</button>
      <button class="btn-secondary" type="button" id="fin-year">This year</button>
      <span class="fin-spacer"></span>
      <button class="btn-primary" type="button" id="fin-xlsx">Download Excel (.xlsx)</button>
      <button class="btn-secondary" type="button" id="fin-print">Print or save as PDF</button>
    </form>
    <h3 class="fin-h">Income in the period</h3>
    <div class="att-kpis">
      ${kpi(`D ${gmd(k.totalIncome)}`, 'Total received')}
      ${kpi(`D ${gmd(k.tuitionTotal)}`, `Tuition (${k.tuitionCount} payments)`)}
      ${kpi(`D ${gmd(k.applicationFeeTotal)}`, `Application fees (${k.applicationFeeCount} × D200)`)}
      ${kpi(`D ${gmd(k.remedialTotal || 0)}`, `Resit and repeat fees (${k.remedialCount || 0})`)}
      ${kpi(`D ${gmd(k.averagePayment)}`, 'Average tuition payment')}
    </div>
    <h3 class="fin-h">Position to date (all payments)</h3>
    <div class="att-kpis">
      ${kpi(`${k.collectionRate}%`, `Collected of D ${gmd(k.expected)} expected`)}
      ${kpi(`D ${gmd(k.outstanding)}`, `Outstanding (${k.notSettled} not settled)`, k.outstanding > 0 ? 'kpi-warn' : '')}
      ${kpi(String(k.settled), `Settled in full of ${k.students} students`)}
      ${kpi(`D ${gmd(k.sponsoredBalance)}`, `Sponsor-covered balance (${k.sponsored})`)}
      ${kpi(`${k.admissionRate}%`, `Fee to admission (${k.admitted} of ${k.feeVerified})`)}
    </div>
    ${m ? `<h3 class="fin-h">Milestones</h3><ul class="fin-steps">
      ${step(m.studentSteps.notStarted, 'not started paying')}${step(m.studentSteps.below50, 'under 50% (no confirmed place yet)')}${step(m.studentSteps.from50, '50% to 99% (place confirmed)')}${step(m.studentSteps.settled, 'fully paid')}</ul>` : ''}
    <div class="fin-tabs no-print" role="tablist">${Object.keys(tables).map((t) => `<button type="button" class="fin-tab" data-tab="${t}">${labels[t]}</button>`).join('')}</div>
    <div id="fin-table" class="table-wrap"></div>
    <p class="person-sub no-print">The Excel file holds all of this: a Dashboard, the fee sheet for all programmes and one sheet per programme in the same layout as your class fee sheets, the D200 ledger, tuition journal, outstanding balances and milestones. Totals, balances and statuses are live formulas. Every download is written to the Audit log. Debit notes are not recorded by the system, so that column is left blank.</p>`;
  draw();
  document.querySelectorAll('.fin-tab').forEach((b) => b.addEventListener('click', () => { financeTab = b.dataset.tab; draw(); }));
  const cur = () => ({ from: document.getElementById('fin-from').value, to: document.getElementById('fin-to').value, programme: document.getElementById('fin-prog').value });
  document.getElementById('fin-form').addEventListener('submit', (e) => { e.preventDefault(); loadFinanceReport(cur()); });
  document.getElementById('fin-prog').addEventListener('change', () => loadFinanceReport(cur()));
  document.getElementById('fin-month').addEventListener('click', () => { const n = new Date(); const mm = String(n.getMonth() + 1).padStart(2, '0'); const last = new Date(n.getFullYear(), n.getMonth() + 1, 0).getDate(); loadFinanceReport({ from: `${n.getFullYear()}-${mm}-01`, to: `${n.getFullYear()}-${mm}-${last}`, programme: cur().programme }); });
  document.getElementById('fin-year').addEventListener('click', () => loadFinanceReport({ programme: cur().programme }));
  document.getElementById('fin-print').addEventListener('click', () => window.print());
  document.getElementById('fin-xlsx').addEventListener('click', async (e) => {
    const btn = e.currentTarget; btn.disabled = true;
    try {
      const c = cur();
      const url = (await Api.printUrl('/api/reports/finance.xlsx')) + `&from=${c.from}&to=${c.to}${c.programme ? `&programme=${encodeURIComponent(c.programme)}` : ''}`;
      const a = document.createElement('a'); a.href = url; a.download = ''; document.body.appendChild(a); a.click(); a.remove();
    } catch (ex) { alert(ex.message || 'Could not start the download.'); }
    setTimeout(() => { btn.disabled = false; }, 2000);
  });
}

async function loadApplicationsSection() {
  const wrap = el('table-wrap');
  el('record-count').textContent = '';
  wrap.innerHTML = '<div class="state-msg">Loading pending applications…</div>';

  try {
    const applicants = await Api.request('/api/admissions?status=PENDING');
    renderApplicationsList(Array.isArray(applicants) ? applicants : []);
  } catch (err) {
    if (err.message === 'SESSION_EXPIRED') {
      el('app-shell').hidden = true;
      el('login-screen').hidden = false;
      return;
    }
    wrap.innerHTML = `<div class="state-msg error">Could not load applications — ${escapeHtml(err.message)}.</div>`;
  }
}

let pendingApplicants = [];
function renderApplicationsList(applicants) {
  pendingApplicants = applicants;
  const wrap = el('table-wrap');
  el('record-count').textContent = `${applicants.length} pending`;

  if (!applicants.length) {
    wrap.innerHTML = '<div class="state-msg">No pending applications. Everything has been reviewed.</div>';
    return;
  }

  wrap.innerHTML = `
    <div class="app-cards">
      ${applicants.map((a) => `
        <div class="app-card" data-id="${a.id}">
          <div class="app-card-main">
            <div class="app-card-name">${personCell([a.firstName, a.middleName, a.lastName].filter(Boolean).join(' '), '')}</div>
            <div class="app-card-meta">
              ${programmeChip(a.programme)} <span class="cell-sub-inline">${escapeHtml(a.programme?.name || 'Unknown programme')}</span><br>${a.priorInstitution ? 'Previous programme completed at: <strong>' + escapeHtml(a.priorInstitution) + '</strong><br>' : ''}
              ${escapeHtml(a.email)}${a.phone ? ' · ' + escapeHtml(a.phone) : ''}${a.whatsapp && a.whatsapp !== a.phone ? ' · WhatsApp ' + escapeHtml(a.whatsapp) : ''}<br>
              ${a.nextOfKinName ? 'Emergency contact: ' + escapeHtml(a.nextOfKinName) + (a.nextOfKinRelationship ? ' (' + escapeHtml(a.nextOfKinRelationship) + ')' : '') + (a.nextOfKinPhone ? ' ' + escapeHtml(a.nextOfKinPhone) : '') + '<br>' : ''}${a.healthNote ? '<span class="status-pill">Health note</span> ' + escapeHtml(a.healthNote) + '<br>' : ''}Applied ${a.appliedAt ? new Date(a.appliedAt).toLocaleDateString('en-GB') : '—'}
            </div>
          </div>
          ${a.stage === 'FEE_PENDING' ? `<div class="app-card-meta"><span class="status-pill">Step 1: application fee to verify</span>${a.feeRef ? ' Bank ref: <strong>' + escapeHtml(a.feeRef) + '</strong>' : ''}${a.feeBank ? ' (' + escapeHtml(a.feeBank) + ')' : ''}${(a.documents || []).includes('FEE_RECEIPT') ? ' <button type="button" class="row-btn" data-doc="FEE_RECEIPT">View fee slip</button>' : ' <em>no slip uploaded</em>'}</div>` : ''}
          ${a.stage === 'CODE_ISSUED' ? `<div class="app-card-meta"><span class="status-pill">Waiting for the applicant to complete Step 2</span> Code: <strong>${escapeHtml(a.accessCode || '')}</strong></div>` : ''}
          <div class="app-card-actions">
            ${a.stage === 'FEE_PENDING' ? '<button class="btn-primary app-fee-btn">Verify fee and send code</button>' : (a.stage === 'CODE_ISSUED' ? '<button class="btn-primary app-resend-btn">Resend code</button>' : '<button class="btn-primary app-approve-btn">Approve</button>')}
            ${a.priorStudy === 'ELSEWHERE' ? `<button class="btn-secondary app-interview-btn">${a.interviewAt ? 'Interview: ' + new Date(a.interviewAt).toISOString().slice(0, 10) : 'Schedule interview'}</button>` : ''}
            <button class="btn-secondary app-reject-btn">Reject</button>
          </div>
          <div class="app-card-result" hidden></div>
        </div>
      `).join('')}
    </div>
  `;

  wrap.querySelectorAll('.app-approve-btn').forEach((btn) => {
    btn.addEventListener('click', () => openApproveDialog(btn));
  });
  wrap.querySelectorAll('.app-reject-btn').forEach((btn) => {
    btn.addEventListener('click', () => decideApplication(btn, 'reject'));
  });
  wrap.querySelectorAll('.app-card [data-doc]').forEach((b) => b.addEventListener('click', () => openApplicantDoc(b.closest('.app-card').dataset.id, b.dataset.doc)));
  wrap.querySelectorAll('.app-fee-btn').forEach((btn) => btn.addEventListener('click', () => openCodeDialog(btn.closest('.app-card').dataset.id, 'verify')));
  wrap.querySelectorAll('.app-resend-btn').forEach((btn) => btn.addEventListener('click', () => openCodeDialog(btn.closest('.app-card').dataset.id, 'resend')));
  wrap.querySelectorAll('.app-interview-btn').forEach((btn) => {
    btn.addEventListener('click', () => openInterviewDialog(btn.closest('.app-card').dataset.id));
  });
}

async function openApplicantDoc(id, kind) {
  try {
    const res = await fetch(`${Api.apiBase}/api/admissions/${encodeURIComponent(id)}/document/${kind}`, { headers: { Authorization: `Bearer ${Api.getAccessToken()}` } });
    if (!res.ok) throw new Error('The document could not be opened.');
    window.open(URL.createObjectURL(await res.blob()), '_blank', 'noopener');
  } catch (ex) { alert(ex.message); }
}

// Step 1 -> Step 2: the office has matched the application fee to the bank record, so the code is issued and sent.
async function openCodeDialog(id, mode) {
  const a = pendingApplicants.find((x) => x.id === id);
  if (!a) return;
  const verifying = mode === 'verify';
  openInfoModal(verifying ? `Verify application fee: ${[a.firstName, a.lastName].join(' ')}` : `Resend code: ${[a.firstName, a.lastName].join(' ')}`, `
    <form id="cd-form" class="approve-form">
      ${verifying ? `<p>Check the slip against the <strong>bank record</strong> (D200, an official GTMI account, the right date and amount). Verifying issues the application code and sends it to the applicant.</p>
      <label class="ap-check"><input type="checkbox" id="cd-ok" required> I have matched this application fee to GTMI's bank record</label>` : `<p>The code is <strong>${escapeHtml(a.accessCode || '')}</strong>. It is sent again to ${escapeHtml(a.email)}.</p>`}
      <label class="ap-check"><input type="checkbox" id="cd-email" checked> Send by email (${escapeHtml(a.email)})</label>
      <p class="error-text" id="ap-err" hidden></p>
      <button class="btn-primary" type="submit" id="cd-send">${verifying ? 'Verify and send the code' : 'Send the code again'}</button>
    </form><div id="cd-result"></div>`);
  document.getElementById('cd-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const err = document.getElementById('ap-err'); err.hidden = true;
    const btn = document.getElementById('cd-send'); btn.disabled = true;
    try {
      const r = await Api.request(`/api/admissions/${encodeURIComponent(id)}/${verifying ? 'fee/verify' : 'code/resend'}`, { method: 'POST', body: JSON.stringify({ sendEmail: document.getElementById('cd-email').checked }) });
      document.getElementById('cd-form').hidden = true;
      document.getElementById('cd-result').innerHTML = `<p><strong>${verifying ? 'Fee verified.' : 'Code ready.'}</strong> Application code: <strong>${escapeHtml(r.code)}</strong></p>
        <p>${r.emailed ? 'It was emailed to the applicant.' : (r.emailConfigured ? 'The email could not be sent.' : 'Email is not set up, so use WhatsApp or a call.')}</p>
        <p>${r.whatsapp ? `<a class="row-btn" href="${escapeHtml(r.whatsapp)}" target="_blank" rel="noopener">Send on WhatsApp</a> ` : ''}${r.phone ? `<a class="row-btn" href="tel:${escapeHtml(r.phone)}">Call ${escapeHtml(r.phone)}</a>` : '<span class="person-sub">no phone on file</span>'}</p>`;
      loadApplicationsSection();
    } catch (ex) { err.textContent = ex.message || 'Could not issue the code.'; err.hidden = false; btn.disabled = false; }
  });
}

// Admissions Interview with the Head of Academic Affairs, for applicants who studied the previous programme elsewhere.
async function openInterviewDialog(id) {
  const a = pendingApplicants.find((x) => x.id === id);
  if (!a) return;
  const today = new Date().toISOString().slice(0, 10);
  openInfoModal(`Admissions Interview: ${[a.firstName, a.lastName].join(' ')}`, `
    <form id="iv-form" class="approve-form">
      <label>Date * <input type="date" id="iv-date" value="${a.interviewAt ? new Date(a.interviewAt).toISOString().slice(0, 10) : today}" required></label>
      <label>Time * <input id="iv-time" placeholder="e.g. 10:00" required value="${a.interviewAt ? new Date(a.interviewAt).toISOString().slice(11, 16) : ''}"></label>
      <label>Venue * <input id="iv-venue" required value="${escapeHtml(a.interviewVenue || 'GTMI Kanifing campus')}"></label>
      <label>Subject <input id="iv-subject"></label>
      <label>Invitation message <textarea id="iv-body" rows="9" style="font:inherit;padding:8px 10px;border:1px solid var(--line-strong,#c9c3b2)"></textarea></label>
      <label class="ap-check"><input type="checkbox" id="iv-email" checked> Send by email</label>
      <p class="person-sub" id="iv-note"></p>
      <p class="error-text" id="ap-err" hidden></p>
      <button class="btn-primary" type="submit" id="iv-send">Schedule and notify the candidate</button>
    </form>
    <div id="iv-result"></div>`);
  const q = () => new URLSearchParams({ date: document.getElementById('iv-date').value, time: document.getElementById('iv-time').value.trim(), venue: document.getElementById('iv-venue').value.trim() });
  const refill = async () => {
    try {
      const d = await Api.request(`/api/admissions/${encodeURIComponent(id)}/interview-defaults?${q()}`);
      document.getElementById('iv-subject').value = d.subject;
      document.getElementById('iv-body').value = d.body;
      document.getElementById('iv-email').disabled = !d.emailConfigured;
      if (!d.emailConfigured) document.getElementById('iv-email').checked = false;
      document.getElementById('iv-note').textContent = `${d.emailConfigured ? '' : 'Email is not set up, so use WhatsApp or a call after saving. '}The candidate also sees the date on the Track my application page.`;
    } catch (ex) { document.getElementById('iv-note').textContent = ex.message; }
  };
  await refill();
  ['iv-date', 'iv-time', 'iv-venue'].forEach((i) => document.getElementById(i).addEventListener('change', refill));
  document.getElementById('iv-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const err = document.getElementById('ap-err'); err.hidden = true;
    const btn = document.getElementById('iv-send'); btn.disabled = true; btn.textContent = 'Saving…';
    try {
      const r = await Api.request(`/api/admissions/${encodeURIComponent(id)}/interview`, { method: 'POST', body: JSON.stringify({
        date: document.getElementById('iv-date').value, time: document.getElementById('iv-time').value.trim(), venue: document.getElementById('iv-venue').value.trim(),
        subject: document.getElementById('iv-subject').value.trim(), body: document.getElementById('iv-body').value.trim(), sendEmail: document.getElementById('iv-email').checked,
      }) });
      document.getElementById('iv-form').hidden = true;
      document.getElementById('iv-result').innerHTML = `<p><strong>Interview scheduled.</strong> ${r.emailed ? 'The invitation was emailed.' : 'No email was sent.'}</p>
        ${r.whatsapp ? `<p><a class="row-btn" href="${escapeHtml(r.whatsapp)}" target="_blank" rel="noopener">Send on WhatsApp</a> ${r.phone ? `<a class="row-btn" href="tel:${escapeHtml(r.phone)}">Call ${escapeHtml(r.phone)}</a>` : ''}</p>` : '<p class="person-sub">No usable phone number on file.</p>'}
        <p class="person-sub">The candidate can also see the date under Track my application.</p>`;
      loadApplicationsSection();
    } catch (ex) { err.textContent = ex.message || 'Could not schedule.'; err.hidden = false; btn.disabled = false; btn.textContent = 'Schedule and notify the candidate'; }
  });
}

// Rule 6.1: approving places the student in a class, so the payment is recorded here:
// at least 50% of the fee, paid at the bank, with the bank slip / transfer reference as proof.
// Shrink a photo to a small JPEG (max 1600px); PDFs go as they are.
async function packReceipt(file) {
  const MAX = 1_400_000;
  const toB64 = (blob) => new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(',')[1]);
    r.onerror = () => reject(new Error('The file could not be read.'));
    r.readAsDataURL(blob);
  });
  if (file.type === 'application/pdf') {
    if (file.size > MAX) throw new Error('The PDF is larger than 1.4 MB. Please use a photo instead.');
    return { mimeType: 'application/pdf', data: await toB64(file) };
  }
  if (!/^image\//.test(file.type)) throw new Error('Please choose a photo (JPG or PNG) or a PDF.');
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bmp.width * scale); canvas.height = Math.round(bmp.height * scale);
  canvas.getContext('2d').drawImage(bmp, 0, 0, canvas.width, canvas.height);
  let q = 0.8; let blob;
  do { blob = await new Promise((res) => canvas.toBlob(res, 'image/jpeg', q)); q -= 0.15; } while (blob && blob.size > MAX && q > 0.3);
  if (!blob || blob.size > MAX) throw new Error('The photo is too large. Please use a smaller photo.');
  return { mimeType: 'image/jpeg', data: await toB64(blob) };
}

function openApproveDialog(btn) {
  const card = btn.closest('.app-card');
  const a = pendingApplicants.find((x) => x.id === card.dataset.id);
  if (!a) return;
  const fmt = (n) => Number(n).toLocaleString('en-GB', { maximumFractionDigits: 2 });
  const today = new Date().toISOString().slice(0, 10);
  const declared = a.paymentRef
    ? `<p class="ap-declared"><strong>The applicant says they paid:</strong> ${a.paymentAmount ? escapeHtml(fmt(a.paymentAmount)) + ' ' + escapeHtml(a.fee?.currency || 'GMD') : 'amount not given'}${a.paymentBank ? ' at ' + escapeHtml(a.paymentBank) : ''}, reference <strong>${escapeHtml(a.paymentRef)}</strong>. Check it on the bank record before approving. The name on the slip does not need to match the applicant. A parent, sponsor or relative may pay for them.</p>`
    : '<p class="ap-declared">The applicant has not entered payment details. Enter them from the bank slip they sent.</p>';
  openInfoModal(`Approve ${[a.firstName, a.middleName, a.lastName].filter(Boolean).join(' ')}`, a.fee ? `
    <p>A place in a class is confirmed only after at least <strong>${fmt(a.fee.minimum)} ${escapeHtml(a.fee.currency)}</strong> (${a.fee.percent}% of ${fmt(a.fee.amount)} ${escapeHtml(a.fee.currency)}) has been paid into an official GTMI bank account. GTMI takes no cash.</p>
    ${declared}
    ${a.progression ? `<div class="ap-declared ${a.progression.meetsPassMark ? 'prog-ok' : 'prog-warn'}"><strong>GTMI record found:</strong> ${escapeHtml(a.progression.student)} (${escapeHtml(a.progression.matricNumber)}${a.progression.class ? ', class ' + escapeHtml(a.progression.class) : ''}). Matched by ${escapeHtml(a.progression.matchedBy)}.<br>${a.progression.modulesPassed} of ${a.progression.modulesTotal} ${escapeHtml(a.progression.programmeCode)} modules passed (80 or above)${a.progression.aggregate != null ? ', average ' + a.progression.aggregate : ''}.<br><strong>${a.progression.meetsPassMark ? 'Meets the pass mark: can be approved for the next level.' : (a.progression.complete ? 'Does NOT meet the pass mark in every module.' : 'Results are not complete yet. Check the class has finished and all scores are entered.')}</strong></div>` : (a.entry && a.entry.requires ? `<div class="ap-declared prog-warn">No ${escapeHtml(a.entry.requires)} student at GTMI matches this applicant (checked by email, then name with phone or date of birth). Check the uploaded certificate or transcript, or search the Students list yourself.</div>` : '')}
    ${a.entry ? `<div class="ap-declared"><strong>Entry requirement:</strong> ${escapeHtml(a.entry.text)}<br>${['QUALIFICATION', 'TRANSCRIPT', 'CERTIFICATE'].filter((k) => (a.documents || []).includes(k)).map((k) => `<button type="button" class="row-btn" data-doc="${k}">View ${k.toLowerCase()}</button>`).join(' ') ? ['QUALIFICATION', 'TRANSCRIPT', 'CERTIFICATE'].filter((k) => (a.documents || []).includes(k)).map((k) => `<button type="button" class="row-btn" data-doc="${k}">View ${k.toLowerCase()}</button>`).join(' ') : '<span class="person-sub">No proof uploaded online. Check the original at the campus.</span>'}</div>` : ''}
    ${(a.documents || []).includes('ID') || (a.documents || []).includes('PHOTO') ? `<p class="ap-declared">${(a.documents || []).includes('ID') ? '<button type="button" class="row-btn" data-doc="ID">View ID</button> ' : ''}${(a.documents || []).includes('PHOTO') ? '<button type="button" class="row-btn" data-doc="PHOTO">View photo</button>' : ''}</p>` : ''}
    ${a.hasReceipt ? '<p class="ap-declared"><button type="button" class="row-btn" id="ap-view-receipt">View the bank receipt the applicant uploaded</button></p>' : '<p class="ap-declared">No bank receipt was uploaded. Check the reference against the bank record.</p>'}
    <form id="approve-form" class="approve-form">
      <label>Amount paid (${escapeHtml(a.fee.currency)}) *<input type="number" step="any" id="ap-amount" required placeholder="at least ${a.fee.minimum}" value="${a.paymentAmount ? Number(a.paymentAmount) : ''}"></label>
      <label>Bank slip / transfer reference <span id="ap-ref-note" class="person-sub">${a.hasReceipt ? 'optional: a bank receipt is already attached' : 'required unless you attach the receipt below'}</span><input id="ap-receipt" ${a.hasReceipt ? '' : 'required'} value="${escapeHtml(a.paymentRef || '')}"></label>
      ${a.hasReceipt ? `<details class="ap-replace"><summary>The student's receipt is already attached. Replace it (not needed)</summary><label>Choose a different photo or PDF <input type="file" id="ap-file" accept="image/jpeg,image/png,image/webp,application/pdf"></label></details>` : `<label>Attach the bank receipt (photo or PDF) <span class="person-sub">optional: use it for a slip the student sent by WhatsApp, email or on paper</span><input type="file" id="ap-file" accept="image/jpeg,image/png,image/webp,application/pdf"></label>`}
      <label>Bank<input id="ap-branch" value="${escapeHtml(a.paymentBank || '')}"></label>
      <label>Payment date<input type="date" id="ap-date" value="${a.paymentDate ? new Date(a.paymentDate).toISOString().slice(0, 10) : today}"></label>
      ${a.priorStudy === 'ELSEWHERE' ? `<div class="ap-declared prog-warn"><strong>Studied ${escapeHtml(a.entry?.requires || 'the previous programme')} elsewhere.</strong> An Admissions Interview with the Head of Academic Affairs is required before approval.</div>
        <label>Interview conducted by (Head of Academic Affairs) *<input id="ap-vet-by" required></label>
        <label>Interview date<input type="date" id="ap-vet-date" value="${today}"></label>
        <label>Outcome or note (optional)<input id="ap-vet-note" maxlength="500"></label>` : ''}
      ${a.priorStudy === 'GTMI' && a.entry && a.entry.requires && !(a.progression && a.progression.meetsPassMark) ? `<label>No passing GTMI ${escapeHtml(a.entry.requires)} record found. Reason for approving anyway *<input id="ap-override" required minlength="5" maxlength="300" placeholder="e.g. results are on paper, confirmed by the Head of Academic Affairs"></label>` : ''}
      ${a.entry ? '<label class="ap-check"><input type="checkbox" id="ap-entry" required> I have checked the entry requirement (GTMI record, uploaded proof or the original)</label>' : ''}
      ${a.uniform ? `<label class="ap-check"><input type="checkbox" id="ap-employed"> Official letter of employment handed in (formally employed: uniform exemption)${a.isEmployed ? ' <span class="person-sub">The applicant says they are employed.</span>' : ''}</label>` : ''}
      <p class="error-text" id="ap-err" hidden></p>
      <button class="btn-primary" type="submit">Payment verified: approve and confirm place</button>
    </form>` : `<p class="error-text">No fee has been set for ${escapeHtml(a.programme?.code || 'this programme')} yet. Set it on the Programmes screen first.</p>`);
  document.querySelectorAll('#info-modal [data-doc]').forEach((b) => b.addEventListener('click', async () => {
    try {
      const res = await fetch(`${Api.apiBase}/api/admissions/${encodeURIComponent(a.id)}/document/${b.dataset.doc}`, { headers: { Authorization: `Bearer ${Api.getAccessToken()}` } });
      if (!res.ok) throw new Error('The document could not be opened.');
      window.open(URL.createObjectURL(await res.blob()), '_blank', 'noopener');
    } catch (ex) { alert(ex.message); }
  }));
  const viewBtn = document.getElementById('ap-view-receipt');
  if (viewBtn) viewBtn.addEventListener('click', async () => {
    try {
      const res = await fetch(`${Api.apiBase}/api/admissions/${encodeURIComponent(a.id)}/receipt`, { headers: { Authorization: `Bearer ${Api.getAccessToken()}` } });
      if (!res.ok) throw new Error('The receipt could not be opened.');
      window.open(URL.createObjectURL(await res.blob()), '_blank', 'noopener');
    } catch (ex) { alert(ex.message); }
  });
  const form = document.getElementById('approve-form');
  if (!form) return;
  // A reference is only needed when there is no receipt (already on file, or chosen now).
  const refBox = document.getElementById('ap-receipt');
  const fileBox = document.getElementById('ap-file');
  const syncRef = () => {
    const haveReceipt = a.hasReceipt || Boolean(fileBox && fileBox.files[0]);
    refBox.required = !haveReceipt;
    document.getElementById('ap-ref-note').textContent = haveReceipt ? 'optional: a bank receipt is attached' : 'required unless you attach the receipt below';
  };
  if (fileBox) fileBox.addEventListener('change', syncRef);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const err = document.getElementById('ap-err');
    err.hidden = true;
    const branch = document.getElementById('ap-branch').value.trim();
    const body = {
      payment: {
        amount: Number(document.getElementById('ap-amount').value),
        receiptNo: document.getElementById('ap-receipt').value.trim(),
        ...(branch && { branch }),
        paidAt: new Date(document.getElementById('ap-date').value).toISOString(),
      },
      employmentLetterReceived: Boolean(document.getElementById('ap-employed')?.checked),
      entryChecked: Boolean(document.getElementById('ap-entry')?.checked),
      ...(document.getElementById('ap-override') && { entryOverride: document.getElementById('ap-override').value.trim() }),
      ...(document.getElementById('ap-vet-by') && { vetting: { by: document.getElementById('ap-vet-by').value.trim(), date: document.getElementById('ap-vet-date').value || undefined, note: document.getElementById('ap-vet-note').value.trim() || undefined } }),
    };
    try {
      const file = document.getElementById('ap-file')?.files[0];
      if (file) {
        const packed = await packReceipt(file);
        await Api.request(`/api/admissions/${encodeURIComponent(a.id)}/receipt`, { method: 'PUT', body: JSON.stringify(packed) });
      }
      await decideApplication(btn, 'approve', body, true);
      el('info-modal').hidden = true;
    } catch (ex) { err.textContent = ex.message || 'Could not approve.'; err.hidden = false; }
  });
}

async function decideApplication(btn, action, body, throwOnError = false) {
  const card = btn.closest('.app-card');
  const id = card.dataset.id;
  const resultEl = card.querySelector('.app-card-result');
  const buttons = card.querySelectorAll('button');

  buttons.forEach((b) => (b.disabled = true));
  btn.textContent = action === 'approve' ? 'Approving…' : 'Rejecting…';

  try {
    const result = await Api.request(`/api/admissions/${id}/${action}`, { method: 'POST', ...(body && { body: JSON.stringify(body) }) });
    card.classList.add(action === 'approve' ? 'app-card-approved' : 'app-card-rejected');
    resultEl.hidden = false;
    resultEl.textContent = action === 'approve'
      ? `Approved. Matric number: ${result.student?.matricNumber || '—'}. Default password: ${result.defaultPassword} — shown once; make sure it reaches the student.${result.cohort ? ` Placed in class ${groupName(result.cohort.code)} (${result.cohort.size} of ${result.cohort.minStudents} admitted).` : ''}`
      : 'Rejected.';
    card.querySelector('.app-card-actions').remove();
  } catch (err) {
    resultEl.hidden = false;
    resultEl.classList.add('error-text');
    resultEl.textContent = err.message || 'Could not complete this action.';
    buttons.forEach((b) => (b.disabled = false));
    btn.textContent = action === 'approve' ? 'Approve' : 'Reject';
    if (throwOnError) { resultEl.hidden = true; throw err; }
  }
}

// ---------- Scores: offering picker + editable grid + publish ----------
// Distinct from every other section: scores aren't a flat list you Add to,
// they're entered per course-offering, saved in bulk, then frozen with a
// separate Publish action. See src/routes/scores.js for the two endpoints
// this screen drives: POST /api/scores (bulk upsert) and
// POST /api/scores/offerings/:id/publish (freeze + lock).

let scoresOfferings = [];
let scoresCurrentOffering = null; // full detail incl. components
let scoresCurrentRows = [];       // rows from GET /api/scores?offeringId=

async function loadScoresSection() {
  el('record-count').textContent = '';
  const wrap = el('table-wrap');
  wrap.innerHTML = '<div class="state-msg">Loading offerings…</div>';

  try {
    const data = await Api.request('/api/offerings?pageSize=200');
    // Cisco Networking Academy marks and exams stay in Cisco's system.
    scoresOfferings = normalizeList(data).filter((o) => !CISCO_CODES.includes(o.programme?.code));
  } catch (err) {
    if (err.message === 'SESSION_EXPIRED') {
      el('app-shell').hidden = true;
      el('login-screen').hidden = false;
      return;
    }
    wrap.innerHTML = `<div class="state-msg error">Could not load offerings — ${escapeHtml(err.message)}.</div>`;
    return;
  }

  renderScoresShell();
}

function renderScoresShell() {
  const wrap = el('table-wrap');

  const options = scoresOfferings
    .map((o) => {
      const label = `${o.programme?.code || ''} — ${o.courseCode} ${o.moduleName} (${groupName(o.cohort)}${o.cohortClosed ? ' · completed' : ''})`;
      return `<option value="${o.id}">${escapeHtml(label)}</option>`;
    })
    .join('');

  const isAdmin = currentUserRole === 'ADMIN';
  wrap.innerHTML = `
    ${isAdmin ? `<div class="att-tabs" role="tablist">
      <button type="button" class="att-tab active" data-stab="entry" role="tab">Enter scores</button>
      <button type="button" class="att-tab" data-stab="results" role="tab">Results by student</button>
    </div>` : ''}
    <div id="scores-entry-pane">
    <div class="scores-toolbar">
      <label class="scores-picker-label" for="scores-offering-select">Module offering</label>
      <select id="scores-offering-select">
        <option value="">Select an offering…</option>
        ${options}
      </select>
      <div class="scores-toolbar-actions">
        <button id="scores-save-btn" class="btn-secondary" disabled>Save Scores</button>
        <button id="scores-publish-btn" class="add-btn" disabled ${currentUserRole === 'ADMIN' ? '' : 'hidden'}>Publish Results</button>
        <button id="scores-unpublish-btn" class="btn-secondary" hidden>Unpublish…</button>
      </div>
    </div>
    <div id="scores-grid-wrap"><div class="state-msg">Choose a module offering above to enter or view scores.</div></div>
    <p id="scores-msg" class="scores-msg" hidden></p>
    </div>
    <div id="scores-results-pane" hidden></div>
  `;

  wrap.querySelectorAll('[data-stab]').forEach((b) => b.addEventListener('click', () => {
    const tab = b.dataset.stab;
    wrap.querySelectorAll('[data-stab]').forEach((x) => x.classList.toggle('active', x === b));
    el('scores-entry-pane').hidden = tab !== 'entry';
    el('scores-results-pane').hidden = tab !== 'results';
    if (tab === 'results') loadResultsByStudent();
  }));

  el('scores-offering-select').addEventListener('change', (e) => {
    const id = e.target.value;
    if (id) loadOfferingScores(id);
    else {
      el('scores-grid-wrap').innerHTML = '<div class="state-msg">Choose a module offering above to enter or view scores.</div>';
      el('scores-save-btn').disabled = true;
      el('scores-publish-btn').disabled = true;
    }
  });

  el('scores-save-btn').addEventListener('click', saveScores);
  el('scores-publish-btn').addEventListener('click', publishScores);
  el('scores-unpublish-btn').addEventListener('click', unpublishScores);
}

async function loadOfferingScores(offeringId) {
  const gridWrap = el('scores-grid-wrap');
  gridWrap.innerHTML = '<div class="state-msg">Loading roster…</div>';
  el('scores-save-btn').disabled = true;
  el('scores-publish-btn').disabled = true;
  showScoresMsg('');

  try {
    const [offering, scoresData] = await Promise.all([
      Api.request(`/api/offerings/${offeringId}`),
      Api.request(`/api/scores?offeringId=${offeringId}&pageSize=200`),
    ]);
    scoresCurrentOffering = offering;
    scoresCurrentRows = normalizeList(scoresData);
    renderScoresGrid();
  } catch (err) {
    if (err.message === 'SESSION_EXPIRED') {
      el('app-shell').hidden = true;
      el('login-screen').hidden = false;
      return;
    }
    gridWrap.innerHTML = `<div class="state-msg error">Could not load that offering — ${escapeHtml(err.message)}.</div>`;
  }
}

// Letter chip + award word (Distinction / Credit / Pass / Fail) for a mark.
function gradeCells(letter, award) {
  if (!letter) return '<span class="att-none">—</span>';
  const cls = String(award || '').toLowerCase();
  return `<span class="grade-chip">${escapeHtml(letter)}</span>${award ? ` <span class="status-badge status-${cls}">${escapeHtml(award[0] + award.slice(1).toLowerCase())}</span>` : ''}`;
}

// Same rule as the server's assignGrade: the highest band whose lower bound
// the total reaches (bands are matched on minScore only, so no gaps).
function bandForTotal(total) {
  const bands = scoresCurrentOffering?.gradingScheme?.bands || [];
  return [...bands].sort((x, y) => Number(y.minScore) - Number(x.minScore))
    .find((b) => total >= Number(b.minScore)) || null;
}

function renderScoresGrid() {
  const gridWrap = el('scores-grid-wrap');
  const offering = scoresCurrentOffering;
  const assessmentComp = offering.components.find((c) => !c.isExam);
  const examComp = offering.components.find((c) => c.isExam);
  const locked = offering.cohort?.status === 'COMPLETED';

  if (!scoresCurrentRows.length) {
    gridWrap.innerHTML = '<div class="state-msg">No students are registered for this offering yet.</div>';
    return;
  }

  const anyPublished = scoresCurrentRows.some((r) => r.published);
  const allPublished = scoresCurrentRows.every((r) => r.published);

  const total = scoresCurrentRows.length;
  const entered = scoresCurrentRows.filter((r) => r.assessment !== null || r.exam !== null).length;
  const complete = scoresCurrentRows.filter((r) => r.assessment !== null && r.exam !== null).length;
  const publishedN = scoresCurrentRows.filter((r) => r.published).length;

  const rowsHtml = scoresCurrentRows
    .map((r) => {
      const disabled = r.published || locked ? 'disabled' : '';
      return `
        <tr data-registration-id="${r.registrationId}" data-name="${escapeHtml(r.student)}">
          <td>${personCell(r.student, r.matricNumber)}</td>
          <td>
            <input type="number" class="score-input" data-kind="assessment" aria-label="Assessment mark for ${escapeHtml(r.student)}"
              min="0" max="${assessmentComp ? assessmentComp.maxScore : 60}" step="0.5"
              value="${r.assessment ?? ''}" ${disabled} />
          </td>
          <td>
            <input type="number" class="score-input" data-kind="exam" aria-label="Exam mark for ${escapeHtml(r.student)}"
              min="0" max="${examComp ? examComp.maxScore : 40}" step="0.5"
              value="${r.exam ?? ''}" ${disabled} />
          </td>
          <td class="score-total">${r.total ?? '—'}</td>
          <td class="score-grade">${gradeCells(r.grade, r.award)}</td>
          <td>${r.published
            ? '<span class="status-badge status-active">Published</span>'
            : '<span class="status-badge status-draft">Draft</span>'}</td>
        </tr>`;
    })
    .join('');

  gridWrap.innerHTML = `
    <div class="att-kpis scores-kpis">
      <div class="att-kpi"><div class="att-kpi-n">${total}</div><div class="att-kpi-l">Students registered</div></div>
      <div class="att-kpi"><div class="att-kpi-n">${complete}<span class="kpi-of"> / ${total}</span></div><div class="att-kpi-l">Both marks entered</div></div>
      <div class="att-kpi"><div class="att-kpi-n">${entered - complete}</div><div class="att-kpi-l">Partly entered</div></div>
      <div class="att-kpi"><div class="att-kpi-n">${publishedN}<span class="kpi-of"> / ${total}</span></div><div class="att-kpi-l">Published (locked)</div></div>
    </div>
    <div class="table-wrap">
      <table class="table-rich score-table">
        <thead>
          <tr>
            <th>Student</th>
            <th>Assessment <span class="th-max">/ ${assessmentComp ? assessmentComp.maxScore : 60}</span></th>
            <th>Exam <span class="th-max">/ ${examComp ? examComp.maxScore : 40}</span></th>
            <th>Total</th><th>Grade</th><th>Status</th>
          </tr>
        </thead>
        <tbody>${rowsHtml}</tbody>
      </table>
    </div>
    <p class="att-note">Marks above the column maximum turn red and block saving. Total and grade update as you type; the official result is only fixed when an admin publishes.</p>
    ${locked ? '<p class="provisional-note">This class has been completed — scores here are read-only.</p>' : ''}
    ${anyPublished && !locked ? '<p class="provisional-note">Rows marked "published" are frozen. An admin can use Unpublish to correct a mistake; the reason is recorded in the audit log.</p>' : ''}
  `;

  el('scores-save-btn').disabled = locked || allPublished;
  el('scores-publish-btn').disabled = locked || allPublished;
  // Admin-only correction path: undo a publish (with a written reason) while
  // the class is still running. The server enforces both rules too.
  el('scores-unpublish-btn').hidden = !(currentUserRole === 'ADMIN' && anyPublished && !locked);

  // Live total preview, and immediate visual flagging of an out-of-range
  // score — e.g. typing 75 into a component whose maximum is 60. The
  // server rejects this too (scores.js checks rawScore against the
  // component's real maxScore before writing), but catching it the moment
  // it's typed, not after a failed Save, is what actually prevents the
  // mistake rather than just refusing it after the fact.
  function flagIfOutOfRange(input) {
    const max = Number(input.max);
    const val = input.value;
    const outOfRange = val !== '' && (Number(val) > max || Number(val) < 0);
    input.classList.toggle('score-input-invalid', outOfRange);
    return outOfRange;
  }

  gridWrap.querySelectorAll('.score-input').forEach((input) => {
    input.addEventListener('input', (e) => {
      flagIfOutOfRange(e.target);
      const row = e.target.closest('tr');
      const a = row.querySelector('[data-kind="assessment"]');
      const x = row.querySelector('[data-kind="exam"]');
      const totalCell = row.querySelector('.score-total');
      const bothValid = a.value !== '' && x.value !== '' && !flagIfOutOfRange(a) && !flagIfOutOfRange(x);
      totalCell.textContent = bothValid ? (Number(a.value) + Number(x.value)).toFixed(1) : '—';
      // Live grade preview from the offering's own grading bands.
      const g = bothValid ? bandForTotal(Number(a.value) + Number(x.value)) : null;
      row.querySelector('.score-grade').innerHTML = gradeCells(g?.letter, g?.award);
    });
  });
}

async function saveScores() {
  const offering = scoresCurrentOffering;
  const assessmentComp = offering.components.find((c) => !c.isExam);
  const examComp = offering.components.find((c) => c.isExam);
  const saveBtn = el('scores-save-btn');

  // Block the save entirely if any cell is out of range, naming which
  // students so it's not a vague "something is wrong" message. The server
  // would reject these too, but failing fast here means a lecturer never
  // sends a request that was always going to be rejected.
  const invalidRows = [];
  document.querySelectorAll('#scores-grid-wrap tbody tr').forEach((row) => {
    const a = row.querySelector('[data-kind="assessment"]');
    const x = row.querySelector('[data-kind="exam"]');
    if (a.classList.contains('score-input-invalid') || x.classList.contains('score-input-invalid')) {
      invalidRows.push(row.dataset.name);
    }
  });
  if (invalidRows.length) {
    showScoresMsg(`Fix the out-of-range score${invalidRows.length > 1 ? 's' : ''} for: ${invalidRows.join(', ')} — a mark cannot exceed its column's maximum.`, true);
    return;
  }

  const scores = [];
  document.querySelectorAll('#scores-grid-wrap tbody tr').forEach((row) => {
    const registrationId = row.dataset.registrationId;
    const aVal = row.querySelector('[data-kind="assessment"]').value;
    const xVal = row.querySelector('[data-kind="exam"]').value;
    if (aVal !== '' && assessmentComp) {
      scores.push({ registrationId, componentId: assessmentComp.id, rawScore: Number(aVal) });
    }
    if (xVal !== '' && examComp) {
      scores.push({ registrationId, componentId: examComp.id, rawScore: Number(xVal) });
    }
  });

  if (!scores.length) {
    showScoresMsg('Enter at least one score before saving.', true);
    return;
  }

  saveBtn.disabled = true;
  saveBtn.textContent = 'Saving…';
  showScoresMsg('');

  try {
    const result = await Api.request('/api/scores', { method: 'POST', body: JSON.stringify({ scores }) });
    showScoresMsg(`Saved ${result.written} score${result.written === 1 ? '' : 's'}.`, false);
    await loadOfferingScores(offering.id);
  } catch (err) {
    showScoresMsg(err.message || 'Could not save scores.', true);
  } finally {
    saveBtn.disabled = false;
    saveBtn.textContent = 'Save Scores';
  }
}

async function publishScores() {
  const offering = scoresCurrentOffering;
  const ok = confirm(
    `Publish results for ${offering.course.code} — ${offering.course.title}?\n\n` +
    `This freezes every student's total and grade. It cannot be undone from this screen.`
  );
  if (!ok) return;

  const publishBtn = el('scores-publish-btn');
  publishBtn.disabled = true;
  publishBtn.textContent = 'Publishing…';
  showScoresMsg('');

  try {
    const result = await Api.request(`/api/scores/offerings/${offering.id}/publish`, { method: 'POST' });
    showScoresMsg(`Published ${result.published} result${result.published === 1 ? '' : 's'}.`, false);
    await loadOfferingScores(offering.id);
  } catch (err) {
    showScoresMsg(err.message || 'Could not publish results.', true);
  } finally {
    publishBtn.textContent = 'Publish Results';
  }
}

async function unpublishScores() {
  const offering = scoresCurrentOffering;
  const reason = prompt(
    `Unpublish results for ${offering.course.code} — ${offering.course.title}?\n\n` +
    `Published totals are removed so marks can be corrected, then published again. ` +
    `Type the reason (it is saved in the audit log):`
  );
  if (reason === null) return;
  if (reason.trim().length < 5) { showScoresMsg('Give a reason of at least 5 characters.', true); return; }
  try {
    const r = await Api.request(`/api/scores/offerings/${offering.id}/unpublish`, { method: 'POST', body: JSON.stringify({ reason: reason.trim() }) });
    showScoresMsg(`Unpublished ${r.unpublished} result${r.unpublished === 1 ? '' : 's'}. You can now correct marks and publish again.`, false);
    await loadOfferingScores(offering.id);
  } catch (err) {
    showScoresMsg(err.message || 'Could not unpublish.', true);
  }
}

function showScoresMsg(text, isError) {
  const msgEl = el('scores-msg');
  if (!text) {
    msgEl.hidden = true;
    return;
  }
  msgEl.hidden = false;
  msgEl.textContent = text;
  msgEl.className = isError ? 'scores-msg error' : 'scores-msg success';
}

// ---------- Boot ----------
// ---------- Results by student (admin) ----------
// One row per student; their programme's modules (CTE 7, CIT 6, DIT 5)
// open underneath. The registrar's view of "how is this student doing
// overall", as opposed to the per-course grid used to enter marks.
// The average is GTMI's plain mean of module totals — there is no GPA.
let resRows = [];
let resProgramme = 'ALL';

async function loadResultsByStudent() {
  const pane = el('scores-results-pane');
  pane.innerHTML = '<div class="state-msg">Loading results…</div>';
  el('record-count').textContent = '';
  try {
    resRows = normalizeList(await Api.request('/api/scores/by-student'));
  } catch (err) {
    pane.innerHTML = `<div class="state-msg error">Could not load results — ${escapeHtml(err.message)}.</div>`;
    return;
  }
  resProgramme = 'ALL';
  renderResultsShell();
}

function renderResultsShell() {
  const pane = el('scores-results-pane');
  const codes = [...new Set(resRows.map((r) => r.programme.code))];
  const ordered = [...PROGRAMME_ORDER.filter((c) => codes.includes(c)), ...codes.filter((c) => !PROGRAMME_ORDER.includes(c)).sort()];
  const chip = (key, label, n) => `<button type="button" class="chip ${resProgramme === key ? 'active' : ''}" data-res-prog="${key}">${label} <span class="chip-count">${n}</span></button>`;

  pane.innerHTML = `
    <div class="chip-bar res-chips">${chip('ALL', 'All', resRows.length)}${ordered.map((c) => chip(c, c, resRows.filter((r) => r.programme.code === c).length)).join('')}</div>
    <div class="scores-toolbar">
      <input id="res-search" type="search" class="res-search" placeholder="Search student or matric no." aria-label="Search students" />
      <button type="button" id="res-expand-all" class="row-btn">Expand all</button>
    </div>
    <div id="res-body"></div>`;

  pane.querySelectorAll('[data-res-prog]').forEach((b) => b.addEventListener('click', () => {
    resProgramme = b.dataset.resProg;
    pane.querySelectorAll('[data-res-prog]').forEach((x) => x.classList.toggle('active', x === b));
    renderResultsTable();
  }));
  el('res-search').addEventListener('input', renderResultsTable);
  renderResultsTable();
}

function awardBadge(award, final) {
  if (!award) return '<span class="att-none">—</span>';
  const label = award[0] + award.slice(1).toLowerCase();
  return `<span class="status-badge status-${award.toLowerCase()}">${escapeHtml(label)}</span>${final ? '' : ' <span class="provisional-tag">provisional</span>'}`;
}

function resultModuleStatus(m) {
  if (!m.registered) return '<span class="status-badge status-draft">Not registered</span>';
  if (m.published) return '<span class="status-badge status-active">Published</span>';
  if (m.totalMark === null) return '<span class="status-badge status-draft">Not entered</span>';
  return '<span class="status-badge status-draft">Draft</span>';
}

function renderResultsTable() {
  const body = el('res-body');
  const q = el('res-search').value.trim().toLowerCase();
  const rows = resRows.filter((r) =>
    (resProgramme === 'ALL' || r.programme.code === resProgramme) &&
    (!q || `${r.student} ${r.matricNumber}`.toLowerCase().includes(q)));
  el('record-count').textContent = `${rows.length} of ${resRows.length} student${resRows.length === 1 ? '' : 's'}`;

  const scoped = resRows.filter((r) => resProgramme === 'ALL' || r.programme.code === resProgramme);
  const measured = scoped.filter((r) => r.aggregate !== null);
  const avg = measured.length ? Math.round((measured.reduce((n, r) => n + r.aggregate, 0) / measured.length) * 10) / 10 : null;
  const count = (a) => scoped.filter((r) => r.overallAward === a).length;
  const kpis = `
    <div class="att-kpis">
      <div class="att-kpi"><div class="att-kpi-n">${scoped.length}</div><div class="att-kpi-l">Students</div></div>
      <div class="att-kpi"><div class="att-kpi-n">${avg === null ? '—' : avg}</div><div class="att-kpi-l">Average of averages</div></div>
      <div class="att-kpi"><div class="att-kpi-n">${scoped.filter((r) => r.final).length}<span class="kpi-of"> / ${scoped.length}</span></div><div class="att-kpi-l">Fully published</div></div>
      <div class="att-kpi"><div class="att-kpi-n">${count('DISTINCTION')} · ${count('CREDIT')} · ${count('PASS')} · ${count('FAIL')}</div><div class="att-kpi-l">Distinction · Credit · Pass · Fail</div></div>
    </div>
    <p class="att-note">Average = plain mean of module totals (GTMI rule — no GPA). The overall award is marked <em>provisional</em> until every module of the programme is published. Modules are listed M1 to the last module of the programme, including any the student has not been registered for yet.</p>`;

  if (!rows.length) {
    body.innerHTML = kpis + '<div class="state-msg"><strong>No students match.</strong><br>Try clearing the search or the programme filter.</div>';
    return;
  }

  body.innerHTML = kpis + `
    <div class="table-wrap"><table class="table-rich att-grouped res-table">
      <thead><tr>
        <th class="att-col-toggle"><span class="sr-only">Expand</span></th>
        <th>Student</th><th>Programme</th><th>Modules graded</th><th>Average</th><th>Overall award</th><th>Status</th>
      </tr></thead>
      <tbody>${rows.map((r, i) => `
        <tr class="att-student-row res-row" data-i="${i}">
          <td class="att-col-toggle"><button type="button" class="att-toggle" aria-expanded="false" aria-controls="res-detail-${i}" aria-label="Show modules for ${escapeHtml(r.student)}">▸</button></td>
          <td>${personCell(r.student, r.matricNumber)}</td>
          <td>${programmeChip(r.programme)}</td>
          <td><span class="count-pill ${r.modulesGraded === r.modulesTotal ? '' : 'count-zero'}">${r.modulesGraded} / ${r.modulesTotal}</span></td>
          <td class="score-total">${r.aggregate === null ? '<span class="att-none">—</span>' : r.aggregate.toFixed(1)}</td>
          <td>${awardBadge(r.overallAward, r.final)}</td>
          <td>${r.final ? '<span class="status-badge status-active">Final</span>' : `<span class="status-badge status-draft">${r.modulesPublished} / ${r.modulesTotal} published</span>`}</td>
        </tr>
        <tr class="att-detail-row" id="res-detail-${i}" hidden>
          <td></td><td colspan="6"><div class="att-detail"><table class="att-detail-table">
            <thead><tr><th>Module</th><th>Assessment <span class="th-max">/ 60</span></th><th>Exam <span class="th-max">/ 40</span></th><th>Total</th><th>Grade</th><th>Status</th></tr></thead>
            <tbody>${r.modules.map((m) => `<tr${m.registered ? '' : ' class="res-unreg"'}>
              <td>${moduleCell(m.courseCode, m.moduleName)}</td>
              <td>${m.assessmentMark ?? '—'}</td><td>${m.examMark ?? '—'}</td>
              <td class="score-total">${m.totalMark ?? '—'}</td>
              <td>${gradeCells(m.letterGrade, m.status)}</td>
              <td>${resultModuleStatus(m)}${m.remedial ? ` <span class="remedial-tag remedial-${m.remedial.kind.toLowerCase()}">${escapeHtml(m.remedial.label)} · D ${Number(m.remedial.fee).toLocaleString('en-GB')}</span>` : ''}</td>
            </tr>`).join('')}</tbody>
          </table></div></td>
        </tr>`).join('')}
      </tbody>
    </table></div>`;
}


// ---------- Attendance: percentage summary + take register ----------
// Backed by src/routes/attendance.js (GET /summary, POST /register). The
// percentage rules live server-side in src/lib/attendance.js; this screen
// only displays them, so the UI can never disagree with the stored data.
const STANDING_LABEL = {
  NO_DATA: 'No register yet',
  SATISFACTORY: 'Satisfactory',
  AT_RISK: 'At risk',
  BELOW_MINIMUM: 'Below minimum',
};
let attOfferings = [];
let attRows = [];
let attMeta = null;
let attTab = 'summary';
let attRoster = [];

// The bar is decoration; the number and the text label carry the meaning,
// so the status never depends on colour alone.
function attendanceBar(pct, standing) {
  if (pct === null || pct === undefined) return '<span class="att-none">—</span>';
  return `<div class="att-cell"><div class="att-track"><div class="att-fill att-${String(standing).toLowerCase()}" style="width:${Math.min(100, pct)}%"></div></div><span class="att-pct">${pct}%</span></div>`;
}

function standingBadge(standing) {
  return `<span class="att-badge att-badge-${String(standing).toLowerCase()}">${escapeHtml(STANDING_LABEL[standing] || standing)}</span>`;
}

function offeringLabel(o) {
  return `${o.programme?.code || ''} — ${o.courseCode} ${o.moduleName} (${groupName(o.cohort)})`;
}

async function loadAttendanceSection() {
  el('record-count').textContent = '';
  const wrap = el('table-wrap');
  wrap.innerHTML = '<div class="state-msg">Loading…</div>';
  try {
    attOfferings = normalizeList(await Api.request('/api/offerings?pageSize=200'));
  } catch (err) {
    if (err.message === 'SESSION_EXPIRED') {
      el('app-shell').hidden = true;
      el('login-screen').hidden = false;
      return;
    }
    wrap.innerHTML = `<div class="state-msg error">Could not load modules — ${escapeHtml(err.message)}.</div>`;
    return;
  }
  attTab = 'summary';
  renderAttendanceShell();
  loadAttendanceSummary();
}

function renderAttendanceShell() {
  const options = attOfferings
    .map((o) => `<option value="${escapeHtml(o.id)}">${escapeHtml(offeringLabel(o))}</option>`)
    .join('');
  const programmes = [...new Set(attOfferings.map((o) => o.programme?.code).filter(Boolean))].sort();

  el('table-wrap').innerHTML = `
    <div class="att-tabs" role="tablist">
      <button type="button" class="att-tab ${attTab === 'summary' ? 'active' : ''}" data-tab="summary" role="tab">Attendance summary</button>
      <button type="button" class="att-tab ${attTab === 'register' ? 'active' : ''}" data-tab="register" role="tab">Take register</button>
    </div>
    <div class="scores-toolbar att-toolbar">
      <label class="scores-picker-label" for="att-offering">Module</label>
      <select id="att-offering"><option value="">All modules</option>${options}</select>
      <span id="att-summary-filters" class="att-filters">
        <input id="att-search" type="search" placeholder="Search student or matric no." aria-label="Search students" />
        <select id="att-programme" aria-label="Programme"><option value="">All programmes</option>${programmes.map((c) => `<option>${escapeHtml(c)}</option>`).join('')}</select>
        <select id="att-standing" aria-label="Standing">
          <option value="">All standings</option>
          <option value="ATTENTION">Needs attention</option>
          <option value="BELOW_MINIMUM">Below minimum only</option>
        </select>
      </span>
    </div>
    <div id="att-body"></div>`;

  el('table-wrap').querySelectorAll('.att-tab').forEach((b) =>
    b.addEventListener('click', () => switchAttendanceTab(b.dataset.tab)));
  el('att-offering').addEventListener('change', () =>
    (attTab === 'summary' ? loadAttendanceSummary() : loadAttendanceRoster()));
  el('att-search').addEventListener('input', renderAttendanceSummary);
  el('att-programme').addEventListener('change', renderAttendanceSummary);
  el('att-standing').addEventListener('change', renderAttendanceSummary);
  syncAttendanceToolbar();
}

function syncAttendanceToolbar() {
  el('att-summary-filters').hidden = attTab !== 'summary';
  // "All modules" only makes sense for the summary; a register is for one course.
  el('att-offering').querySelector('option[value=""]').textContent =
    attTab === 'summary' ? 'All modules' : 'Select a module…';
}

function switchAttendanceTab(tab) {
  attTab = tab;
  el('table-wrap').querySelectorAll('.att-tab').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
  syncAttendanceToolbar();
  if (tab === 'summary') loadAttendanceSummary();
  else loadAttendanceRoster();
}

async function loadAttendanceSummary() {
  const body = el('att-body');
  body.innerHTML = '<div class="state-msg">Loading attendance…</div>';
  const offeringId = el('att-offering').value;
  try {
    const data = await Api.request(`/api/attendance/summary${offeringId ? `?offeringId=${offeringId}` : ''}`);
    attRows = normalizeList(data);
    attMeta = data.summary || null;
    renderAttendanceSummary();
  } catch (err) {
    body.innerHTML = `<div class="state-msg error">Could not load attendance — ${escapeHtml(err.message)}.</div>`;
  }
}

// ----- Summary: one row per STUDENT, modules inside -----
// The registrar's question is "how is this student doing?", not "how is
// this student doing in module 4 of 7?" — so the default view is one row per
// student with an overall figure and a standing, and the per-module detail
// opens underneath on click. The minimum (85%) applies per module, so a
// student's standing is their WORST module: a high average must not hide a
// module they are failing on attendance.
const STANDING_RANK = { BELOW_MINIMUM: 3, AT_RISK: 2, SATISFACTORY: 1, NO_DATA: 0 };

function groupAttendanceByStudent(rows) {
  const map = new Map();
  rows.forEach((r) => {
    const key = r.studentId || r.matricNumber;
    if (!map.has(key)) {
      map.set(key, { key, student: r.student, matricNumber: r.matricNumber, programme: r.programme, modules: [] });
    }
    map.get(key).modules.push(r);
  });
  return [...map.values()].map((g) => {
    // CIT-M2 before CIT-M10: numeric-aware sort, so modules read M1…M6 in order.
    g.modules.sort((x, y) => x.courseCode.localeCompare(y.courseCode, undefined, { numeric: true }));
    const attended = g.modules.reduce((n, m) => n + m.present + m.late, 0);
    const counted = g.modules.reduce((n, m) => n + m.present + m.late + m.absent, 0);
    g.attendance = counted ? Math.round((attended / counted) * 1000) / 10 : null; // pooled across modules
    g.standing = g.modules.reduce((worst, m) => (STANDING_RANK[m.standing] > STANDING_RANK[worst] ? m.standing : worst), 'NO_DATA');
    g.belowCount = g.modules.filter((m) => m.standing === 'BELOW_MINIMUM').length;
    g.riskCount = g.modules.filter((m) => m.standing === 'AT_RISK').length;
    return g;
  });
}

function moduleDetailTable(modules) {
  return `<table class="att-detail-table">
    <thead><tr>
      <th>Module</th><th title="Registers taken (excused classes included)">Classes</th>
      <th title="Present">P</th><th title="Late (counts as attended)">L</th><th title="Absent">A</th><th title="Excused — not counted in the percentage">E</th>
      <th>Attendance</th><th>Standing</th>
    </tr></thead>
    <tbody>${modules.map((m) => `<tr>
      <td>${moduleCell(m.courseCode, m.moduleName)}</td>
      <td>${m.sessionsMarked}</td><td>${m.present}</td><td>${m.late}</td><td>${m.absent}</td><td>${m.excused}</td>
      <td>${attendanceBar(m.attendance, m.standing)}</td><td>${standingBadge(m.standing)}</td>
    </tr>`).join('')}</tbody>
  </table>`;
}

function renderAttendanceSummary() {
  if (attTab !== 'summary') return;
  const body = el('att-body');
  const prog = el('att-programme').value;
  const standing = el('att-standing').value;
  const q = el('att-search').value.trim().toLowerCase();
  const oneCourse = Boolean(el('att-offering').value);

  const all = groupAttendanceByStudent(attRows);
  const groups = all.filter((g) =>
    (!prog || g.programme?.code === prog) &&
    (!q || `${g.student} ${g.matricNumber}`.toLowerCase().includes(q)) &&
    (!standing || (standing === 'ATTENTION' ? ['AT_RISK', 'BELOW_MINIMUM'].includes(g.standing) : g.standing === standing)));
  el('record-count').textContent = `${groups.length} of ${all.length} student${all.length === 1 ? '' : 's'}`;

  const m = attMeta || { minimumPercent: 85, atRiskMargin: 5 };
  const measured = all.filter((g) => g.attendance !== null);
  const avg = measured.length ? Math.round((measured.reduce((n, g) => n + g.attendance, 0) / measured.length) * 10) / 10 : null;
  const kpis = `
    <div class="att-kpis">
      <div class="att-kpi"><div class="att-kpi-n">${all.length}</div><div class="att-kpi-l">Students</div></div>
      <div class="att-kpi"><div class="att-kpi-n">${avg === null ? '—' : avg + '%'}</div><div class="att-kpi-l">Average attendance</div></div>
      <div class="att-kpi"><div class="att-kpi-n att-n-below">${all.filter((g) => g.standing === 'BELOW_MINIMUM').length}</div><div class="att-kpi-l">Below ${m.minimumPercent}% in a module</div></div>
      <div class="att-kpi"><div class="att-kpi-n att-n-risk">${all.filter((g) => g.standing === 'AT_RISK').length}</div><div class="att-kpi-l">At risk (within ${m.atRiskMargin} points)</div></div>
    </div>
    <p class="att-note">Minimum required attendance: <strong>${m.minimumPercent}%</strong> per module. A student's standing is their lowest module. P = present, L = late (counts as attended), A = absent, E = excused. Excused classes (e.g. illness) are left out of the calculation, so they never lower a percentage. “—” means nothing countable yet, not 0%.</p>`;

  if (!groups.length) {
    body.innerHTML = kpis + `<div class="state-msg"><strong>No students match.</strong><br>${all.length ? 'Try clearing the search or filters.' : 'Use “Take register” to record a class.'}</div>`;
    return;
  }

  // One course chosen: each student has exactly one module, so a plain
  // table is clearer than an expandable one.
  if (oneCourse) {
    body.innerHTML = kpis + `
      <div class="table-wrap"><table class="table-rich">
        <thead><tr><th>Student</th><th title="Registers taken (excused classes included)">Classes</th>
          <th title="Present">P</th><th title="Late (counts as attended)">L</th><th title="Absent">A</th><th title="Excused — not counted in the percentage">E</th>
          <th>Attendance</th><th>Standing</th></tr></thead>
        <tbody>${groups.map((g) => { const r = g.modules[0]; return `<tr>
          <td>${personCell(g.student, g.matricNumber)}</td>
          <td>${r.sessionsMarked}</td><td>${r.present}</td><td>${r.late}</td><td>${r.absent}</td><td>${r.excused}</td>
          <td>${attendanceBar(r.attendance, r.standing)}</td><td>${standingBadge(r.standing)}</td></tr>`; }).join('')}</tbody>
      </table></div>`;
    return;
  }

  body.innerHTML = kpis + `
    <div class="att-expand-bar"><button type="button" id="att-expand-all" class="row-btn">Expand all</button></div>
    <div class="table-wrap"><table class="table-rich att-grouped">
      <thead><tr>
        <th class="att-col-toggle"><span class="sr-only">Expand</span></th>
        <th>Student</th><th>Programme</th><th>Modules</th><th>Overall attendance</th><th>Needs attention</th><th>Standing</th>
      </tr></thead>
      <tbody>${groups.map((g, i) => {
        const flagged = g.belowCount + g.riskCount;
        return `
        <tr class="att-student-row" data-i="${i}">
          <td class="att-col-toggle"><button type="button" class="att-toggle" aria-expanded="false" aria-controls="att-detail-${i}" aria-label="Show modules for ${escapeHtml(g.student)}">▸</button></td>
          <td>${personCell(g.student, g.matricNumber)}</td>
          <td>${programmeChip(g.programme)}</td>
          <td><span class="count-pill">${g.modules.length}</span></td>
          <td>${attendanceBar(g.attendance, g.standing)}</td>
          <td>${flagged ? `<span class="att-flag ${g.belowCount ? 'att-flag-below' : 'att-flag-risk'}">${g.belowCount ? `${g.belowCount} below minimum` : `${g.riskCount} at risk`}${g.belowCount && g.riskCount ? ` · ${g.riskCount} at risk` : ''}</span>` : '<span class="att-none">—</span>'}</td>
          <td>${standingBadge(g.standing)}</td>
        </tr>
        <tr class="att-detail-row" id="att-detail-${i}" hidden>
          <td></td><td colspan="6"><div class="att-detail">${moduleDetailTable(g.modules)}</div></td>
        </tr>`;
      }).join('')}</tbody>
    </table></div>`;
}

// Delegated: expand / collapse a student's modules (row click or the arrow).
document.addEventListener('click', (e) => {
  const all = e.target.closest('#att-expand-all, #res-expand-all');
  if (all) {
    const open = all.dataset.open !== '1';
    document.querySelectorAll('.att-student-row').forEach((tr) => setAttendanceRowOpen(tr, open));
    all.dataset.open = open ? '1' : '0';
    all.textContent = open ? 'Collapse all' : 'Expand all';
    return;
  }
  const tr = e.target.closest('.att-student-row');
  if (tr) setAttendanceRowOpen(tr, tr.nextElementSibling.hidden);
});

function setAttendanceRowOpen(tr, open) {
  tr.nextElementSibling.hidden = !open;
  tr.classList.toggle('open', open);
  const btn = tr.querySelector('.att-toggle');
  btn.setAttribute('aria-expanded', String(open));
  btn.textContent = open ? '▾' : '▸';
}

// ----- Take register -----
async function loadAttendanceRoster() {
  const body = el('att-body');
  el('record-count').textContent = '';
  const offeringId = el('att-offering').value;
  if (!offeringId) {
    body.innerHTML = '<div class="state-msg">Choose a module above to take its register.</div>';
    return;
  }
  body.innerHTML = '<div class="state-msg">Loading class list…</div>';
  try {
    attRoster = await Api.request(`/api/offerings/${offeringId}/registrations`);
  } catch (err) {
    body.innerHTML = `<div class="state-msg error">Could not load the class list — ${escapeHtml(err.message)}.</div>`;
    return;
  }
  if (!attRoster.length) {
    body.innerHTML = '<div class="state-msg">No students are registered on this module yet.</div>';
    return;
  }

  const today = new Date().toISOString().slice(0, 10);
  const opts = [['PRESENT', 'Present'], ['LATE', 'Late'], ['ABSENT', 'Absent'], ['EXCUSED', 'Excused']];
  body.innerHTML = `
    <form id="att-form" class="att-form">
      <div class="att-form-head">
        <label>Date <input type="date" id="att-date" value="${today}" max="${today}" required></label>
        <label>Week no. <input type="number" id="att-week" min="1" max="52" placeholder="optional"></label>
        <label class="att-topic">Topic <input type="text" id="att-topic" maxlength="200" placeholder="optional"></label>
        <button type="button" id="att-all-present" class="btn-secondary">Mark all present</button>
      </div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Matric No.</th><th>Student</th><th>Status</th></tr></thead>
          <tbody>${attRoster.map((r, i) => `
            <tr data-registration-id="${escapeHtml(r.id)}">
              <td>${escapeHtml(r.student.matricNumber)}</td>
              <td>${escapeHtml(niceName(r.student.firstName + ' ' + r.student.lastName))}</td>
              <td><div class="att-seg" role="radiogroup" aria-label="Status for ${escapeHtml(r.student.firstName)} ${escapeHtml(r.student.lastName)}">
                ${opts.map(([v, label]) => `<label class="att-opt att-opt-${v.toLowerCase()}"><input type="radio" name="st-${i}" value="${v}" ${v === 'PRESENT' ? 'checked' : ''}><span>${label}</span></label>`).join('')}
              </div></td>
            </tr>`).join('')}
          </tbody>
        </table>
      </div>
      <div class="att-form-foot">
        <span id="att-tally" class="att-tally"></span>
        <button type="submit" id="att-save" class="btn-primary">Save register</button>
      </div>
      <p id="att-msg" class="scores-msg" hidden></p>
    </form>`;

  const form = el('att-form');
  form.addEventListener('change', updateAttendanceTally);
  el('att-all-present').addEventListener('click', () => {
    form.querySelectorAll('input[value="PRESENT"]').forEach((r) => (r.checked = true));
    updateAttendanceTally();
  });
  form.addEventListener('submit', saveAttendanceRegister);
  updateAttendanceTally();
}

function collectAttendanceMarks() {
  return [...document.querySelectorAll('#att-form tbody tr')].map((tr) => ({
    registrationId: tr.dataset.registrationId,
    status: tr.querySelector('input:checked').value,
  }));
}

function updateAttendanceTally() {
  const c = { PRESENT: 0, LATE: 0, ABSENT: 0, EXCUSED: 0 };
  collectAttendanceMarks().forEach((m) => c[m.status]++);
  el('att-tally').textContent = `Present ${c.PRESENT} · Late ${c.LATE} · Absent ${c.ABSENT} · Excused ${c.EXCUSED}`;
}

async function saveAttendanceRegister(e) {
  e.preventDefault();
  const btn = el('att-save');
  const msg = el('att-msg');
  const week = el('att-week').value;
  const topic = el('att-topic').value.trim();
  const body = {
    offeringId: el('att-offering').value,
    date: el('att-date').value,
    ...(week && { weekNumber: Number(week) }),
    ...(topic && { topic }),
    marks: collectAttendanceMarks(),
  };
  btn.disabled = true;
  btn.textContent = 'Saving…';
  msg.hidden = true;
  try {
    const r = await Api.request('/api/attendance/register', { method: 'POST', body: JSON.stringify(body) });
    msg.textContent = `Register saved — ${r.marked} students marked. Open “Attendance summary” to see the updated percentages.`;
    msg.className = 'scores-msg success';
    msg.hidden = false;
    // Block an accidental second submit of the same class.
    btn.textContent = 'Saved';
  } catch (err) {
    msg.textContent = err.message || 'Could not save the register.';
    msg.className = 'scores-msg error';
    msg.hidden = false;
    btn.disabled = false;
    btn.textContent = 'Save register';
  }
}

// ----- Student portal: own attendance -----
async function loadStudentAttendance() {
  const box = el('student-attendance');
  if (!box) return;
  try {
    const data = await Api.request('/api/students/me/attendance');
    const rows = normalizeList(data);
    const m = data.summary;
    if (!rows.length) { box.innerHTML = ''; return; }
    box.innerHTML = `
      <h2 class="student-h2">My Attendance</h2>
      <p class="att-note">Minimum required: <strong>${m.minimumPercent}%</strong> per course. Late counts as attended; classes you were excused from (e.g. illness) are not counted against you.</p>
      <div class="table-wrap"><table>
        <thead><tr><th>Module</th><th>Classes</th><th>Attended</th><th>Attendance</th><th>Standing</th></tr></thead>
        <tbody>${rows.map((r) => `<tr>
          <td>${escapeHtml(r.courseCode)} — ${escapeHtml(r.moduleName)}</td>
          <td>${r.sessionsMarked}</td><td>${r.present + r.late}</td>
          <td>${attendanceBar(r.attendance, r.standing)}</td><td>${standingBadge(r.standing)}</td>
        </tr>`).join('')}</tbody>
      </table></div>`;
  } catch {
    box.innerHTML = ''; // attendance is supplementary; never break the portal over it
  }
}

(async function boot() {
  // Show why the person was signed out, once.
  try {
    const why = sessionStorage.getItem('sams_notice');
    if (why) {
      sessionStorage.removeItem('sams_notice');
      const e = el('login-error');
      e.textContent = why; e.hidden = false;
      e.classList.add('info-note');
    }
  } catch { /* ignore */ }
  if (await Api.restore() && Api.getUser()) {
    showApp(Api.getUser());
  }
})();

// ---------- Dashboard (home) ----------
// Admin: institute-wide figures. Lecturer: their own classes' attendance only.
async function loadDashboard() {
  const wrap = el('table-wrap');
  wrap.innerHTML = '<div class="state-msg">Loading…</div>';
  try {
    const d = await Api.request('/api/dashboard');
    const a = d.attendance;
    const kpi = (n, l, cls = '') => `<div class="att-kpi ${cls}"><div class="att-kpi-n">${escapeHtml(n)}</div><div class="att-kpi-l">${escapeHtml(l)}</div></div>`;
    const isAdmin = d.totalStudents !== undefined;
    const kpis = [
      isAdmin && kpi(d.totalStudents, 'Active students'),
      isAdmin && kpi(d.activeClasses, 'Classes running'),
      isAdmin && kpi(d.formingClasses, 'Classes forming'),
      isAdmin && kpi(d.pendingApplications, 'Applications to review', d.pendingApplications ? 'kpi-warn' : ''),
      kpi(a.averagePercentage === null ? '—' : `${a.averagePercentage}%`, 'Average attendance'),
      kpi(a.belowMinimum, `Below ${a.minimumPercent}% attendance`, a.belowMinimum ? 'kpi-bad' : ''),
      kpi(a.atRisk, 'At risk (close to minimum)', a.atRisk ? 'kpi-warn' : ''),
      isAdmin && kpi(`${d.results.published} / ${d.results.registrations}`, 'Results published'),
      isAdmin && d.certificates && kpi(d.certificates.readyForCollection, 'Cisco certificates ready to hand over', d.certificates.readyForCollection ? 'kpi-warn' : ''),
      isAdmin && d.certificates && kpi(d.certificates.awaitingFromCisco, 'Certificates awaiting Cisco'),
    ].filter(Boolean).join('');

    const max = Math.max(1, ...(d.students || []).map((p) => p.count));
    const bars = isAdmin ? `
      <h3 class="dash-h">Students per programme</h3>
      <div class="dash-bars">${d.students.map((p) => `
        <div class="dash-bar-row">
          <span class="dash-bar-label" title="${escapeHtml(p.name)}">${escapeHtml(p.code)}</span>
          <span class="dash-bar-track"><span class="dash-bar-fill" style="width:${Math.round((p.count / max) * 100)}%"></span></span>
          <span class="dash-bar-n">${p.count}</span>
        </div>`).join('')}</div>` : '';

    const attention = d.attention.length ? `
      <h3 class="dash-h">Students needing attention</h3>
      <div class="table-scroll"><table class="data-table">
        <thead><tr><th>Student</th><th>Programme</th><th>Module</th><th>Attendance</th><th>Standing</th></tr></thead>
        <tbody>${d.attention.map((r) => `<tr>
          <td>${escapeHtml(r.student)}<div class="sub">${escapeHtml(r.matricNumber)}</div></td>
          <td>${escapeHtml(r.programme)}</td><td>${escapeHtml(r.module)}</td>
          <td>${r.attendance}%</td><td>${standingBadge(r.standing)}</td></tr>`).join('')}</tbody>
      </table></div>
      <p class="att-note">Lowest attendance first. Excused absences are not counted against a student, and late counts as attended.</p>`
      : '<h3 class="dash-h">Students needing attention</h3><p class="att-note">No one is below or close to the 85% minimum. 🎉</p>';

    wrap.innerHTML = `<div class="att-kpis dash-kpis">${kpis}</div>${bars}${attention}`;
  } catch (err) {
    if (err.message === 'SESSION_EXPIRED') { el('app-shell').hidden = true; el('login-screen').hidden = false; return; }
    wrap.innerHTML = `<div class="state-msg error">Could not load the dashboard — ${escapeHtml(err.message)}.</div>`;
  }
}


// ---------- Certificates (Cisco Networking Academy) ----------
// Marks and exams stay in Cisco's system. Cisco sends each certificate to GTMI,
// which prints it and hands it to the student. Three steps: awaiting -> received -> handed over.
const CERT_STATUS = {
  AWAITING: { label: 'Awaiting from Cisco', cls: 'status-pending' },
  RECEIVED: { label: 'Ready to hand over', cls: 'status-active' },
  HANDED_OVER: { label: 'Handed over', cls: 'status-done' },
};
let certFilter = { cohortId: '', status: '' };

async function loadCertificates() {
  const wrap = el('table-wrap');
  el('record-count').textContent = '';
  wrap.innerHTML = '<div class="state-msg">Loading…</div>';
  try {
    const [certs, cohorts] = await Promise.all([Api.request('/api/certificates'), Api.request('/api/cohorts')]);
    renderCertificates(certs, cohorts.filter((c) => CISCO_CODES.includes(c.programme?.code)));
  } catch (err) {
    if (err.message === 'SESSION_EXPIRED') { el('app-shell').hidden = true; el('login-screen').hidden = false; return; }
    wrap.innerHTML = `<div class="state-msg error">Could not load certificates — ${escapeHtml(err.message)}.</div>`;
  }
}

function renderCertificates(all, ciscoClasses) {
  const wrap = el('table-wrap');
  const rows = all.filter((c) => (!certFilter.cohortId || c.cohort?.id === certFilter.cohortId) && (!certFilter.status || c.status === certFilter.status));
  const count = (st) => all.filter((c) => c.status === st).length;
  const classLabel = (c) => `${c.programme?.code || ''} ${groupName(c.code)}`;
  const actions = (c) => c.status === 'AWAITING'
    ? `<button class="row-btn" data-act="received" data-id="${c.id}">Mark received</button>`
    : c.status === 'RECEIVED'
      ? `<button class="row-btn" data-act="handover" data-id="${c.id}">Hand over…</button>`
      : '';
  wrap.innerHTML = `<div class="cert-page">
    <p class="att-note cert-intro">Marks and exams for Cisco courses stay in Cisco Networking Academy. Cisco sends each certificate to GTMI; record here when it arrives and when it is handed to the student.</p>
    <div class="att-kpis dash-kpis">
      <div class="att-kpi"><div class="att-kpi-n">${count('AWAITING')}</div><div class="att-kpi-l">Awaiting from Cisco</div></div>
      <div class="att-kpi ${count('RECEIVED') ? 'kpi-warn' : ''}"><div class="att-kpi-n">${count('RECEIVED')}</div><div class="att-kpi-l">Ready to hand over</div></div>
      <div class="att-kpi"><div class="att-kpi-n">${count('HANDED_OVER')}</div><div class="att-kpi-l">Handed over</div></div>
    </div>
    <div class="cert-tools">
      <label>Class <select id="cert-class"><option value="">All Cisco classes</option>${ciscoClasses.map((c) => `<option value="${c.id}" ${certFilter.cohortId === c.id ? 'selected' : ''}>${escapeHtml(classLabel(c))}</option>`).join('')}</select></label>
      <label>Status <select id="cert-status"><option value="">All</option>${Object.entries(CERT_STATUS).map(([k, v]) => `<option value="${k}" ${certFilter.status === k ? 'selected' : ''}>${escapeHtml(v.label)}</option>`).join('')}</select></label>
      <button id="cert-generate" class="add-btn" ${certFilter.cohortId ? '' : 'disabled'} title="Choose a class first">Track this class's certificates</button>
    </div>
    <div id="cert-msg" class="scores-msg" hidden></div>
    ${rows.length ? `<div class="table-scroll"><table class="data-table"><thead><tr>
      <th>Student</th><th>Class</th><th>Status</th><th>Details</th><th></th></tr></thead><tbody>
      ${rows.map((c) => `<tr>
        <td>${escapeHtml(c.student?.name)}<div class="sub">${escapeHtml(c.student?.matricNumber)}</div></td>
        <td>${c.cohort ? escapeHtml(groupName(c.cohort.code)) : escapeHtml(c.programme?.code)}</td>
        <td><span class="status-badge ${CERT_STATUS[c.status]?.cls || ''}">${escapeHtml(CERT_STATUS[c.status]?.label || c.status)}</span></td>
        <td>${c.reference ? `Ref ${escapeHtml(c.reference)}<br>` : ''}${c.receivedAt ? `Received ${escapeHtml(fmtDate(c.receivedAt))}<br>` : ''}${c.handedOverAt ? `Handed to ${escapeHtml(c.collectedBy)} on ${escapeHtml(fmtDate(c.handedOverAt))}` : ''}</td>
        <td>${actions(c)}</td></tr>`).join('')}</tbody></table></div>`
      : '<div class="state-msg">No certificates yet. Choose a Cisco class and select "Track this class\'s certificates".</div>'}</div>`;

  const msg = (t, err) => { const m = el('cert-msg'); m.textContent = t; m.hidden = false; m.className = `scores-msg ${err ? 'error' : 'success'}`; };
  el('cert-class').addEventListener('change', (e) => { certFilter.cohortId = e.target.value; renderCertificates(all, ciscoClasses); });
  el('cert-status').addEventListener('change', (e) => { certFilter.status = e.target.value; renderCertificates(all, ciscoClasses); });
  el('cert-generate').addEventListener('click', async () => {
    try {
      const r = await Api.request('/api/certificates/generate', { method: 'POST', body: JSON.stringify({ cohortId: certFilter.cohortId }) });
      await loadCertificates();
      msg(`Tracking started for ${r.created} student${r.created === 1 ? '' : 's'}${r.alreadyTracked ? ` (${r.alreadyTracked} already tracked)` : ''}.`, false);
    } catch (err) { msg(err.message, true); }
  });
  wrap.querySelectorAll('.row-btn').forEach((b) => b.addEventListener('click', async () => {
    try {
      if (b.dataset.act === 'received') {
        const ref = prompt('Certificate reference from Cisco (optional):', '');
        if (ref === null) return;
        await Api.request(`/api/certificates/${b.dataset.id}/received`, { method: 'PATCH', body: JSON.stringify(ref.trim() ? { reference: ref.trim() } : {}) });
      } else {
        const who = prompt('Who collected the certificate? (the student, or the name of their representative)');
        if (who === null) return;
        await Api.request(`/api/certificates/${b.dataset.id}/handed-over`, { method: 'PATCH', body: JSON.stringify({ collectedBy: who.trim() }) });
      }
      await loadCertificates();
    } catch (err) { msg(err.message, true); }
  }));
}


// ----- Phone menu button -----
(function setupNavToggle() {
  const btn = document.getElementById('nav-toggle');
  const side = btn && btn.closest('.sidebar');
  if (!btn || !side) return;
  const set = (open) => { side.classList.toggle('open', open); btn.setAttribute('aria-expanded', String(open)); };
  btn.addEventListener('click', () => set(!side.classList.contains('open')));
  side.addEventListener('click', (e) => { if (e.target.closest('.nav-item')) set(false); });
})();

// ----- Show/hide password (the eye) on every password box -----
(function setupPasswordEyes() {
  const eye = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
  const eyeOff = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17.9 17.9A10.9 10.9 0 0 1 12 19C5.6 19 2 12 2 12a18.7 18.7 0 0 1 5.1-5.9"/><path d="M9.9 5.2A10.4 10.4 0 0 1 12 5c6.4 0 10 7 10 7a18.8 18.8 0 0 1-2.2 3.2"/><path d="M14.1 14.1A3 3 0 0 1 9.9 9.9"/><path d="M2 2l20 20"/></svg>';
  document.querySelectorAll('input[type="password"]').forEach((input) => {
    if (input.closest('.pw-wrap')) return;
    const wrap = document.createElement('span');
    wrap.className = 'pw-wrap';
    input.parentNode.insertBefore(wrap, input);
    wrap.appendChild(input);
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'pw-toggle'; b.innerHTML = eye;
    b.setAttribute('aria-label', 'Show password'); b.setAttribute('aria-pressed', 'false');
    b.addEventListener('click', () => {
      const show = input.type === 'password';
      input.type = show ? 'text' : 'password';
      b.innerHTML = show ? eyeOff : eye;
      b.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
      b.setAttribute('aria-pressed', String(show));
    });
    wrap.appendChild(b);
  });
})();


// ---------- Fees and payments: record tuition paid at the bank ----------
let feesProgramme = '';
let feesTab = 'tuition';
async function loadFeesSection(programmeId) {
  const wrap = el('table-wrap');
  wrap.innerHTML = '<div class="state-msg">Loading…</div>';
  let progs;
  try { progs = normalizeList(await Api.request('/api/programmes?pageSize=100')).filter((p) => p.code); }
  catch (err) { wrap.innerHTML = `<div class="state-msg error">Could not load programmes: ${escapeHtml(err.message)}</div>`; return; }
  progs.sort((a, b) => a.code.localeCompare(b.code));
  if (programmeId !== undefined) feesProgramme = programmeId;
  if (!feesProgramme || !progs.some((p) => p.id === feesProgramme)) feesProgramme = (progs.find((p) => p.code === 'CTE') || progs[0] || {}).id || '';
  const gmd = (n) => Number(n || 0).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  let d = null, err = '';
  if (feesProgramme) {
    try { d = await Api.request(`/api/fees/dashboard?programmeId=${encodeURIComponent(feesProgramme)}`); }
    catch (e) { err = e.message || 'Could not load fees.'; }
  }
  const rows = d ? d.students : [];
  const body = rows.map((r, i) => `<tr>
      <td data-label="Student"><strong>${escapeHtml(r.name)}</strong><span class="person-sub">${escapeHtml(r.matricNumber)}${r.cohort ? ' · ' + escapeHtml(groupName(r.cohort)) : ''}</span></td>
      <td class="num" data-label="Paid">${gmd(r.totalPaid)}</td>
      <td class="num" data-label="Balance">${gmd(r.balance)}</td>
      <td data-label="Status"><span class="status-badge">${escapeHtml(r.status)}</span></td>
      <td data-label=""><button type="button" class="btn-secondary" data-pay="${i}">Record payment</button></td></tr>`).join('');
  wrap.innerHTML = `
    <div class="fin-tabs" role="tablist" aria-label="Fee type">
      <button type="button" class="fin-tab ${feesTab === 'tuition' ? 'active' : ''}" data-ftab="tuition">Tuition</button>
      <button type="button" class="fin-tab ${feesTab === 'remedial' ? 'active' : ''}" data-ftab="remedial">Resit and repeat fees</button>
    </div>
    <form class="fin-controls" id="fees-form">
      <label>Programme <select id="fees-prog">${progs.map((p) => `<option value="${escapeHtml(p.id)}"${p.id === feesProgramme ? ' selected' : ''}>${escapeHtml(p.code)}</option>`).join('')}</select></label>
      ${d && feesTab !== 'remedial' ? `<span class="person-sub">Full fee: <strong>D ${gmd(d.feeAmount)}</strong>. Payments are made at the bank only; enter the bank slip details here.</span>` : ''}
    </form>
    ${feesTab === 'remedial' ? '<div id="rem-wrap"><div class="state-msg">Loading…</div></div>' : err ? `<div class="state-msg error">${escapeHtml(err)}</div>` : `<table class="fin-table"><thead><tr><th>Student</th><th class="num">Paid</th><th class="num">Balance</th><th>Status</th><th></th></tr></thead>
      <tbody>${body || '<tr><td colspan="5">No students in this programme yet.</td></tr>'}</tbody></table>`}`;
  el('record-count').textContent = d ? `${rows.length} students` : '';
  document.getElementById('fees-prog').addEventListener('change', (e) => loadFeesSection(e.target.value));
  wrap.querySelectorAll('[data-ftab]').forEach((b) => b.addEventListener('click', () => { feesTab = b.dataset.ftab; loadFeesSection(); }));
  if (feesTab === 'remedial') { await renderRemedialTab(wrap, gmd); }
  wrap.querySelectorAll('[data-pay]').forEach((b) => b.addEventListener('click', () => openPaymentModal(rows[Number(b.dataset.pay)], d)));
}

function openPaymentModal(student, d) {
  const today = new Date().toISOString().slice(0, 10);
  const banks = ['Guarantee Trust Bank (GTB)', 'Trust Bank Ltd (TBL)', 'Ecobank', 'Access Bank'];
  openInfoModal(`Record payment: ${student.name}`, `
    <p class="person-sub">${escapeHtml(student.matricNumber)}. Paid so far D ${Number(student.totalPaid).toLocaleString('en-GB')}; balance D ${Number(student.balance).toLocaleString('en-GB')}.</p>
    <form id="pay-form" class="pay-form">
      <label>Amount (GMD) <input type="number" id="pay-amount" min="1" step="0.01" required value="${student.balance > 0 ? Math.min(student.balance, d.feeAmount / 2) : ''}"></label>
      <label>Bank <select id="pay-bank" required>${banks.map((b) => `<option>${escapeHtml(b)}</option>`).join('')}</select></label>
      <label>Date paid <input type="date" id="pay-date" required max="${today}" value="${today}"></label>
      <label>GTMI receipt no. <input type="text" id="pay-receipt" maxlength="40"></label>
      <label>Bank slip / reference <input type="text" id="pay-ref" maxlength="60"></label>
      <p class="form-error" id="pay-error" role="alert" hidden></p>
      <button class="btn-primary" type="submit">Save payment</button>
    </form>`);
  document.getElementById('pay-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = e.submitter || e.target.querySelector('button[type=submit]'); btn.disabled = true;
    try {
      await Api.request('/api/fees/payments', { method: 'POST', body: JSON.stringify({
        studentId: student.studentId, feeStructureId: d.feeStructureId, amount: Number(document.getElementById('pay-amount').value),
        branch: document.getElementById('pay-bank').value, paidAt: new Date(`${document.getElementById('pay-date').value}T12:00:00Z`).toISOString(),
        receiptNo: document.getElementById('pay-receipt').value.trim() || undefined, bankRec: document.getElementById('pay-ref').value.trim() || undefined,
      }) });
      el('info-modal').hidden = true;
      loadFeesSection();
    } catch (ex) {
      const box = document.getElementById('pay-error'); box.textContent = ex.message || 'Could not save the payment.'; box.hidden = false; btn.disabled = false;
    }
  });
}


// ---------- Access history: who signed in, from where, and when ----------
async function loadAccessSection() {
  const wrap = el('table-wrap');
  wrap.innerHTML = '<div class="state-msg">Loading…</div>';
  let d;
  try { d = await Api.request('/api/audit/access'); }
  catch (err) { wrap.innerHTML = `<div class="state-msg error">Could not load access history: ${escapeHtml(err.message)}</div>`; return; }
  const when = (t) => (t ? new Date(t).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—');
  const kpi = (n, l, cls) => `<div class="att-kpi ${cls || ''}"><div class="att-kpi-n">${escapeHtml(String(n))}</div><div class="att-kpi-l">${escapeHtml(l)}</div></div>`;
  const people = d.users.map((u) => `<tr>
      <td data-label="Person"><strong>${escapeHtml(niceName(u.who))}</strong><span class="person-sub">${escapeHtml(u.email)} · ${escapeHtml(u.role)}</span></td>
      <td data-label="Last sign-in">${escapeHtml(when(u.lastSignIn))}</td><td class="num" data-label="Sign-ins">${u.signIns}</td>
      <td class="num" data-label="Failed">${u.failed}</td><td data-label="Last device">${escapeHtml(u.lastDevice || '—')}</td><td data-label="Approx. place">${escapeHtml(u.lastPlace || '—')}</td><td data-label="Last IP">${escapeHtml(u.lastIp || '—')}</td></tr>`).join('');
  const events = d.events.map((e) => `<tr>
      <td data-label="When">${escapeHtml(when(e.when))}</td><td data-label="Who">${escapeHtml(niceName(e.who))}${e.role ? `<span class="person-sub">${escapeHtml(e.role)}</span>` : ''}</td>
      <td data-label="Result"><span class="status-badge">${e.ok ? 'SIGNED IN' : 'FAILED'}</span></td><td data-label="Device">${escapeHtml(e.device || '—')}</td><td data-label="Approx. place">${escapeHtml(e.place || '—')}</td><td data-label="IP address">${escapeHtml(e.ip || '—')}</td></tr>`).join('');
  wrap.innerHTML = `
    <div class="att-kpis">
      ${kpi(d.summary.signInsLast24h, 'Sign-ins in the last 24 hours')}
      ${kpi(d.summary.failedLast24h, 'Failed sign-ins in the last 24 hours', d.summary.failedLast24h > 3 ? 'kpi-warn' : '')}
      ${kpi(d.summary.people, 'People who have signed in')}
    </div>
    <h3 class="fin-h">By person</h3>
    <table class="fin-table"><thead><tr><th>Person</th><th>Last sign-in</th><th class="num">Sign-ins</th><th class="num">Failed</th><th>Last device</th><th>Approx. place</th><th>Last IP</th></tr></thead>
      <tbody>${people || '<tr><td colspan="7">No sign-ins recorded yet.</td></tr>'}</tbody></table>
    <h3 class="fin-h">Latest sign-in attempts</h3>
    <table class="fin-table"><thead><tr><th>When</th><th>Who</th><th>Result</th><th>Device</th><th>Approx. place</th><th>IP address</th></tr></thead>
      <tbody>${events || '<tr><td colspan="6">Nothing recorded yet.</td></tr>'}</tbody></table>
    <p class="person-sub">Only people who sign in are listed. Times are in your browser's time zone. The device is a short label taken from the browser (it is not stored in full). Devices are recorded from sign-ins after this feature was added; older entries show a dash. The place is an approximate guess from the IP address (usually the town or city of the internet provider). A VPN or a mobile network can show another town or country, so use it as a hint, not proof.</p>`;
  el('record-count').textContent = '';
}


async function renderRemedialTab(wrap, gmd) {
  const box = document.getElementById('rem-wrap');
  let d;
  try { d = await Api.request(`/api/fees/remedial?programmeId=${encodeURIComponent(feesProgramme)}`); }
  catch (e) { box.innerHTML = `<div class="state-msg error">${escapeHtml(e.message || 'Could not load resit and repeat fees.')}</div>`; return; }
  const flat = [];
  d.students.forEach((st) => st.items.forEach((it, i) => flat.push({ st, it, first: i === 0 })));
  const body = flat.map((r, i) => `<tr>
      <td data-label="Student">${r.first ? `<strong>${escapeHtml(r.st.name)}</strong><span class="person-sub">${escapeHtml(r.st.matricNumber)}</span>` : ''}</td>
      <td data-label="Module">${escapeHtml(r.it.module)}</td>
      <td data-label="Decision"><span class="remedial-tag remedial-${r.it.kind.toLowerCase()}">${escapeHtml(r.it.label)}</span></td>
      <td class="num" data-label="Fee">${gmd(r.it.fee)}</td>
      <td data-label="Status">${r.it.paid ? `<span class="status-badge status-active">Paid${r.it.receiptNo ? ' · ' + escapeHtml(r.it.receiptNo) : ''}</span>` : '<span class="status-badge">Not paid</span>'}</td>
      <td data-label="">${r.it.paid ? '' : `<button type="button" class="btn-secondary" data-rem="${i}">Record payment</button>`}</td></tr>`).join('');
  box.innerHTML = `<p class="person-sub">Students with a published fail. Resit D500 (scores 66 to 79). Repeat (0 to 65): CIT and DIT D1,000 per module; every other programme repeats the whole course by readmission at the full fee. Paid at the bank, in full, before the resit or re-registration. A whole-course repeat is one fee.</p>
    <table class="fin-table"><thead><tr><th>Student</th><th>Module</th><th>Decision</th><th class="num">Fee</th><th>Status</th><th></th></tr></thead>
    <tbody>${body || '<tr><td colspan="6">No published fails need a resit or repeat in this programme.</td></tr>'}</tbody></table>`;
  el('record-count').textContent = `${d.students.length} students`;
  box.querySelectorAll('[data-rem]').forEach((b) => b.addEventListener('click', () => openRemedialModal(flat[Number(b.dataset.rem)])));
}

function openRemedialModal({ st, it }) {
  const today = new Date().toISOString().slice(0, 10);
  const banks = ['Guarantee Trust Bank (GTB)', 'Trust Bank Ltd (TBL)', 'Ecobank', 'Access Bank'];
  openInfoModal(`${it.label === 'RESIT' ? 'Resit' : 'Repeat'} fee: ${st.name}`, `
    <p class="person-sub">${escapeHtml(st.matricNumber)}. ${escapeHtml(it.module)}. ${escapeHtml(it.action)}.</p>
    <form id="rem-form" class="pay-form">
      <label>Amount (GMD), paid in full <input type="number" id="rem-amount" value="${it.fee}" readonly></label>
      <label>Bank <select id="rem-bank" required>${banks.map((b) => `<option>${escapeHtml(b)}</option>`).join('')}</select></label>
      <label>Date paid <input type="date" id="rem-date" required max="${today}" value="${today}"></label>
      <label>GTMI receipt no. <input type="text" id="rem-receipt" maxlength="60"></label>
      <label>Bank slip / reference <input type="text" id="rem-ref" maxlength="80"></label>
      <p class="form-error" id="rem-error" role="alert" hidden></p>
      <button class="btn-primary" type="submit">Save payment</button>
    </form>`);
  document.getElementById('rem-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = e.submitter || e.target.querySelector('button[type=submit]'); btn.disabled = true;
    try {
      await Api.request('/api/fees/remedial-payments', { method: 'POST', body: JSON.stringify({
        studentId: st.studentId, kind: it.kind, registrationId: it.kind === 'REPEAT_COURSE' ? null : it.registrationId, amount: it.fee,
        branch: document.getElementById('rem-bank').value, paidAt: new Date(`${document.getElementById('rem-date').value}T12:00:00Z`).toISOString(),
        receiptNo: document.getElementById('rem-receipt').value.trim() || undefined, bankRec: document.getElementById('rem-ref').value.trim() || undefined,
      }) });
      el('info-modal').hidden = true; loadFeesSection();
    } catch (ex) {
      const box = document.getElementById('rem-error'); box.textContent = ex.message || 'Could not save the payment.'; box.hidden = false; btn.disabled = false;
    }
  });
}
