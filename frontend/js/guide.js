// Printable programme guide, built from the live programmes, fees and rules so it never goes out of date.
const API_BASE = '';
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const gmd = (n) => `D${Number(n).toLocaleString('en-GB')}`;

// Other courses from the GTMI Official Brochure 2026 that are not yet open for online application.
// "TBC" fees are kept as TBC until GTMI confirms them.
const MORE_COURSES = [
  ['IT and Digital Skills', [
    ['Linux System Administration', '2 weeks', 'D25,000'], ['Advanced IT Skills & Productivity', '2 weeks', 'D25,000'],
    ['Oracle Database Administration', '2 weeks', 'D25,000'], ['Database Design & Management (MS Access)', '3 months', 'D6,000'],
    ['IC3 Digital Literacy Certification', '3 months', 'D5,000'], ['Mobile Device Repair & Maintenance', '3 months', 'D6,000'],
    ['Cybersecurity Fundamentals', '3 months', 'D10,000'],
    ['Cloud Computing: AWS (NEW)', 'TBC', 'TBC'], ['Mobile App Development (NEW)', 'TBC', 'TBC'], ['Excel for Data Analysts (NEW)', 'TBC', 'TBC'],
    ['Data Analytics & Power BI (NEW)', 'TBC', 'TBC'], ['AI & Machine Learning Fundamentals (NEW)', 'TBC', 'TBC'],
    ['UI/UX Design (NEW)', 'TBC', 'TBC'], ['Drone Ops & Aerial Photography (NEW)', 'TBC', 'TBC'],
  ]],
  ['Networking, Telecoms and Technical Trades', [
    ['MCSA: Windows Server Administration', '6 months', 'D15,000'], ['MCSE: Systems Engineering', '6 months', 'D15,000'],
    ['Computer Engineering Diploma L4', '6 months', 'D18,000'], ['Computer Engineering Diploma L5', '6 months', 'D18,000'], ['Computer Engineering Diploma L6', '6 months', 'D18,000'],
    ['Telecoms Engineering Certificate', '6 months', 'D15,000'], ['Telecoms Engineering Diploma', '6 months', 'D25,000'], ['Telecoms Engineering Advanced Diploma', '1 year', 'D35,000'],
    ['GPON Fibre Network Technology', '4 weeks', 'D20,000'], ['Telecom Linesman & Outside Plant', '2 weeks', 'D25,000'], ['Telecom Power Systems Essentials', '2 weeks', 'D25,000'],
    ['Telecoms Bridging Programme', '—', 'D10,000'], ['Electrical & Solar Installation', '6 months', 'D15,000'], ['Satellite & CCTV Installation', '6 months', 'D15,000'],
    ['CCNP: Cisco Networking Professional (NEW)', 'TBC', 'TBC'], ['5G & Fibre Network Fundamentals (NEW)', 'TBC', 'TBC'],
  ]],
  ['Business, Management and Professional Development', [
    ['Business Management Certificate', '6 months', 'D8,500'], ['Business Management Diploma L4', '6 months', 'D15,000'],
    ['Business Management Diploma L5', '6 months', 'D18,000'], ['Business Management Diploma L6', '6 months', 'D18,000'],
    ['Train-the-Trainer Certification', '4 weeks', 'D20,000'], ['Leadership & People Management', '1 week', 'D30,000'],
    ['Customer Experience & Service Excellence', '2 weeks', 'D25,000'], ['Academic & Professional Writing', '2 weeks', 'TBC'],
    ['Project Management', '4 weeks', 'D30,000'], ['Digital Marketing & Social Media', '4 weeks', 'D25,000'],
    ['Finance Essentials (Non-Finance)', '2 weeks', 'D30,000'], ['Telecom Fundamentals (Non-Technical)', '2 weeks', 'D30,000'],
    ['Treasury Risk Management', '2 weeks', 'D30,000'],
    ['Excel for Finance & Accounting (NEW)', 'TBC', 'TBC'], ['Excel for HR Professionals (NEW)', 'TBC', 'TBC'],
    ['E-Commerce & Entrepreneurship (NEW)', 'TBC', 'TBC'], ['PMP Exam Prep (NEW)', 'TBC', 'TBC'],
  ]],
];
function moreCoursesSheet() {
  const groups = MORE_COURSES.map(([title, rows]) => `<h2 class="sh">${esc(title)}</h2>
    <table><thead><tr><th>Course</th><th>Duration</th><th>Tuition</th></tr></thead><tbody>${rows.map(([n, d, f]) => `<tr><td>${esc(n)}</td><td>${esc(d)}</td><td>${esc(f)}</td></tr>`).join('')}</tbody></table>`).join('');
  return `<section class="sheet break"><h2>More courses at GTMI</h2>
    <p class="small">These courses are listed in the GTMI Official Course Brochure 2026. They are not yet open for online application: ask the admissions office or visit a campus. TBC means the fee will be confirmed soon. External exam fees and entry requirements: ask Admissions.</p>${groups}</section>`;
}

function programmeSheet(p) {
  const chips = [
    p.durationMonths ? `<span class="chip"><b>Duration</b> ${p.durationMonths} months</span>` : '',
    p.fee ? `<span class="chip"><b>Tuition</b> ${gmd(p.fee.amount)}</span>` : '',
    p.minimumPayment ? `<span class="chip"><b>Pay to secure a place</b> ${gmd(p.minimumPayment.amount)} (${p.minimumPayment.percent}%)</span>` : '',
    p.admissionFee ? '<span class="chip"><b>Application fee</b> D200, non-refundable</span>' : '',
  ].join('');
  const mods = (p.modules || []).map((m) => `<li>${esc(m.title)}</li>`).join('');
  return `<section class="sheet break">
    <h2>${esc(p.name)} <span class="small">(${esc(p.code)}${p.levelLabel ? ' · ' + esc(p.levelLabel) : ''})</span></h2>
    ${p.tagline ? `<p class="sub">${esc(p.tagline)}</p>` : ''}
    <div class="chips">${chips}</div>
    ${p.outcomes && p.outcomes.length ? `<h2 class="sh">What you will be able to do</h2><ul>${p.outcomes.map((o) => `<li>${esc(o)}</li>`).join('')}</ul>` : ''}
    ${mods ? `<h2 class="sh">What you will study</h2><ul>${mods}</ul>` : ''}
    <h2 class="sh">Who can join</h2><p class="small">${esc(p.entryRequirements || 'Ask the admissions office about the entry requirement for this programme.')}</p>
  </section>`;
}

async function build() {
  const box = document.getElementById('guide');
  let progs, rules;
  try {
    const [a, b] = await Promise.all([fetch(`${API_BASE}/api/public/programmes`), fetch(`${API_BASE}/api/public/rules`)]);
    if (!a.ok || !b.ok) throw new Error();
    progs = await a.json(); rules = await b.json();
  } catch { box.innerHTML = '<div class="state">Could not load the guide right now. Please try again shortly.</div>'; return; }
  const c = rules.contact || {};
  const rows = progs.map((p) => `<tr><td>${esc(p.name)}</td><td>${p.durationMonths ? p.durationMonths + ' months' : '—'}</td><td>${p.fee ? gmd(p.fee.amount) : '—'}</td></tr>`).join('');
  const banks = (rules.bankAccounts || []).map((b) => `<tr><td>${esc(b.bank)}</td><td>${esc(b.number)}</td></tr>`).join('');
  const phones = [c.landline, ...(c.phone || [])].filter((n, i, a) => n && a.indexOf(n) === i).join(' · ');
  const campuses = (c.campuses || []).map((k) => `<li><b>${esc(k.name)}</b>: ${esc(k.address)}, tel ${esc(k.phone)}</li>`).join('');
  box.innerHTML = `
    <section class="sheet">
      <h1>GTMI Programme Guide</h1>
      <p class="sub">Gambia Telecommunications and Multimedia Institute · Centre of Excellence for Professional Skills Development</p>
      <ul class="glance"><li><b>2,500+</b> graduates employed</li><li><b>95%</b> job placement rate</li><li><b>50+</b> industry partners</li><li><b>41</b> courses, 2 campuses</li></ul>
      <p class="small">Accredited by NAQAA. Partnered with AFRALTI, Cisco, ABMA Education and Pearson VUE.</p>
      <h2 class="sh">Programmes and fees</h2>
      <table><thead><tr><th>Programme</th><th>Duration</th><th>Tuition</th></tr></thead><tbody>${rows}</tbody></table>
      <p class="small">Fees are in Gambian Dalasi (GMD). Classes may run about 2 weeks past the official duration to make up public holidays.</p>
      <h2 class="sh">How to apply</h2>
      <ul><li>Apply online at the GTMI admissions page, or visit a campus.</li>
        <li>Pay at least 50% of the tuition into a GTMI bank account (at the bank or by online or mobile banking) to secure your place. A student who has not paid may not attend.</li>
        <li>GTMI accepts payment only into its official bank accounts. Upload the bank slip or a screenshot of the payment receipt. The slip may be in anyone's name. GTMI does not accept cash. Do not pay money to any person.</li></ul>
      <h2 class="sh">Bank accounts</h2><table><tbody>${banks}</tbody></table>
      <h2 class="sh">Assessment, resits and repeats</h2>
      <p class="small">Assessment 60 + exam 40. The pass mark is 80. A score of 90 to 95 is a credit and 96 to 100 a distinction. Attendance of at least 85% is required. A score of 66 to 79 is a resit (D500). A score of 0 to 65 is a repeat: CIT and DIT repeat the module (D1,000 per module); CTE, Video Editing & Photography, Graphic Design, Multimedia Design and Cyber Security repeat the whole course by readmission and pay the course fee only (no application fee). Cisco courses follow Cisco Networking Academy assessment rules.</p>
      <h2 class="sh">Visit or contact us</h2>
      <ul>${campuses}</ul>
      <p class="small">${esc(c.officeHours || '')}<br>${esc(phones)} · ${esc(c.email || '')} · ${esc(c.website || '')}</p>
    </section>
    ${progs.map(programmeSheet).join('')}
    ${moreCoursesSheet()}
    <p class="small" style="text-align:center">&copy; ${new Date().getFullYear()} Gambia Telecommunications and Multimedia Institute. Details can change; the admissions page and office always have the latest.</p>`;
}
document.getElementById('print-btn').addEventListener('click', () => window.print());
build();
