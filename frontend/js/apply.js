// Public programme catalogue and online application (apply.html).
// Kept as an external file: the server sends a Content-Security-Policy that blocks inline scripts.

// Same address as the page (works on the live site and on localhost:4000).
// Only when the screens are opened from a separate dev server (port 5173)
// does it talk to the API on localhost:4000.
const API_BASE = location.port === '5173' ? 'http://localhost:4000' : '';
const ictWrap = document.getElementById('ict-wrap');
const ciscoWrap = document.getElementById('cisco-wrap');
const applySection = document.getElementById('apply-section');
const applyForm = document.getElementById('apply-form');
const applyMsg = document.getElementById('apply-form-msg');
const applyConfirm = document.getElementById('apply-confirm');
const submitBtn = document.getElementById('apply-submit-btn');

function escapeHtml(str) {
  return String(str ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

async function loadCatalog() {
  try {
    const res = await fetch(`${API_BASE}/api/public/programmes`);
    const data = await res.json().catch(() => []);
    if (!res.ok) throw new Error(data.error || 'Could not load programmes.');
    renderCatalog(Array.isArray(data) ? data : []);
  } catch (err) {
    const msg = `<div class="state-msg error">Could not load programmes right now. ${escapeHtml(err.message)} Please try again shortly.</div>`;
    ictWrap.innerHTML = msg;
    ciscoWrap.innerHTML = '';
  }
}

function intakeBlock(p) {
  const c = p.nextClass;
  if (!c) return '<div class="intake is-open">Applications are open. Contact admissions about the next class.</div>';
  const pct = Math.min(100, Math.round((c.admitted / c.needed) * 100));
  const label = c.group ? `Group ${c.group}${c.year ? ' · ' + c.year : ''}` : 'Next class';
  const left = Math.max(0, c.needed - c.admitted);
  return `<div class="intake"><strong>${escapeHtml(label)} is forming</strong> · ${c.admitted} of ${c.needed} places filled
    <div class="bar" role="img" aria-label="${pct}% of the places needed to start"><span style="width:${pct}%"></span></div>
    <div>${left > 0 ? `${left} more admitted students and the class starts.` : 'Enough students admitted. The start date will be confirmed.'}</div></div>`;
}

function modulesBlock(p) {
  return `<details class="mods"><summary>View all ${(p.modules || []).length} modules</summary>
      <ul class="prog-modules">${(p.modules || []).map((m) => `
        <li><span class="mod-title">${escapeHtml(m.title)}</span></li>`).join('')}
      </ul></details>`;
}

// Cisco Networking Academy structure: courses made up of modules.
function curriculumBlock(p) {
  return `<details class="mods"><summary>View curriculum</summary>
      <ul class="prog-modules">${p.curriculum.map((c) => `
        <li><span class="mod-title">${escapeHtml(c.title)}</span><span class="mod-instructor">${c.modules} modules</span>
          ${c.topics ? `<ol class="mod-topics">${c.topics.map((t) => `<li>${escapeHtml(t)}</li>`).join('')}</ol>` : ''}</li>`).join('')}
      </ul></details>`;
}

function programmeCard(p) {
  const meta = [
    p.durationMonths ? `${p.durationMonths} months` : 'Duration on request',
    p.curriculum
      ? `${p.curriculum.length} course${p.curriculum.length === 1 ? '' : 's'} · ${p.curriculum.reduce((n, c) => n + c.modules, 0)} modules`
      : `${(p.modules || []).length} module${(p.modules || []).length === 1 ? '' : 's'}`,
  ];
  return `
  <article class="prog-card">
    ${p.levelLabel ? `<div class="level-tag">${escapeHtml(p.levelLabel)}</div>` : ''}
    <div class="prog-head"><span class="prog-code">${escapeHtml(p.code)}</span></div>
    <h3 class="prog-name">${escapeHtml(p.name)}</h3>
    ${p.tagline ? `<p class="prog-tagline">${escapeHtml(p.tagline)}</p>` : ''}
    <div class="chips">${meta.map((m) => `<span class="chip">${escapeHtml(m)}</span>`).join('')}</div>
    <div class="prog-fee">${p.fee ? `${Number(p.fee.amount).toLocaleString()} ${escapeHtml(p.fee.currency)}` : 'Fee on request'}</div>
    ${p.minimumPayment ? `<div class="prog-minpay">Pay at least ${Number(p.minimumPayment.amount).toLocaleString()} ${escapeHtml(p.minimumPayment.currency)} (${p.minimumPayment.percent}%) to secure your place.</div>` : ''}
    ${(p.outcomes || []).length ? `<div class="prog-learn">What you will learn</div><ul class="prog-outcomes">${p.outcomes.map((o) => `<li>${escapeHtml(o)}</li>`).join('')}</ul>` : ''}
    ${p.entryRequirements ? `<div class="prog-learn">Entry requirements</div><p class="prog-tagline">${escapeHtml(p.entryRequirements)}</p>` : ''}
    ${p.curriculum ? curriculumBlock(p) : modulesBlock(p)}
    ${p.track === 'CISCO' ? '<div class="cisco-note"><strong>Taught by GTMI instructors with hands-on industry experience.</strong> Includes a Cisco Networking Academy account for online course content, materials and exams.</div>' : ''}
    ${intakeBlock(p)}
    <button class="btn-apply" data-code="${escapeHtml(p.code)}" data-name="${escapeHtml(p.name)}" data-uniform="${p.uniform ? '1' : ''}">Apply to ${escapeHtml(p.code)}</button>
  </article>`;
}

function renderCatalog(programmes) {
  renderStrip(programmes);
  renderFees(programmes);
  if (!programmes.length) {
    ictWrap.innerHTML = '<div class="state-msg">No programmes are currently listed. Please check back soon.</div>';
    ciscoWrap.innerHTML = '';
    return;
  }
  const ict = programmes.filter((p) => p.track !== 'CISCO');
  const cisco = programmes.filter((p) => p.track === 'CISCO');
  ictWrap.innerHTML = ict.length ? `<div class="pathway pathway-ict">${ict.map(programmeCard).join('')}</div>` : '<div class="state-msg">No ICT programmes are listed yet.</div>';
  if (cisco.length) {
    ciscoWrap.innerHTML = `<div class="pathway">${cisco.map(programmeCard).join('')}</div>`;
  } else {
    document.getElementById('cisco').hidden = true;
  }

  document.querySelectorAll('.btn-apply').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.getElementById('apply-programme-code').value = btn.dataset.code;
      document.getElementById('apply-programme-name').textContent = `${btn.dataset.name} (${btn.dataset.code})`;
      // The uniform, and so the employed-student exemption, applies to CTE, CIT and DIT only.
      document.getElementById('employed-field').hidden = !btn.dataset.uniform;
      document.getElementById('apply-employed').checked = false;
      applySection.hidden = false;
      applyConfirm.hidden = true;
      applyForm.hidden = false;
      applySection.scrollIntoView({ behavior: 'smooth', block: 'start' });
      document.getElementById('apply-firstName').focus({ preventScroll: true });
    });
  });
}

/** Turn the chosen photo into a small JPEG (max 1600px) so it uploads quickly on mobile data; PDFs go as they are. */
async function packReceipt(file) {
  const MAX = 1_400_000;
  const toB64 = (blob) => new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(',')[1]);
    r.onerror = () => reject(new Error('The file could not be read.'));
    r.readAsDataURL(blob);
  });
  if (file.type === 'application/pdf') {
    if (file.size > MAX) throw new Error('The PDF is larger than 1.4 MB. Please send a photo instead.');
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
  if (!blob || blob.size > MAX) throw new Error('The photo is too large. Please take a smaller photo.');
  return { mimeType: 'image/jpeg', data: await toB64(blob) };
}

applyForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  applyMsg.hidden = true;
  submitBtn.disabled = true;
  submitBtn.textContent = 'Submitting…';

  const payload = Object.fromEntries(new FormData(applyForm).entries());
  delete payload.on;
  if (document.getElementById('apply-employed').checked && !document.getElementById('employed-field').hidden) payload.isEmployed = true;
  // Drop empty optional fields rather than sending blank strings.
  Object.keys(payload).forEach((k) => { if (payload[k] === '') delete payload[k]; });
  if (payload.dateOfBirth) payload.dateOfBirth = new Date(payload.dateOfBirth).toISOString();
  if (payload.paymentAmount) payload.paymentAmount = Number(payload.paymentAmount);
  delete payload.ack;
  const receiptFile = document.getElementById('apply-receipt').files[0] || null;
  delete payload.receiptFile;

  try {
    const res = await fetch(`${API_BASE}/api/public/apply`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Could not submit your application.');

    // Attach the bank receipt, if one was chosen. The application is already saved, so a failure here is only a warning.
    let receiptNote = '';
    if (receiptFile) {
      try {
        const packed = await packReceipt(receiptFile);
        const rr = await fetch(`${API_BASE}/api/public/receipt`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ referenceId: data.referenceId, email: payload.email, ...packed }),
        });
        const rd = await rr.json().catch(() => ({}));
        if (!rr.ok) throw new Error(rd.error || 'The receipt could not be uploaded.');
        receiptNote = '<p class="ok-note">Your bank receipt was attached.</p>';
      } catch (re) {
        receiptNote = `<p class="warn-note"><strong>Your application is saved, but the receipt was not attached:</strong> ${escapeHtml(re.message)} Please send the receipt to <strong>info@gtmi.edu.gm</strong> quoting your reference.</p>`;
      }
    }

    applyForm.hidden = true;
    applyConfirm.hidden = false;
    const hasPay = Boolean(payload.paymentRef) || Boolean(receiptFile);
    applyConfirm.innerHTML = `
      <h3>Application received</h3>
      <p>Thank you, ${escapeHtml(payload.firstName)}. Your application to <span class="ref">${escapeHtml(document.getElementById('apply-programme-name').textContent)}</span> is in.</p>
      <p>Your reference. <strong>Save it</strong>, you need it to track your place:</p>
      <div class="refbig">${escapeHtml(data.reference || '')}</div>
      ${receiptNote}
      <p>${hasPay ? 'GTMI will check your bank payment against its bank record and confirm your place.' : 'Next: pay at least 50% of the fee into an official GTMI bank account, then send the bank slip reference or a photo of the slip to <strong>info@gtmi.edu.gm</strong> quoting your reference. Never pay cash.'}</p>
      <p><a href="#track" id="goto-track">Track my application</a></p>
    `;
    document.getElementById('track-ref').value = data.reference || '';
    document.getElementById('track-email').value = payload.email;
  } catch (err) {
    applyMsg.hidden = false;
    applyMsg.className = 'form-msg error';
    applyMsg.textContent = err.message;
  } finally {
    submitBtn.disabled = false;
    submitBtn.textContent = 'Submit Application';
  }
});



// ---- Rules shown before payment (GTMI Student Rules and Regulations 2026) ----
function ruleCard(r, key) {
  return `<div class="rule-card ${key ? 'key' : ''}"><h4><span>${escapeHtml(r.title)}</span></h4>
    <p>${escapeHtml(r.text)}</p>${r.appliesTo ? `<span class="rule-for">${escapeHtml(r.appliesTo.join(' · '))} only</span>` : ''}</div>`;
}
async function loadRules() {
  try {
    const res = await fetch(`${API_BASE}/api/public/rules`);
    if (!res.ok) throw new Error();
    const d = await res.json();
    fillContactAndBanks(d);
    const all = [...d.beforeYouPay, ...d.beforeOrientation];
    document.getElementById('rules-pay').innerHTML = all.filter((r) => r.essential).map((r, i) => ruleCard(r, i < 2)).join('');
    const more = all.filter((r) => !r.essential);
    document.getElementById('rules-more').innerHTML = more.map((r) => ruleCard(r, false)).join('');
    document.querySelector('details.more-rules').hidden = !more.length;
    document.getElementById('rules-note').textContent = d.communicatedAtOrientation;
  } catch {
    document.getElementById('rules-pay').innerHTML = '<div class="state-msg error">Could not load the rules right now. Please ask the admissions office for the Student Rules and Regulations.</div>';
  }
}


// ---- Bank accounts, contact details ----
function fillContactAndBanks(d) {
  const banks = d.bankAccounts || [];
  document.getElementById('banks').innerHTML = banks.map((b) => `<div class="bank"><small>${escapeHtml(b.bank)}</small><div class="num">${escapeHtml(b.number)}</div><button type="button" class="btn-copy" data-copy="${escapeHtml(b.number)}">Copy number</button></div>`).join('');
  document.getElementById('apply-paymentBank').innerHTML = '<option value="">Select the bank</option>' + banks.map((b) => `<option value="${escapeHtml(b.bank)}">${escapeHtml(b.bank)}</option>`).join('');
  document.querySelectorAll('.btn-copy').forEach((btn) => btn.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(btn.dataset.copy); btn.textContent = 'Copied'; } catch { btn.textContent = btn.dataset.copy; }
    setTimeout(() => { btn.textContent = 'Copy number'; }, 1800);
  }));
  const c = d.contact || {};
  if (d.applicationFee) { document.getElementById('appfee-amt').textContent = `D${d.applicationFee}`; document.getElementById('appfee').hidden = false; window.GTMI_FEE = d.applicationFee; }
  window.GTMI_CONTACT = c; window.GTMI_BANKS = d.bankAccounts || [];
  if (c.phone) document.getElementById('f-phone').textContent = `Tel: ${c.phone.join(' / ')}`;
  if (c.landline) { const f = document.getElementById('f-phone'); f.textContent = `Call (no WhatsApp): ${c.landline} · WhatsApp: ${c.phone[1] || ''}`; }
  if (c.whatsapp) { const w = document.getElementById('f-wa'); w.href = `https://wa.me/${c.whatsapp}`; w.hidden = false; }
  if (c.officeHours) {
    document.getElementById('f-hours').textContent = `Office hours: ${c.officeHours}`;
    document.getElementById('hours-text').textContent = c.officeHours; document.getElementById('hours-box').hidden = false;
  }
  if (c.campuses && c.campuses.length) {
    const box = document.getElementById('hours-box'); box.hidden = false;
    box.insertAdjacentHTML('beforeend', '<h3>Our campuses</h3>' + c.campuses.map((k) => `<p><strong>${escapeHtml(k.name)}</strong><br>${escapeHtml(k.address)}<br>Tel: ${escapeHtml(k.phone)}</p>`).join(''));
  }
  if (c.email) {
    ['f-email', 'pay-email'].forEach((id) => { const a = document.getElementById(id); a.textContent = c.email; a.href = `mailto:${c.email}`; });
  }
  if (c.website) document.getElementById('f-web').textContent = c.website;
  if (c.address) document.getElementById('f-address').textContent = c.address;
}

// ---- Live intake strip: classes opening now ----
function renderStrip(programmes) {
  const open = programmes.filter((p) => p.nextClass).map((p) => {
    const c = p.nextClass; const left = Math.max(0, c.needed - c.admitted);
    return `<span><a href="#ict">${escapeHtml(p.code)}</a>: ${c.admitted} of ${c.needed} in${left ? `, <strong>${left} places</strong> to start` : ', start being arranged'}</span>`;
  });
  if (!open.length) return;
  document.getElementById('intake-strip-inner').innerHTML = `<span class="live">Classes forming now</span>${open.join('')}`;
  document.getElementById('intake-strip').hidden = false;
}

// ---- Real totals only; zeros are hidden ----
async function loadStats() {
  try {
    const d = await (await fetch(`${API_BASE}/api/public/stats`)).json();
    const items = [[d.students, 'students enrolled'], [d.graduates, 'graduates'], [d.classesCompleted, 'classes completed'], [d.programmes, 'programmes']].filter(([n]) => Number(n) > 0);
    if (!items.length) return;
    const ul = document.getElementById('stats');
    ul.innerHTML = items.map(([n, l]) => `<li><b>${Number(n).toLocaleString()}</b><span>${l}</span></li>`).join('');
    ul.hidden = false;
  } catch { /* the strip is optional */ }
}

// ---- Graduate stories: only real stories supplied in content/stories.json ----
async function loadStories() {
  try {
    const list = await (await fetch('content/stories.json')).json();
    const real = Array.isArray(list) ? list.filter((x) => x && x.quote && x.name) : [];
    if (!real.length) return;
    document.getElementById('stories').innerHTML = real.map((x) => `<figure class="story"><blockquote>“${escapeHtml(x.quote)}”</blockquote><cite>${escapeHtml(x.name)}${x.programme ? ', ' + escapeHtml(x.programme) : ''}${x.role ? ' · ' + escapeHtml(x.role) : ''}</cite></figure>`).join('');
    document.getElementById('stories-section').hidden = false;
  } catch { /* no stories file: section stays hidden */ }
}

// ---- Track my application ----
document.getElementById('track-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const out = document.getElementById('track-result'); const btn = e.target.querySelector('button');
  btn.disabled = true; out.hidden = false; out.className = 'result'; out.textContent = 'Checking…';
  try {
    const res = await fetch(`${API_BASE}/api/public/track`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reference: document.getElementById('track-ref').value.trim(), email: document.getElementById('track-email').value.trim() }) });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(d.error || 'Could not check right now.');
    out.className = 'result ok';
    out.innerHTML = `<h4>${escapeHtml(d.headline)}</h4><ol class="timeline">${d.stages.map((s) => `<li class="${escapeHtml(s.state)}">${escapeHtml(s.label)}</li>`).join('')}</ol><p>${escapeHtml(d.detail)}</p>`;
  } catch (err) { out.className = 'result bad'; out.innerHTML = `<h4>Not found</h4><p>${escapeHtml(err.message)}</p>`; } finally { btn.disabled = false; }
});

// ---- Verify a transcript ----
async function runVerify(code) {
  const out = document.getElementById('verify-result'); out.hidden = false; out.className = 'result'; out.textContent = 'Checking…';
  try {
    const res = await fetch(`${API_BASE}/api/public/verify/${encodeURIComponent(code)}`);
    const d = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(d.error || 'No GTMI transcript matches that code.');
    const date = d.issuedAt ? new Date(d.issuedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) : '';
    out.className = d.valid ? 'result ok' : 'result bad';
    out.innerHTML = d.valid
      ? `<h4>Genuine GTMI transcript</h4><p><strong>${escapeHtml(d.student)}</strong><br>${escapeHtml(d.programme)}<br>Serial ${escapeHtml(d.serial)} · issued ${escapeHtml(date)}</p>`
      : `<h4>This transcript has been withdrawn</h4><p>Serial ${escapeHtml(d.serial)} is no longer valid. Contact GTMI to confirm the current record.</p>`;
  } catch (err) { out.className = 'result bad'; out.innerHTML = `<h4>Not verified</h4><p>${escapeHtml(err.message)} Check the code and try again, or contact GTMI.</p>`; }
}
document.getElementById('verify-form').addEventListener('submit', (e) => { e.preventDefault(); runVerify(document.getElementById('verify-code').value.trim()); });
const verifyParam = new URLSearchParams(location.search).get('verify');
if (verifyParam) { document.getElementById('verify-code').value = verifyParam; runVerify(verifyParam); }

loadCatalog();
loadRules();
loadStats();
loadStories();

// ---- Fees at a glance, built from the live catalogue ----
function renderFees(programmes) {
  const rows = programmes.filter((p) => p.fee).map((p) => `<tr><td><strong>${escapeHtml(p.code)}</strong><span class="hide-sm"> · ${escapeHtml(p.name)}</span></td><td>${p.durationMonths ? p.durationMonths + ' months' : '-'}</td><td class="amt">${Number(p.fee.amount).toLocaleString()} ${escapeHtml(p.fee.currency)}</td><td class="amt hide-sm">${p.minimumPayment ? Number(p.minimumPayment.amount).toLocaleString() + ' ' + escapeHtml(p.minimumPayment.currency) : '-'}</td></tr>`);
  document.getElementById('fees-glance').innerHTML = rows.length
    ? `<table class="glance"><caption>Fees at a glance</caption><thead><tr><th>Programme</th><th>Duration</th><th>Fee</th><th class="hide-sm">Pay to secure your place (${programmes.find((p) => p.minimumPayment)?.minimumPayment.percent || 50}%)</th></tr></thead><tbody>${rows.join('')}</tbody></table>` : '';
}

// ---- Sample transcript tabs, years since 1991 ----
document.querySelectorAll('.tab').forEach((t) => t.addEventListener('click', () => {
  document.querySelectorAll('.tab').forEach((x) => x.classList.toggle('on', x === t));
  const img = document.getElementById('tx-img'); img.src = t.dataset.img; img.alt = t.dataset.alt;
}));
document.getElementById('years-since').textContent = String(new Date().getFullYear() - 1991);


// ---- Print the application form (blank, or with what has been typed so far) ----
document.getElementById('print-form')?.addEventListener('click', () => {
  const v = (id) => (document.getElementById(id)?.value || '').trim();
  const line = (label, value, wide) => `<div class="f ${wide ? 'w' : ''}"><span class="l">${label}</span><span class="v">${escapeHtml(value) || '&nbsp;'}</span></div>`;
  const c = window.GTMI_CONTACT || {};
  const banks = (window.GTMI_BANKS || []).map((b) => `${escapeHtml(b.bank)}: ${escapeHtml(b.number)}`).join(' | ');
  const prog = document.getElementById('apply-programme-name')?.textContent.trim() || '';
  const dob = v('apply-dateOfBirth') ? new Date(v('apply-dateOfBirth')).toLocaleDateString('en-GB') : '';
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>GTMI application form</title><style>
  @page { size: A4; margin: 14mm }
  body { font: 12px/1.4 Arial, sans-serif; color: #111; margin: 0 }
  header { display: flex; gap: 14px; align-items: center; border-bottom: 2px solid #111; padding-bottom: 8px }
  header img { height: 62px } h1 { font-size: 15px; margin: 0 } .sub { font-size: 10.5px; color: #333 }
  .box { margin-left: auto; width: 32mm; height: 40mm; border: 1px dashed #555; display: grid; place-items: center; text-align: center; font-size: 10px; color: #444; padding: 4px }
  .grid { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 10px 14px; margin-top: 12px }
  .f { display: flex; flex-direction: column } .w { grid-column: span 3 } .h2 { grid-column: span 2 }
  .l { font-size: 9.5px; font-weight: 700; text-transform: uppercase; letter-spacing: .03em }
  .v { border-bottom: 1px solid #111; min-height: 20px; padding: 2px 0; font-size: 12.5px }
  h2 { font-size: 11px; text-transform: uppercase; margin: 16px 0 0; border-bottom: 1px solid #999 }
  .note { margin-top: 12px; font-size: 10.5px; border: 1px solid #999; padding: 6px 8px }
  .sign { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 20px; margin-top: 34px; text-align: center; font-size: 10px }
  .sign div { border-top: 1px solid #111; padding-top: 3px }
  @media screen { body { max-width: 800px; margin: 16px auto; padding: 0 12px } }
  </style></head><body>
  <header><img src="${location.origin}/img/gtmi-logo.png" alt=""><div><h1>GAMBIA TELECOMMUNICATIONS &amp; MULTIMEDIA INSTITUTE (GTMI)</h1>
  <div class="sub">TRAINING APPLICATION FORM</div>
  <div class="sub">${escapeHtml(c.address || 'Kanifing Institutional Area, Kanifing North, The Gambia')} &middot; Tel: ${escapeHtml((c.phone || []).join(' / '))} &middot; ${escapeHtml(c.email || 'info@gtmi.edu.gm')} &middot; ${escapeHtml(c.website || 'www.gtmi.gm')}</div>
  <div class="sub">APPLICATION FEE: D${window.GTMI_FEE || 200} (non-refundable), paid with your tuition.</div>
  <div class="sub">Pay only at the bank (no cash): ${banks}</div></div>
  <div class="box">Stick one passport-size coloured photo here</div></header>
  <div class="note">Complete this form in BLOCK LETTERS. Provide one (1) passport-size coloured photo and certified copies of your academic or professional certificates.</div>
  <h2>1. Personal details</h2>
  <div class="grid">${line('Surname *', v('apply-lastName'))}${line('First name *', v('apply-firstName'))}${line('Middle name / initials', v('apply-middleName'))}
  ${line('Sex *', v('apply-gender'))}${line('Date of birth *', dob)}${line('Telephone *', v('apply-phone'))}
  ${line('Email', v('apply-email'), true)}${line('Address *', v('apply-address'), true)}${line('Occupation', v('apply-occupation'), true)}</div>
  <h2>2. Academic qualification</h2>
  <div class="grid">${line('School(s) attended, year from / to, certificate or diploma', v('apply-qualification'), true)}${line('', '', true)}</div>
  <h2>3. Sponsor (if sponsored by employer, charity or other)</h2>
  <div class="grid">${line('Sponsor name and address', v('apply-sponsor'), true)}</div>
  <h2>4. Next of kin</h2>
  <div class="grid">${line('Name', v('apply-kin'), false).replace('class="f ', 'class="f h2 ')}${line('Telephone', v('apply-kinPhone'))}</div>
  <h2>5. Programme *</h2>
  <div class="grid">${line('Programme applied for', prog, true)}</div>
  <div class="sign"><div>Admissions officer</div><div>Applicant signature</div><div>Date</div></div>
  <script>window.onload = () => setTimeout(() => window.print(), 300)<\/script></body></html>`;
  const w = window.open('', '_blank');
  if (!w) { alert('Allow pop-ups for this page, then press Print again.'); return; }
  w.document.open(); w.document.write(html); w.document.close();
});
