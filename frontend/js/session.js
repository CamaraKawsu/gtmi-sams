// ===== Session safety =====
// Signs a person out after a period with no activity (a shared office computer must not stay
// open to student records), but warns first and lets them stay signed in with one tap.
(function () {
  const IDLE_MS = 30 * 60 * 1000;   // 30 minutes without activity
  const WARN_MS = 60 * 1000;        // warn during the last minute
  const KEY = 'sams_last';          // shared between tabs, so activity in one tab counts for all
  let modal = null;
  let ticker = null;

  const now = () => Date.now();
  const read = () => { try { return Number(localStorage.getItem(KEY)) || now(); } catch { return now(); } };
  const write = () => { try { localStorage.setItem(KEY, String(now())); } catch { /* ignore */ } };

  let lastWrite = 0;
  function activity() {
    if (modal) return; // once the warning is showing, only the button counts
    const t = now();
    if (t - lastWrite < 5000) return;
    lastWrite = t; write();
  }
  ['pointerdown', 'keydown', 'scroll', 'touchstart', 'mousemove'].forEach((ev) =>
    window.addEventListener(ev, activity, { passive: true, capture: true }));

  function closeModal() { if (modal) { modal.remove(); modal = null; } }

  async function signOut() {
    closeModal();
    try { sessionStorage.setItem('sams_notice', 'You were signed out for security after 30 minutes of inactivity. Please sign in again.'); } catch { /* ignore */ }
    try { await Api.logout(); } catch { /* ignore */ }
    location.reload();
  }

  function showWarning(secondsLeft) {
    if (!modal) {
      modal = document.createElement('div');
      modal.className = 'idle-overlay';
      modal.setAttribute('role', 'alertdialog');
      modal.setAttribute('aria-modal', 'true');
      modal.setAttribute('aria-labelledby', 'idle-title');
      modal.innerHTML = `<div class="idle-box">
        <h2 id="idle-title">Still there?</h2>
        <p>For security you will be signed out in <strong id="idle-count"></strong> seconds because there has been no activity.</p>
        <div class="idle-actions">
          <button type="button" class="btn-primary" id="idle-stay">Stay signed in</button>
          <button type="button" class="logout-btn" id="idle-out">Sign out now</button>
        </div></div>`;
      document.body.appendChild(modal);
      modal.querySelector('#idle-stay').addEventListener('click', () => { write(); lastWrite = now(); closeModal(); });
      modal.querySelector('#idle-out').addEventListener('click', signOut);
      modal.querySelector('#idle-stay').focus();
    }
    modal.querySelector('#idle-count').textContent = String(Math.max(0, secondsLeft));
  }

  function tick() {
    if (!Api.isAuthed()) { closeModal(); return; }
    const idle = now() - read();
    if (modal && idle < IDLE_MS - WARN_MS) { closeModal(); return; } // activity in another tab
    if (idle >= IDLE_MS) { signOut(); return; }
    if (idle >= IDLE_MS - WARN_MS) showWarning(Math.ceil((IDLE_MS - idle) / 1000));
  }

  write();
  ticker = setInterval(tick, 1000);
  window.addEventListener('beforeunload', () => clearInterval(ticker));

  // ----- Password strength hint on the change-password form -----
  const pw = document.getElementById('pw-new');
  const hint = document.getElementById('pw-hint');
  if (pw && hint) {
    const base = hint.textContent;
    pw.addEventListener('input', () => {
      const v = pw.value;
      if (!v) { hint.textContent = base; hint.className = 'pw-hint'; return; }
      const ok = [[v.length >= 10, '10 or more characters'], [/[A-Za-z]/.test(v), 'a letter'], [/\d/.test(v), 'a number']];
      hint.textContent = ok.map(([good, label]) => `${good ? '✓' : '✗'} ${label}`).join('   ');
      hint.className = ok.every(([g]) => g) ? 'pw-hint pw-good' : 'pw-hint pw-bad';
    });
  }
})();
