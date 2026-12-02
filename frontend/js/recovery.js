// ===== Forgotten password: request a link by email, then choose a new password =====
(function () {
  const card = document.querySelector('#login-screen .login-card');
  const form = document.getElementById('login-form');
  if (!card || !form) return;
  const API = location.port === '5173' ? 'http://localhost:4000' : '';
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  const link = document.createElement('p');
  link.className = 'login-apply-link';
  link.innerHTML = '<a href="#forgot" id="forgot-link">Forgot your password?</a>';
  form.insertAdjacentElement('afterend', link);

  const panel = document.createElement('div');
  panel.id = 'recovery-panel'; panel.hidden = true;
  card.appendChild(panel);

  const newApplicant = [...card.querySelectorAll('.login-apply-link')].find((p) => p !== link && !panel.contains(p));
  function showLogin(notice) {
    if (newApplicant) newApplicant.hidden = false;
    panel.hidden = true; panel.innerHTML = '';
    form.hidden = false; link.hidden = false;
    card.querySelector('h1').textContent = 'Sign in to GTMI SAMS';
    const sub = card.querySelector('.login-sub');
    if (sub) sub.textContent = notice || 'Enter your credentials to continue.';
  }

  async function call(path, body) {
    const res = await fetch(`${API}${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Something went wrong. Please try again.');
    return data;
  }

  function showForgot() {
    if (newApplicant) newApplicant.hidden = true;
    form.hidden = true; link.hidden = true; panel.hidden = false;
    card.querySelector('h1').textContent = 'Reset your password';
    card.querySelector('.login-sub').textContent = 'Enter the email you sign in with. We will send you a link that works once and expires in 30 minutes.';
    panel.innerHTML = `<form id="forgot-form" novalidate>
      <label for="forgot-email">Email</label>
      <input type="email" id="forgot-email" autocomplete="username" required />
      <button type="submit" id="forgot-btn">Send reset link</button>
      <p id="forgot-msg" class="error-text" hidden role="status"></p>
      <p class="login-apply-link"><a href="#" id="forgot-back">Back to sign in</a></p></form>`;
    panel.querySelector('#forgot-back').addEventListener('click', (e) => { e.preventDefault(); showLogin(); });
    panel.querySelector('#forgot-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const msg = panel.querySelector('#forgot-msg'), btn = panel.querySelector('#forgot-btn');
      const email = panel.querySelector('#forgot-email').value.trim();
      if (!email) return;
      btn.disabled = true; msg.hidden = true;
      try {
        const d = await call('/api/auth/forgot', { email });
        msg.className = 'error-text info-note'; msg.textContent = d.message; msg.hidden = false;
      } catch (err) { msg.className = 'error-text'; msg.textContent = err.message; msg.hidden = false; }
      btn.disabled = false;
    });
    panel.querySelector('#forgot-email').focus();
  }

  function showReset(token) {
    if (newApplicant) newApplicant.hidden = true;
    form.hidden = true; link.hidden = true; panel.hidden = false;
    card.querySelector('h1').textContent = 'Choose a new password';
    card.querySelector('.login-sub').textContent = 'Use at least 10 characters, with a letter and a number.';
    panel.innerHTML = `<form id="reset-form" novalidate>
      <label for="reset-pw">New password</label>
      <div class="pw-wrap"><input type="password" id="reset-pw" autocomplete="new-password" minlength="10" required />
        <button type="button" class="pw-toggle" id="reset-eye" aria-label="Show password" aria-pressed="false">👁</button></div>
      <p class="pw-hint" id="reset-hint">At least 10 characters, with a letter and a number.</p>
      <label for="reset-pw2">Type it again</label>
      <input type="password" id="reset-pw2" autocomplete="new-password" required />
      <button type="submit" id="reset-btn">Save new password</button>
      <p id="reset-msg" class="error-text" hidden role="alert"></p></form>`;
    const pw = panel.querySelector('#reset-pw'), hint = panel.querySelector('#reset-hint');
    panel.querySelector('#reset-eye').addEventListener('click', (e) => {
      const show = pw.type === 'password'; pw.type = show ? 'text' : 'password';
      e.currentTarget.setAttribute('aria-pressed', String(show)); e.currentTarget.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
    });
    pw.addEventListener('input', () => {
      const v = pw.value;
      const ok = [[v.length >= 10, '10 or more characters'], [/[A-Za-z]/.test(v), 'a letter'], [/\d/.test(v), 'a number']];
      hint.textContent = ok.map(([g, l]) => `${g ? '✓' : '✗'} ${l}`).join('   ');
      hint.className = ok.every(([g]) => g) ? 'pw-hint pw-good' : 'pw-hint pw-bad';
    });
    panel.querySelector('#reset-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const msg = panel.querySelector('#reset-msg'), btn = panel.querySelector('#reset-btn');
      msg.hidden = true;
      if (pw.value !== panel.querySelector('#reset-pw2').value) { msg.textContent = 'The two passwords do not match.'; msg.hidden = false; return; }
      btn.disabled = true;
      try {
        await call('/api/auth/reset', { token, password: pw.value });
        showLogin('Your password has been changed. Sign in with your new password.');
      } catch (err) {
        msg.innerHTML = `${esc(err.message)} <a href="#" id="reset-again">Ask for a new link</a>`; msg.hidden = false;
        const again = msg.querySelector('#reset-again'); if (again) again.addEventListener('click', (ev) => { ev.preventDefault(); showForgot(); });
        btn.disabled = false;
      }
    });
    pw.focus();
  }

  link.querySelector('a').addEventListener('click', (e) => { e.preventDefault(); showForgot(); });

  // The token arrives in the address after "#" (it is never sent to any server by the browser). Take it out of the address bar at once.
  const m = /^#reset=([\w-]{20,200})$/.exec(location.hash);
  if (m) {
    try { history.replaceState(null, '', location.pathname + location.search); } catch { /* ignore */ }
    const t = m[1];
    const open = () => { document.getElementById('login-screen').hidden = false; showReset(t); };
    // The app decides which screen to show once it has tried to restore a session; show the reset form after that.
    setTimeout(open, 600);
  }
})();
