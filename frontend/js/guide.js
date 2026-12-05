// Printable programme guide, built from the live programmes, fees and rules so it never goes out of date.
const API_BASE = '';
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const gmd = (n) => `D${Number(n).toLocaleString('en-GB')}`;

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
    ${p.outcomes && p.outcomes.length ? `<h3>What you will be able to do</h3><ul>${p.outcomes.map((o) => `<li>${esc(o)}</li>`).join('')}</ul>` : ''}
    ${mods ? `<h3>What you will study</h3><ul>${mods}</ul>` : ''}
    <h3>Who can join</h3><p class="small">${esc(p.entryRequirements || 'Ask the admissions office about the entry requirement for this programme.')}</p>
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
      <h3>Programmes and fees</h3>
      <table><thead><tr><th>Programme</th><th>Duration</th><th>Tuition</th></tr></thead><tbody>${rows}</tbody></table>
      <p class="small">Fees are in Gambian Dalasi (GMD). Classes may run about 2 weeks past the official duration to make up public holidays.</p>
      <h3>How to apply</h3>
      <ul><li>Apply online at the GTMI admissions page, or visit a campus.</li>
        <li>Pay at least 50% of the tuition at the bank to secure your place. A student who has not paid may not attend.</li>
        <li>GTMI accepts payment only at the bank, into its official accounts. GTMI does not accept cash. Do not pay money to any person.</li></ul>
      <h3>Bank accounts</h3><table><tbody>${banks}</tbody></table>
      <h3>Assessment, resits and repeats</h3>
      <p class="small">Assessment 60 + exam 40. The pass mark is 80. A score of 90 to 95 is a credit and 96 to 100 a distinction. Attendance of at least 85% is required. A score of 66 to 79 is a resit (D500). A score of 0 to 65 is a repeat: CIT and DIT repeat the module (D1,000 per module); CTE, Video Editing & Photography, Graphic Design, Multimedia Design and Cyber Security repeat the whole course by readmission and pay the course fee only (no application fee). Cisco courses follow Cisco Networking Academy assessment rules.</p>
      <h3>Visit or contact us</h3>
      <ul>${campuses}</ul>
      <p class="small">${esc(c.officeHours || '')}<br>${esc(phones)} · ${esc(c.email || '')} · ${esc(c.website || '')}</p>
    </section>
    ${progs.map(programmeSheet).join('')}
    <p class="small" style="text-align:center">&copy; ${new Date().getFullYear()} Gambia Telecommunications and Multimedia Institute. Details can change; the admissions page and office always have the latest.</p>`;
}
document.getElementById('print-btn').addEventListener('click', () => window.print());
build();
