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

// Simple line icons (original artwork) for each programme card: a badge next to the code and a faint watermark.
const PROG_ICONS = {
  CTE: '<rect x="4" y="5" width="16" height="11" rx="1.5"/><path d="M2 19h20"/>',
  CIT: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>',
  DIT: '<path d="M8 8l-4 4 4 4M16 8l4 4-4 4M13.5 5l-3 14"/>',
  ITE: '<rect x="7" y="7" width="10" height="10" rx="1.5"/><path d="M9 3v4M15 3v4M9 17v4M15 17v4M3 9h4M3 15h4M17 9h4M17 15h4"/>',
  CCNA: '<circle cx="12" cy="5" r="2.2"/><circle cx="5" cy="19" r="2.2"/><circle cx="19" cy="19" r="2.2"/><path d="M12 7.2v4.3M12 11.5L5.8 17M12 11.5l6.2 5.5"/>',
  VED: '<rect x="3" y="6" width="13" height="12" rx="2"/><path d="M16 10l5-3v10l-5-3z"/>',
  GRD: '<path d="M12 3l7 8-7 10-7-10z"/><circle cx="12" cy="11" r="1.6"/><path d="M12 12.6V21"/>',
  MMD: '<rect x="3" y="4" width="18" height="16" rx="2.5"/><path d="M10 9l5 3-5 3z"/>',
  CYS: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/><path d="M9 12l2.2 2.2L15.5 10"/>',
  FSW: '<path d="M12 3l9 5-9 5-9-5z"/><path d="M3 12.5l9 5 9-5M3 16.5l9 5 9-5"/>',
  CHM: '<path d="M14.7 6.3a4 4 0 0 0-5 5L3.5 17.5a2 2 0 0 0 3 3l6.2-6.2a4 4 0 0 0 5-5l-2.4 2.4-2.1-.6-.6-2.1z"/>',
};
const PROG_ICON_DEFAULT = '<path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z"/><path d="M4 19V5"/>';
function progIcon(code, cls) {
  const g = PROG_ICONS[code] || PROG_ICON_DEFAULT;
  if (cls === 'prog-watermark') {
    // Centre emblem: dotted ring, solid ring and the programme icon in the middle.
    return `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width=".45" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="11.4" stroke-dasharray=".2 1.1"/><circle cx="12" cy="12" r="9.3"/><circle cx="12" cy="12" r="7.2" fill="currentColor" fill-opacity=".10" stroke="none"/><g transform="translate(6.6 6.6) scale(.45)" stroke-width="1.5">${g}</g></svg>`;
  }
  return `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${g}</svg>`;
}

// Three rising bars showing where a programme sits on the CTE > CIT > DIT pathway.
function levelSteps(level) {
  if (!level) return '';
  return `<span class="level-steps" role="img" aria-label="Level ${level} of 3">${[1, 2, 3].map((n) => `<i class="${n <= level ? 'on' : ''}" style="height:${6 + n * 4}px"></i>`).join('')}</span>`;
}

function programmeCard(p) {
  const meta = [
    p.durationMonths ? `${p.durationMonths} months` : 'Duration on request',
    p.curriculum
      ? `${p.curriculum.length} course${p.curriculum.length === 1 ? '' : 's'} · ${p.curriculum.reduce((n, c) => n + c.modules, 0)} modules`
      : `${(p.modules || []).length} module${(p.modules || []).length === 1 ? '' : 's'}`,
  ];
  return `
  <article class="prog-card" data-code="${escapeHtml(p.code)}">
    ${progIcon(p.code, 'prog-watermark')}
    ${p.levelLabel ? `<div class="level-tag">${levelSteps(p.level)}${escapeHtml(p.levelLabel)}</div>` : ''}
    <div class="prog-head">${/^(ITE|CCNA)$/.test(p.code) ? '<img class="prog-badge prog-badge-logo" src="img/cisco-networking-academy.png" alt="Cisco Networking Academy" width="54" height="54">' : progIcon(p.code, 'prog-badge')}<span class="prog-code">${escapeHtml(p.code)}</span></div>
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
    <button class="btn-apply" data-code="${escapeHtml(p.code)}" data-name="${escapeHtml(p.name)}" data-uniform="${p.uniform ? '1' : ''}" data-fee="${p.admissionFee ? '1' : ''}" data-entry="${p.entry ? encodeURIComponent(JSON.stringify({ text: p.entry.text, label: p.entry.proofLabel, required: p.entry.proofRequired, requires: p.entry.requires })) : ''}">Apply to ${escapeHtml(p.code)}</button>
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
      let entry = null;
      try { entry = btn.dataset.entry ? JSON.parse(decodeURIComponent(btn.dataset.entry)) : null; } catch { entry = null; }
      currentProgramme = { code: btn.dataset.code, requires: entry ? entry.requires : null, admissionFee: btn.dataset.fee === '1' };
      const pf = document.getElementById('prior-field');
      const ps = document.getElementById('apply-priorStudy');
      pf.hidden = !currentProgramme.requires;
      ps.required = Boolean(currentProgramme.requires); ps.value = '';
      if (currentProgramme.requires) {
        document.getElementById('prior-req').textContent = `Entry requirement: ${entry.text}`;
        document.querySelector('label[for="apply-priorStudy"]').textContent = `Where did you complete ${currentProgramme.requires}? *`;
      }
      refreshFeeBox();
      renderChecklist();
      applySection.hidden = false;
      applyConfirm.hidden = true;
      applyForm.hidden = false;
      applySection.scrollIntoView({ behavior: 'smooth', block: 'start' });
      document.getElementById('apply-firstName').focus({ preventScroll: true });
    });
  });
}

// Which programmes need the application fee (the server decides; this only shows or hides the fee box).
let currentProgramme = { code: '', requires: null, admissionFee: false };
function feeApplies() {
  return currentProgramme.admissionFee || document.getElementById('apply-priorStudy').value === 'ELSEWHERE';
}
function refreshFeeBox() {
  const on = feeApplies();
  document.getElementById('fee-box').hidden = !on;
  document.getElementById('nofee-note').hidden = on;
}
document.getElementById('apply-priorStudy').addEventListener('change', () => {
  const away = document.getElementById('apply-priorStudy').value === 'ELSEWHERE';
  document.getElementById('away-box').hidden = !away;
  ['apply-priorInstitution', 'apply-away-transcript', 'apply-away-certificate'].forEach((id) => { document.getElementById(id).required = away; });
  refreshFeeBox(); renderChecklist();
});

const waSame = document.getElementById('apply-wa-same');
if (waSame) waSame.addEventListener('change', () => {
  const other = document.getElementById('wa-other'), inp = document.getElementById('apply-whatsapp');
  other.hidden = waSame.checked; inp.required = !waSame.checked;
  if (!waSame.checked) inp.focus();
});

// What this applicant will need to upload in Step 2, shown before they start.
function renderChecklist() {
  const box = document.getElementById('step1-checklist'); if (!box) return;
  const now = [], next = [];
  if (feeApplies()) now.push(['Photo of your application fee slip or receipt screenshot', `D${window.GTMI_FEE || 200}, paid into a GTMI bank account. Upload the slip or a screenshot of the receipt on this page.`]);
  else now.push(['Your name, email and phone', 'No application fee applies to you. You will get your application code straight away.']);
  const awayCl = document.getElementById('apply-priorStudy').value === 'ELSEWHERE';
  if (awayCl) now.push(['Your transcript and certificate', `From the institution where you completed ${currentProgramme.requires}. You will then attend an Admissions Interview with the Head of Academic Affairs.`]);
  else if (currentProgramme.requires) {
    next.push(['Your studies before this programme', `${currentProgramme.requires} with the pass mark of 80. Studied it at GTMI? Nothing to upload. Studied elsewhere? Upload your transcript and certificate; you will then attend an Admissions Interview.`]);
  } else if (currentProgramme.code) {
    next.push(['Your entry qualification', 'A clear copy of the certificate or result that meets the entry requirement.']);
  }
  next.push(['A passport-size coloured photo', 'Upload it with your details.']);
  next.push(['Your tuition bank slip', 'At least 50% of the fee.']);
  const list = (arr, off) => `<ul>${arr.map(([t, d], i) => `<li><b>${i + 1 + off}</b><span><strong>${escapeHtml(t)}</strong><small>${escapeHtml(d)}</small></span></li>`).join('')}</ul>`;
  const name = escapeHtml((document.getElementById('apply-programme-name').textContent || '').trim());
  box.innerHTML = `<h4>Your documents for ${name}</h4>
    <div class="cl-group now"><span class="cl-tag">This page: Step 1</span>${list(now, 0)}</div>
    <div class="cl-group next"><span class="cl-tag">Step 2: after you receive your application code</span>${list(next, 0)}</div>`;
}

// ---- Step 2 helpers: academic qualification rows, passport photo preview ----
const qualRows = document.getElementById('qual-rows');
function addQualRow() {
  if (!qualRows || qualRows.children.length >= 4) return;
  const n = qualRows.children.length + 1;
  const d = document.createElement('div'); d.className = 'qual-row';
  d.innerHTML = `<div class="field"><label for="q-school-${n}">School attended</label><input id="q-school-${n}" maxlength="80"></div>
    <div class="field"><label for="q-from-${n}">Year from</label><input id="q-from-${n}" inputmode="numeric" maxlength="4" placeholder="2018"></div>
    <div class="field"><label for="q-to-${n}">Year to</label><input id="q-to-${n}" inputmode="numeric" maxlength="4" placeholder="2021"></div>
    <div class="field"><label for="q-cert-${n}">Certificate or diploma</label><input id="q-cert-${n}" maxlength="80"></div>`;
  qualRows.appendChild(d);
  document.getElementById('qual-add').hidden = qualRows.children.length >= 4;
}
if (qualRows) { addQualRow(); document.getElementById('qual-add').addEventListener('click', addQualRow); }
function qualificationText() {
  return [...(qualRows ? qualRows.children : [])].map((r) => {
    const v = (sel) => (r.querySelector(sel).value || '').trim();
    const school = v('[id^=q-school]'), from = v('[id^=q-from]'), to = v('[id^=q-to]'), cert = v('[id^=q-cert]');
    if (!school && !cert) return '';
    return `${school}${from || to ? ` (${from || '?'}-${to || '?'})` : ''}${cert ? `: ${cert}` : ''}`;
  }).filter(Boolean).join('; ');
}
const photoIn = document.getElementById('apply-doc-photo');
if (photoIn) photoIn.addEventListener('change', () => {
  const img = document.getElementById('photo-preview'), f = photoIn.files[0], hint = document.getElementById('photo-hint');
  if (!f) { img.hidden = true; return; }
  if (img.dataset.url) URL.revokeObjectURL(img.dataset.url);
  img.dataset.url = URL.createObjectURL(f); img.src = img.dataset.url; img.hidden = false;
  hint.textContent = `${f.name} chosen. Check that your face is clear.`;
});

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
  if (!/^image\//.test(file.type)) throw new Error('Please choose a picture (JPG, PNG, WEBP, GIF, BMP or similar) or a PDF.');
  let bmp;
  try { bmp = await createImageBitmap(file); } catch { throw new Error('This browser cannot open that picture format (for example HEIC). Please take a screenshot of it, or save it as JPG or PNG, and try again.'); }
  const scale = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bmp.width * scale); canvas.height = Math.round(bmp.height * scale);
  canvas.getContext('2d').drawImage(bmp, 0, 0, canvas.width, canvas.height);
  let q = 0.8; let blob;
  do { blob = await new Promise((res) => canvas.toBlob(res, 'image/jpeg', q)); q -= 0.15; } while (blob && blob.size > MAX && q > 0.3);
  if (!blob || blob.size > MAX) throw new Error('The photo is too large. Please take a smaller photo.');
  return { mimeType: 'image/jpeg', data: await toB64(blob) };
}

/** Upload one file for an application. The application is already saved, so a failure here is only a warning. */
async function uploadDoc(path, referenceId, email, kind, file) {
  const packed = await packReceipt(file);
  const r = await fetch(`${API_BASE}${path}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ referenceId, email, ...(kind ? { kind } : {}), ...packed }),
  });
  if (!r.ok) throw new Error(((await r.json().catch(() => ({}))).error) || 'upload failed');
}

// ---- Step 1: open the application (and pay the application fee where one applies) ----
applyForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  applyMsg.hidden = true;
  const feeFile = document.getElementById('apply-feeReceipt').files[0] || null;
  const fee = feeApplies();
  if (fee && !feeFile && !document.getElementById('apply-feeRef').value.trim()) {
    applyMsg.hidden = false; applyMsg.className = 'form-msg error';
    applyMsg.textContent = 'Upload a photo of the bank slip for the application fee. You can also upload a screenshot of the receipt, or enter its reference.';
    return;
  }
  const awayNow = document.getElementById('apply-priorStudy').value === 'ELSEWHERE' && !document.getElementById('prior-field').hidden;
  const trFile = awayNow ? document.getElementById('apply-away-transcript').files[0] : null;
  const ceFile = awayNow ? document.getElementById('apply-away-certificate').files[0] : null;
  if (awayNow && (!trFile || !ceFile)) {
    applyMsg.hidden = false; applyMsg.className = 'form-msg error';
    applyMsg.textContent = 'Upload both your transcript and your certificate from the previous institution.';
    return;
  }
  submitBtn.disabled = true;
  submitBtn.textContent = 'Submitting…';
  const payload = Object.fromEntries(new FormData(applyForm).entries());
  delete payload.ack;
  payload.whatsapp = document.getElementById('apply-wa-same').checked ? payload.phone : payload.whatsapp;
  if (!fee) { delete payload.feeBank; delete payload.feeRef; }
  Object.keys(payload).forEach((k) => { if (payload[k] === '') delete payload[k]; });
  try {
    const res = await fetch(`${API_BASE}/api/public/start`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Could not start your application.');

    let note = '';
    if (data.feeRequired && feeFile) {
      try { await uploadDoc('/api/public/document', data.referenceId, payload.email, 'FEE_RECEIPT', feeFile); note = '<p class="ok-note">Your fee slip was attached.</p>'; }
      catch (de) { note = `<p class="warn-note"><strong>Your application is open, but the slip was not attached:</strong> ${escapeHtml(de.message)} Please email a photo of it to <strong>info@gtmi.edu.gm</strong>. Quote your reference.</p>`; }
    }
    if (awayNow) {
      const sent = [];
      for (const [kind, f, label] of [['TRANSCRIPT', trFile, 'transcript'], ['CERTIFICATE', ceFile, 'certificate']]) {
        try { await uploadDoc('/api/public/document', data.referenceId, payload.email, kind, f); sent.push(label); }
        catch (de) { note += `<p class="warn-note"><strong>Your ${label} was not attached:</strong> ${escapeHtml(de.message)} You can upload it again in Step 2.</p>`; }
      }
      if (sent.length) note += `<p class="ok-note">Your ${sent.join(' and ')} ${sent.length > 1 ? 'were' : 'was'} attached.</p>`;
    }
    applyForm.hidden = true;
    applyConfirm.hidden = false;
    const progName = escapeHtml(document.getElementById('apply-programme-name').textContent);
    applyConfirm.innerHTML = `
      <h3>${data.feeRequired ? 'Step 1 received' : 'Step 1 done'}</h3>
      <p>Thank you, ${escapeHtml(payload.firstName)}. Your application to <span class="ref">${progName}</span> is open.</p>
      <p>Your reference. <strong>Save it</strong>, you need it to track your application:</p>
      <div class="refbig">${escapeHtml(data.reference || '')}</div>
      ${note}
      ${data.feeRequired
        ? `<p><strong>What happens next:</strong> GTMI staff check your application fee slip (D${data.fee}). When it is accepted you receive your <strong>application code</strong> by email and WhatsApp. Then open <a href="#continue">Continue my application</a> to finish Step 2.</p>`
        : `<p>No application fee applies to you. Your <strong>application code</strong>:</p><div class="refbig">${escapeHtml(data.code || '')}</div><p>Write it down. <a href="#continue" id="goto-continue">Continue to Step 2</a>.</p>`}
      ${payload.priorStudy === 'ELSEWHERE' ? '<p class="warn-note"><strong>You studied the previous programme elsewhere.</strong> GTMI will review your transcript and certificate. Then GTMI will invite you to an Admissions Interview with the Head of Academic Affairs. You will see the date on this page.</p>' : ''}
      <p><a href="#track" id="goto-track">Track my application</a></p>`;
    document.getElementById('track-ref').value = data.reference || '';
    document.getElementById('track-email').value = payload.email;
    document.getElementById('code-email').value = payload.email;
    if (data.code) document.getElementById('code-code').value = data.code;
  } catch (err) {
    applyMsg.hidden = false; applyMsg.className = 'form-msg error'; applyMsg.textContent = err.message;
  } finally {
    submitBtn.disabled = false; submitBtn.textContent = 'Start my application';
  }
});

// ---- Step 2: enter the code, then complete the application ----
const codeForm = document.getElementById('code-form');
const completeForm = document.getElementById('complete-form');
let session = null; // what the server returned when the code was accepted
codeForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const msg = document.getElementById('code-msg'); msg.hidden = true;
  const btn = document.getElementById('code-btn'); btn.disabled = true; btn.textContent = 'Checking…';
  try {
    const res = await fetch(`${API_BASE}/api/public/continue`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: document.getElementById('code-email').value.trim(), code: document.getElementById('code-code').value.trim() }) });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(d.error || 'That code did not work.');
    session = { ...d, email: document.getElementById('code-email').value.trim(), code: document.getElementById('code-code').value.trim() };
    const entry = d.programme.entry;
    const away = d.priorStudy === 'ELSEWHERE';
    const hasPrev = Boolean(entry && entry.requires);
    document.getElementById('complete-who').textContent = `${[d.firstName, d.middleName, d.lastName].filter(Boolean).join(' ')}, applying to ${d.programme.name} (${d.programme.code}). Reference ${d.reference}.`;
    const ef = document.getElementById('entry-field'); const qf = document.getElementById('apply-doc-qualification');
    ef.hidden = !entry || hasPrev;
    qf.required = Boolean(entry && entry.proofRequired && !hasPrev);
    if (entry && !hasPrev) { document.getElementById('entry-req').textContent = `Entry requirement: ${entry.text}`; document.getElementById('entry-label').textContent = entry.proofLabel; document.getElementById('entry-star').hidden = !entry.proofRequired; }
    document.getElementById('prior-docs').hidden = !away;
    document.getElementById('employed-field').hidden = !d.programme.uniform;
    codeForm.hidden = true;
    completeForm.hidden = false;
    completeForm.scrollIntoView({ behavior: 'smooth', block: 'start' });
  } catch (err) { msg.hidden = false; msg.className = 'form-msg error'; msg.textContent = err.message; }
  finally { btn.disabled = false; btn.textContent = 'Open my application'; }
});

completeForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const msg = document.getElementById('complete-msg'); msg.hidden = true;
  const btn = document.getElementById('complete-btn'); btn.disabled = true; btn.textContent = 'Submitting…';
  const payload = Object.fromEntries(new FormData(completeForm).entries());
  delete payload.receiptFile; delete payload.on;
  const qual = qualificationText(); if (qual) payload.qualification = qual.slice(0, 600);
  const sp = [document.getElementById('apply-sponsorName').value.trim(), document.getElementById('apply-sponsorAddress').value.trim()].filter(Boolean).join(', ');
  if (sp) payload.sponsor = sp.slice(0, 600);
  if (document.getElementById('apply-employed').checked && !document.getElementById('employed-field').hidden) payload.isEmployed = true;
  Object.keys(payload).forEach((k) => { if (payload[k] === '') delete payload[k]; });
  if (payload.dateOfBirth) payload.dateOfBirth = new Date(payload.dateOfBirth).toISOString();
  if (payload.paymentAmount) payload.paymentAmount = Number(payload.paymentAmount);
  try {
    // Files go first: the server only accepts Step 2 once the documents and the tuition slip are on file.
    const files = [
      ['/api/public/receipt', null, 'apply-receipt', 'tuition slip'],
      ['/api/public/document', 'QUALIFICATION', 'apply-doc-qualification', 'entry qualification'],
      ['/api/public/document', 'TRANSCRIPT', 'apply-doc-transcript', 'transcript'],
      ['/api/public/document', 'CERTIFICATE', 'apply-doc-certificate', 'certificate'],
      ['/api/public/document', 'ID', 'apply-doc-id', 'ID'],
      ['/api/public/document', 'PHOTO', 'apply-doc-photo', 'photo'],
    ];
    for (const [path, kind, id, name] of files) {
      const f = document.getElementById(id).files[0];
      if (!f) continue;
      try { await uploadDoc(path, session.referenceId, session.email, kind, f); } catch (de) { throw new Error(`The ${name} could not be uploaded (${de.message}). Nothing was submitted, so you can try again.`); }
    }
    const res = await fetch(`${API_BASE}/api/public/complete`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...payload, referenceId: session.referenceId, email: session.email, code: session.code }) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Could not submit your application.');
    const failures = [];
    completeForm.hidden = true;
    const out = document.getElementById('complete-confirm'); out.hidden = false;
    out.innerHTML = `
      <h3>Application submitted</h3>
      <p>Thank you, ${escapeHtml(session.firstName)}. Your application is complete. Reference: <strong>${escapeHtml(data.reference || session.reference)}</strong>.</p>
      ${failures.length ? `<p class="warn-note"><strong>Some files were not attached</strong> (${escapeHtml(failures.join('; '))}). Please email them to <strong>info@gtmi.edu.gm</strong>. Quote your reference.</p>` : '<p class="ok-note">All your files were attached.</p>'}
      <p>${session.priorStudy === 'ELSEWHERE' ? 'GTMI will invite you to an Admissions Interview with the Head of Academic Affairs. You will see the date on this page. ' : ''}GTMI verifies your tuition payment and places you in a class group. You can follow every step under <a href="#track">Track my application</a>.</p>`;
    document.getElementById('track-ref').value = data.reference || session.reference;
    document.getElementById('track-email').value = session.email;
  } catch (err) { msg.hidden = false; msg.className = 'form-msg error'; msg.textContent = err.message; }
  finally { btn.disabled = false; btn.textContent = 'Submit my application'; }
});

// ---- Rules shown before payment (GTMI Student Rules and Regulations 2026) ----
function ruleCard(r, key) {
  return `<div class="rule-card ${key ? 'key' : ''}"><span class="rule-n" aria-hidden="true"></span><h3><span>${escapeHtml(r.title)}</span></h3>
    <p>${escapeHtml(r.text)}</p>${r.appliesTo ? `<span class="rule-for">${escapeHtml(r.appliesTo.join(' · '))} only</span>` : ''}</div>`;
}
async function loadRules() {
  try {
    const res = await fetch(`${API_BASE}/api/public/rules`);
    if (!res.ok) throw new Error();
    const d = await res.json();
    try { fillContactAndBanks(d); } catch (e) { console.error('contact block', e); }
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
const BANK_LOGOS = { gtb: 'img/banks/gtb.png', tbl: 'img/banks/tbl.png', ecobank: 'img/banks/ecobank.png', access: 'img/banks/access.png' };
function bankKey(n) { const t = String(n).toLowerCase(); return /gtb|guarantee/.test(t) ? 'gtb' : /trust/.test(t) ? 'tbl' : /eco/.test(t) ? 'ecobank' : /access/.test(t) ? 'access' : 'bank'; }
function bankMono(n) { const m = { gtb: 'GTB', tbl: 'TBL', ecobank: 'eco', access: 'A', bank: '$' }; return m[bankKey(n)]; }
function fillContactAndBanks(d) {
  const banks = d.bankAccounts || [];
  document.getElementById('banks').innerHTML = banks.map((b) => {
    const k = bankKey(b.bank);
    // Official logos: add the image files to frontend/img/banks/ and list them in BANK_LOGOS below.
    return `<div class="bank" data-bank="${k}">${BANK_LOGOS[k] ? `<img class="bank-logo" src="${BANK_LOGOS[k]}" alt="${escapeHtml(b.bank)} logo" width="120" height="46">` : `<span class="bank-mono" aria-hidden="true">${escapeHtml(bankMono(b.bank))}</span>`}<small>${escapeHtml(b.bank)}</small>${b.branch ? `<span class="bank-branch">${escapeHtml(b.branch)}</span>` : ''}<div class="num">${escapeHtml(b.number)}</div><button type="button" class="btn-copy" data-copy="${escapeHtml(b.number)}" aria-label="Copy ${escapeHtml(b.bank)} account number">Copy number</button></div>`;
  }).join('');
  ['apply-paymentBank', 'apply-feeBank'].forEach((id) => { document.getElementById(id).innerHTML = '<option value="">Select the bank</option>' + banks.map((b) => `<option value="${escapeHtml(b.bank)}">${escapeHtml(b.bank)}</option>`).join(''); });
  document.querySelectorAll('.btn-copy').forEach((btn) => btn.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(btn.dataset.copy); btn.textContent = 'Copied'; } catch { btn.textContent = btn.dataset.copy; }
    setTimeout(() => { btn.textContent = 'Copy number'; }, 1800);
  }));
  const c = d.contact || {};
  const $ = (id) => document.getElementById(id);
  if (d.applicationFee) { if ($('appfee-amt')) $('appfee-amt').textContent = `D${d.applicationFee}`; if ($('appfee')) $('appfee').hidden = false; if ($('fee-amt')) $('fee-amt').textContent = `D${d.applicationFee}`; window.GTMI_FEE = d.applicationFee; }
  window.GTMI_CONTACT = c; window.GTMI_BANKS = d.bankAccounts || [];
  if ($('fh-contact') && d.contact) { const c0 = d.contact; $('fh-contact').textContent = ['Tel: ' + [c0.landline, ...(c0.phone || [])].filter((n, i, a) => n && a.indexOf(n) === i).join(' / '), c0.website ? 'Website: ' + c0.website : '', c0.email || ''].filter(Boolean).join(' | '); }
  if ($('fh-banks')) $('fh-banks').textContent = 'Pay through any of these banks: ' + (d.bankAccounts || []).map((b) => `${b.bank} ${b.number}`).join(' | ');
  const tel = (n) => `tel:${String(n).replace(/[^\d+]/g, '')}`;
  if ($('f-phone')) {
    const nums = [...(c.landline ? [c.landline] : []), ...(c.phone || [])].filter((n, i, a) => a.indexOf(n) === i);
    $('f-phone').innerHTML = nums.map((n) => `<a href="${tel(n)}">${escapeHtml(n)}</a>`).join(' · ');
  }
  if ($('f-wa')) $('f-wa').hidden = true;
  if ($('f-hours') && c.officeHours) $('f-hours').textContent = `Office hours: ${c.officeHours}`;
  if (c.email) ['f-email', 'pay-email'].forEach((id) => { const a = $(id); if (a) { a.textContent = c.email; a.href = `mailto:${c.email}`; } });
  if (c.website && $('f-web')) $('f-web').textContent = c.website;
  if (c.address && $('f-address')) $('f-address').textContent = c.address;
  renderVisitCards(c);
}

// Office hours, campuses and ways to reach GTMI, drawn as cards.
function renderVisitCards(c) {
  const box = document.getElementById('hours-box');
  if (!box) return;
  const tel = (n) => `tel:${String(n).replace(/[^\d+]/g, '')}`;
  const hours = (c.officeHours || '').split('·').map((x) => x.trim()).filter(Boolean);
  const rows = hours.map((h) => {
    const m = /^(.*?)\s+(\d.*|closed)$/i.exec(h);
    const day = m ? m[1] : h, time = m ? m[2] : '';
    return `<li class="${/closed/i.test(h) ? 'is-closed' : ''}"><span>${escapeHtml(day.replace(/ and /g, ' & '))}</span><strong>${escapeHtml(time || 'Closed')}</strong></li>`;
  }).join('');
  const campuses = (c.campuses || []).map((k, i) => `
    <article class="visit-card campus">
      <span class="vc-badge">${i === 0 ? 'Main campus' : 'Campus'}</span>
      <h4>${escapeHtml(k.name.replace(/\s*\(main campus\)/i, ''))}</h4>
      <p class="vc-addr"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 22s7-6.2 7-12a7 7 0 1 0-14 0c0 5.8 7 12 7 12Z"/><circle cx="12" cy="10" r="2.5"/></svg>${escapeHtml(k.address)}</p>
      <a class="vc-call" href="${tel(k.phone)}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2Z"/></svg>${escapeHtml(k.phone)}</a>
    </article>`).join('');
  const reach = [
    c.email ? `<a class="vc-link" href="mailto:${escapeHtml(c.email)}">${escapeHtml(c.email)}</a>` : '',
    ...(c.landline ? [`<a class="vc-link" href="${tel(c.landline)}">${escapeHtml(c.landline)} <small>calls only</small></a>`] : []),
    ...(c.phone || []).filter((n) => n !== c.landline).map((n) => `<a class="vc-link" href="${tel(n)}">${escapeHtml(n)}</a>`),
  ].filter(Boolean).join('');
  box.className = 'visit';
  box.innerHTML = `<h3 class="visit-title">Visit us or get in touch</h3>
    <div class="visit-grid">
      <article class="visit-card hours"><span class="vc-badge">Office hours</span><h4>When we are open</h4><ul class="hours-list">${rows}</ul></article>
      ${campuses}
      <article class="visit-card reach"><span class="vc-badge">Contact</span><h4>Call or write</h4><div class="vc-links">${reach}</div></article>
    </div>`;
  box.hidden = false;
  renderFindUs(box, c);
}

// "How to find us": a map that loads only when tapped (no Google request until then) plus directions links.
function renderFindUs(box, c) {
  const list = (c.campuses || []).filter((k) => k.address);
  if (!list.length) return;
  const q = (k) => `${k.name.replace(/\s*\(main campus\)/i, '')}, ${k.address}`.replace(/\s+/g, ' ');
  const old = box.querySelector('#find-us'); if (old) old.remove();
  const sec = document.createElement('section');
  sec.id = 'find-us'; sec.className = 'find-us';
  sec.innerHTML = `<h3 class="visit-title">Finding us</h3>
    <div class="fu-tabs" role="tablist">${list.map((k, i) => `<button type="button" role="tab" class="fu-tab${i ? '' : ' on'}" data-i="${i}">${escapeHtml(k.name.replace(/\s*\(main campus\)/i, ''))}</button>`).join('')}</div>
    <div class="fu-body"><div class="fu-map" id="fu-map"></div>
      <div class="fu-side"><p class="fu-addr" id="fu-addr"></p>
        <a class="btn-primary fu-dir" id="fu-dir" target="_blank" rel="noopener">Get directions</a>
        <p class="field-hint">Opens Google Maps with GTMI as the destination. If the pin is not exact, call the campus on the number shown and we will guide you.</p></div></div>`;
  box.appendChild(sec);
  let cur = 0;
  const show = (i) => {
    cur = i; const k = list[i];
    sec.querySelectorAll('.fu-tab').forEach((b, j) => b.classList.toggle('on', j === i));
    sec.querySelector('#fu-addr').textContent = k.address;
    sec.querySelector('#fu-dir').href = `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(q(k))}`;
    const m = sec.querySelector('#fu-map');
    m.innerHTML = `<button type="button" class="fu-load">Show map<small>Loads Google Maps</small></button>`;
    m.querySelector('.fu-load').addEventListener('click', () => {
      m.innerHTML = `<iframe title="Map of ${escapeHtml(k.name)}" loading="lazy" referrerpolicy="no-referrer-when-downgrade" src="https://www.google.com/maps?q=${encodeURIComponent(q(k))}&output=embed"></iframe>`;
    });
  };
  sec.querySelectorAll('.fu-tab').forEach((b) => b.addEventListener('click', () => show(Number(b.dataset.i))));
  show(0);
}

// ---- Live intake strip: classes opening now ----
function renderStrip(programmes) {
  const cards = programmes.filter((p) => p.nextClass).map((p) => {
    const c = p.nextClass; const left = Math.max(0, c.needed - c.admitted);
    const pct = c.needed ? Math.min(100, Math.round((c.admitted / c.needed) * 100)) : 0;
    const track = p.track === 'ICT' ? 'ict' : 'other';
    const status = left ? `<span class="cc-left"><b>${left}</b> ${left === 1 ? 'place' : 'places'} left</span>` : '<span class="cc-left full">Start being arranged</span>';
    return `<a class="class-card ${track}" href="#ict" aria-label="${escapeHtml(p.name)}: ${c.admitted} of ${c.needed} places filled">
      <span class="cc-code">${escapeHtml(p.code)}</span>
      <span class="cc-name">${escapeHtml(p.name)}</span>
      <span class="cc-bar" role="progressbar" aria-valuemin="0" aria-valuemax="${c.needed}" aria-valuenow="${c.admitted}" aria-label="Places filled"><i style="width:${Math.max(pct, c.admitted ? 6 : 0)}%"></i></span>
      <span class="cc-count"><b>${c.admitted}</b> of ${c.needed} in</span>
      ${status}
    </a>`;
  });
  if (!cards.length) return;
  document.getElementById('intake-strip-inner').innerHTML = `
    <div class="strip-head"><span class="live">Classes forming now</span><p>A class starts once about 20 students are admitted. Pick yours and secure a place.</p></div>
    <div class="class-grid">${cards.join('')}</div>`;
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


// ---- Footer: year and social links ----
// Put GTMI's verified account addresses here. A link shows only once its address is filled in,
// so no visitor ever lands on a wrong or unclaimed page.
const SOCIAL_LINKS = { Facebook: '', Instagram: '', WhatsApp: '', LinkedIn: '', YouTube: '', TikTok: '' };
(function footerExtras() {
  const y = document.getElementById('f-year'); if (y) y.textContent = new Date().getFullYear();
  const box = document.getElementById('f-social'); if (!box) return;
  const links = Object.entries(SOCIAL_LINKS).filter(([, u]) => /^https:\/\//.test(u));
  box.innerHTML = links.map(([n, u]) => `<a href="${escapeHtml(u)}" target="_blank" rel="noopener noreferrer">${escapeHtml(n)}</a>`).join('');
  box.hidden = !links.length;
})();
